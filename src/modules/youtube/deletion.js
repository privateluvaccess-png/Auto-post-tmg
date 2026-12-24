'use strict';
/** Deletes the Telegram post once the countdown ends. Due times live in the database, so restarts are safe. */
const repo = require('../../repositories/youtube.repository');
const logger = require('../logging/logger');
const { api } = require('../../services/telegram.service');
const verifier = require('./verifier');

const inOneHour = () => new Date(Date.now() + 3600000).toISOString();

async function sweep() {
  const s = await repo.settings();
  // disabling automation also pauses deletions; 0 hours means auto-delete is off
  if (!s.enabled || !s.delete_after_hours) return;
  for (const job of await repo.due('waiting', 'delete_at')) {
    try {
      // last safety check: never delete the source if the YouTube copy is gone or unconfirmed
      const v = await verifier.check(job.video_id);
      if (v.state !== 'processed') {
        const failed = v.state === 'failed';
        await repo.updateJob(job.id, failed ? { status: 'failed', last_error: v.reason } : { delete_at: inOneHour() });
        continue;
      }
      try {
        await api((a) => a.deleteMessage(Number(job.chat_id), Number(job.message_id)), { maxWaitMs: 15000 });
      } catch (err) {
        if (!/message to delete not found/i.test(err.description || err.message)) throw err;
      }
      await repo.remember(job.file_key);
      await repo.removeJob(job.id);
    } catch (err) {
      logger.warn('youtube', 'Delete postponed 1 hour (is the bot allowed to delete messages?)', { id: job.id, message: err.message });
      await repo.updateJob(job.id, { delete_at: inOneHour(), last_error: String(err.message).slice(0, 300) });
    }
  }
}

module.exports = { sweep };
