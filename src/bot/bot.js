'use strict';
const { getBot } = require('../services/telegram.service');
const { authMiddleware } = require('./middleware/auth');
const { registerStartCommands } = require('./commands/start');
const { registerAdminCommands } = require('./commands/admins');
const { registerCallbacks } = require('./callbacks');
const { registerMessages } = require('./commands/messages');
const { registerDetector } = require('../modules/youtube/detector');
const logger = require('../modules/logging/logger');

/** Builds the bot. Order matters: auth, commands, buttons, then generic messages. */
function createBot() {
  const bot = getBot();
  registerDetector(bot); // channel posts, before admin auth
  bot.use(authMiddleware());
  registerStartCommands(bot);
  registerAdminCommands(bot);
  registerCallbacks(bot);
  registerMessages(bot);
  bot.catch((err) => logger.error('bot', 'Unhandled bot error', { message: err.message }));
  return bot;
}

module.exports = { createBot };
