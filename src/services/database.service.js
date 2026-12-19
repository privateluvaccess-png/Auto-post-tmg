'use strict';
const { createClient } = require('@supabase/supabase-js');
const { getConfig } = require('../config/environment');

let client;
/** Single shared Supabase client (service role, server-side only). */
function db() {
  if (!client) {
    const cfg = getConfig();
    client = createClient(cfg.supabaseUrl, cfg.supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

/** Throws a readable error if a Supabase response contains an error. */
function unwrap({ data, error }, context = 'database') {
  if (error) {
    const e = new Error(`${context}: ${error.message}`);
    e.cause = error;
    throw e;
  }
  return data;
}

/** Returns true if the database is reachable and schema is installed. */
async function healthCheck() {
  try {
    const { error } = await db().from('admins').select('telegram_user_id').limit(1);
    return !error;
  } catch {
    return false;
  }
}

module.exports = { db, unwrap, healthCheck };
