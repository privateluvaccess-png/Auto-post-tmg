'use strict';
const { db, unwrap } = require('../services/database.service');

/** Creates channel + default settings + default schedule row. */
async function create({ telegram_chat_id, title, username }) {
  const ch = unwrap(await db().from('channels').insert({ telegram_chat_id, title, username }).select().single(), 'channels.create');
  unwrap(await db().from('channel_settings').upsert({ channel_id: ch.id }, { onConflict: 'channel_id' }), 'channels.createSettings');
  unwrap(await db().from('posting_schedules').upsert({ channel_id: ch.id }, { onConflict: 'channel_id' }), 'channels.createSchedule');
  return ch;
}

async function list() {
  return unwrap(await db().from('channels').select('*').order('number'), 'channels.list');
}
async function getById(id) {
  return unwrap(await db().from('channels').select('*').eq('id', id).maybeSingle(), 'channels.getById');
}
async function getByNumber(n) {
  return unwrap(await db().from('channels').select('*').eq('number', n).maybeSingle(), 'channels.getByNumber');
}
async function getByChatId(chatId) {
  return unwrap(await db().from('channels').select('*').eq('telegram_chat_id', chatId).maybeSingle(), 'channels.getByChatId');
}
async function update(id, patch) {
  return unwrap(await db().from('channels').update(patch).eq('id', id), 'channels.update');
}
async function remove(id) {
  return unwrap(await db().from('channels').delete().eq('id', id), 'channels.remove');
}

// ---- settings ----
async function getSettings(channelId) {
  return unwrap(await db().from('channel_settings').select('*').eq('channel_id', channelId).single(), 'channels.getSettings');
}
async function updateSettings(channelId, patch) {
  return unwrap(await db().from('channel_settings').update(patch).eq('channel_id', channelId), 'channels.updateSettings');
}

// ---- collections attached to a channel ----
async function listCollections(channelId) {
  const rows = unwrap(
    await db().from('channel_collections').select('sort_order, collections(id, number, name)').eq('channel_id', channelId).order('sort_order'),
    'channels.listCollections'
  );
  return rows.filter((r) => r.collections).map((r) => ({ ...r.collections, sort_order: r.sort_order }));
}
async function linkCollection(channelId, collectionId) {
  const current = await listCollections(channelId);
  const sort = current.length ? Math.max(...current.map((c) => c.sort_order)) + 1 : 0;
  return unwrap(
    await db().from('channel_collections').upsert({ channel_id: channelId, collection_id: collectionId, sort_order: sort }, { onConflict: 'channel_id,collection_id', ignoreDuplicates: true }),
    'channels.linkCollection'
  );
}
async function unlinkCollection(channelId, collectionId) {
  return unwrap(await db().from('channel_collections').delete().eq('channel_id', channelId).eq('collection_id', collectionId), 'channels.unlinkCollection');
}
async function channelsUsingCollection(collectionId) {
  const rows = unwrap(await db().from('channel_collections').select('channels(number, title, username)').eq('collection_id', collectionId), 'channels.using');
  return rows.map((r) => r.channels).filter(Boolean);
}

module.exports = {
  create, list, getById, getByNumber, getByChatId, update, remove,
  getSettings, updateSettings, listCollections, linkCollection, unlinkCollection, channelsUsingCollection,
};
