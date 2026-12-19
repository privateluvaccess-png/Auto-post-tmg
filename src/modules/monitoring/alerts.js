'use strict';
const { notifyOwner } = require('../../services/telegram.service');

const lastSent = new Map();

/** Sends an alert to the owner's private chat, at most once per `cooldownMs` per key. */
function notify(key, text, cooldownMs = 15 * 60 * 1000) {
  const t = Date.now();
  if (t - (lastSent.get(key) || 0) < cooldownMs) return false;
  lastSent.set(key, t);
  notifyOwner(text);
  return true;
}

module.exports = { notify };
