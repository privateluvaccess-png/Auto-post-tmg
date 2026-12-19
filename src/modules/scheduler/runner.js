'use strict';
/**
 * Processes ONE claimed schedule (one channel). Contains the posting rules only:
 * what to post, how to record it, and how to react to errors.
 * Scheduling/timing of ticks lives in ticker.js; Telegram sending lives in publishing/.
 * All dependencies are injected so this file is unit-testable.
 */
const { pickNext } = require('./selector');
const { classify, describe } = require('../publishing/errors');
const { MAX_CONSECUTIVE_FAILURES } = require('../../config/constants');

function createRunner(deps) {
  const { channels, schedules, history, images, cci, publisher, alert, logger } = deps;
  const now = deps.now || (() => Date.now());
  const iso = (ms) => new Date(ms).toISOString();
  const finish = (channelId, patch) => schedules.update(channelId, { ...patch, locked_by: null, locked_until: null });

  function progressPatch(pick, schedule, scheduledMs, intervalMs) {
    let next = scheduledMs + intervalMs;
    if (next <= now()) next = now() + intervalMs; // never "catch up" a backlog after downtime
    return {
      current_collection_id: pick.collectionId,
      last_position: pick.position,
      cycle_count: (schedule.cycle_count || 0) + (pick.cycleIncrement ? 1 : 0),
      next_run_at: iso(next),
    };
  }

  async function onPublishError(err, c) {
    const { row, pick, channel, schedule, settings, label } = c;
    const channelId = channel.id;
    const kind = classify(err);
    const msg = describe(err);
    await history.markFailed(row.id, msg);
    const failures = (schedule.consecutive_failures || 0) + 1;

    if (kind === 'channel_access') {
      logger.error('publishing', `Channel access problem: ${label}`, { message: msg });
      await finish(channelId, { status: 'error', consecutive_failures: failures });
      alert(`access:${channelId}`, `❌ ${label}: the bot cannot post (${msg}). Posting stopped. Fix the channel permissions, then press Resume.`);
      return;
    }
    if (kind === 'invalid_file') {
      await images.setStatus(pick.image.id, 'missing');
      logger.warn('publishing', `Image #${pick.image.number} unusable, marked missing`, { message: msg });
      if (failures >= MAX_CONSECUTIVE_FAILURES) {
        await finish(channelId, { status: 'error', consecutive_failures: failures });
        alert(`invalid:${channelId}`, `❌ ${label}: ${failures} images in a row were unusable. Posting stopped. (Was the bot token changed?)`);
      } else {
        await finish(channelId, { consecutive_failures: failures, next_run_at: iso(now() + 3000) }); // try the next image quickly
      }
      return;
    }
    if (kind === 'rate_limited') {
      const wait = (err.parameters && err.parameters.retry_after) || 60;
      logger.warn('publishing', `Rate limited on ${label}, retry in ${wait}s`);
      await finish(channelId, { next_run_at: iso(now() + wait * 1000) });
      return;
    }
    // temporary
    logger.warn('publishing', `Temporary error on ${label} (attempt ${failures})`, { message: msg });
    if (failures >= MAX_CONSECUTIVE_FAILURES) {
      await finish(channelId, { status: 'error', consecutive_failures: failures });
      alert(`fail:${channelId}`, `❌ ${label}: ${failures} failures in a row (${msg}). Posting stopped. Press Resume after checking.`);
      return;
    }
    const backoff = Math.min(settings.interval_seconds, 30 * 2 ** Math.min(failures, 6));
    await finish(channelId, { consecutive_failures: failures, next_run_at: iso(now() + backoff * 1000) });
  }

  async function run(schedule) {
    const channelId = schedule.channel_id;
    const channel = await channels.getById(channelId);
    if (!channel || !channel.is_enabled) { await finish(channelId, { status: 'paused' }); return; }

    const settings = await channels.getSettings(channelId);
    const collections = await channels.listCollections(channelId);
    const label = channel.title || (channel.username ? `@${channel.username}` : `channel ${channel.number}`);

    const pick = await pickNext({ settings, schedule, collections }, { cci });
    if (pick.empty) {
      await finish(channelId, { status: 'paused' });
      alert(`empty:${channelId}`, `⚠️ ${label}: no postable images (missing collection or empty). Posting paused.`);
      return;
    }
    if (pick.finished) {
      await finish(channelId, { status: 'stopped' });
      alert(`done:${channelId}`, `✅ ${label}: collection finished (loop is off). Posting stopped.`);
      return;
    }

    const scheduledMs = new Date(schedule.next_run_at).getTime();
    const intervalMs = settings.interval_seconds * 1000;
    const row = await history.insertPending({
      channel_id: channelId, image_id: pick.image.id, collection_id: pick.collectionId, slot_key: `${channelId}:${scheduledMs}`,
    });
    if (!row) {
      // This slot was already claimed (e.g. crash after sending). Move on instead of risking a duplicate.
      logger.warn('scheduler', `Slot already handled for ${label}, advancing`);
      await finish(channelId, progressPatch(pick, schedule, scheduledMs, intervalMs));
      return;
    }

    try {
      const sent = await publisher.publish(channel, settings, pick.image);
      const deleteAt = settings.bot_delete_after_seconds ? iso(now() + settings.bot_delete_after_seconds * 1000) : null;
      await history.markSent(row.id, sent.message_id, deleteAt);
      await finish(channelId, { ...progressPatch(pick, schedule, scheduledMs, intervalMs), consecutive_failures: 0, last_posted_at: iso(now()) });
    } catch (err) {
      await onPublishError(err, { row, pick, channel, schedule, settings, label });
    }
  }

  /** Never throws: one channel failing must not affect others. */
  async function processSchedule(schedule) {
    try {
      await run(schedule);
    } catch (err) {
      logger.error('scheduler', `Unexpected error for channel ${schedule.channel_id}`, { message: err.message });
      try {
        await finish(schedule.channel_id, { next_run_at: iso(now() + 60000), consecutive_failures: (schedule.consecutive_failures || 0) + 1 });
      } catch (e) { /* lock will expire by itself */ }
    }
  }

  return { processSchedule };
}

module.exports = { createRunner };
