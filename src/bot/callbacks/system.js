'use strict';
const { getStatus } = require('../../modules/monitoring/status.service');
const { show } = require('../../utilities/ui');
const { btn, build, backBtn } = require('../../utilities/keyboard');
const { formatDuration } = require('../../utilities/duration');

module.exports = async function system(ctx) {
  const s = await getStatus();
  const c = s.counts || {};
  const tick = s.tickAge == null ? 'not yet' : `${Math.round(s.tickAge)}s ago`;
  const text = `<b>🩺 System Status</b>\nDatabase: ${s.dbOk ? '✅ OK' : '❌ DOWN'}\nScheduler last cycle: ${tick}${s.tickAge > 120 ? ' ⚠️' : ''}\n` +
    `Channels: ▶️ ${c.running || 0} running · ⏸ ${c.paused || 0} paused · ⏹ ${c.stopped || 0} stopped · ❌ ${c.error || 0} error\n` +
    `Pending bot-deletions: ${s.pendingDeletes == null ? '?' : s.pendingDeletes}\nErrors / warnings (24h): ${s.errors24 == null ? '?' : s.errors24} / ${s.warns24 == null ? '?' : s.warns24}\n` +
    `Uptime: ${formatDuration(s.uptime)} · Memory: ${s.memoryMb} MB · Node ${s.node}`;
  return show(ctx, text, build([[btn('🔄 Refresh', 'sy:menu')], [backBtn()]]));
};
