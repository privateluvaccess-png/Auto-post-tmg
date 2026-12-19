'use strict';
const channelsSvc = require('../../modules/channels/channels.service');
const collectionsSvc = require('../../modules/collections/collections.service');
const stateRouter = require('../../modules/admin/stateRouter');
const { notFound } = require('../../modules/admin/pickers');
const { statusIcon, channelLabel } = require('../../modules/admin/format');
const { show, reply } = require('../../utilities/ui');
const { btn, build, backBtn } = require('../../utilities/keyboard');
const { escapeHtml: h } = require('../../utilities/html');
const { formatDuration, parseDuration } = require('../../utilities/duration');

async function menu(ctx) {
  const list = await channelsSvc.listWithStatus();
  const rows = list.map((c) => [btn(`${statusIcon(c.schedule && c.schedule.status)} ${c.title || c.username || `Channel ${c.number}`}`, `ch:open:${c.number}`)]);
  rows.push([btn('➕ Connect a channel', 'ch:add')], [backBtn()]);
  return show(ctx, `<b>📣 Channels</b>\n${list.length ? 'Tap a channel to manage it.' : 'No channels yet.'}`, build(rows));
}

async function open(ctx, no, notice = '') {
  const ch = await channelsSvc.getByNumber(no);
  if (!ch) return show(ctx, notFound('Channel'), build([[backBtn('ch:menu')]]));
  const d = await channelsSvc.getDetails(ch);
  const s = d.settings;
  const cols = d.collections.length ? d.collections.map((c) => h(c.name)).join(', ') : '<i>none (tap Collections)</i>';
  const text = `${notice}<b>${statusIcon(d.schedule && d.schedule.status)} ${channelLabel(ch)}</b> (#${ch.number})\n` +
    `Status: <b>${d.schedule ? d.schedule.status : 'stopped'}</b>${ch.is_enabled ? '' : ' (disabled)'}\n` +
    `Collections: ${cols}\nInterval: <b>${formatDuration(s.interval_seconds)}</b> · Order: ${s.post_order} · Loop: ${s.loop_enabled ? 'on' : 'off'}\n` +
    `Link: ${s.link_url ? h(s.link_url) : '—'} · Button: ${h(s.button_text)}\nBot auto-delete: ${s.bot_delete_after_seconds ? formatDuration(s.bot_delete_after_seconds) : 'off (use Telegram’s own)'}`;
  return show(ctx, text, build([
    [btn('▶️ Start', `po:do:start:${no}`), btn('⏸ Pause', `po:do:pause:${no}`), btn('⏯ Resume', `po:do:resume:${no}`)],
    [btn('📁 Collections', `ch:cols:${no}`), btn('⏱ Interval', `iv:ch:${no}`)],
    [btn('🔗 Caption & link', `cl:ch:${no}`), btn('📊 Stats', `st:ch:${no}`)],
    [btn(`🔀 Order: ${s.post_order}`, `ch:order:${no}`), btn(`🔁 Loop: ${s.loop_enabled ? 'on' : 'off'}`, `ch:loop:${no}`)],
    [btn('🗑 Bot auto-delete', `ch:del:${no}`), btn('🔎 Check access', `ch:check:${no}`)],
    [btn(ch.is_enabled ? '🚫 Disable' : '✅ Enable', `ch:toggle:${no}`), btn('❌ Remove channel', `ch:remove:${no}`)],
    [backBtn('ch:menu')],
  ]));
}

async function collectionsScreen(ctx, no) {
  const ch = await channelsSvc.getByNumber(no);
  if (!ch) return show(ctx, notFound('Channel'), build([[backBtn('ch:menu')]]));
  const [all, linked] = await Promise.all([collectionsSvc.overview(), channelsSvc.listCollections(ch)]);
  const ids = new Set(linked.map((c) => c.id));
  const rows = all.slice(0, 40).map((c) => [btn(`${ids.has(c.id) ? '✅' : '⬜'} ${c.name} (${c.active})`, `ch:togglecol:${no}:${c.number}`)]);
  rows.push([backBtn(`ch:open:${no}`)]);
  return show(ctx, `<b>📁 Collections for ${channelLabel(ch)}</b>\nTap to add/remove. Several channels can share one collection. With several collections, they are posted one after another.`, build(rows));
}

stateRouter.register('await_channel', async (ctx) => {
  const ref = channelsSvc.refFromMessage(ctx.message);
  if (!ref) return reply(ctx, 'Send the channel as <code>@username</code>, a t.me link, or forward any post from it.');
  await ctx.api.sendChatAction(ctx.chat.id, 'typing').catch(() => {});
  const r = await channelsSvc.connect(ref);
  if (!r.ok) return reply(ctx, `⚠️ ${h(r.error)}\n\nFix it, then send the channel again (or tap /cancel).`);
  await stateRouter.clearState(ctx);
  return reply(ctx, r.created ? `✅ Connected <b>${channelLabel(r.channel)}</b>.` : `ℹ️ <b>${channelLabel(r.channel)}</b> was already connected.`,
    build([[btn('Open channel', `ch:open:${r.channel.number}`)], [backBtn('ch:menu')]]));
});
stateRouter.register('await_delete_after', async (ctx, p) => {
  const secs = parseDuration(ctx.message.text);
  if (!secs || secs < 60) return reply(ctx, 'Send a duration like <code>2h</code> or <code>90m</code> (minimum 1 minute).');
  const ch = await channelsSvc.getByNumber(p.no);
  if (!ch) return reply(ctx, notFound('Channel'));
  await channelsSvc.updateSettings(ch, { bot_delete_after_seconds: secs });
  await stateRouter.clearState(ctx);
  return reply(ctx, `✅ Bot will delete posts after ${formatDuration(secs)}.`, build([[btn('Open channel', `ch:open:${p.no}`)]]));
});

module.exports = async function channels(ctx, action, args) {
  const no = Number(args[0]);
  if (action === 'menu') return menu(ctx);
  if (action === 'add') {
    await stateRouter.setState(ctx, 'await_channel');
    return show(ctx, '<b>➕ Connect a channel</b>\n1. Open your channel > Administrators > Add the bot as admin with “Post messages” (and “Delete messages” if you use bot auto-delete).\n2. Then send me the channel <code>@username</code>, or <b>forward any post</b> from it here.',
      build([[backBtn('ch:menu', '❌ Cancel')]]));
  }
  const ch = await channelsSvc.getByNumber(no);
  if (!ch) return show(ctx, notFound('Channel'), build([[backBtn('ch:menu')]]));
  switch (action) {
    case 'open': return open(ctx, no);
    case 'cols': return collectionsScreen(ctx, no);
    case 'togglecol': {
      const col = await collectionsSvc.getByNumber(Number(args[1]));
      if (col) {
        const linked = await channelsSvc.listCollections(ch);
        if (linked.some((c) => c.id === col.id)) await channelsSvc.unlinkCollection(ch, col);
        else await channelsSvc.linkCollection(ch, col);
      }
      return collectionsScreen(ctx, no);
    }
    case 'order': {
      const d = await channelsSvc.getDetails(ch);
      await channelsSvc.updateSettings(ch, { post_order: d.settings.post_order === 'random' ? 'sequential' : 'random' });
      return open(ctx, no);
    }
    case 'loop': {
      const d = await channelsSvc.getDetails(ch);
      await channelsSvc.updateSettings(ch, { loop_enabled: !d.settings.loop_enabled });
      return open(ctx, no);
    }
    case 'toggle':
      await channelsSvc.setEnabled(ch, !ch.is_enabled);
      return open(ctx, no);
    case 'check': {
      const r = await channelsSvc.checkAccess(ch.telegram_chat_id);
      return open(ctx, no, r.ok ? '✅ Bot access is fine.\n\n' : `❌ ${h(r.reason)}\n\n`);
    }
    case 'del':
      return show(ctx, '<b>🗑 Bot-managed deletion</b>\nOptional. Leave OFF if you use Telegram’s built-in auto-delete. The bot deletes only channel posts, never your library.',
        build([[btn('Off', `ch:delset:${no}:0`), btn('1h', `ch:delset:${no}:3600`), btn('6h', `ch:delset:${no}:21600`)],
          [btn('12h', `ch:delset:${no}:43200`), btn('24h', `ch:delset:${no}:86400`), btn('Custom', `ch:delcustom:${no}`)], [backBtn(`ch:open:${no}`)]]));
    case 'delset':
      await channelsSvc.updateSettings(ch, { bot_delete_after_seconds: Number(args[1]) || null });
      return open(ctx, no, '✅ Saved. Applies to future posts.\n\n');
    case 'delcustom':
      await stateRouter.setState(ctx, 'await_delete_after', { no });
      return show(ctx, 'Send how long posts should stay, e.g. <code>3h</code> or <code>90m</code>.', build([[backBtn(`ch:open:${no}`, '❌ Cancel')]]));
    case 'remove': return show(ctx, `Remove <b>${channelLabel(ch)}</b> from the bot? Posting stops. Channel posts and your images are not deleted.`, build([[btn('✅ Yes, remove', `ch:removec:${no}`), btn('Cancel', `ch:open:${no}`)]]));
    case 'removec':
      await channelsSvc.remove(ch);
      return menu(ctx);
    default: return undefined;
  }
};
