'use strict';
const schedules = require('../../repositories/schedules.repository');
const history = require('../../repositories/history.repository');
const logger = require('../logging/logger');

/** Runs once at startup: clears expired locks, fixes dangling slots. Progress itself is already in the database. */
async function recover() {
  await schedules.releaseExpiredLocks();
  await schedules.fixMissingNextRun();
  await history.failStalePending(new Date(Date.now() - 5 * 60 * 1000).toISOString());
  const counts = await schedules.countByStatus();
  logger.info('scheduler', 'Recovery complete', counts);
  return counts;
}

module.exports = { recover };
