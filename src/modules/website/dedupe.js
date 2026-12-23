'use strict';
const queue = require('../../repositories/website.repository');
const { htmlToText, normalizeTitle, contentHash } = require('./extractor');

/** Normalizes a URL so tracking parameters, fragments and trailing slashes don't hide duplicates. */
function canonicalUrl(raw) {
  try {
    const u = new URL(raw);
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_)/i.test(k)) u.searchParams.delete(k);
    u.hostname = u.hostname.toLowerCase();
    return u.toString().replace(/\/+$/, '');
  } catch {
    return String(raw);
  }
}

/** Builds the identity fields stored with every article. */
function fingerprint(item) {
  return {
    canonical_url: canonicalUrl(item.url),
    content_hash: contentHash(htmlToText(item.html)),
    title_normalized: normalizeTitle(item.title),
  };
}

/** Returns { duplicate, reason }. */
async function check(sourceId, item) {
  const f = fingerprint(item);
  return queue.findDuplicate({ sourceId, url: f.canonical_url, wpId: item.wpId, hash: f.content_hash, titleNorm: f.title_normalized });
}

module.exports = { canonicalUrl, fingerprint, check };
