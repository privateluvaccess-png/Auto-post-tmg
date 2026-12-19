'use strict';
const channels = require('../../repositories/channels.repository');
const { isValidHttpUrl, MAX_CAPTION, MAX_BUTTON_TEXT } = require('../../utilities/validators');

async function setCaption(channelId, text) {
  const t = String(text).trim();
  if (!t) return { ok: false, error: 'Caption cannot be empty.' };
  if (t.length > MAX_CAPTION) return { ok: false, error: `Caption too long (${t.length}/${MAX_CAPTION}).` };
  await channels.updateSettings(channelId, { caption: t });
  return { ok: true };
}
async function clearCaption(channelId) {
  await channels.updateSettings(channelId, { caption: null });
}
async function setLink(channelId, url) {
  const u = String(url).trim();
  if (!isValidHttpUrl(u)) return { ok: false, error: 'That is not a valid link. It must start with http:// or https://' };
  await channels.updateSettings(channelId, { link_url: u });
  return { ok: true };
}
async function clearLink(channelId) {
  await channels.updateSettings(channelId, { link_url: null });
}
async function setButtonText(channelId, text) {
  const t = String(text).trim();
  if (!t || t.length > MAX_BUTTON_TEXT) return { ok: false, error: `Button text must be 1-${MAX_BUTTON_TEXT} characters.` };
  await channels.updateSettings(channelId, { button_text: t });
  return { ok: true };
}

module.exports = { setCaption, clearCaption, setLink, clearLink, setButtonText };
