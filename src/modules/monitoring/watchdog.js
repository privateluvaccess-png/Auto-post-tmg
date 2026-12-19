'use strict';
const { healthCheck } = require('../../services/database.service');
const { ageSeconds } = require('../../utilities/heartbeat');
const alerts = require('./alerts');

let dbFailures = 0;

/** Runs every minute: alerts the owner if the database is down or the scheduler stopped ticking. */
async function check() {
  const ok = await healthCheck();
  dbFailures = ok ? 0 : dbFailures + 1;
  if (dbFailures >= 3) alerts.notify('db-down', '🚨 Database unreachable for 3+ minutes. Posting is paused until it recovers.');
  const age = ageSeconds('scheduler');
  if (age !== null && age > 120) alerts.notify('scheduler-stalled', `🚨 Scheduler has not completed a cycle for ${Math.round(age)}s.`);
}

module.exports = { check };
