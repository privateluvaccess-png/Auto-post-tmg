'use strict';
const channelsSvc = require('../../modules/channels/channels.service');
const statsSvc = require('../../modules/statistics/statistics.service');
const { channelPicker, notFound } = require('../../modules/admin/pickers');
const { channelLabel } = require('../../modules/admin/format');
const { show } = require('../../utilities/ui');
const { btn, build, backBtn } = require('../../utilities/keyboard');
const { formatDateTime } = require('../../utilities/time');
const { formatDuration } = require('../../utilities/duration');
const { escapeHtml: h } = require('../../utilities/html');

module.exports = async function stats(ctx, action, args) {
  if (action === 'menu') {
    const o = await statsSvc.overall();
    const c = o.scheduleCounts;
    const head = `<b>📊 Statistics</b>\nImages: ${o.images.total} (${o.images.active} usable, ${o.images.missing} missing)\nChannels: ${o.channels} (▶️ ${c.running || 0} · ⏸ ${c.paused || 0} · ❌ ${c.error || 0})\nPosts: <b>${o.sentTotal}</b> total · ${o.sent24} in 24h · ${o.failed24} failed in 24h`;
    const p = await channelPicker({ title: 'Per-channel details', make: (n) => `st:ch:${n}` });
    return show(ctx, `${head}\n\n${p.text}`, p.keyboard);
  }
  if (action === 'ch') {
    const ch = await channelsSvc.getByNumber(Number(args[0]));
    if (!ch) return show(ctx, notFound('Channel'), build([[backBtn('st:menu')]]));
    const s = await statsSvc.channelStats(ch);
    const pos = s.position ? `${h(s.position.collection)}: ${s.position.rank}/${s.position.total}` : 'start';
    const text = `<b>📊 ${channelLabel(ch)}</b>\nStatus: <b>${s.schedule ? s.schedule.status : 'stopped'}</b>\nPosition: ${pos} · Loops completed: ${s.schedule ? s.schedule.cycle_count : 0}\n` +
      `Posted: <b>${s.sentTotal}</b> total · ${s.sent24} in 24h · ${s.failed24} failed in 24h\nLast post: ${formatDateTime(s.lastPostedAt)}\nNext post: ${s.schedule && s.schedule.status === 'running' ? formatDateTime(s.schedule.next_run_at) : '—'}\nInterval: ${formatDuration(s.settings.interval_seconds)}`;
    return show(ctx, text, build([[btn('🔄 Refresh', `st:ch:${ch.number}`)], [backBtn('st:menu')]]));
  }
  return undefined;
};
