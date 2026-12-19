'use strict';

/**
 * Classifies a Telegram error:
 *  invalid_file   - file_id no longer usable (image gets marked "missing")
 *  channel_access - bot removed / no rights / chat gone (channel goes to "error")
 *  rate_limited   - 429 after retries
 *  temporary      - anything else (retry with backoff)
 */
function classify(err) {
  const code = err && err.error_code;
  const d = String((err && (err.description || err.message)) || '');
  if (code === 429) return 'rate_limited';
  if (code === 400 && /wrong file identifier|wrong remote file|file reference|failed to get http url content|wrong type of the web page content/i.test(d)) return 'invalid_file';
  if (code === 403 || /chat not found|bot was kicked|not enough rights|have no rights|CHAT_WRITE_FORBIDDEN|not a member|administrator rights|CHAT_ADMIN_REQUIRED/i.test(d)) return 'channel_access';
  return 'temporary';
}

const describe = (err) => String((err && (err.description || err.message)) || err).slice(0, 500);

module.exports = { classify, describe };
