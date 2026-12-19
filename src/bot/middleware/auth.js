'use strict';
const admins = require('../../repositories/admins.repository');
const logger = require('../../modules/logging/logger');

/** Allows only active administrators, in private chat. Silently ignores others. */
function authMiddleware() {
  return async (ctx, next) => {
    const userId = ctx.from && ctx.from.id;
    if (!userId || (ctx.chat && ctx.chat.type !== 'private')) return;
    try {
      if (await admins.isActiveAdmin(userId)) return next();
      logger.warn('auth', 'Unauthorized access attempt', { userId });
    } catch (err) {
      logger.error('auth', 'Admin check failed', { message: err.message });
    }
  };
}

module.exports = { authMiddleware };
