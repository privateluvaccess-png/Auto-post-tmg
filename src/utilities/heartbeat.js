'use strict';
/** Tiny shared heartbeat registry (lets monitoring observe workers without importing them). */
const beats = new Map();
const beat = (name) => beats.set(name, Date.now());
const ageSeconds = (name) => (beats.has(name) ? (Date.now() - beats.get(name)) / 1000 : null);
module.exports = { beat, ageSeconds };
