'use strict';
const { db, unwrap } = require('../services/database.service');
const T = 'collections';

/** Inserts a collection. Returns null if the name already exists. */
async function create(name, description = null) {
  const { data, error } = await db().from(T).insert({ name, description }).select().single();
  if (error) {
    if (error.code === '23505') return null;
    throw new Error(`collections.create: ${error.message}`);
  }
  return data;
}

async function overview() {
  return unwrap(await db().rpc('collection_overview'), 'collections.overview');
}

async function getByNumber(n) {
  return unwrap(await db().from(T).select('*').eq('number', n).maybeSingle(), 'collections.getByNumber');
}

async function getById(id) {
  return unwrap(await db().from(T).select('*').eq('id', id).maybeSingle(), 'collections.getById');
}

/** Returns false if the new name is taken. */
async function rename(id, name) {
  const { error } = await db().from(T).update({ name }).eq('id', id);
  if (error) {
    if (error.code === '23505') return false;
    throw new Error(`collections.rename: ${error.message}`);
  }
  return true;
}

async function remove(id) {
  return unwrap(await db().from(T).delete().eq('id', id), 'collections.remove');
}

module.exports = { create, overview, getByNumber, getById, rename, remove };
