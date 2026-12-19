'use strict';
const channels = require('../../repositories/channels.repository');
const schedules = require('../../repositories/schedules.repository');
const { MIN_INTERVAL_SECONDS } = require('../../config/constants');
const { formatDuration } = require('../../utilities/duration');

const PRESETS = [300, 600, 1200, 1800, 3600, 7200, 21600, 86400];

/** Sets the posting interval. If the next post is further away than the new interval, pulls it in. */
async function setInterval(channel, seconds) {
  if (!Number.isInteger(seconds) || seconds < MIN_INTERVAL_SECONDS) {
    return { ok: false, error: `Minimum interval is ${formatDuration(MIN_INTERVAL_SECONDS)}.` };
  }
  await channels.updateSettings(channel.id, { interval_seconds: seconds });
  const s = await schedules.get(channel.id);
  if (s && s.status === 'running' && s.next_run_at) {
    const limit = Date.now() + seconds * 1000;
    if (new Date(s.next_run_at).getTime() > limit) await schedules.update(channel.id, { next_run_at: new Date(limit).toISOString() });
  }
  return { ok: true };
}

module.exports = { PRESETS, setInterval };
