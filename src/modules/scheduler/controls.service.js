'use strict';
/** Admin actions on a channel's schedule: start, pause, resume, skip, restart. */
const channels = require('../../repositories/channels.repository');
const schedules = require('../../repositories/schedules.repository');
const history = require('../../repositories/history.repository');
const cci = require('../../repositories/collectionImages.repository');
const { pickNext } = require('./selector');
const { isoNow } = require('../../utilities/time');

const ok = (message) => ({ ok: true, message });
const fail = (message) => ({ ok: false, message });

async function start(channel) {
  const s = await schedules.get(channel.id);
  if (s && s.status === 'running') return fail('Already running. Use Restart Collection to start over.');
  if (s && (s.status === 'paused' || s.status === 'error')) return resume(channel);
  const cols = await channels.listCollections(channel.id);
  if (!cols.length) return fail('No collection assigned. Open the channel > Collections first.');
  if (!(await cci.countChannelImages(channel.id))) return fail('The assigned collections contain no active images.');
  await schedules.update(channel.id, {
    status: 'running', next_run_at: isoNow(), current_collection_id: cols[0].id, last_position: 0,
    cycle_count: 0, consecutive_failures: 0, locked_by: null, locked_until: null,
  });
  return ok('Posting started. The first image goes out within seconds.');
}

async function pause(channel) {
  const s = await schedules.get(channel.id);
  if (!s || s.status !== 'running') return fail('Not running.');
  await schedules.update(channel.id, { status: 'paused' });
  return ok('Paused. Progress is saved.');
}

async function resume(channel) {
  const s = await schedules.get(channel.id);
  if (s && s.status === 'running') return fail('Already running.');
  if (!(await cci.countChannelImages(channel.id))) return fail('No active images in the assigned collections.');
  const dueNow = !s || !s.next_run_at || new Date(s.next_run_at).getTime() <= Date.now();
  const patch = { status: 'running', consecutive_failures: 0 };
  if (dueNow) patch.next_run_at = isoNow();
  await schedules.update(channel.id, patch);
  return ok('Resumed from the saved position.');
}

/** Advances the position by one image without posting it. */
async function skip(channel) {
  const s = await schedules.get(channel.id);
  const settings = await channels.getSettings(channel.id);
  const collections = await channels.listCollections(channel.id);
  const pick = await pickNext({ settings, schedule: s, collections }, { cci });
  if (pick.empty) return fail('No postable images.');
  if (pick.finished) return fail('End of collection reached (loop is off).');
  await history.insertSkipped({ channel_id: channel.id, image_id: pick.image.id, collection_id: pick.collectionId, slot_key: `skip:${Date.now()}` });
  await schedules.update(channel.id, {
    current_collection_id: pick.collectionId, last_position: pick.position,
    cycle_count: (s.cycle_count || 0) + (pick.cycleIncrement ? 1 : 0),
  });
  return ok(`Skipped image #${pick.image.number}.`);
}

async function restart(channel) {
  const cols = await channels.listCollections(channel.id);
  if (!cols.length) return fail('No collection assigned.');
  await schedules.update(channel.id, { current_collection_id: cols[0].id, last_position: 0, cycle_count: 0, consecutive_failures: 0 });
  return ok('Restarted. The next post will be the first image.');
}

const ACTIONS = { start, pause, resume, skip, restart };

/** Applies an action to many channels. Returns one line per channel. */
async function applyToAll(action) {
  const list = await channels.list();
  const lines = [];
  for (const c of list) {
    const r = await ACTIONS[action](c);
    lines.push(`${r.ok ? '✅' : '▫️'} ${c.title || c.username || c.number}: ${r.message}`);
  }
  return lines;
}

module.exports = { start, pause, resume, skip, restart, ACTIONS, applyToAll };
