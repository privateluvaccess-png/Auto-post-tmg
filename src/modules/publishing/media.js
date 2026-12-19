'use strict';

/** Sends one media item with the right Telegram method. `api` is a grammY api object. */
function sendMedia(api, chatId, mediaType, fileId, extra = {}) {
  switch (mediaType) {
    case 'video': return api.sendVideo(chatId, fileId, extra);
    case 'animation': return api.sendAnimation(chatId, fileId, extra);
    case 'document': return api.sendDocument(chatId, fileId, extra);
    case 'photo':
    default: return api.sendPhoto(chatId, fileId, extra);
  }
}

module.exports = { sendMedia };
