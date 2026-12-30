'use strict';
const { db, unwrap } = require('../services/database.service');

const now = () => new Date().toISOString();
const run = async (q, ctx) => unwrap(await q, `paid.${ctx}`);
const rpc = (name, args) => run(db().rpc(name, args), name);

// ---- settings and channels ----
async function getSettings(collectionId) {
  const row = await run(db().from('pm_settings').select('*').eq('collection_id', collectionId).maybeSingle(), 'getSettings');
  if (row) return row;
  await run(db().from('pm_settings').upsert({ collection_id: collectionId }, { onConflict: 'collection_id', ignoreDuplicates: true }), 'createSettings');
  return run(db().from('pm_settings').select('*').eq('collection_id', collectionId).single(), 'getSettings');
}
const update = (collectionId, patch) => run(db().from('pm_settings').update(patch).eq('collection_id', collectionId), 'update');
async function channelIds(collectionId) {
  const rows = await run(db().from('pm_channels').select('channel_id').eq('collection_id', collectionId), 'channelIds');
  return rows.map((r) => r.channel_id);
}
const addChannel = (collectionId, channelId) =>
  run(db().from('pm_channels').upsert({ collection_id: collectionId, channel_id: channelId }, { onConflict: 'collection_id,channel_id', ignoreDuplicates: true }), 'addChannel');
const removeChannel = (collectionId, channelId) =>
  run(db().from('pm_channels').delete().eq('collection_id', collectionId).eq('channel_id', channelId), 'removeChannel');
const stats = (collectionId) => rpc('pm_stats', { p_collection: collectionId });

// ---- publishing ----
const reserveDue = () => rpc('pm_reserve_due');
const claimDeliveries = (limit) => rpc('pm_claim_deliveries', { p_limit: limit });
const updateDelivery = (id, patch) => run(db().from('pm_deliveries').update(patch).eq('id', id), 'updateDelivery');
/** Sends interrupted by a restart may or may not have reached Telegram: never resend them blindly. */
const markStaleSending = () => run(
  db().from('pm_deliveries').update({ status: 'unknown', error: 'interrupted while sending' })
    .eq('status', 'sending').lt('next_attempt_at', new Date(Date.now() - 5 * 60000).toISOString()).select('id'), 'markStale');
const dueDeletions = () => run(
  db().from('pm_deliveries').select('id, chat_id, message_id, sent_at')
    .eq('status', 'sent').is('deleted_at', null).is('error', null).lte('delete_at', now()).limit(30), 'dueDeletions');
const retryFailed = (collectionId) => run(
  db().from('pm_posts').select('id').eq('collection_id', collectionId).order('id', { ascending: false }).limit(200), 'recentPosts')
  .then((posts) => (posts.length
    ? run(db().from('pm_deliveries').update({ status: 'pending', attempts: 0, error: null, next_attempt_at: now() })
      .in('post_id', posts.map((p) => p.id)).in('status', ['failed', 'unknown']).select('id'), 'retry')
    : []));

module.exports = {
  getSettings, update, channelIds, addChannel, removeChannel, stats,
  reserveDue, claimDeliveries, updateDelivery, markStaleSending, dueDeletions, retryFailed,
};
