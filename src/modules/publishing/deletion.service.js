'use strict';
const history = require('../../repositories/history.repository');
const { api } = require('../../services/telegram.service');
const logger = require('../logging/logger');

/**
 * Optional bot-managed deletion: removes channel POSTS whose delete_at has passed.
 * Never touches the image library.
 */
async function sweep() {
  const due = await history.dueForDeletion(50);
  for (const row of due) {
    const chatId = row.channels && row.channels.telegram_chat_id;
    try {
      if (chatId && row.telegram_message_id) await api((a) => a.deleteMessage(chatId, row.telegram_message_id), { maxWaitMs: 15000 });
      await history.markDeleted(row.id);
    } catch (err) {
      const code = err.error_code;
      if (code === 400 || code === 403) {
        // already deleted / cannot delete: do not retry forever
        await history.markDeleted(row.id);
      } else {
        logger.warn('publishing', 'Delete failed, will retry', { id: row.id, message: err.message });
      }
    }
  }
  return due.length;
}

module.exports = { sweep };
