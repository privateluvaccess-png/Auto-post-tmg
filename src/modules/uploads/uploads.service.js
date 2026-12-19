'use strict';
const images = require('../../repositories/images.repository');
const cci = require('../../repositories/collectionImages.repository');
const sessions = require('../../repositories/uploadSessions.repository');
const { extract } = require('./extractors');

/**
 * Stores one uploaded media item. Returns { status: 'added'|'duplicate'|'unsupported', number?, targetId? }.
 * Duplicates are detected by Telegram's file_unique_id. If an upload target collection is set,
 * the image (new or existing) is also added to that collection.
 */
async function ingest(adminId, message) {
  const rec = extract(message);
  if (!rec) return { status: 'unsupported' };

  const targetId = await sessions.getTarget(adminId);
  let image = await images.findByUniqueId(rec.file_unique_id);
  let status = 'duplicate';
  if (!image) {
    image = await images.insert({ ...rec, uploaded_by: adminId });
    if (image) status = 'added';
    else image = await images.findByUniqueId(rec.file_unique_id); // lost a race: treat as duplicate
  }
  if (targetId) {
    try {
      await cci.addImage(targetId, image.id);
    } catch (err) {
      await sessions.setTarget(adminId, null); // target collection no longer exists
      return { status, number: image.number, targetId: null, targetLost: true };
    }
  }
  return { status, number: image.number, targetId };
}

module.exports = { ingest };
