'use strict';
/** YouTube module settings. All optional: without them the rest of the bot runs as before. */
const REQUIRED = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'TELEGRAM_API_ID', 'TELEGRAM_API_HASH', 'TOKEN_ENCRYPTION_KEY'];

function youtubeConfig(env = process.env) {
  const v = (k) => String(env[k] || '').trim();
  return {
    missing: REQUIRED.filter((k) => !v(k)),
    clientId: v('GOOGLE_CLIENT_ID'),
    clientSecret: v('GOOGLE_CLIENT_SECRET'),
    apiId: Number(v('TELEGRAM_API_ID')),
    apiHash: v('TELEGRAM_API_HASH'),
    encryptionKey: v('TOKEN_ENCRYPTION_KEY'),
    madeForKids: v('YOUTUBE_MADE_FOR_KIDS') === 'true',
  };
}

module.exports = { youtubeConfig };
