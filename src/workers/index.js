'use strict';
/**
 * Composition root for background work: wires real dependencies into the scheduler,
 * then starts the timers (posting tick, bot-deletion sweep, maintenance, watchdog).
 */
const os = require('os');
const { getConfig } = require('../config/environment');
const { LOCK_SECONDS } = require('../config/constants');
const { startYoutubeWorker } = require('../modules/youtube/worker');
const { startWebsiteWorker } = require('../modules/website/worker');
const logger = require('../modules/logging/logger');
const { startPaidWorker } = require('../modules/paid/worker');
const alerts = require('../modules/monitoring/alerts');
const watchdog = require('../modules/monitoring/watchdog');
const deletion = require('../modules/publishing/deletion.service');
const publisher = require('../modules/publishing/publisher');
const { createRunner } = require('../modules/scheduler/runner');
const { createTicker } = require('../modules/scheduler/ticker');
const { recover } = require('../modules/scheduler/recovery');
const { beat } = require('../utilities/heartbeat');
const channels = require('../repositories/channels.repository');
const schedules = require('../repositories/schedules.repository');
const history = require('../repositories/history.repository');
const images = require('../repositories/images.repository');
const cci = require('../repositories/collectionImages.repository');
const logsRepo = require('../repositories/systemLogs.repository');

const safe = (name, fn) => async () => {
  try { await fn(); } catch (err) { logger.error('workers', `${name} failed`, { message: err.message }); }
};

async function startWorkers() {
  const cfg = getConfig();
  const workerId = `${os.hostname()}-${process.pid}`;
  await recover();

  const runner = createRunner({ channels, schedules, history, images, cci, publisher, alert: alerts.notify, logger });
  const tick = createTicker({ schedules, runner, logger, beat, workerId, lockSeconds: LOCK_SECONDS });

  const maintenance = safe('maintenance', async () => {
    await logsRepo.deleteOlderThan(new Date(Date.now() - 30 * 86400000).toISOString());
  });

  const timers = [
    setInterval(tick, cfg.schedulerTickSeconds * 1000),
    setInterval(safe('deletion sweep', () => deletion.sweep()), 30 * 1000),
    setInterval(safe('watchdog', () => watchdog.check()), 60 * 1000),
    setInterval(maintenance, 6 * 3600 * 1000),
  ];
  const stopYoutube = startYoutubeWorker();
  const stopWebsite = startWebsiteWorker();
  const stopPaid = startPaidWorker();
  tick();
  logger.info('workers', `Scheduler started (worker ${workerId}, tick ${cfg.schedulerTickSeconds}s)`);
  return () => { timers.forEach(clearInterval); stopYoutube(); stopWebsite(); stopPaid(); };
}

module.exports = { startWorkers };
