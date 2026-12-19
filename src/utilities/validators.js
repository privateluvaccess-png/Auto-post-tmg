'use strict';
const MAX_CAPTION = 1024;
const MAX_BUTTON_TEXT = 32;

function isValidHttpUrl(value) {
  try {
    const u = new URL(String(value).trim());
    return (u.protocol === 'http:' || u.protocol === 'https:') && !!u.hostname.includes('.');
  } catch {
    return false;
  }
}

module.exports = { MAX_CAPTION, MAX_BUTTON_TEXT, isValidHttpUrl };
