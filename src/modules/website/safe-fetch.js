'use strict';
/**
 * SSRF-safe HTTP client for fetching untrusted websites.
 * - only http/https on standard ports, no credentials in URLs
 * - blocks private / loopback / link-local / metadata addresses (checked again at connect time, which defeats DNS rebinding)
 * - redirect limit, timeout, response size limit (also after decompression)
 */
const dns = require('dns');
const net = require('net');
const http = require('http');
const https = require('https');
const zlib = require('zlib');

class FetchError extends Error {}

function isPrivateIPv4(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 192 && b === 0 && p[2] === 0) || (a === 198 && (b === 18 || b === 19));
}

function expandIPv6(ip) {
  let s = ip.split('%')[0].toLowerCase();
  const v4 = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const q = v4[1].split('.').map(Number);
    s = s.replace(v4[1], `${((q[0] << 8) | q[1]).toString(16)}:${((q[2] << 8) | q[3]).toString(16)}`);
  }
  const [head, tail] = s.split('::');
  const h = head ? head.split(':') : [];
  const t = tail !== undefined && tail ? tail.split(':') : [];
  const fill = tail === undefined ? [] : new Array(8 - h.length - t.length).fill('0');
  return [...h, ...fill, ...t].map((x) => parseInt(x || '0', 16));
}

function isPrivateIp(ip) {
  const v = net.isIP(ip);
  if (v === 4) return isPrivateIPv4(ip);
  if (v === 6) {
    const g = expandIPv6(ip);
    if (g.length !== 8 || g.some((n) => Number.isNaN(n))) return true;
    if (g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff) return isPrivateIPv4(`${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`);
    if (g.every((n) => n === 0) || (g.slice(0, 7).every((n) => n === 0) && g[7] === 1)) return true;
    if ((g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xff00) === 0xff00) return true;
    return false;
  }
  return true;
}

/** Synchronous URL checks. Returns { ok, url } or { ok:false, error }. */
function validateUrl(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch { return { ok: false, error: 'Invalid URL' }; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, error: 'Only http/https links are allowed' };
  if (u.username || u.password) return { ok: false, error: 'Links with credentials are not allowed' };
  if (u.port && !['80', '443', '8080', '8443'].includes(u.port)) return { ok: false, error: 'Port not allowed' };
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.lan')) {
    return { ok: false, error: 'Address not allowed' };
  }
  if (net.isIP(host) && isPrivateIp(host)) return { ok: false, error: 'Address not allowed' };
  if (!net.isIP(host) && !host.includes('.')) return { ok: false, error: 'Address not allowed' };
  return { ok: true, url: u };
}

function guardedLookup(hostname, options, callback) {
  dns.lookup(hostname, options, (err, address, family) => {
    if (err) return callback(err);
    const list = Array.isArray(address) ? address : [{ address, family }];
    if (list.some((a) => isPrivateIp(a.address))) return callback(new FetchError('Blocked: address not allowed'));
    return callback(null, address, family);
  });
}

function requestOnce(u, { method, headers, timeoutMs, maxBytes }) {
  return new Promise((resolve, reject) => {
    const lib = u.protocol === 'https:' ? https : http;
    let done = false;
    const finish = (fn, v) => { if (!done) { done = true; clearTimeout(timer); fn(v); } };
    const req = lib.request({
      hostname: u.hostname.replace(/^\[|\]$/g, ''), port: u.port || undefined, path: u.pathname + u.search, method, lookup: guardedLookup,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SiteAutomationBot/1.0)', 'Accept-Encoding': 'gzip, deflate, br', ...headers },
    }, (res) => {
      const enc = String(res.headers['content-encoding'] || '').toLowerCase();
      let stream = res;
      if (enc === 'gzip') stream = res.pipe(zlib.createGunzip());
      else if (enc === 'deflate') stream = res.pipe(zlib.createInflate());
      else if (enc === 'br') stream = res.pipe(zlib.createBrotliDecompress());
      const chunks = [];
      let size = 0;
      stream.on('data', (c) => {
        size += c.length;
        if (size > maxBytes) { req.destroy(); finish(reject, new FetchError('Response too large')); return; }
        chunks.push(c);
      });
      stream.on('end', () => finish(resolve, { status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      stream.on('error', (e) => finish(reject, new FetchError(`Read error: ${e.message}`)));
    });
    const timer = setTimeout(() => { req.destroy(); finish(reject, new FetchError('Request timed out')); }, timeoutMs);
    req.on('error', (e) => finish(reject, e instanceof FetchError ? e : new FetchError(`Request failed: ${e.message}`)));
    req.end();
  });
}

/** GET a URL safely. Returns { status, headers, body, url }. Throws FetchError. */
async function safeFetch(rawUrl, { timeoutMs = 15000, maxBytes = 2000000, maxRedirects = 3, headers = {}, accept = '*/*', method = 'GET' } = {}) {
  let current = rawUrl;
  for (let i = 0; i <= maxRedirects; i += 1) {
    const v = validateUrl(current);
    if (!v.ok) throw new FetchError(v.error);
    const res = await requestOnce(v.url, { method, headers: { Accept: accept, ...headers }, timeoutMs, maxBytes });
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location) {
      current = new URL(res.headers.location, v.url).toString();
      continue;
    }
    return { ...res, url: v.url.toString() };
  }
  throw new FetchError('Too many redirects');
}

module.exports = { safeFetch, validateUrl, isPrivateIp, FetchError };
