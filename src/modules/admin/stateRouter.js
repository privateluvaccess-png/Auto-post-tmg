'use strict';
/**
 * "Waiting for the admin to type something" support.
 * Feature handlers register themselves with register(action, fn); the message handler calls route(ctx).
 * State is stored in Supabase (admin_states) so it survives restarts.
 */
const states = require('../../repositories/adminStates.repository');

const handlers = new Map();
const register = (action, fn) => handlers.set(action, fn);

const setState = (ctx, action, payload = {}) => states.set(ctx.from.id, action, payload);
const clearState = (ctx) => states.clear(ctx.from.id);

/** Returns true if the message was consumed by a pending state. */
async function route(ctx) {
  const st = await states.get(ctx.from.id);
  if (!st) return false;
  const fn = handlers.get(st.action);
  if (!fn) { await states.clear(ctx.from.id); return false; }
  await fn(ctx, st.payload || {});
  return true;
}

module.exports = { register, route, setState, clearState };
