'use strict';
/**
 * Turns a Telegram message into a storable media record.
 * To support a new format later, add one entry to EXTRACTORS (nothing else changes).
 */
const EXTRACTORS = [
  ['photo', (m) => {
    const p = m.photo[m.photo.length - 1]; // largest size
    return { file_id: p.file_id, file_unique_id: p.file_unique_id, media_type: 'photo', width: p.width, height: p.height, file_size: p.file_size };
  }],
  ['video', (m) => ({ file_id: m.video.file_id, file_unique_id: m.video.file_unique_id, media_type: 'video', width: m.video.width, height: m.video.height, file_size: m.video.file_size })],
  ['animation', (m) => ({ file_id: m.animation.file_id, file_unique_id: m.animation.file_unique_id, media_type: 'animation', width: m.animation.width, height: m.animation.height, file_size: m.animation.file_size })],
  ['document', (m) => {
    if (!/^image\//i.test(m.document.mime_type || '')) return null; // only images sent "as file"
    return { file_id: m.document.file_id, file_unique_id: m.document.file_unique_id, media_type: 'document', file_size: m.document.file_size };
  }],
];

function extract(message) {
  for (const [key, fn] of EXTRACTORS) {
    if (message[key]) {
      const rec = fn(message);
      if (rec) return { ...rec, media_group_id: message.media_group_id || null };
    }
  }
  return null;
}

module.exports = { extract };
