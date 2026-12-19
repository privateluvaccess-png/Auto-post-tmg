'use strict';

/** "5-20" -> {from:5,to:20}; "7" -> {from:7,to:7}. Returns null if invalid. */
function parseRange(text) {
  const m = /^\s*#?(\d+)\s*(?:[-–to]+\s*#?(\d+))?\s*$/i.exec(String(text || ''));
  if (!m) return null;
  const from = Number(m[1]);
  const to = m[2] ? Number(m[2]) : from;
  if (from < 1 || to < from) return null;
  return { from, to };
}

/** "#12" or "12" -> 12, else null */
function parseNumber(text) {
  const m = /^\s*#?(\d+)\s*$/.exec(String(text || ''));
  return m ? Number(m[1]) : null;
}

module.exports = { parseRange, parseNumber };
