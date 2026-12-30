'use strict';
/** Paid-media timer, started from workers/index.js next to the existing scheduler. */
const repo = require('../../repositories/paid.repository');
const { api } = require('../../services/telegram.service');
const alerts = require('../monitoring/alerts');
const logger = require('../logging/logger');
const { createPublisher } = require('./publisher');

const TICK_MS = 15000;

function startPaidWorker() {
  const publisher = createPublisher({ repo, api, alert: alerts.notify, logger });
  let busy = false;
  let ticks = 0;

  async function tick() {
    if (busy) return;
    busy = true;
    ticks += 1;
    try {
      await repo.reserveDue();
      await publisher.publishPending();
      if (ticks % 4 === 1) {
        await publisher.sweepDeletions();
        const stale = await repo.markStaleSending();
        if (stale.length) alerts.notify('pm-stale', `⚠️ ${stale.length} paid post(s) were interrupted while sending. Check the channel, then use Retry.`);
      }
    } catch (err) {
      logger.error('paid', 'Paid worker tick failed', { message: err.message });
    } finally {
      busy = false;
    }
  }

  const timer = setInterval(tick, TICK_MS);
  tick();
  return () => clearInterval(timer);
}

module.exports = { startPaidWorker };
