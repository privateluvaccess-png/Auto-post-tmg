'use strict';
const { InlineKeyboard } = require('grammy');

const btn = (text, data) => ({ text, data });
const urlBtn = (text, url) => ({ text, url });
/** Builds callback data: cb('ch','open',3) -> "ch:open:3" (max 64 bytes in Telegram) */
const cb = (...parts) => parts.join(':');
const backBtn = (data = 'menu:main', text = '⬅️ Back') => btn(text, data);

/** rows: array of arrays of btn()/urlBtn() */
function build(rows) {
  const k = new InlineKeyboard();
  rows.forEach((row, i) => {
    row.forEach((b) => (b.url ? k.url(b.text, b.url) : k.text(b.text, b.data)));
    if (i < rows.length - 1) k.row();
  });
  return k;
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

module.exports = { btn, urlBtn, cb, backBtn, build, chunk };
