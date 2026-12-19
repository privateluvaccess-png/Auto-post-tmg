'use strict';
const { db, unwrap } = require('../services/database.service');
const T = 'posting_schedules';

async function get(channelId) {
  return unwrap(await db().from(T).select('*').eq('channel_id', channelId).maybeSingle(), 'schedules.get');
}
async function listAll() {
  return unwrap(await db().from(T).select('*'), 'schedules.listAll');
}
async function update(channelId, patch) {
  return unwrap(await db().from(T).update(patch).eq('channel_id', channelId), 'schedules.update');
}
/** Atomically claims due, unlocked schedules for this worker (FOR UPDATE SKIP LOCKED). */
async function claimDue(workerId, limit, lockSeconds) {
  return unwrap(await db().rpc('claim_due_schedules', { p_worker: workerId, p_limit: limit, p_lock_seconds: lockSeconds }), 'schedules.claimDue');
}
async function releaseExpiredLocks() {
  return unwrap(await db().from(T).update({ locked_by: null, locked_until: null }).lt('locked_until', new Date().toISOString()), 'schedules.releaseExpiredLocks');
}
/** Running schedules with no next_run_at would never fire: make them due now. */
async function fixMissingNextRun() {
  return unwrap(await db().from(T).update({ next_run_at: new Date().toISOString() }).eq('status', 'running').is('next_run_at', null), 'schedules.fixMissingNextRun');
}
async function countByStatus() {
  const rows = await listAll();
  return rows.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] || 0) + 1 }), {});
}

module.exports = { get, listAll, update, claimDue, releaseExpiredLocks, fixMissingNextRun, countByStatus };
