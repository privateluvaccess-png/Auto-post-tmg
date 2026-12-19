'use strict';
const history = require('../../repositories/history.repository');
const cci = require('../../repositories/collectionImages.repository');
const images = require('../../repositories/images.repository');
const channels = require('../../repositories/channels.repository');
const schedules = require('../../repositories/schedules.repository');

const dayAgo = () => new Date(Date.now() - 86400000).toISOString();

async function channelStats(channel) {
  const [schedule, settings, cols, sentTotal, sent24, failed24, last] = await Promise.all([
    schedules.get(channel.id), channels.getSettings(channel.id), channels.listCollections(channel.id),
    history.countFor({ channelId: channel.id, status: 'sent' }),
    history.countFor({ channelId: channel.id, status: 'sent', since: dayAgo() }),
    history.countFor({ channelId: channel.id, status: 'failed', since: dayAgo() }),
    history.lastSent(channel.id),
  ]);
  let position = null;
  const current = cols.find((c) => schedule && c.id === schedule.current_collection_id);
  if (current && schedule.last_position > 0) {
    const [rank, total] = await Promise.all([cci.rankInCollection(current.id, schedule.last_position), cci.countImages(current.id)]);
    position = { collection: current.name, rank, total };
  }
  return { schedule, settings, collections: cols, sentTotal, sent24, failed24, lastPostedAt: last ? last.posted_at : null, position };
}

async function overall() {
  const [imgStats, sentTotal, sent24, failed24, chans, counts] = await Promise.all([
    images.stats(), history.countFor({ status: 'sent' }), history.countFor({ status: 'sent', since: dayAgo() }),
    history.countFor({ status: 'failed', since: dayAgo() }), channels.list(), schedules.countByStatus(),
  ]);
  return { images: imgStats, sentTotal, sent24, failed24, channels: chans.length, scheduleCounts: counts };
}

module.exports = { channelStats, overall };
