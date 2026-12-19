'use strict';
const { Bot } = require('grammy');
const { getConfig } = require('../config/environment');
const { withRetry } = require('../utilities/retry');

let bot;
let botInfo;

/** Single shared Bot instance (used by bot handlers AND the publisher). */
function getBot() {
  if (!bot) bot = new Bot(getConfig().botToken);
  return bot;
}

/** Calls the Telegram API with automatic retry / rate-limit handling. */
function api(fn, opts) {
  return withRetry(() => fn(getBot().api), opts);
}

async function getBotInfo() {
  if (!botInfo) botInfo = await api((a) => a.getMe());
  return botInfo;
}

/** Sends a plain message to the owner (failure alerts). Never throws. */
async function notifyOwner(text) {
  try {
    await api((a) => a.sendMessage(getConfig().ownerId, String(text).slice(0, 4000)), { retries: 2 });
  } catch (err) {
    console.error('notifyOwner failed:', err.message);
  }
}

module.exports = { getBot, api, getBotInfo, notifyOwner };
