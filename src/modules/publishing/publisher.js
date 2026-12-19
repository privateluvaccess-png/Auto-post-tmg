'use strict';
const { api } = require('../../services/telegram.service');
const { sendMedia } = require('./media');
const { buildExtra } = require('../links/payload');

/** Publishes one image to a channel using its current settings. Returns { message_id }. */
async function publish(channel, settings, image) {
  const extra = buildExtra(settings);
  // maxWaitMs: never block a worker for long; the scheduler reschedules on long rate limits
  const msg = await api((a) => sendMedia(a, channel.telegram_chat_id, image.media_type, image.file_id, extra), { maxWaitMs: 30000 });
  return { message_id: msg.message_id };
}

module.exports = { publish };
