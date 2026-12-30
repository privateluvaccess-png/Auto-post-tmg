'use strict';
/** Google OAuth 2.0 "limited input device" flow (no public URL needed) and token refresh. */
const crypto = require('crypto');
const repo = require('../../repositories/youtube.repository');
const { youtubeConfig } = require('./config');
const { sleep } = require('../../utilities/retry');

const SCOPE = 'https://www.googleapis.com/auth/youtube';
const cache = new Map(); // accountId -> { token, expires }

const key = () => crypto.createHash('sha256').update(youtubeConfig().encryptionKey).digest();
function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
}
function decrypt(blob) {
  const b = Buffer.from(blob, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

async function post(url, params) {
  const res = await fetch(url, { method: 'POST', body: new URLSearchParams(params), signal: AbortSignal.timeout(30000) });
  return { ok: res.ok, body: await res.json().catch(() => ({})) };
}
const tokenRequest = (params) => {
  const c = youtubeConfig();
  return post('https://oauth2.googleapis.com/token', { client_id: c.clientId, client_secret: c.clientSecret, ...params });
};

function authError(message) {
  return Object.assign(new Error(message), { auth: true });
}

async function accessToken(accountId) {
  const cached = cache.get(accountId);
  if (cached && cached.expires > Date.now()) return cached.token;
  const s = await repo.settings(accountId);
  if (!s || !s.refresh_token) throw authError('YouTube is not connected');
  const { ok, body } = await tokenRequest({ grant_type: 'refresh_token', refresh_token: decrypt(s.refresh_token) });
  if (!ok) {
    if (body.error === 'invalid_grant') {
      await repo.saveSettings(accountId, { auth_error: 'Access expired or revoked. Reconnect YouTube.' });
      throw authError('YouTube authorization expired. Reconnect it in the menu.');
    }
    throw new Error(`Token refresh failed: ${body.error || 'unknown'}`);
  }
  cache.set(accountId, { token: body.access_token, expires: Date.now() + (body.expires_in - 120) * 1000 });
  return body.access_token;
}

/** Returns the code to show the admin, plus done(): resolves with the channel title once approved. */
async function connect(accountId) {
  const { ok, body } = await post('https://oauth2.googleapis.com/device/code', { client_id: youtubeConfig().clientId, scope: SCOPE });
  if (!ok) throw new Error(body.error_description || body.error || body.error_code || 'Google rejected the request');
  const done = async () => {
    let wait = body.interval || 5;
    const end = Date.now() + body.expires_in * 1000;
    while (Date.now() < end) {
      await sleep(wait * 1000);
      const r = await tokenRequest({ device_code: body.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' });
      if (r.ok) {
        const res = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
          { headers: { Authorization: `Bearer ${r.body.access_token}` } });
        const channel = ((await res.json()).items || [])[0];
        if (!channel) throw new Error('No YouTube channel found for that account');
        const title = channel.snippet.title;
        const taken = (await repo.list()).some((a) => a.id !== accountId && a.refresh_token
          && (a.channel_id ? a.channel_id === channel.id : a.channel_title === title));
        if (taken) throw new Error(`${title} is already connected. Pick a different YouTube channel.`);
        cache.delete(accountId);
        await repo.saveSettings(accountId, { refresh_token: encrypt(r.body.refresh_token), channel_title: title, channel_id: channel.id, auth_error: null });
        return channel.snippet.title;
      }
      if (r.body.error === 'slow_down') wait += 5;
      else if (r.body.error !== 'authorization_pending') throw new Error(r.body.error || 'Authorization failed');
    }
    throw new Error('The code expired');
  };
  return { url: body.verification_url, code: body.user_code, done };
}

async function disconnect(accountId) {
  cache.delete(accountId);
  await repo.saveSettings(accountId, { refresh_token: null, channel_title: null, channel_id: null, auth_error: null, enabled: false });
}

module.exports = { accessToken, connect, disconnect, encrypt, decrypt };
