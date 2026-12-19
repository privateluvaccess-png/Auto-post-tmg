'use strict';
const { getConfig } = require('./config/environment');
const logger = require('./modules/logging/logger');
const { healthCheck } = require('./services/database.service');
const admins = require('./repositories/admins.repository');
const { createBot } = require('./bot/bot');
const { notifyOwner } = require('./services/telegram.service');
const { startHealthServer } = require('./modules/monitoring/health.server');
const { startWorkers } = require('./workers');
const { sleep } = require('./utilities/retry');

const COMMANDS = [
  { command: 'menu', description: 'Open the admin menu' },
  { command: 'cancel', description: 'Cancel the current input' },
  { command: 'help', description: 'How to use the bot' },
  { command: 'admins', description: 'List administrators' },
];

/** Long polling that survives a 409 conflict (old instance still shutting down during a deploy). */
async function poll(bot) {
  for (;;) {
    try {
      await bot.start({
        drop_pending_updates: false,
        onStart: (me) => {
          logger.info('app', `Started as @${me.username}`);
          notifyOwner(`✅ Bot started (@${me.username})`);
        },
      });
      return;
    } catch (err) {
      if (err.error_code === 409) {
        logger.warn('app', 'Another instance is polling (409). Retrying in 10s');
        await sleep(10000);
      } else {
        throw err;
      }
    }
  }
}

async function main() {
  const cfg = getConfig();
  logger.configure({ level: cfg.logLevel });

  if (!(await healthCheck())) {
    throw new Error('Database unreachable or schema not installed. Run database/schema.sql in the Supabase SQL Editor.');
  }
  await admins.seed(cfg.adminIds);
  if (cfg.port) startHealthServer(cfg.port);

  const bot = createBot();
  await bot.api.setMyCommands(COMMANDS).catch(() => {});
  const stopWorkers = await startWorkers();

  const shutdown = async (sig) => {
    logger.info('app', `${sig} received, shutting down`);
    stopWorkers();
    try { await bot.stop(); } catch (e) { /* ignore */ }
    process.exit(0);
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (e) => logger.error('app', 'unhandledRejection', { message: String(e) }));

  await poll(bot);
}

main().catch((err) => {
  console.error('Fatal startup error:', err.message);
  process.exit(1);
});
