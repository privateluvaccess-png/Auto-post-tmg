'use strict';
const channelsSvc = require('../../modules/channels/channels.service');
const intervals = require('../../modules/scheduler/intervals.service');
const stateRouter = require('../../modules/admin/stateRouter');
const { channelPicker, notFound } = require('../../modules/admin/pickers');
const { channelLabel } = require('../../modules/admin/format');
const { show, reply } = require('../../utilities/ui');
const { btn, build, chunk, backBtn } = require('../../utilities/keyboard');
const { formatDuration, parseDuration } = require('../../utilities/duration');

async function screen(ctx, no, notice = '') {
  const ch = await channelsSvc.getByNumber(no);
  if (!ch) return show(ctx, notFound('Channel'), build([[backBtn('iv:menu')]]));
  const d = await channelsSvc.getDetails(ch);
  const rows = chunk(intervals.PRESETS.map((s) => btn(`${d.settings.interval_seconds === s ? '✅ ' : ''}${formatDuration(s)}`, `iv:set:${no}:${s}`)), 4);
  rows.push([btn('✍️ Custom', `iv:custom:${no}`)], [backBtn(`ch:open:${no}`)]);
  return show(ctx, `${notice}<b>⏱ Posting interval — ${channelLabel(ch)}</b>\nCurrent: <b>${formatDuration(d.settings.interval_seconds)}</b>\nApplies to future posts.`, build(rows));
}

stateRouter.register('await_interval', async (ctx, p) => {
  const secs = parseDuration(ctx.message.text);
  if (!secs) return reply(ctx, 'Send a duration like <code>15</code> (minutes), <code>45m</code>, <code>3h</code> or <code>1h30m</code>.');
  const ch = await channelsSvc.getByNumber(p.no);
  if (!ch) return reply(ctx, notFound('Channel'));
  const r = await intervals.setInterval(ch, secs);
  if (!r.ok) return reply(ctx, `⚠️ ${r.error}`);
  await stateRouter.clearState(ctx);
  return reply(ctx, `✅ Interval set to <b>${formatDuration(secs)}</b>.`, build([[btn('Open channel', `ch:open:${p.no}`)]]));
});

module.exports = async function interval(ctx, action, args) {
  const no = Number(args[0]);
  switch (action) {
    case 'menu': { const p = await channelPicker({ title: '⏱ Set Posting Interval', make: (n) => `iv:ch:${n}` }); return show(ctx, p.text, p.keyboard); }
    case 'ch': return screen(ctx, no);
    case 'set': {
      const ch = await channelsSvc.getByNumber(no);
      if (!ch) return show(ctx, notFound('Channel'), build([[backBtn('iv:menu')]]));
      const r = await intervals.setInterval(ch, Number(args[1]));
      return screen(ctx, no, r.ok ? '✅ Saved.\n\n' : `⚠️ ${r.error}\n\n`);
    }
    case 'custom':
      await stateRouter.setState(ctx, 'await_interval', { no });
      return show(ctx, 'Send your custom interval, e.g. <code>15</code> (minutes), <code>45m</code>, <code>3h</code>, <code>1h30m</code>. Minimum 1 minute.', build([[backBtn(`iv:ch:${no}`, '❌ Cancel')]]));
    default: return undefined;
  }
};
