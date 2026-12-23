'use strict';
/**
 * Routes inline-button presses. Callback data format: "domain:action:arg1:arg2".
 * To add a feature screen: create a handler file and add ONE line to HANDLERS.
 */
const logger = require('../../modules/logging/logger');
const states = require('../../repositories/adminStates.repository');

const HANDLERS = {
  menu: require('./menu'),
  up: require('./upload'),
  lib: require('./library'),
  col: require('./collections'),
  ch: require('./channels'),
  as: require('./assign'),
  iv: require('./interval'),
  cl: require('./caption'),
  po: require('./posting'),
  st: require('./stats'),
  sy: require('./system'),
  lg: require('./logs'),
  yt: require('./youtube'),
};

function registerCallbacks(bot) {
  bot.on('callback_query:data', async (ctx) => {
    const [domain, action, ...args] = ctx.callbackQuery.data.split(':');
    ctx.answerCallbackQuery().catch(() => {});
    const handler = HANDLERS[domain];
    if (!handler) return;
    try {
      await states.clear(ctx.from.id).catch(() => {}); // pressing any button cancels a pending text prompt
      await handler(ctx, action, args);
    } catch (err) {
      logger.error('bot', `Callback ${ctx.callbackQuery.data} failed`, { message: err.message });
      await ctx.reply('⚠️ Something went wrong. Please try again. (Details are in Error Logs.)').catch(() => {});
    }
  });
}

module.exports = { registerCallbacks };
