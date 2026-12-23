'use strict';
/** Website Automation settings. All optional: without them the rest of the bot runs as before. */
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };

function websiteConfig(env = process.env) {
  const v = (k) => String(env[k] || '').trim();
  const publicUrl = (v('PUBLIC_URL') || v('RENDER_EXTERNAL_URL')).replace(/\/+$/, '');
  const missing = [];
  if (!v('GEMINI_API_KEY') && !v('GROQ_API_KEY')) missing.push('GEMINI_API_KEY (or GROQ_API_KEY)');
  for (const k of ['BLOGGER_CLIENT_ID', 'BLOGGER_CLIENT_SECRET', 'WEBSITE_ENCRYPTION_KEY']) if (!v(k)) missing.push(k);
  if (v('WEBSITE_ENCRYPTION_KEY') && v('WEBSITE_ENCRYPTION_KEY').length < 16) missing.push('WEBSITE_ENCRYPTION_KEY (at least 16 characters)');
  if (!publicUrl) missing.push('PUBLIC_URL');
  return {
    missing,
    gemini: { apiKey: v('GEMINI_API_KEY'), model: v('GEMINI_MODEL') || 'gemini-3.5-flash-lite', softDailyLimit: num(v('GEMINI_SOFT_DAILY_LIMIT'), 0) },
    groq: { apiKey: v('GROQ_API_KEY'), model: v('GROQ_MODEL') || 'llama-3.3-70b-versatile', softDailyLimit: num(v('GROQ_SOFT_DAILY_LIMIT'), 0) },
    blogger: { clientId: v('BLOGGER_CLIENT_ID'), clientSecret: v('BLOGGER_CLIENT_SECRET') },
    encryptionKey: v('WEBSITE_ENCRYPTION_KEY'),
    publicUrl,
    limits: {
      maxArticleChars: num(v('WEBSITE_MAX_ARTICLE_CHARS'), 60000) || 60000,
      maxChunkChars: num(v('WEBSITE_MAX_CHUNK_CHARS'), 9000) || 9000,
      maxAttempts: num(v('WEBSITE_MAX_ATTEMPTS'), 4) || 4,
      fetchMaxBytes: num(v('WEBSITE_FETCH_MAX_BYTES'), 2000000) || 2000000,
      maxSourcesPerTick: 3,
      queuePerTick: 2,
    },
  };
}

module.exports = { websiteConfig };
