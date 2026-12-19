'use strict';
/** Shared constants. No logic, no imports. */
module.exports = Object.freeze({
  MIN_INTERVAL_SECONDS: 60,
  DEFAULT_INTERVAL_SECONDS: 3600,
  DEFAULT_BUTTON_TEXT: 'Visit Now',
  SCHEDULE_STATUS: { STOPPED: 'stopped', RUNNING: 'running', PAUSED: 'paused', ERROR: 'error' },
  POST_ORDER: { SEQUENTIAL: 'sequential', RANDOM: 'random' },
  MEDIA_TYPES: { PHOTO: 'photo', VIDEO: 'video', ANIMATION: 'animation', DOCUMENT: 'document' },
  LOG_LEVELS: { debug: 10, info: 20, warn: 30, error: 40 },
  LOCK_SECONDS: 120,
  MAX_CONSECUTIVE_FAILURES: 5,
});
