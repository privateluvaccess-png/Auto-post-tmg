'use strict';
/**
 * Pure checks that the AI did not change the facts (no libraries, easy to test).
 * Compares plain text of the original and the rewritten article.
 */
const normalize = (s) => String(s || '').toLowerCase().replace(/[“”„«»]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();

function numbers(text) {
  const found = String(text).match(/\d[\d,]*(?:\.\d+)?/g) || [];
  return new Set(found.map((n) => n.replace(/,/g, '').replace(/\.0+$/, '')));
}

function properNouns(text) {
  const out = new Set();
  for (const sentence of String(text).split(/(?<=[.!?])\s+|\n+/)) {
    for (const w of sentence.split(/\s+/).slice(1)) {
      const m = w.match(/^[A-Z][a-zA-Z'’-]{2,}/);
      if (m) out.add(m[0].replace(/['’]s$/, ''));
    }
  }
  return out;
}

function quotes(text) {
  const out = [];
  const re = /[“"]([^”"]{25,}?)[”"]/g;
  let m;
  while ((m = re.exec(String(text)))) out.push(m[1]);
  return out;
}

/** Returns { ok, issues[] }. */
function factCheck(original, rewritten, { minLenRatio = 0.5, maxLenRatio = 1.9 } = {}) {
  const issues = [];
  const o = String(original);
  const r = String(rewritten);

  const on = numbers(o);
  const rn = numbers(r);
  const missing = [...on].filter((n) => !rn.has(n));
  if (missing.length > Math.floor(on.size * 0.2)) issues.push(`numbers missing: ${missing.slice(0, 5).join(', ')}`);
  const invented = [...rn].filter((n) => n.replace('.', '').length >= 3 && !on.has(n));
  if (invented.length) issues.push(`numbers not in original: ${invented.slice(0, 5).join(', ')}`);

  const op = properNouns(o);
  if (op.size >= 4) {
    const rp = new Set([...properNouns(r)].map((x) => x.toLowerCase()));
    const rl = normalize(r);
    const kept = [...op].filter((n) => rp.has(n.toLowerCase()) || rl.includes(n.toLowerCase())).length;
    if (kept / op.size < 0.75) issues.push('names missing from the rewrite');
  }

  const ol = normalize(o);
  const badQuote = quotes(r).find((q) => !ol.includes(normalize(q)));
  if (badQuote) issues.push('quotation not found in original');

  const ratio = r.length / Math.max(o.length, 1);
  if (ratio < minLenRatio) issues.push('rewrite is much shorter than the original');
  if (ratio > maxLenRatio) issues.push('rewrite is much longer than the original');

  return { ok: issues.length === 0, issues };
}

module.exports = { factCheck, normalize, numbers };
