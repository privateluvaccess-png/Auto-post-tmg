'use strict';
const { db, unwrap } = require('../services/database.service');
const T = 'upload_sessions';

async function getTarget(adminId) {
  const row = unwrap(await db().from(T).select('target_collection_id').eq('admin_id', adminId).maybeSingle(), 'uploadSessions.getTarget');
  return row ? row.target_collection_id : null;
}
async function setTarget(adminId, collectionId) {
  return unwrap(
    await db().from(T).upsert({ admin_id: adminId, target_collection_id: collectionId, updated_at: new Date().toISOString() }, { onConflict: 'admin_id' }),
    'uploadSessions.setTarget'
  );
}

module.exports = { getTarget, setTarget };
