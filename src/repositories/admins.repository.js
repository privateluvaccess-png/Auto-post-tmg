'use strict';
const { db, unwrap } = require('../services/database.service');

async function seed(ids) {
  const rows = ids.map((id, i) => ({ telegram_user_id: id, role: i === 0 ? 'owner' : 'admin', is_active: true }));
  return unwrap(await db().from('admins').upsert(rows, { onConflict: 'telegram_user_id' }), 'admins.seed');
}

async function isActiveAdmin(userId) {
  const data = unwrap(
    await db().from('admins').select('telegram_user_id').eq('telegram_user_id', userId).eq('is_active', true).maybeSingle(),
    'admins.isActiveAdmin'
  );
  return !!data;
}

async function list() {
  return unwrap(await db().from('admins').select('*').order('created_at'), 'admins.list');
}

async function add(userId) {
  return unwrap(await db().from('admins').upsert({ telegram_user_id: userId, role: 'admin', is_active: true }, { onConflict: 'telegram_user_id' }), 'admins.add');
}

async function deactivate(userId) {
  return unwrap(await db().from('admins').update({ is_active: false }).eq('telegram_user_id', userId).neq('role', 'owner'), 'admins.deactivate');
}

module.exports = { seed, isActiveAdmin, list, add, deactivate };
