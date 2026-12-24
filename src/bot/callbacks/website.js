'use strict';
/** "Website Automation" admin screens. */
const repo = require('../../repositories/website.repository');
const blogger = require('../../modules/website/blogger');
const { websiteConfig } = require('../../modules/website/config');
const stateRouter = require('../../modules/admin/stateRouter');
const { show, reply } = require('../../utilities/ui');
const { btn, build, backBtn } = require('../../utilities/keyboard');
const { escapeHtml: h } = require('../../utilities/html');

const runtime = () => require('../../modules/website/runtime').getRuntime();
const MODES = ['draft', 'approval', 'publish'];
const TOGGLES = {
  auto_categorize: 'Auto category', restrict_to_categories: 'Only my categories', include_featured_image: 'Featured image',
  append_source_link: 'Source link', notify_on_success: 'Notify me', gemini_enabled: 'Gemini', groq_enabled: 'Groq',
};
const PROMPTS = {
  source: 'Send the address of a WordPress or news site to follow.',
  daily_limit: 'Maximum articles per day? (1-100)',
  check_interval_minutes: 'Check sources every how many minutes? (5-1440)',
  publish_interval_minutes: 'Post one article every how many minutes? (60 = hourly, 120 = every 2 hours, 0 = as soon as ready)',
  category: 'Send the new category name.',
  default_category: 'Send the default category name.',
};
const RANGES = { daily_limit: [1, 100], check_interval_minutes: [5, 1440], publish_interval_minutes: [0, 1440] };
const back = [backBtn('web:menu')];
const mark = (on) => (on ? '✅' : '⬜');

async function home(ctx) {
  const s = await repo.getSettings();
  const { missing } = websiteConfig();
  const connected = !!(await repo.getAuth());
  const text = `<b>🌐 Website Automation</b>\n${s.enabled ? '🟢 Enabled' : '🔴 Disabled'}\n` +
    `Blogger: ${connected ? h(s.blogger_blog_name || 'connected, no blog chosen') : 'not connected'}\n` +
    `Mode: ${s.mode}\nDaily limit: ${s.daily_limit}\nCheck every: ${s.check_interval_minutes} min\nPost every: ${s.publish_interval_minutes ? `${s.publish_interval_minutes} min` : 'as soon as ready'}\nDefault category: ${h(s.default_category)}` +
    (missing.length ? `\n\n⚠️ Missing in Render: ${h(missing.join(', '))}` : '');
  return show(ctx, text, build([
    [btn(s.enabled ? '⏸ Disable' : '▶️ Enable', 'web:on'), btn('🌐 Connect Blogger', 'web:conn')],
    [btn('➕ Add source', 'web:ask:source'), btn('📚 Sources', 'web:src')],
    [btn('🔄 Check now', 'web:check'), btn('📋 Pending Articles', 'web:pend:0')],
    [btn(`📝 Mode: ${s.mode}`, 'web:mode'), btn('⚙️ Options & AI', 'web:opt')],
    [btn('🔢 Daily limit', 'web:ask:daily_limit'), btn('🕒 Interval', 'web:ask:check_interval_minutes')],
    [btn('⏱ Post every', 'web:ask:publish_interval_minutes')],
    [btn('🗂 Categories', 'web:cats'), btn('🏷 Default category', 'web:ask:default_category')],
    [backBtn('menu:main')],
  ]));
}

async function options(ctx) {
  const s = await repo.getSettings();
  return show(ctx, '<b>⚙️ Options & AI</b>\nTap to switch.', build([
    ...Object.entries(TOGGLES).map(([k, label]) => [btn(`${mark(s[k])} ${label}`, `web:tg:${k}`)]),
    [btn(`Try first: ${s.primary_provider}`, 'web:ai')], back,
  ]));
}

async function sources(ctx) {
  const list = await repo.listSources();
  const text = list.map((s) => `${mark(s.is_active)} ${h(s.site_url)}${s.last_error ? `\n⚠️ ${h(s.last_error.slice(0, 100))}` : ''}`).join('\n') || 'No sources yet.';
  return show(ctx, `<b>📚 Sources</b>\n${text}`, build([
    ...list.slice(0, 15).map((s) => [btn(`${mark(s.is_active)} ${String(s.title || s.site_url).slice(0, 22)}`, `web:stg:${s.id}`), btn('⬇️ Last 3', `web:imp:${s.id}`), btn('🗑', `web:sdel:${s.id}`)]),
    back,
  ]));
}

async function categories(ctx) {
  const list = await repo.listCategories(false);
  return show(ctx, '<b>🗂 Categories</b>\nTap one to delete it.', build([
    ...list.slice(0, 30).map((c) => [btn(`🗑 ${c.name}`, `web:cdel:${c.id}`)]),
    [btn('➕ Add category', 'web:ask:category')], back,
  ]));
}

async function pending(ctx, offset) {
  const list = await repo.listPending(offset);
  const rows = list.map((a) => [btn(`#${a.number} ${a.status}: ${String(a.title_original).slice(0, 30)}`, `web:art:view:${a.number}`)]);
  if (list.length === 8) rows.push([btn('Next ➡️', `web:pend:${offset + 8}`)]);
  return show(ctx, `<b>📋 Pending Articles</b>${list.length ? '' : '\nNothing waiting.'}`, build([...rows, back]));
}

async function article(ctx, action, number, extra) {
  const a = await repo.getByNumber(Number(number));
  if (!a) return reply(ctx, 'Article not found.');
  const n = a.number;
  if (action === 'view') {
    const rows = a.status === 'awaiting_approval'
      ? [[btn('✅ Publish live', `web:art:live:${n}`), btn('📝 Draft', `web:art:draft:${n}`)], [btn('🗂 Category', `web:art:cat:${n}`), btn('❌ Reject', `web:art:rej:${n}`)]]
      : [[btn('🔁 Retry', `web:art:retry:${n}`), btn('📄 Use original', `web:art:orig:${n}`), btn('⏭ Skip', `web:art:rej:${n}`)]];
    return show(ctx, `<b>#${n} ${h(a.ai_title || a.title_original)}</b>\nStatus: ${a.status}\nCategory: ${h(a.category || '—')}\n${h(a.last_error || '')}\n<a href="${h(a.canonical_url)}">Original</a>`, build([...rows, [backBtn('web:pend:0')]]));
  }
  if (action === 'pub') {
    if (a.status !== 'drafted') return reply(ctx, `Article is already ${a.status}.`);
    return runtime().publisher.publishDraftLive(a);
  }
  if (!['queued', 'awaiting_approval', 'failed'].includes(a.status)) return reply(ctx, `Article is already ${a.status}.`);
  if (action === 'rej') { await repo.update(a.id, { status: 'skipped' }); return reply(ctx, `⏭ #${n} skipped.`); }
  if (action === 'retry' || action === 'orig') {
    await repo.update(a.id, { status: 'queued', attempts: 0, next_attempt_at: new Date().toISOString(), use_original: action === 'orig' });
    return reply(ctx, `🔁 #${n} queued again.`);
  }
  if (a.status !== 'awaiting_approval') return reply(ctx, 'This article is not ready for approval.');
  if (action === 'live' || action === 'draft') return runtime().publisher.publishStored(a, { isDraft: action === 'draft' });
  if (action === 'cat') {
    const list = await repo.listCategories(true);
    if (!list.length) return reply(ctx, 'Add categories first.');
    return show(ctx, 'Choose a category:', build(list.slice(0, 30).map((c) => [btn(c.name, `web:art:setcat:${n}:${c.id}`)])));
  }
  if (action === 'setcat') {
    const c = (await repo.listCategories(true)).find((x) => String(x.id) === extra);
    if (!c) return reply(ctx, 'Category not found.');
    await repo.update(a.id, { category: c.name, labels: [c.name, ...(a.labels || []).filter((l) => l !== a.category && l !== c.name)] });
    return article(ctx, 'view', n);
  }
}

async function typed(ctx, { field }) {
  const text = (ctx.message.text || '').trim();
  const again = (msg) => reply(ctx, `⚠️ ${h(msg)}\n${PROMPTS[field]}`);
  if (!text) return again('Please send text.');
  if (RANGES[field]) {
    const [min, max] = RANGES[field];
    const n = Number(text);
    if (!Number.isInteger(n) || n < min || n > max) return again('Not a valid number.');
    await repo.updateSettings({ [field]: n });
  } else if (field === 'source') {
    try {
      const f = await runtime().wp.discoverSource(text);
      await repo.addSource({ site_url: f.siteUrl, title: f.title, kind: f.kind, api_base: f.apiBase, feed_url: f.feedUrl, sitemap_url: f.sitemapUrl, is_active: true, last_seen_at: new Date().toISOString() });
    } catch (e) { return again(e.message); }
  } else {
    const name = text.replace(/[,<>"]/g, ' ').trim().slice(0, 40);
    if (field === 'category') await repo.addCategory(name);
    else await repo.updateSettings({ default_category: name });
  }
  await stateRouter.clearState(ctx);
  return home(ctx);
}
stateRouter.register('web_input', typed);

module.exports = async function website(ctx, action, args) {
  const [a, b, c] = args;
  if (action === 'menu') return home(ctx);
  if (action === 'on') {
    const s = await repo.getSettings();
    if (!s.enabled && websiteConfig().missing.length) return reply(ctx, `⚠️ Add these in Render first: ${h(websiteConfig().missing.join(', '))}`);
    await repo.updateSettings({ enabled: !s.enabled });
    return home(ctx);
  }
  if (action === 'conn') {
    if (websiteConfig().missing.length) return reply(ctx, `⚠️ Add these in Render first: ${h(websiteConfig().missing.join(', '))}`);
    if (await repo.getAuth()) return require('../../modules/website/notifications').sendBlogChooser(ctx.from.id);
    return reply(ctx, `<a href="${h(blogger.buildAuthUrl(ctx.from.id))}">Tap here to sign in with Google</a> (link lasts 10 minutes).`);
  }
  if (action === 'bl' && a === 'set') {
    const blog = (await blogger.listBlogs()).find((x) => x.id === b);
    if (blog) await repo.updateSettings({ blogger_blog_id: blog.id, blogger_blog_name: blog.name, blogger_blog_url: blog.url });
    return home(ctx);
  }
  if (action === 'mode') {
    const s = await repo.getSettings();
    await repo.updateSettings({ mode: MODES[(MODES.indexOf(s.mode) + 1) % MODES.length] });
    return home(ctx);
  }
  if (action === 'opt') return options(ctx);
  if (action === 'tg' && TOGGLES[a]) {
    const s = await repo.getSettings();
    await repo.updateSettings({ [a]: !s[a] });
    return options(ctx);
  }
  if (action === 'ai') {
    const s = await repo.getSettings();
    await repo.updateSettings({ primary_provider: s.primary_provider === 'gemini' ? 'groq' : 'gemini' });
    return options(ctx);
  }
  if (action === 'ask' && PROMPTS[a]) {
    await stateRouter.setState(ctx, 'web_input', { field: a });
    return reply(ctx, PROMPTS[a]);
  }
  if (action === 'src') return sources(ctx);
  if (action === 'stg' || action === 'sdel' || action === 'imp') {
    const source = (await repo.listSources()).find((s) => String(s.id) === a);
    if (source && action === 'stg') await repo.updateSource(source.id, { is_active: !source.is_active });
    if (source && action === 'sdel') await repo.removeSource(source.id);
    if (source && action === 'imp') {
      const r = await runtime().scheduler.pollSource(source, { history: 3 });
      return reply(ctx, r.error ? `⚠️ ${h(r.error)}` : `Added ${r.added} to the queue (${r.duplicates} already seen).`);
    }
    return sources(ctx);
  }
  if (action === 'check') {
    const results = await runtime().scheduler.checkNow();
    return reply(ctx, results.map((r) => `${h(r.source.site_url)}: ${r.error ? `⚠️ ${h(r.error)}` : `${r.added} new`}`).join('\n') || 'Add a source first.');
  }
  if (action === 'cats') return categories(ctx);
  if (action === 'cdel') { await repo.removeCategory(Number(a)); return categories(ctx); }
  if (action === 'pend') return pending(ctx, Number(a) || 0);
  if (action === 'art') return article(ctx, a, b, c);
  return home(ctx);
};
