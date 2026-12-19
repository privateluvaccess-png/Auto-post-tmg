'use strict';
require('dotenv').config();

const REQUIRED = ['BOT_TOKEN', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'ADMIN_IDS'];

/** Validates env vars and returns a frozen config object. Throws if invalid. */
function loadConfig(env = process.env) {
  const missing = REQUIRED.filter((k) => !env[k] || !String(env[k]).trim());
  if (missing.length) {
    throw new Error(`Missing environment variables: ${missing.join(', ')}`);
  }
  const adminIds = String(env.ADMIN_IDS)
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (!adminIds.length) throw new Error('ADMIN_IDS must contain at least one numeric Telegram user ID');

  return Object.freeze({
    botToken: env.BOT_TOKEN.trim(),
    supabaseUrl: env.SUPABASE_URL.trim(),
    supabaseKey: env.SUPABASE_SERVICE_ROLE_KEY.trim(),
    adminIds,
    ownerId: adminIds[0],
    nodeEnv: env.NODE_ENV || 'production',
    logLevel: env.LOG_LEVEL || 'info',
    port: env.PORT ? Number(env.PORT) : null,
    schedulerTickSeconds: Number(env.SCHEDULER_TICK_SECONDS) || 5,
    timezone: env.TIMEZONE || 'UTC',
  });
}

let cached;
/** Memoized config for the running app. */
function getConfig() {
  if (!cached) cached = loadConfig();
  return cached;
}

module.exports = { loadConfig, getConfig };
