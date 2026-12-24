'use strict';
/** Daily publishing plan and the shared caption/hashtags. Times use the TIMEZONE variable. */
const { toMetadata } = require('./uploader');

function local(date = new Date(), timeZone = process.env.TIMEZONE || 'UTC') {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** "9:00, 18:30" -> ["09:00","18:30"], or null if anything is invalid. */
function parseTimes(text) {
  const parts = String(text).split(/[,\s]+/).filter(Boolean);
  const ok = parts.every((t) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(t));
  return parts.length && ok ? [...new Set(parts.map((t) => t.padStart(5, '0')))].sort() : null;
}

/** How many videos should have gone out today by now (per_day is shared across the times). */
function target(s, now) {
  const times = parseTimes(s.publish_times) || [];
  if (!times.length) return 0;
  return Math.ceil((s.per_day * times.filter((t) => t <= now.time).length) / times.length);
}
const doneToday = (s, now) => (s.day === now.day ? s.day_count : 0);

/** How long after a publish time its upload may still go out. Missed slots are skipped, never bunched up. */
const WINDOW_MIN = 120;
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Today's count after the next upload's starting point, or null if nothing may upload now. */
function slot(s, now) {
  const times = parseTimes(s.publish_times) || [];
  const i = times.filter((t) => t <= now.time).length - 1;
  if (i < 0 || minutes(now.time) - minutes(times[i]) >= WINDOW_MIN) return null;
  const before = i ? target(s, { ...now, time: times[i - 1] }) : 0;
  const done = Math.max(doneToday(s, now), before);
  return done < target(s, now) ? done : null;
}

/** per_day = 0 means no schedule: upload immediately, as before. */
const isDue = (s, now = local()) => !s.per_day || slot(s, now) !== null;

/** Adds the shared caption and hashtags. A video's own caption stays first. */
function compose(job, s) {
  const text = [job.description, s.custom_caption, s.hashtags].filter(Boolean).join('\n\n');
  const meta = toMetadata(text);
  return { title: job.description || !s.custom_caption ? job.title : toMetadata(s.custom_caption).title, description: meta.description };
}

module.exports = { local, parseTimes, target, doneToday, slot, isDue, compose };
