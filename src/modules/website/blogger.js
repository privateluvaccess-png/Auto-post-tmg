'use strict';
/** Blogger API v3 + Google OAuth. The refresh token is stored encrypted; the access token lives only in memory. */
const dbm = require('../../repositories/website.repository');
const { websiteConfig } = require('./config');
const { encrypt, decrypt, signState, verifyState } = require('./crypto');

const API = 'https://www.googleapis.com/blogger/v3';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/blogger';
const REDIRECT_PATH = '/oauth/blogger/callback';

class BloggerError extends Error {
  constructor(message, { status = 0, retryable = false, auth = false } = {}) {
    super(message);
    this.status = status;
    this.retryable = retryable;
    this.auth = auth;
  }
}

let cache = { token: null, exp: 0 };

const isConfigured = () => websiteConfig().missing.length === 0;
const redirectUri = () => `${websiteConfig().publicUrl}${REDIRECT_PATH}`;
const isConnected = async () => !!(await dbm.getAuth());

function buildAuthUrl(adminId) {
  const c = websiteConfig();
  const state = signState({ a: adminId, t: Date.now() }, c.encryptionKey);
  const p = new URLSearchParams({
    client_id: c.blogger.clientId, redirect_uri: redirectUri(), response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p.toString()}`;
}

async function postForm(url, params) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString(), signal: AbortSignal.timeout(20000) });
  let body = {};
  try { body = await res.json(); } catch { /* ignore */ }
  return { ok: res.ok, status: res.status, body };
}

/** Called by the web route after Google redirects back. Returns { adminId }. Never logs tokens. */
async function handleCallback(params) {
  const c = websiteConfig();
  if (params.get('error')) throw new BloggerError(`Google reported: ${params.get('error')}`);
  const st = verifyState(params.get('state'), c.encryptionKey, 10 * 60 * 1000);
  if (!st) throw new BloggerError('This login link has expired. Start again from the bot.');
  const r = await postForm(TOKEN_URL, {
    code: params.get('code') || '', client_id: c.blogger.clientId, client_secret: c.blogger.clientSecret, redirect_uri: redirectUri(), grant_type: 'authorization_code',
  });
  if (!r.ok) throw new BloggerError(`Google refused the login (${r.body.error || r.status}). Check the redirect URI in Google Cloud.`);
  if (!r.body.refresh_token) throw new BloggerError('Google did not return a long-term token. Remove this app at myaccount.google.com/permissions and connect again.');
  await dbm.saveAuth(encrypt(r.body.refresh_token, c.encryptionKey));
  cache = { token: r.body.access_token, exp: Date.now() + (r.body.expires_in || 3600) * 1000 };
  return { adminId: st.a };
}

async function getAccessToken() {
  if (cache.token && Date.now() < cache.exp - 60000) return cache.token;
  const c = websiteConfig();
  const auth = await dbm.getAuth();
  if (!auth) throw new BloggerError('Blogger is not connected', { auth: true });
  const r = await postForm(TOKEN_URL, {
    client_id: c.blogger.clientId, client_secret: c.blogger.clientSecret, refresh_token: decrypt(auth.refresh_token_enc, c.encryptionKey), grant_type: 'refresh_token',
  });
  if (!r.ok) {
    if (r.body.error === 'invalid_grant') {
      await dbm.clearAuth();
      cache = { token: null, exp: 0 };
      throw new BloggerError('Blogger authorization expired or was revoked. Please reconnect.', { auth: true });
    }
    throw new BloggerError(`Google token error: ${r.body.error || r.status}`, { retryable: true, status: r.status });
  }
  cache = { token: r.body.access_token, exp: Date.now() + (r.body.expires_in || 3600) * 1000 };
  return cache.token;
}

async function api(method, path, { query, body } = {}, retried = false) {
  const token = await getAccessToken();
  const url = new URL(`${API}${path}`);
  for (const [k, v] of Object.entries(query || {})) url.searchParams.set(k, String(v));
  let res;
  try {
    res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
  } catch (e) {
    throw new BloggerError('Blogger unreachable', { retryable: true });
  }
  if (res.status === 401 && !retried) { cache = { token: null, exp: 0 }; return api(method, path, { query, body }, true); }
  let json = {};
  try { json = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const msg = String((json.error && json.error.message) || `HTTP ${res.status}`).slice(0, 300);
    throw new BloggerError(`Blogger: ${msg}`, { status: res.status, retryable: res.status >= 500 || res.status === 429 || (res.status === 403 && /quota|rate/i.test(msg)), auth: res.status === 401 });
  }
  return json;
}

const listBlogs = async () => ((await api('GET', '/users/self/blogs')).items || []).map((b) => ({ id: b.id, name: b.name, url: b.url }));

async function createPost({ blogId, title, content, labels, isDraft }) {
  const p = await api('POST', `/blogs/${blogId}/posts`, { query: { isDraft: isDraft ? 'true' : 'false' }, body: { kind: 'blogger#post', title, content, labels } });
  return { id: p.id, url: p.url || null, status: p.status };
}

const publishDraft = async (blogId, postId) => {
  const p = await api('POST', `/blogs/${blogId}/posts/${postId}/publish`);
  return { id: p.id, url: p.url || null };
};

/** Safety net against double posting: finds a post with this exact title created in the last 30 minutes. */
async function findRecentPostByTitle(blogId, title, withinMs = 30 * 60 * 1000) {
  const r = await api('GET', `/blogs/${blogId}/posts/search`, { query: { q: title, fetchBodies: 'false', maxResults: 5 } });
  const hit = (r.items || []).find((p) => p.title === title && Date.now() - new Date(p.published).getTime() < withinMs);
  return hit ? { id: hit.id, url: hit.url } : null;
}

async function disconnect() {
  try {
    const auth = await dbm.getAuth();
    if (auth) {
      const t = decrypt(auth.refresh_token_enc, websiteConfig().encryptionKey);
      await postForm('https://oauth2.googleapis.com/revoke', { token: t });
    }
  } catch { /* best effort */ }
  await dbm.clearAuth();
  cache = { token: null, exp: 0 };
}

const editUrl = (blogId, postId) => `https://www.blogger.com/blog/post/edit/${blogId}/${postId}`;

module.exports = { BloggerError, isConfigured, isConnected, buildAuthUrl, handleCallback, listBlogs, createPost, publishDraft, findRecentPostByTitle, disconnect, editUrl, redirectUri };
