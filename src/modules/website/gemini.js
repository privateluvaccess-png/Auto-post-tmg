'use strict';
const { ProviderError } = require('./provider-error');
const { websiteConfig } = require('./config');

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const name = 'gemini';

const isConfigured = () => !!websiteConfig().gemini.apiKey;

async function call(path, init = {}) {
  const key = websiteConfig().gemini.apiKey;
  if (!key) throw new ProviderError(name, 'auth', 'GEMINI_API_KEY is not set');
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { ...init, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(90000) });
  } catch (e) {
    throw new ProviderError(name, 'timeout', e.name === 'TimeoutError' ? 'Gemini timed out' : 'Gemini unreachable');
  }
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  if (res.ok) return body;

  const msg = String((body && body.error && body.error.message) || `HTTP ${res.status}`).replace(key, '***').slice(0, 300);
  const raw = JSON.stringify(body || {});
  const retry = raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  const retryAfter = retry ? Math.ceil(Number(retry[1])) : null;
  if (res.status === 429) throw new ProviderError(name, /PerDay|per day|daily/i.test(raw) ? 'quota_daily' : 'rate_limit', msg, retryAfter);
  if (res.status === 404) throw new ProviderError(name, 'model', `Model not available: ${msg}`);
  if (res.status === 400 && /api key/i.test(msg)) throw new ProviderError(name, 'auth', 'Gemini API key is invalid');
  if (res.status === 401 || res.status === 403) throw new ProviderError(name, 'auth', `Gemini access denied: ${msg}`);
  if (res.status >= 500) throw new ProviderError(name, 'server', msg);
  throw new ProviderError(name, 'bad_output', msg);
}

/** Returns { text, usage:{ in, out } } with JSON output requested. */
async function generate({ model, system, user, maxOutputTokens = 8192 }) {
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { temperature: 0.3, responseMimeType: 'application/json', maxOutputTokens },
  };
  const r = await call(`/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', body: JSON.stringify(body) });
  if (r.promptFeedback && r.promptFeedback.blockReason) throw new ProviderError(name, 'blocked', `Blocked by Gemini: ${r.promptFeedback.blockReason}`);
  const cand = r.candidates && r.candidates[0];
  if (!cand) throw new ProviderError(name, 'bad_output', 'Gemini returned no answer');
  if (cand.finishReason === 'MAX_TOKENS') throw new ProviderError(name, 'bad_output', 'Gemini answer was cut off (too long)');
  const text = ((cand.content && cand.content.parts) || []).map((p) => p.text || '').join('');
  const u = r.usageMetadata || {};
  return { text, usage: { in: u.promptTokenCount || 0, out: u.candidatesTokenCount || 0 } };
}

/** Lists text models usable with this key (also proves the key works, without spending tokens). */
async function listModels() {
  const r = await call('/models?pageSize=200', { method: 'GET' });
  return (r.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => String(m.name).replace(/^models\//, ''))
    .filter((id) => !/embed|tts|image|live|audio|vision|robotics|aqa/i.test(id));
}

module.exports = { name, isConfigured, generate, listModels };
