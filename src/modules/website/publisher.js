'use strict';
/**
 * Processes one article end to end: AI improvement -> checks -> category/labels -> publish (or hold for approval).
 * All dependencies are injected (see runtime.js) so each part can be tested alone.
 */

function baseName(src) {
  try { return new URL(src).pathname.split('/').pop().toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/-\d+x\d+$/, ''); } catch { return String(src).toLowerCase(); }
}

function createPublisher(d) {
  const { db, queue, blogger, ai, extractor, categorizer, notify, logger } = d;
  const now = () => Date.now();
  const iso = (ms = 0) => new Date(now() + ms).toISOString();

  /** Adds the original featured image on top when the content does not already contain it. */
  function withFeaturedImage(html, featured, enabled) {
    if (!enabled || !featured) return html;
    if (html.toLowerCase().includes(baseName(featured))) return html;
    return `<figure><img src="${extractor.esc(featured)}" alt=""></figure>${html}`;
  }

  async function publishStored(article, { isDraft }) {
    const settings = await db.getSettings();
    if (!settings.blogger_blog_id) throw new Error('No Blogger blog selected');
    const title = article.ai_title || article.title_original;
    let post = null;
    try { post = await blogger.findRecentPostByTitle(settings.blogger_blog_id, title); } catch { /* best effort */ }
    if (!post) post = await blogger.createPost({ blogId: settings.blogger_blog_id, title, content: article.ai_html, labels: article.labels || [], isDraft });
    const status = isDraft ? 'drafted' : 'published';
    await queue.update(article.id, { status, blogger_post_id: post.id, blogger_url: post.url, published_at: iso(), processed_at: article.processed_at || iso(), last_error: null });
    if (settings.notify_on_success || isDraft) {
      await notify.published({ ...article, status }, { draft: isDraft, bloggerLink: isDraft ? blogger.editUrl(settings.blogger_blog_id, post.id) : post.url });
    }
    return post;
  }

  async function publishDraftLive(article) {
    const settings = await db.getSettings();
    const post = await blogger.publishDraft(settings.blogger_blog_id, article.blogger_post_id);
    await queue.update(article.id, { status: 'published', blogger_url: post.url || article.blogger_url, published_at: iso() });
    await notify.published({ ...article, status: 'published' }, { draft: false, bloggerLink: post.url || article.blogger_url });
    return post;
  }

  async function failure(article, err, { backoffBase = 5 } = {}) {
    const attempts = (article.attempts || 0) + 1;
    const max = d.getConfig().limits.maxAttempts;
    const msg = String(err.message || err).slice(0, 400);
    logger.warn('website', `Article #${article.number} attempt ${attempts} failed`, { message: msg });
    if (attempts >= max) {
      await queue.update(article.id, { status: 'failed', attempts, last_error: msg });
      await notify.failed(article, msg);
    } else {
      await queue.requeue({ ...article, attempts: attempts - 1 }, { atMs: backoffBase * 60 * 1000 * 2 ** (attempts - 1), error: msg });
    }
  }

  async function process(article) {
    const settings = await db.getSettings();
    const done = await queue.countProcessedSince(iso(-24 * 3600 * 1000));
    if (done >= settings.daily_limit) { await queue.requeue(article, { atMs: 30 * 60 * 1000, countAttempt: false, error: 'Daily limit reached' }); return 'deferred'; }
    if (settings.mode !== 'approval' && !(settings.blogger_blog_id && (await blogger.isConnected()))) {
      await queue.requeue(article, { atMs: 30 * 60 * 1000, countAttempt: false, error: 'Blogger not ready' });
      notify.bloggerNotReady();
      return 'deferred';
    }
    try {
      const prep = extractor.prepareForAI(article.content_html);
      const originalHrefs = extractor.collectHrefs(article.content_html);
      let improved;
      if (article.use_original) {
        improved = { title: article.title_original, html: prep.html, category: '', labels: [], provider: 'none', model: null };
      } else {
        const categories = (await db.listCategories(true)).map((c) => c.name);
        improved = await ai.improve({ title: article.title_original, html: prep.html, categories, restrict: settings.restrict_to_categories });
      }
      const restored = extractor.restoreImages(improved.html, prep.images);
      let html = extractor.sanitizeOutput(restored.html, originalHrefs);
      html = withFeaturedImage(html, article.featured_image, settings.include_featured_image);
      if (settings.append_source_link) {
        const host = (() => { try { return new URL(article.canonical_url).hostname; } catch { return 'the original site'; } })();
        html += `<p><em>Originally published at <a href="${extractor.esc(article.canonical_url)}" rel="noopener">${extractor.esc(host)}</a>.</em></p>`;
      }
      const names = (await db.listCategories(true)).map((c) => c.name);
      const category = categorizer.resolveCategory({
        aiCategory: improved.category, allowed: names, autoCategorize: settings.auto_categorize, restrict: settings.restrict_to_categories, defaultCategory: settings.default_category,
      });
      const labels = categorizer.normalizeLabels([category, ...improved.labels]);
      const fresh = {
        ...article, ai_title: improved.title, ai_html: html, ai_provider: improved.provider, ai_model: improved.model, category, labels, processed_at: iso(), last_error: null,
      };
      await queue.update(article.id, {
        ai_title: fresh.ai_title, ai_html: fresh.ai_html, ai_provider: fresh.ai_provider, ai_model: fresh.ai_model, category, labels, processed_at: fresh.processed_at, last_error: null,
      });
      if (settings.mode === 'approval') {
        await queue.update(article.id, { status: 'awaiting_approval' });
        await notify.approval({ ...fresh, status: 'awaiting_approval' });
        return 'awaiting_approval';
      }
      await publishStored(fresh, { isDraft: settings.mode === 'draft' });
      return settings.mode === 'draft' ? 'drafted' : 'published';
    } catch (err) {
      const name = err && err.constructor && err.constructor.name;
      if (name === 'QuotaExhaustedError') {
        await queue.requeue(article, { atMs: Math.max(err.retryAtMs - now(), 60000), countAttempt: false, error: 'Waiting for free AI quota' });
        notify.quota(err.retryAtMs);
        return 'quota';
      }
      if (err && err.auth) {
        await queue.requeue(article, { atMs: 30 * 60 * 1000, countAttempt: false, error: err.message });
        notify.bloggerNotReady();
        return 'deferred';
      }
      await failure(article, err);
      return 'failed';
    }
  }

  return { process, publishStored, publishDraftLive };
}

module.exports = { createPublisher, baseName };
