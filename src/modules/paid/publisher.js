'use strict';
/** Sends reserved paid posts and removes expired ones. Dependencies are injected for testing. */
const { classify, describe } = require('../publishing/errors');

const MAX_ATTEMPTS = 5;
const MAX_DELETE_AGE_MS = (48 * 60 - 5) * 60000; // deleteMessage is documented as limited to 48 hours

const inputPaid = (items) => items.map((i) => ({ type: i.media_type, media: i.file_id }));

/** When to delete: a delay close to 48h is pulled slightly earlier so Telegram still allows it. */
function deleteAtFor(sentMs, seconds) {
  if (!seconds) return null;
  let ms = seconds * 1000;
  if (ms > MAX_DELETE_AGE_MS && ms <= 48 * 3600000) ms = MAX_DELETE_AGE_MS;
  return new Date(sentMs + ms).toISOString();
}

function createPublisher({ repo, api, alert, logger, now = () => Date.now() }) {
  // retries: 0 because a retried send after a network error could post twice
  const once = { retries: 0 };

  /** Telegram's own locked (paid) media, posted straight into the channel. */
  async function send(d) {
    const extra = { protect_content: true };
    if (d.caption) extra.caption = String(d.caption);
    if (d.link_url) extra.reply_markup = { inline_keyboard: [[{ text: d.button_text || 'Visit Now', url: d.link_url }]] };
    return api((a) => a.sendPaidMedia(d.chat_id, d.price, inputPaid(d.items), extra), once);
  }

  async function deliver(d) {
    let msg;
    try {
      msg = await send(d);
    } catch (err) {
      const message = describe(err);
      if (!err.error_code) { // no answer from Telegram: it may have been posted
        await repo.updateDelivery(d.id, { status: 'unknown', error: message });
        alert(`pm-unknown:${d.id}`, `⚠️ Paid post #${d.id}: no reply from Telegram. Check the channel before pressing Retry. (${message})`);
        return;
      }
      const kind = classify(err);
      const wait = kind === 'rate_limited' ? ((err.parameters && err.parameters.retry_after) || 60) : 60 * d.attempts;
      const giveUp = kind === 'channel_access' || kind === 'invalid_file' || (kind !== 'rate_limited' && d.attempts >= MAX_ATTEMPTS);
      await repo.updateDelivery(d.id, giveUp
        ? { status: 'failed', error: message }
        : { status: 'pending', error: message, next_attempt_at: new Date(now() + wait * 1000).toISOString() });
      if (giveUp) alert(`pm-fail:${d.chat_id}`, `❌ Paid post failed: ${message}`);
      return;
    }
    try {
      const sent = now();
      await repo.updateDelivery(d.id, {
        status: 'sent', message_id: msg.message_id, error: null,
        sent_at: new Date(sent).toISOString(), delete_at: deleteAtFor(sent, d.autodelete),
      });
    } catch (err) {
      logger.error('paid', 'Posted but could not record it', { id: d.id, message: err.message });
    }
  }

  /** One at a time: keeps well under channel rate limits. */
  async function publishPending() {
    const list = await repo.claimDeliveries(10);
    for (const d of list) await deliver(d);
    return list.length;
  }

  async function sweepDeletions() {
    for (const row of await repo.dueDeletions()) {
      const done = () => repo.updateDelivery(row.id, { deleted_at: new Date(now()).toISOString() });
      try {
        await api((a) => a.deleteMessage(row.chat_id, row.message_id), { maxWaitMs: 15000 });
        await done();
      } catch (err) {
        if (/message to delete not found/i.test(describe(err))) await done();
        else if (err.error_code === 400 || err.error_code === 403) {
          await repo.updateDelivery(row.id, { error: `delete refused: ${describe(err)}` });
          alert(`pm-del:${row.chat_id}`, `⚠️ Telegram refused to delete a paid post: ${describe(err)}. Give the bot "Delete messages"; posts older than 48h may need deleting by hand.`);
        } else logger.warn('paid', 'Delete failed, will retry', { id: row.id, message: err.message });
      }
    }
  }

  return { publishPending, sweepDeletions, deliver };
}

module.exports = { createPublisher, deleteAtFor, inputPaid };
