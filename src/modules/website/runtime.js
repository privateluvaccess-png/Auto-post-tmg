'use strict';
/** Composition root: wires the real modules together once. Menus and the scheduler both use this. */
const logger = require('../logging/logger');
const { beat } = require('../../utilities/heartbeat');
const { websiteConfig } = require('./config');

let rt = null;

function getRuntime() {
  if (rt) return rt;
  const deps = {
    db: require('../../repositories/website.repository'),
    queue: require('../../repositories/website.repository'),
    blogger: require('./blogger'),
    ai: require('./ai-service').getAiService(),
    extractor: require('./extractor'),
    categorizer: require('./categorizer'),
    notify: require('./notifications'),
    wp: require('./wordpress'),
    dup: require('./dedupe'),
    getConfig: websiteConfig,
    logger,
    beat,
  };
  const publisher = require('./publisher').createPublisher(deps);
  const scheduler = require('./scheduler').createScheduler({ ...deps, publisher });
  rt = { ...deps, publisher, scheduler };
  return rt;
}

module.exports = { getRuntime };
