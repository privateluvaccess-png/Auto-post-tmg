'use strict';
/** "YouTube Automation" admin screens. */
const repo = require('../../repositories/youtube.repository');
const channels = require('../../repositories/channels.repository');
const auth = require('../../modules/youtube/auth');
const { youtubeConfig } = require('../../modules/youtube/config');
const { channelPicker } = require('../../modules/admin/pickers');
const { show, reply } = require('../../utilities/ui');
const { btn, build, chunk, backBtn } = require('../../utilities/keyboard');
const { escapeHtml } = require('../../utilities/html');

const HOURS = [1, 6, 12, 24, 48, 72, 168];
const PRIVACY = ['private', 'unlisted', 'public'];
const ICON = { queued: '🕒', uploading: '⬆️', processing: '⚙️', waiting: '✅', failed: '❌' };
let connecting = false;

async function home(ctx) {
  const s = await repo.settings();
  const account = s.auth_error ? `⚠️ ${s.auth_error}` : s.refresh_token ? `✅ ${s.channel_title}` : 'not connected';
  const text = `<b>📺 YouTube Automation</b>\nStatus: ${s.enabled ? '🟢 enabled' : '⚪️ disabled'}\n` +
    `YouTube channel: ${escapeHtml(account)}\nTelegram source: ${escapeHtml(s.source_title || 'not selected')}\n` +
    `Visibility: ${s.privacy}\nDelete Telegram post after: ${s.delete_after_hours}h`;
  return show(ctx, text, build([
    [btn(s.refresh_token ? '🔁 Change YouTube account' : '🔗 Connect YouTube', 'yt:connect')],
    [btn(s.enabled ? '⏸ Disable' : '▶️ Enable', 'yt:toggle'), btn('📣 Source channel', 'yt:src')],
    [btn('👁 Visibility', 'yt:priv'), btn('⏱ Delete after', 'yt:hours')],
    [btn('📋 Upload status', 'yt:jobs')],
    ...(s.refresh_token ? [[btn('🔌 Disconnect', 'yt:disconnect')]] : []),
    [backBtn()],
  ]));
}

async function connect(ctx) {
  if (connecting) return reply(ctx, 'A connection is already waiting for approval.');
  connecting = true;
  let flow;
  try { flow = await auth.connect(); } catch (err) { connecting = false; return reply(ctx, `⚠️ ${escapeHtml(err.message)}`); }
  // Not awaited: waiting here would block all other bot updates.
  flow.done()
    .then((title) => reply(ctx, `✅ Connected to <b>${escapeHtml(title)}</b>`, build([[btn('📺 Open', 'yt:menu')]])))
    .catch((err) => reply(ctx, `⚠️ Not connected: ${escapeHtml(err.message)}`))
    .catch(() => {})
    .finally(() => { connecting = false; });
  return reply(ctx, `1. Open ${escapeHtml(flow.url)}\n2. Enter <code>${escapeHtml(flow.code)}</code>\n3. Choose the Google account and <b>YouTube channel</b> to upload to.`);
}

async function jobs(ctx) {
  const list = await repo.recent();
  const lines = list.map((j) => `${ICON[j.status]} #${j.id} ${escapeHtml(j.title.slice(0, 40))} — ${j.status === 'waiting' ? 'uploaded' : j.status}` +
    (j.video_id ? ` https://youtu.be/${j.video_id}` : '') + (j.last_error ? `\n<i>${escapeHtml(j.last_error.slice(0, 120))}</i>` : ''));
  const retries = list.filter((j) => j.status === 'failed').map((j) => btn(`🔄 Retry #${j.id}`, `yt:retry:${j.id}`));
  return show(ctx, `<b>📋 Recent uploads</b>\n${lines.join('\n') || 'None pending.'}`,
    build([...chunk(retries, 2), [btn('🔄 Refresh', 'yt:jobs'), backBtn('yt:menu')]]));
}

module.exports = async function youtube(ctx, action, args) {
  const { missing } = youtubeConfig();
  if (missing.length) return show(ctx, `<b>📺 YouTube Automation</b>\nAdd these environment variables, then redeploy:\n${missing.join('\n')}`, build([[backBtn()]]));

  if (action === 'connect') return connect(ctx);
  if (action === 'jobs') return jobs(ctx);
  if (action === 'retry') { await repo.retry(Number(args[0])); return jobs(ctx); }
  if (action === 'src') {
    const p = await channelPicker({ title: 'YouTube source channel', make: (n) => `yt:setsrc:${n}`, back: 'yt:menu' });
    return show(ctx, p.text, p.keyboard);
  }
  if (action === 'hours') {
    return show(ctx, '<b>Delete the Telegram post after:</b>',
      build([...chunk(HOURS.map((h) => btn(`${h}h`, `yt:sethours:${h}`)), 4), [backBtn('yt:menu')]]));
  }

  const s = await repo.settings();
  if (action === 'toggle') {
    if (!s.enabled && (!s.refresh_token || !s.source_chat_id)) return reply(ctx, 'Connect YouTube and select a source channel first.');
    await repo.saveSettings({ enabled: !s.enabled });
  }
  if (action === 'priv') await repo.saveSettings({ privacy: PRIVACY[(PRIVACY.indexOf(s.privacy) + 1) % PRIVACY.length] });
  if (action === 'sethours' && HOURS.includes(Number(args[0]))) await repo.saveSettings({ delete_after_hours: Number(args[0]) });
  if (action === 'setsrc') {
    const c = await channels.getByNumber(Number(args[0]));
    if (c) await repo.saveSettings({ source_chat_id: c.telegram_chat_id, source_title: c.title || c.username || `Channel ${c.number}` });
  }
  if (action === 'disconnect') await auth.disconnect();
  return home(ctx);
};
