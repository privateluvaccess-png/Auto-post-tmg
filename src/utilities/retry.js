'use strict';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Retries fn on temporary Telegram/network errors.
 * - 429: waits the retry_after seconds Telegram asks for (throws if longer than maxWaitMs).
 * - 5xx / network errors: exponential backoff.
 * - Other 4xx (blocked, chat not found, bad file): thrown immediately.
 */
async function withRetry(fn, { retries = 4, baseDelayMs = 1000, maxWaitMs = Infinity } = {}) {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      attempt += 1;
      const code = err && (err.error_code || err.status);
      const retryAfter = err && err.parameters && err.parameters.retry_after;
      const temporary = code === 429 || (code >= 500 && code < 600) || (!code && isNetworkError(err));
      if (!temporary || attempt > retries) throw err;
      const wait = code === 429 && retryAfter ? (retryAfter + 1) * 1000 : baseDelayMs * 2 ** (attempt - 1);
      if (wait > maxWaitMs) throw err;
      await sleep(wait);
    }
  }
}

function isNetworkError(err) {
  const msg = String((err && (err.code || err.message)) || '');
  return /ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|fetch failed|network/i.test(msg);
}

module.exports = { withRetry, sleep };
