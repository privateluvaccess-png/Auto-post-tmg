'use strict';
const collections = require('../../repositories/collections.repository');
const cci = require('../../repositories/collectionImages.repository');
const images = require('../../repositories/images.repository');
const channelsRepo = require('../../repositories/channels.repository');

const PAGE_SIZE = 15;
const MAX_NAME = 50;

function validName(name) {
  const n = String(name || '').trim();
  if (!n) return { error: 'Name cannot be empty.' };
  if (n.length > MAX_NAME) return { error: `Name too long (max ${MAX_NAME}).` };
  return { name: n };
}

async function create(name) {
  const v = validName(name);
  if (v.error) return { ok: false, error: v.error };
  const c = await collections.create(v.name);
  return c ? { ok: true, collection: c } : { ok: false, error: 'A collection with that name already exists.' };
}

async function rename(collection, name) {
  const v = validName(name);
  if (v.error) return { ok: false, error: v.error };
  return (await collections.rename(collection.id, v.name)) ? { ok: true } : { ok: false, error: 'That name is already used.' };
}

const overview = () => collections.overview();
const getByNumber = (n) => collections.getByNumber(n);
const remove = (collection) => collections.remove(collection.id); // images stay in the library

async function details(collection) {
  const [total, usedBy] = await Promise.all([cci.countImages(collection.id), channelsRepo.channelsUsingCollection(collection.id)]);
  return { total, usedBy };
}

async function page(collection, pageIndex) {
  const [rows, total] = await Promise.all([cci.listImages(collection.id, pageIndex * PAGE_SIZE, PAGE_SIZE), cci.countImages(collection.id)]);
  return { rows, total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), pageIndex };
}

const clear = (collection) => cci.clear(collection.id);

async function removeImageByNumber(collection, number) {
  const img = await images.getByNumber(number);
  if (!img) return false;
  await cci.removeImage(collection.id, img.id);
  return true;
}

async function addImageByNumber(collection, number) {
  const img = await images.getByNumber(number);
  if (!img) return false;
  await cci.addImage(collection.id, img.id);
  return true;
}

module.exports = { PAGE_SIZE, create, rename, overview, getByNumber, remove, details, page, clear, removeImageByNumber, addImageByNumber };
