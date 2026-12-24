'use strict';
/** Timing only: when to check sources and when to process the queue. Publishing rules live in publisher.js. */

function createScheduler(d) {
  const { db, queue, wp, dup, ai, publisher, notify, logger, beat, getConfig } = d;
  let busy = false;
  let lastTickAt = 0;

  /** Checks one source. options.history = N imports the latest N articles (explicit historical import). */
  async function pollSource(source, { history = 0 } = {}) {
    try {
      const items = await wp.fetchNewItems(source, { history });
      let added = 0;
      let duplicates = 0;
      let newest = source.last_seen_at;
      for (const item of items) {
        const f = dup.fingerprint(item);
        const res = await dup.check(source.id, item);
        let row = null;
        if (!res.duplicate) {
          row = await queue.enqueue({
            source_id: source.id, source_site: source.site_url, canonical_url: f.canonical_url, wp_post_id: item.wpId, content_hash: f.content_hash,
            title_original: item.title, title_normalized: f.title_normalized, content_html: item.html, featured_image: item.featuredImage, source_date: item.dateGmt,
          });
        }
        if (row) added += 1; else duplicates += 1;
        if (!history && item.dateGmt && item.dateGmt > newest) newest = item.dateGmt;
      }
      await db.updateSource(source.id, { last_checked_at: new Date().toISOString(), last_seen_at: newest, consecutive_errors: 0, last_error: null });
      return { added, duplicates };
    } catch (err) {
      const errors = (source.consecutive_errors || 0) + 1;
      await db.updateSource(source.id, { last_checked_at: new Date().toISOString(), consecutive_errors: errors, last_error: String(err.message).slice(0, 300) }).catch(() => {});
      if (errors >= 3) notify.sourceError(source, err.message);
      logger.warn('website', `Source check failed (${source.site_url})`, { message: err.message });
      return { error: err.message };
    }
  }

  async function processQueue() {
    const av = await ai.availability();
    if (!av.available) return 0;
    const every = Number((await db.getSettings()).publish_interval_minutes) || 0;
    // With an interval set: one article per slot, taking turns between websites.
    const batch = every > 0 ? await queue.claimNext(every) : await queue.claim(getConfig().limits.queuePerTick);
    for (const article of batch) {
      try { await publisher.process(article); } catch (e) { logger.error('website', 'Article processing crashed', { message: e.message }); }
    }
    return batch.length;
  }

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const settings = await db.getSettings();
      beat('website');
      if (!settings.enabled) return;
      await queue.recoverStale();
      const sources = await db.listSources();
      const due = sources.filter((s) => s.is_active && (!s.last_checked_at || Date.now() - new Date(s.last_checked_at).getTime() >= settings.check_interval_minutes * 60000))
        .slice(0, getConfig().limits.maxSourcesPerTick);
      for (const s of due) await pollSource(s);
      await processQueue();
      lastTickAt = Date.now();
    } catch (err) {
      logger.error('website', 'Scheduler tick failed', { message: err.message });
    } finally {
      busy = false;
    }
  }

  /** "Check now" button: polls every active source immediately. */
  async function checkNow() {
    const sources = (await db.listSources()).filter((s) => s.is_active);
    const out = [];
    for (const s of sources) out.push({ source: s, ...(await pollSource(s)) });
    return out;
  }

  return { tick, pollSource, checkNow, processQueue, lastTick: () => lastTickAt };
}

module.exports = { createScheduler };
