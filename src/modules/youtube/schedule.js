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

/** per_day = 0 means no schedule: upload immediately, as before. */
const isDue = (s, now = local()) => !s.per_day || doneToday(s, now) < target(s, now);

/** Adds the shared caption and hashtags. A video's own caption stays first. */
function compose(job, s) {
  const text = [job.description, s.custom_caption, s.hashtags].filter(Boolean).join('\n\n');
  const meta = toMetadata(text);
  return { title: job.description || !s.custom_caption ? job.title : toMetadata(s.custom_caption).title, description: meta.description };
}

module.exports = { local, parseTimes, target, doneToday, isDue, compose };
