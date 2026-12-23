'use strict';
const { ProviderError } = require('./provider-error');
const { websiteConfig } = require('./config');

const BASE = 'https://api.groq.com/openai/v1';
const name = 'groq';

const isConfigured = () => !!websiteConfig().groq.apiKey;

async function call(path, init = {}) {
  const key = websiteConfig().groq.apiKey;
  if (!key) throw new ProviderError(name, 'auth', 'GROQ_API_KEY is not set');
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(90000) });
  } catch (e) {
    throw new ProviderError(name, 'timeout', e.name === 'TimeoutError' ? 'Groq timed out' : 'Groq unreachable');
  }
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  if (res.ok) return body;

  const msg = String((body && body.error && body.error.message) || `HTTP ${res.status}`).replace(key, '***').slice(0, 300);
  const ra = Number(res.headers.get('retry-after'));
  const retryAfter = Number.isFinite(ra) && ra > 0 ? Math.ceil(ra) : null;
  if (res.status === 429) throw new ProviderError(name, /per day|\bTPD\b|\bRPD\b/i.test(msg) ? 'quota_daily' : 'rate_limit', msg, retryAfter);
  if (res.status === 404 || (res.status === 400 && /model/i.test(msg))) throw new ProviderError(name, 'model', `Model not available: ${msg}`);
  if (res.status === 401 || res.status === 403) throw new ProviderError(name, 'auth', 'Groq API key rejected');
  if (res.status === 413) throw new ProviderError(name, 'rate_limit', 'Request too large for the free tier', 60);
  if (res.status >= 500) throw new ProviderError(name, 'server', msg);
  throw new ProviderError(name, 'bad_output', msg);
}

async function generate({ model, system, user, maxOutputTokens = 8192 }) {
  const body = {
    model, temperature: 0.3, max_tokens: maxOutputTokens, response_format: { type: 'json_object' },
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
  };
  const r = await call('/chat/completions', { method: 'POST', body: JSON.stringify(body) });
  const choice = r.choices && r.choices[0];
  if (!choice || !choice.message) throw new ProviderError(name, 'bad_output', 'Groq returned no answer');
  if (choice.finish_reason === 'length') throw new ProviderError(name, 'bad_output', 'Groq answer was cut off (too long)');
  const u = r.usage || {};
  return { text: choice.message.content || '', usage: { in: u.prompt_tokens || 0, out: u.completion_tokens || 0 } };
}

async function listModels() {
  const r = await call('/models', { method: 'GET' });
  return (r.data || []).map((m) => m.id).filter((id) => !/whisper|tts|guard|embed|playai|orpheus/i.test(id));
}

module.exports = { name, isConfigured, generate, listModels };
