'use strict';
const { db, unwrap } = require('../services/database.service');
const T = 'collection_images';

async function addImage(collectionId, imageId) {
  return unwrap(await db().rpc('add_image_to_collection', { p_collection: collectionId, p_image: imageId }), 'cci.addImage');
}

async function removeImage(collectionId, imageId) {
  return unwrap(await db().from(T).delete().eq('collection_id', collectionId).eq('image_id', imageId), 'cci.removeImage');
}

async function listImages(collectionId, offset, limit) {
  return unwrap(
    await db().from(T).select('position, images(number, media_type, status)').eq('collection_id', collectionId)
      .order('position').range(offset, offset + limit - 1),
    'cci.listImages'
  );
}

async function countImages(collectionId) {
  const { count, error } = await db().from(T).select('image_id', { count: 'exact', head: true }).eq('collection_id', collectionId);
  if (error) throw new Error(`cci.countImages: ${error.message}`);
  return count || 0;
}

async function clear(collectionId) {
  return unwrap(await db().from(T).delete().eq('collection_id', collectionId), 'cci.clear');
}

/** mode: 'range' | 'unassigned' | 'collection'. Returns number of images newly added. */
async function assign({ collectionId, mode, from = null, to = null, sourceId = null }) {
  const n = unwrap(
    await db().rpc('assign_images', { p_collection: collectionId, p_mode: mode, p_from: from, p_to: to, p_source: sourceId }),
    'cci.assign'
  );
  return Number(n) || 0;
}

/** Uses the paid-aware function; falls back to the old one only if migration 004 is not installed yet. */
async function freeFirst(freeFn, oldFn, args, context) {
  let res = await db().rpc(freeFn, args);
  if (res.error && res.error.code === 'PGRST202') res = await db().rpc(oldFn, args);
  return unwrap(res, context);
}

async function nextImage(collectionId, afterPosition) {
  const rows = await freeFirst('next_free_collection_image', 'next_collection_image', { p_collection: collectionId, p_after: afterPosition }, 'cci.nextImage');
  return rows && rows[0] ? rows[0] : null;
}

async function randomChannelImage(channelId) {
  const rows = await freeFirst('random_free_channel_image', 'random_channel_image', { p_channel: channelId }, 'cci.randomChannelImage');
  return rows && rows[0] ? rows[0] : null;
}

async function countChannelImages(channelId) {
  return Number(unwrap(await db().rpc('count_channel_images', { p_channel: channelId }), 'cci.countChannelImages')) || 0;
}

/** How many images up to and including `position` (progress indicator). */
async function rankInCollection(collectionId, position) {
  const { count, error } = await db().from(T).select('image_id', { count: 'exact', head: true })
    .eq('collection_id', collectionId).lte('position', position);
  if (error) throw new Error(`cci.rank: ${error.message}`);
  return count || 0;
}

module.exports = { addImage, removeImage, listImages, countImages, clear, assign, nextImage, randomChannelImage, countChannelImages, rankInCollection };
