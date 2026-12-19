'use strict';
const images = require('../../repositories/images.repository');

const PAGE_SIZE = 15;

const stats = () => images.stats();
const getByNumber = (n) => images.getByNumber(n);

async function page(pageIndex) {
  const [rows, total] = await Promise.all([images.list(pageIndex * PAGE_SIZE, PAGE_SIZE), images.count()]);
  return { rows, total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), pageIndex };
}

/** Removes from library (and from every collection). Channel posts already published stay untouched. */
async function removeByNumber(n) {
  const img = await images.getByNumber(n);
  if (!img) return false;
  await images.removeById(img.id);
  return true;
}
const removeRange = (from, to) => images.removeRange(from, to);
const removeMissing = () => images.removeMissing();

module.exports = { PAGE_SIZE, stats, getByNumber, page, removeByNumber, removeRange, removeMissing };
