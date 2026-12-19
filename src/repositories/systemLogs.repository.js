'use strict';
const { db, unwrap } = require('../services/database.service');

async function insert(entry) {
  return unwrap(await db().from('system_logs').insert(entry), 'systemLogs.insert');
}

async function recent(limit = 20, level) {
  let q = db().from('system_logs').select('*').order('created_at', { ascending: false }).limit(limit);
  if (level) q = q.eq('level', level);
  return unwrap(await q, 'systemLogs.recent');
}

async function deleteOlderThan(iso) {
  return unwrap(await db().from('system_logs').delete().lt('created_at', iso), 'systemLogs.deleteOlderThan');
}

async function countSince(level, iso) {
  const { count, error } = await db().from('system_logs').select('id', { count: 'exact', head: true }).eq('level', level).gte('created_at', iso);
  if (error) throw new Error(`systemLogs.countSince: ${error.message}`);
  return count || 0;
}

module.exports = { insert, recent, deleteOlderThan, countSince };
