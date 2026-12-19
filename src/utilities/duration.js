'use strict';

/** Parses "15", "15m", "2h", "1h30m", "90s", "1d". A bare number means minutes. Returns seconds or null. */
function parseDuration(input) {
  if (input == null) return null;
  const s = String(input).trim().toLowerCase().replace(/\s+/g, '');
  if (!s) return null;
  if (/^\d+$/.test(s)) return Number(s) * 60;
  const m = /^(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m(?:in)?)?(?:(\d+)s)?$/.exec(s);
  if (!m || !m.slice(1).some(Boolean)) return null;
  const [, d, h, mi, sec] = m;
  return (+d || 0) * 86400 + (+h || 0) * 3600 + (+mi || 0) * 60 + (+sec || 0);
}

/** 5400 -> "1h 30m" */
function formatDuration(seconds) {
  let s = Math.max(0, Math.round(seconds));
  if (s === 0) return '0s';
  const parts = [];
  for (const [label, size] of [['d', 86400], ['h', 3600], ['m', 60], ['s', 1]]) {
    if (s >= size) { parts.push(`${Math.floor(s / size)}${label}`); s %= size; }
  }
  return parts.join(' ');
}

module.exports = { parseDuration, formatDuration };
