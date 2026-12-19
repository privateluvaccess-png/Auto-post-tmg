'use strict';
/**
 * Handles every non-command message:
 *  1. If the bot is waiting for typed input (state), give it to that handler.
 *  2. If it is media, treat it as an upload.
 *  3. Otherwise show the menu.
 */
const stateRouter = require('../../modules/admin/stateRouter');
const uploads = require('../../modules/uploads/uploads.service');
const progress = require('../../modules/uploads/progress');
const collectionsRepo = require('../../repositories/collections.repository');
const imagesRepo = require('../../repositories/images.repository');
const logger = require('../../modules/logging/logger');
const { mainMenuReply } = require('./start');

const helpers = {
  targetName: async (id) => {
    if (!id) return '📚 General library';
    const c = await collectionsRepo.getById(id).catch(() => null);
    return c ? `📁 ${c.name}` : '📚 General library';
  },
  libraryTotal: () => imagesRepo.count().catch(() => null),
};

async function handleUpload(ctx) {
  let result;
  try {
    result = await uploads.ingest(ctx.from.id, ctx.message);
  } catch (err) {
    logger.error('uploads', 'Upload failed', { message: err.message });
    result = { status: 'error' };
  }
  return progress.record(ctx, result, helpers);
}

function registerMessages(bot) {
  bot.on('message', async (ctx) => {
    if (await stateRouter.route(ctx)) return undefined;
    const m = ctx.message;
    if (m.photo || m.video || m.animation || m.document) return handleUpload(ctx);
    if (m.text) return mainMenuReply(ctx);
    return undefined;
  });
}

module.exports = { registerMessages };
