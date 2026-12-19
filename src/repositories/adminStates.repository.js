'use strict';
const { db, unwrap } = require('../services/database.service');
const T = 'admin_states';

async function get(adminId) {
  return unwrap(await db().from(T).select('action, payload').eq('admin_id', adminId).maybeSingle(), 'adminStates.get');
}
async function set(adminId, action, payload = {}) {
  return unwrap(await db().from(T).upsert({ admin_id: adminId, action, payload, updated_at: new Date().toISOString() }, { onConflict: 'admin_id' }), 'adminStates.set');
}
async function clear(adminId) {
  return unwrap(await db().from(T).delete().eq('admin_id', adminId), 'adminStates.clear');
}

module.exports = { get, set, clear };
