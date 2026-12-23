'use strict';
const crypto = require('crypto');

const keyCache = new Map();
function deriveKey(secret) {
  if (!secret || String(secret).length < 16) throw new Error('WA_ENCRYPTION_KEY is missing or shorter than 16 characters');
  if (!keyCache.has(secret)) keyCache.set(secret, crypto.scryptSync(String(secret), 'web-blogger-v1', 32));
  return keyCache.get(secret);
}

/** AES-256-GCM. Output: iv.tag.ciphertext (base64 parts). */
function encrypt(plain, secret) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', deriveKey(secret), iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}

function decrypt(payload, secret) {
  const [iv, tag, enc] = String(payload).split('.').map((s) => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', deriveKey(secret), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

/** Signed, expiring state for the OAuth redirect (prevents forged callbacks). */
function signState(obj, secret) {
  const body = Buffer.from(JSON.stringify(obj)).toString('base64url');
  const sig = crypto.createHmac('sha256', deriveKey(secret)).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyState(token, secret, maxAgeMs) {
  try {
    const [body, sig] = String(token).split('.');
    const expected = crypto.createHmac('sha256', deriveKey(secret)).update(body).digest('base64url');
    const a = Buffer.from(sig || '');
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const obj = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!obj.t || Date.now() - obj.t > maxAgeMs) return null;
    return obj;
  } catch {
    return null;
  }
}

module.exports = { encrypt, decrypt, signState, verifyState };
