'use strict';
/** Escapes text for Telegram HTML parse mode. */
const escapeHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
module.exports = { escapeHtml };
