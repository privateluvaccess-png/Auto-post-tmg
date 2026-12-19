'use strict';

/** Builds Telegram "extra" options (caption + URL button) from channel settings. Pure function. */
function buildExtra(settings) {
  const extra = {};
  if (settings && settings.caption) extra.caption = settings.caption;
  if (settings && settings.link_url) {
    extra.reply_markup = { inline_keyboard: [[{ text: settings.button_text || 'Visit Now', url: settings.link_url }]] };
  }
  return extra;
}

module.exports = { buildExtra };
