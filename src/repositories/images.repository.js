'use strict';
const { db, unwrap } = require('../services/database.service');
const T = 'images';

async function findByUniqueId(uid) {
  return unwrap(await db().from(T).select('*').eq('file_unique_id', uid).maybeSingle(), 'images.findByUniqueId');
}

/** Inserts an image. Returns null if file_unique_id already exists (duplicate). */
async function insert(row) {
  const { data, error } = await db().from(T).insert(row).select().single();
  if (error) {
    if (error.code === '23505') return null;
    throw new Error(`images.insert: ${error.message}`);
  }
  return data;
}

async function getByNumber(n) {
  return unwrap(await db().from(T).select('*').eq('number', n).maybeSingle(), 'images.getByNumber');
}

async function list(offset, limit) {
  return unwrap(await db().from(T).select('id, number, media_type, status, created_at').order('number').range(offset, offset + limit - 1), 'images.list');
}

async function count() {
  const { count: c, error } = await db().from(T).select('id', { count: 'exact', head: true });
  if (error) throw new Error(`images.count: ${error.message}`);
  return c || 0;
}

async function stats() {
  const rows = unwrap(await db().rpc('library_stats'), 'images.stats');
  const r = (rows && rows[0]) || {};
  return { total: +r.total || 0, active: +r.active || 0, missing: +r.missing || 0, unassigned: +r.unassigned || 0 };
}

async function setStatus(id, status) {
  return unwrap(await db().from(T).update({ status }).eq('id', id), 'images.setStatus');
}

async function removeById(id) {
  return unwrap(await db().from(T).delete().eq('id', id), 'images.removeById');
}

async function removeRange(from, to) {
  const { count: c, error } = await db().from(T).delete({ count: 'exact' }).gte('number', from).lte('number', to);
  if (error) throw new Error(`images.removeRange: ${error.message}`);
  return c || 0;
}

async function removeMissing() {
  const { count: c, error } = await db().from(T).delete({ count: 'exact' }).eq('status', 'missing');
  if (error) throw new Error(`images.removeMissing: ${error.message}`);
  return c || 0;
}

module.exports = { findByUniqueId, insert, getByNumber, list, count, stats, setStatus, removeById, removeRange, removeMissing };
