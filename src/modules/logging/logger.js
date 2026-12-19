'use strict';
const { LOG_LEVELS } = require('../../config/constants');
const logsRepo = require('../../repositories/systemLogs.repository');

let minLevel = LOG_LEVELS.info;
let persist = true;

function configure({ level, persistToDatabase } = {}) {
  if (level && LOG_LEVELS[level]) minLevel = LOG_LEVELS[level];
  if (typeof persistToDatabase === 'boolean') persist = persistToDatabase;
}

/** Logs to console and (warn/error) to Supabase. Never throws. */
function write(level, module, message, meta = {}) {
  if (LOG_LEVELS[level] < minLevel) return;
  const line = `[${new Date().toISOString()}] ${level.toUpperCase()} [${module}] ${message}`;
  (level === 'error' ? console.error : console.log)(line, Object.keys(meta).length ? meta : '');
  if (persist && LOG_LEVELS[level] >= LOG_LEVELS.warn) {
    logsRepo.insert({ level, module, message: String(message).slice(0, 1000), meta }).catch(() => {});
  }
}

module.exports = {
  configure,
  debug: (m, msg, meta) => write('debug', m, msg, meta),
  info: (m, msg, meta) => write('info', m, msg, meta),
  warn: (m, msg, meta) => write('warn', m, msg, meta),
  error: (m, msg, meta) => write('error', m, msg, meta),
};
