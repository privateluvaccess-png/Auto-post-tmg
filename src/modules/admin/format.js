'use strict';
const { escapeHtml } = require('../../utilities/html');

const STATUS_ICON = { running: '▶️', paused: '⏸', stopped: '⏹', error: '❌' };
const MEDIA_ICON = { photo: '🖼', video: '🎬', animation: '🎞', document: '📎' };
const IMAGE_STATUS_ICON = { active: '✅', missing: '⚠️', removed: '🗑' };

const statusIcon = (s) => STATUS_ICON[s] || '⏹';
const channelLabel = (c) => escapeHtml(c.title || (c.username ? `@${c.username}` : `Channel ${c.number}`));

module.exports = { statusIcon, channelLabel, MEDIA_ICON, IMAGE_STATUS_ICON };
