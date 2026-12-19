'use strict';

const toImage = (r) => ({ id: r.image_id, file_id: r.file_id, media_type: r.media_type, number: r.number });

/**
 * Decides which image comes next for a channel. Pure logic; DB access via deps.cci.
 * Returns one of:
 *  { image, collectionId, position, cycleIncrement }
 *  { empty: true }      nothing postable
 *  { finished: true }   collection exhausted and loop is off
 */
async function pickNext({ settings, schedule, collections }, deps) {
  const cci = deps.cci;
  if (!collections.length) return { empty: true };

  if (settings.post_order === 'random') {
    const r = await cci.randomChannelImage(schedule.channel_id);
    if (!r) return { empty: true };
    return { image: toImage(r), collectionId: r.collection_id, position: r.pos, cycleIncrement: false };
  }

  let idx = collections.findIndex((c) => c.id === schedule.current_collection_id);
  let last = schedule.last_position || 0;
  if (idx < 0) { idx = 0; last = 0; }
  let wrapped = false;

  for (let step = 0; step <= collections.length; step += 1) {
    const col = collections[idx];
    const row = await cci.nextImage(col.id, last);
    if (row) return { image: toImage(row), collectionId: col.id, position: row.pos, cycleIncrement: wrapped };
    idx += 1;
    last = 0;
    if (idx >= collections.length) {
      if (!settings.loop_enabled) return { finished: true };
      idx = 0;
      wrapped = true;
    }
  }
  return { empty: true };
}

module.exports = { pickNext };
