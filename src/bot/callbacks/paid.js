'use strict';
/** Admin screens for paid collections. Callback data: pm:action:collectionNo[:arg] */
const repo = require('../../repositories/paid.repository');
const collectionsSvc = require('../../modules/collections/collections.service');
const channelsSvc = require('../../modules/channels/channels.service');
const stateRouter = require('../../modules/admin/stateRouter');
const { notFound } = require('../../modules/admin/pickers');
const { show, reply } = require('../../utilities/ui');
const { btn, build, chunk, backBtn } = require('../../utilities/keyboard');
const { escapeHtml: h } = require('../../utilities/html');
const { formatDuration, parseDuration } = require('../../utilities/duration');
const { formatDateTime } = require('../../utilities/time');

const NEXT_MODE = { manual: 'sequential', sequential: 'random', random: 'manual' };

function parsePrices(text) {
  const parts = String(text || '').split(/[\s,;>→]+/).filter(Boolean);
  const list = parts.map(Number);
  return list.length && list.length <= 50 && list.every((n) => Number.isInteger(n) && n >= 1 && n <= 25000) ? list : null;
}

const priceLine = (s, k) => (s[`${k}_mode`] === 'manual'
  ? `manual ${s[`${k}_fixed`] ? `${s[`${k}_fixed`]} ⭐` : '<b>not set</b>'}`
  : `${s[`${k}_mode`]} [${s[`${k}_prices`].join(', ') || '<b>empty</b>'}]`);

async function screen(ctx, col, notice = '') {
  const s = await repo.getSettings(col.id);
  const [st, ids] = await Promise.all([repo.stats(col.id), repo.channelIds(col.id)]);
  const no = col.number;
  const state = !s.enabled ? 'OFF (new media posts free)' : s.paused ? 'ON, publishing paused' : 'ON';
  const group = s.group_mode === 'fixed' ? `fixed ${s.fixed_size}` : `random of ${s.group_sizes.join('/')}`;
  const text = `${notice}<b>⭐ Paid media: ${h(col.name)}</b>\nPaid: <b>${state}</b>\n` +
    `Photos: ${group} · videos: one at a time\nPhoto price: ${priceLine(s, 'photo')}\nVideo price: ${priceLine(s, 'video')}\n` +
    `Channels: <b>${ids.length}</b> · every ${formatDuration(s.interval_seconds)}\nAuto-delete: ${s.autodelete_seconds ? formatDuration(s.autodelete_seconds) : 'off'}\n\n` +
    `Media: ${st.photos} photos, ${st.videos} videos${st.ineligible ? `, ${st.ineligible} not eligible` : ''}\n` +
    `Queue: ${st.photos + st.videos - st.waiting} posted once or more, <b>${st.waiting}</b> waiting\n` +
    `Published posts: ${st.published}\n` +
    `${s.enabled && !s.paused ? `Next post: ${formatDateTime(s.next_run_at)}\n` : ''}` +
    `${st.problems ? `⚠️ ${st.problems} delivery problem(s)\n` : ''}${s.last_error ? `⚠️ ${h(s.last_error)}` : ''}`;
  const rows = [
    [btn(s.enabled ? '🟢 Paid: ON' : '⚪ Paid: OFF', `pm:toggle:${no}`), btn(s.paused ? '▶️ Resume' : '⏸ Pause', `pm:pause:${no}`)],
    [btn('🧩 Grouping', `pm:group:${no}`)],
    [btn('🖼 Photo price', `pm:price:${no}:photo`), btn('🎬 Video price', `pm:price:${no}:video`)],
    [btn('📣 Channels', `pm:chans:${no}`), btn('⏱ Interval', `pm:int:${no}`)],
    [btn('🗑 Auto-delete', `pm:del:${no}`)],
  ];
  if (st.problems) rows.push([btn('🔁 Retry failed posts', `pm:retry:${no}`)]);
  rows.push([btn('🔄 Refresh', `pm:open:${no}`), backBtn(`col:open:${no}`)]);
  return show(ctx, text, build(rows));
}

async function groupScreen(ctx, col) {
  const s = await repo.getSettings(col.id);
  const no = col.number;
  const sizes = [3, 4, 5].map((n) => {
    const on = s.group_mode === 'fixed' ? s.fixed_size === n : s.group_sizes.includes(n);
    return btn(`${on ? '✅' : '⬜'} ${n} pictures`, `pm:size:${no}:${n}`);
  });
  return show(ctx, `<b>🧩 Photo grouping</b>\n${s.group_mode === 'fixed' ? 'Pick ONE size.' : 'Tick every size the bot may choose.'}\nUpload order is never shuffled.`,
    build([[btn(`Mode: ${s.group_mode} (tap to switch)`, `pm:gmode:${no}`)], sizes, [backBtn(`pm:open:${no}`)]]));
}

async function priceScreen(ctx, col, kind) {
  const s = await repo.getSettings(col.id);
  const no = col.number;
  return show(ctx, `<b>${kind === 'photo' ? '🖼 Photo (per album)' : '🎬 Video'} price</b>\n${priceLine(s, kind)}`, build([
    [btn(`Mode: ${s[`${kind}_mode`]} (tap to switch)`, `pm:pmode:${no}:${kind}`)],
    [btn('✍️ Fixed price', `pm:fixed:${no}:${kind}`), btn('📋 Price list', `pm:list:${no}:${kind}`)],
    [backBtn(`pm:open:${no}`)],
  ]));
}

async function channelScreen(ctx, col) {
  const [all, ids] = await Promise.all([channelsSvc.listWithStatus(), repo.channelIds(col.id)]);
  const set = new Set(ids);
  const rows = all.map((c) => [btn(`${set.has(c.id) ? '✅' : '⬜'} ${channelsSvc.label(c)}`, `pm:chan:${col.number}:${c.number}`)]);
  rows.push([backBtn(`pm:open:${col.number}`)]);
  return show(ctx, all.length ? '<b>📣 Paid channels</b>\nOnly ticked channels receive this collection’s paid posts.' : 'No channels connected yet.', build(rows));
}

async function fromState(ctx, p) {
  const col = await collectionsSvc.getByNumber(p.no);
  if (!col) { await stateRouter.clearState(ctx); await reply(ctx, notFound('Collection')); }
  return col;
}
const saved = async (ctx, col) => {
  await stateRouter.clearState(ctx);
  return reply(ctx, '✅ Saved.', build([[btn('Back to paid settings', `pm:open:${col.number}`)]]));
};

stateRouter.register('await_pm_fixed', async (ctx, p) => {
  const list = parsePrices(ctx.message.text);
  if (!list || list.length !== 1) return reply(ctx, 'Send one whole number from 1 to 25000.');
  const col = await fromState(ctx, p);
  if (!col) return undefined;
  await repo.update(col.id, { [`${p.kind}_fixed`]: list[0], last_error: null });
  return saved(ctx, col);
});
stateRouter.register('await_pm_list', async (ctx, p) => {
  const list = parsePrices(ctx.message.text);
  if (!list) return reply(ctx, 'Send prices like <code>500, 300, 700, 200, 1000</code> (1 to 25000, no commas inside a number).');
  const col = await fromState(ctx, p);
  if (!col) return undefined;
  await repo.update(col.id, { [`${p.kind}_prices`]: list, [`${p.kind}_index`]: 0, last_error: null });
  return saved(ctx, col);
});
stateRouter.register('await_pm_interval', async (ctx, p) => {
  const secs = parseDuration(ctx.message.text);
  if (!secs || secs < 60 || secs > 30 * 86400) return reply(ctx, 'Send e.g. <code>45m</code>, <code>6h</code> or <code>1d</code> (1 minute to 30 days).');
  const col = await fromState(ctx, p);
  if (!col) return undefined;
  await repo.update(col.id, { interval_seconds: secs, next_run_at: new Date(Date.now() + secs * 1000).toISOString() });
  return saved(ctx, col);
});
stateRouter.register('await_pm_delete', async (ctx, p) => {
  const text = String(ctx.message.text || '').trim();
  const hours = Number(text);
  if (!/^\d+$/.test(text) || hours < 1 || hours > 8760) return reply(ctx, 'Send a number of hours, e.g. <code>36</code>.');
  const col = await fromState(ctx, p);
  if (!col) return undefined;
  await repo.update(col.id, { autodelete_seconds: hours * 3600 });
  return saved(ctx, col);
});

module.exports = async function paid(ctx, action, args) {
  const col = await collectionsSvc.getByNumber(Number(args[0]));
  if (!col) return show(ctx, notFound('Collection'), build([[backBtn('col:menu')]]));
  const no = col.number;
  const arg = args[1];
  const ask = async (state, payload, text) => {
    await stateRouter.setState(ctx, state, { no, ...payload });
    return show(ctx, text, build([[backBtn(`pm:open:${no}`, '❌ Cancel')]]));
  };
  const kind = arg === 'video' ? 'video' : 'photo';

  switch (action) {
    case 'open': return screen(ctx, col);
    case 'toggle': {
      const s = await repo.getSettings(col.id);
      if (s.enabled) return show(ctx, 'Turn paid OFF? New (never sold) media in this collection can then be posted <b>free</b> by normal posting. Media already sold stays paid.',
        build([[btn('✅ Yes, turn off', `pm:off:${no}`), btn('Cancel', `pm:open:${no}`)]]));
      await repo.update(col.id, { enabled: true, paused: false, next_run_at: new Date().toISOString() });
      return screen(ctx, col, '✅ Paid ON. This media is now blocked from free posting.\n\n');
    }
    case 'off': await repo.update(col.id, { enabled: false }); return screen(ctx, col);
    case 'pause': {
      const s = await repo.getSettings(col.id);
      await repo.update(col.id, { paused: !s.paused, next_run_at: new Date().toISOString() });
      return screen(ctx, col);
    }
    case 'group': return groupScreen(ctx, col);
    case 'gmode': {
      const s = await repo.getSettings(col.id);
      await repo.update(col.id, { group_mode: s.group_mode === 'fixed' ? 'random' : 'fixed' });
      return groupScreen(ctx, col);
    }
    case 'size': {
      const n = Number(arg);
      const s = await repo.getSettings(col.id);
      if (![3, 4, 5].includes(n)) return undefined;
      if (s.group_mode === 'fixed') await repo.update(col.id, { fixed_size: n });
      else {
        const next = s.group_sizes.includes(n) ? s.group_sizes.filter((x) => x !== n) : [...s.group_sizes, n].sort();
        if (next.length) await repo.update(col.id, { group_sizes: next });
      }
      return groupScreen(ctx, col);
    }
    case 'price': return priceScreen(ctx, col, kind);
    case 'pmode': {
      const s = await repo.getSettings(col.id);
      await repo.update(col.id, { [`${kind}_mode`]: NEXT_MODE[s[`${kind}_mode`]], last_error: null });
      return priceScreen(ctx, col, kind);
    }
    case 'fixed': return ask('await_pm_fixed', { kind }, `Send the fixed ${kind} price in Stars.`);
    case 'list': return ask('await_pm_list', { kind }, `Send your approved ${kind} prices in order, e.g. <code>500, 300, 700, 200, 1000</code>.`);
    case 'chans': return channelScreen(ctx, col);
    case 'chan': {
      const ch = await channelsSvc.getByNumber(Number(arg));
      if (ch) {
        const ids = await repo.channelIds(col.id);
        if (ids.includes(ch.id)) await repo.removeChannel(col.id, ch.id);
        else await repo.addChannel(col.id, ch.id);
      }
      return channelScreen(ctx, col);
    }
    case 'int': return ask('await_pm_interval', {}, 'How often should a paid post go out? e.g. <code>45m</code>, <code>6h</code>, <code>1d</code>.');
    case 'del': return show(ctx, '<b>🗑 Auto-delete paid posts</b>\nApplies to future posts. The bot needs “Delete messages”. Telegram documents a 48-hour limit on deleting, so longer delays may be refused (you will be alerted).', build([
      [btn('Off', `pm:dset:${no}:0`), btn('24h', `pm:dset:${no}:86400`), btn('48h', `pm:dset:${no}:172800`)],
      [btn('72h', `pm:dset:${no}:259200`), btn('7 days', `pm:dset:${no}:604800`), btn('Custom hours', `pm:dcustom:${no}`)],
      [backBtn(`pm:open:${no}`)],
    ]));
    case 'dset': await repo.update(col.id, { autodelete_seconds: Number(arg) || null }); return screen(ctx, col, '✅ Saved.\n\n');
    case 'dcustom': return ask('await_pm_delete', {}, 'Send the number of hours posts should stay.');
    case 'retry': return show(ctx, 'Retry failed and unconfirmed posts? First check the channel: an unconfirmed post may already be there.',
      build([[btn('✅ Retry', `pm:retryc:${no}`), btn('Cancel', `pm:open:${no}`)]]));
    case 'retryc': {
      const rows = await repo.retryFailed(col.id);
      return screen(ctx, col, `🔁 Queued ${rows.length} again (same media and price).\n\n`);
    }
    default: return undefined;
  }
};
module.exports.parsePrices = parsePrices;
