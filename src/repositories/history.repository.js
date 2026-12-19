'use strict';
const { db, unwrap } = require('../services/database.service');
const T = 'posting_history';

/** Claims a posting slot. Returns null if the slot already exists (duplicate-post protection). */
async function insertPending(row) {
  const { data, error } = await db().from(T).insert({ ...row, status: 'pending' }).select('id').single();
  if (error) {
    if (error.code === '23505') return null;
    throw new Error(`history.insertPending: ${error.message}`);
  }
  return data;
}
async function insertSkipped(row) {
  return unwrap(await db().from(T).insert({ ...row, status: 'skipped' }), 'history.insertSkipped');
}
async function markSent(id, messageId, deleteAt) {
  return unwrap(await db().from(T).update({ status: 'sent', telegram_message_id: messageId, delete_at: deleteAt, posted_at: new Date().toISOString() }).eq('id', id), 'history.markSent');
}
async function markFailed(id, error) {
  return unwrap(await db().from(T).update({ status: 'failed', error: String(error).slice(0, 500) }).eq('id', id), 'history.markFailed');
}
async function failStalePending(olderThanIso) {
  return unwrap(
    await db().from(T).update({ status: 'skipped', error: 'interrupted by restart' }).eq('status', 'pending').lt('posted_at', olderThanIso),
    'history.failStalePending'
  );
}

async function countFor({ channelId, status, since } = {}) {
  let q = db().from(T).select('id', { count: 'exact', head: true });
  if (channelId) q = q.eq('channel_id', channelId);
  if (status) q = q.eq('status', status);
  if (since) q = q.gte('posted_at', since);
  const { count, error } = await q;
  if (error) throw new Error(`history.countFor: ${error.message}`);
  return count || 0;
}

async function lastSent(channelId) {
  return unwrap(
    await db().from(T).select('posted_at').eq('channel_id', channelId).eq('status', 'sent').order('posted_at', { ascending: false }).limit(1).maybeSingle(),
    'history.lastSent'
  );
}

async function dueForDeletion(limit = 50) {
  return unwrap(
    await db().from(T).select('id, telegram_message_id, channels(telegram_chat_id)').eq('status', 'sent').is('deleted_at', null)
      .not('delete_at', 'is', null).lte('delete_at', new Date().toISOString()).limit(limit),
    'history.dueForDeletion'
  );
}
async function markDeleted(id) {
  return unwrap(await db().from(T).update({ deleted_at: new Date().toISOString() }).eq('id', id), 'history.markDeleted');
}
async function countPendingDeletions() {
  const { count, error } = await db().from(T).select('id', { count: 'exact', head: true }).is('deleted_at', null).not('delete_at', 'is', null);
  if (error) throw new Error(`history.countPendingDeletions: ${error.message}`);
  return count || 0;
}

module.exports = { insertPending, insertSkipped, markSent, markFailed, failStalePending, countFor, lastSent, dueForDeletion, markDeleted, countPendingDeletions };
