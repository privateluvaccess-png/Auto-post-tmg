'use strict';
const logsRepo = require('../../repositories/systemLogs.repository');
const { show } = require('../../utilities/ui');
const { btn, build, backBtn } = require('../../utilities/keyboard');
const { escapeHtml: h } = require('../../utilities/html');
const { formatDateTime } = require('../../utilities/time');

module.exports = async function logs(ctx, action) {
  let notice = '';
  if (action === 'clear') {
    await logsRepo.deleteOlderThan(new Date(Date.now() - 7 * 86400000).toISOString());
    notice = '🧹 Logs older than 7 days cleared.\n\n';
  }
  const rows = (await logsRepo.recent(40)).filter((r) => r.level === 'error' || r.level === 'warn').slice(0, 10);
  const lines = rows.map((r) => `${r.level === 'error' ? '❌' : '⚠️'} ${formatDateTime(r.created_at)} [${h(r.module)}] ${h(r.message).slice(0, 160)}`);
  return show(ctx, `${notice}<b>🧾 Recent errors & warnings</b>\n\n${lines.join('\n\n') || 'Nothing logged. 🎉'}`,
    build([[btn('🔄 Refresh', 'lg:menu'), btn('🧹 Clear old', 'lg:clear')], [backBtn()]]));
};
