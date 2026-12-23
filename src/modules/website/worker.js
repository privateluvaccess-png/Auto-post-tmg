'use strict';
/** Background loop for Website Automation: check sources, improve articles with free AI, publish to Blogger. */
const logger = require('../logging/logger');
const { websiteConfig } = require('./config');

/** Runs fn every ms, never overlapping itself. */
function loop(name, fn, ms) {
  let busy = false;
  return setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await fn(); } catch (err) { logger.warn('website', `${name} failed`, { message: err.message }); }
    busy = false;
  }, ms);
}

function startWebsiteWorker() {
  const { missing } = websiteConfig();
  if (missing.length) {
    logger.info('website', `Website automation off. Missing: ${missing.join(', ')}`);
    return () => {};
  }
  try {
    const { registerRoute } = require('../monitoring/health.server');
    require('./oauth-routes').register(registerRoute); // page Google sends you back to after "Sign in with Google"
    const { scheduler } = require('./runtime').getRuntime();
    const timers = [loop('tick', () => scheduler.tick(), 60000)];
    setTimeout(() => scheduler.tick().catch(() => {}), 20000);
    logger.info('website', 'Website automation started');
    return () => timers.forEach(clearInterval);
  } catch (err) {
    logger.error('website', 'Website automation failed to start (rest of the bot is unaffected)', { message: err.message });
    return () => {};
  }
}

module.exports = { startWebsiteWorker };
