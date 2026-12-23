'use strict';
/** Category choice and label cleanup (pure functions; database access is passed in). */

const tokens = (s) => new Set(String(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));

function similarity(a, b) {
  const x = tokens(a);
  const y = tokens(b);
  if (!x.size || !y.size) return 0;
  let inter = 0;
  for (const t of x) if (y.has(t)) inter += 1;
  return inter / Math.max(x.size, y.size);
}

/**
 * Returns the final category name.
 * - auto off: default category
 * - restricted: must be one of `allowed`; close matches are mapped, otherwise default
 * - unrestricted: AI suggestion (cleaned) is accepted
 */
function resolveCategory({ aiCategory, allowed, autoCategorize, restrict, defaultCategory }) {
  const fallback = defaultCategory || (allowed[0] || 'News');
  if (!autoCategorize) return fallback;
  const cand = String(aiCategory || '').trim().slice(0, 40);
  if (!cand) return fallback;
  const exact = allowed.find((a) => a.toLowerCase() === cand.toLowerCase());
  if (exact) return exact;
  if (!restrict) return cand;
  let best = null;
  let bestScore = 0;
  for (const a of allowed) {
    const s = similarity(a, cand);
    if (s > bestScore) { best = a; bestScore = s; }
  }
  return bestScore >= 0.5 ? best : fallback;
}

/** Blogger labels: unique, no commas, short, at most 8, total under 200 characters. */
function normalizeLabels(list, max = 8) {
  const seen = new Set();
  const out = [];
  let total = 0;
  for (const raw of list || []) {
    const l = String(raw || '').replace(/[,<>"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!l || seen.has(l.toLowerCase())) continue;
    if (total + l.length + 1 > 200 || out.length >= max) break;
    seen.add(l.toLowerCase());
    out.push(l);
    total += l.length + 1;
  }
  return out;
}

module.exports = { resolveCategory, normalizeLabels, similarity };
