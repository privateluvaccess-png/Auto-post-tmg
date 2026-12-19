'use strict';
const os = require('os');
const { healthCheck } = require('../../services/database.service');
const schedules = require('../../repositories/schedules.repository');
const history = require('../../repositories/history.repository');
const logsRepo = require('../../repositories/systemLogs.repository');
const { ageSeconds } = require('../../utilities/heartbeat');

async function getStatus() {
  const dayAgo = new Date(Date.now() - 86400000).toISOString();
  const [dbOk, counts, pendingDeletes, errors24, warns24] = await Promise.all([
    healthCheck(), schedules.countByStatus().catch(() => ({})), history.countPendingDeletions().catch(() => null),
    logsRepo.countSince('error', dayAgo).catch(() => null), logsRepo.countSince('warn', dayAgo).catch(() => null),
  ]);
  return {
    dbOk, counts, pendingDeletes, errors24, warns24,
    tickAge: ageSeconds('scheduler'), uptime: process.uptime(),
    memoryMb: Math.round(process.memoryUsage().rss / 1048576), node: process.version, host: os.hostname(),
  };
}

module.exports = { getStatus };
