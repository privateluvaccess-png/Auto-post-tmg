'use strict';
/** Watches channel posts on the existing grammY bot (no second poller or webhook). */
const repo = require('../../repositories/youtube.repository');
const logger = require('../logging/logger');
const { notifyOwner } = require('../../services/telegram.service');
const { withRetry } = require('../../utilities/retry');
const { queueOnce } = require('./dedupe');
const { toMetadata } = require('./uploader');
const { youtubeConfig } = require('./config');

function findVideo(post) {
  if (post.animation) return null; // GIFs are not videos
  if (post.video) return post.video;
  const d = post.document;
  return d && String(d.mime_type || '').startsWith('video/') ? d : null;
}

async function handle(post) {
  const video = findVideo(post);
  if (!video || youtubeConfig().missing.length) return;
  const account = (await repo.list()).find((a) => a.enabled && Number(a.source_chat_id) === post.chat.id);
  if (!account) return;
  const added = await queueOnce({
    account_id: account.id, chat_id: post.chat.id, message_id: post.message_id, file_key: video.file_unique_id, ...toMetadata(post.caption),
  });
  logger.info('youtube', added ? 'Video queued' : 'Duplicate video skipped', { messageId: post.message_id });
}

/** Must be registered BEFORE the admin auth middleware, which drops channel posts. */
function registerDetector(bot) {
  bot.on('channel_post', async (ctx) => {
    try {
      // retries any error: a lost update would mean a silently missed video
      await withRetry(() => handle(ctx.channelPost).catch((e) => { throw Object.assign(e, { status: 500 }); }), { retries: 3 });
    } catch (err) {
      logger.error('youtube', 'Could not queue video', { message: err.message });
      await notifyOwner(`⚠️ A channel video could not be queued for YouTube: ${err.message}`);
    }
  });
}

module.exports = { registerDetector, findVideo };
