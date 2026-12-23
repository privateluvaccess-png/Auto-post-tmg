'use strict';

/**
 * kind: 'rate_limit' (per-minute), 'quota_daily', 'auth', 'model', 'blocked', 'bad_output', 'server', 'timeout'
 * retryAfterSec: how long the provider asked us to wait (if known)
 */
class ProviderError extends Error {
  constructor(provider, kind, message, retryAfterSec = null) {
    super(message);
    this.provider = provider;
    this.kind = kind;
    this.retryAfterSec = retryAfterSec;
  }
}

module.exports = { ProviderError };
