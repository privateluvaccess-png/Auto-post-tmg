'use strict';
/** Reusable "choose a channel / choose a collection" screens. */
const channelsSvc = require('../channels/channels.service');
const collectionsSvc = require('../collections/collections.service');
const { btn, build, chunk, backBtn } = require('../../utilities/keyboard');
const { statusIcon, channelLabel } = require('./format');
const { escapeHtml } = require('../../utilities/html');

/** make(channelNumber) -> callback data. all: {label, data} adds an "all channels" button. */
async function channelPicker({ title, make, all, back = 'menu:main' }) {
  const list = await channelsSvc.listWithStatus();
  if (!list.length) {
    return { text: '<b>No channels connected yet.</b>', keyboard: build([[btn('➕ Connect a channel', 'ch:add')], [backBtn(back)]]) };
  }
  const rows = list.map((c) => [btn(`${statusIcon(c.schedule && c.schedule.status)} ${c.title || c.username || `Channel ${c.number}`}`, make(c.number))]);
  if (all) rows.unshift([btn(all.label, all.data)]);
  rows.push([backBtn(back)]);
  return { text: `<b>${title}</b>\nSelect a channel:`, keyboard: build(rows) };
}

/** make(collectionNumber) -> callback data. exclude: collection number to hide. */
async function collectionPicker({ title, make, back = 'menu:main', exclude = null, extraRows = [] }) {
  const list = (await collectionsSvc.overview()).filter((c) => c.number !== exclude);
  if (!list.length) {
    return { text: '<b>No collections yet.</b>\nCreate one first.', keyboard: build([[btn('➕ New collection', 'col:new')], [backBtn(back)]]) };
  }
  const rows = [...extraRows, ...chunk(list.slice(0, 40).map((c) => btn(`📁 ${c.name} (${c.active})`, make(c.number))), 2)];
  rows.push([backBtn(back)]);
  return { text: `<b>${title}</b>`, keyboard: build(rows) };
}

const notFound = (what) => `⚠️ ${escapeHtml(what)} not found (it may have been deleted).`;

module.exports = { channelPicker, collectionPicker, notFound, channelLabel };
