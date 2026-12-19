'use strict';
const channelsSvc = require('../../modules/channels/channels.service');
const controls = require('../../modules/scheduler/controls.service');
const { channelPicker, notFound } = require('../../modules/admin/pickers');
const { channelLabel } = require('../../modules/admin/format');
const { show } = require('../../utilities/ui');
const { btn, build, backBtn } = require('../../utilities/keyboard');

const TITLES = { start: '▶️ Start Posting', pause: '⏸ Pause Posting', resume: '⏯ Resume Posting', skip: '⏭ Skip Image', restart: '🔄 Restart Collection' };
const ALL_LABEL = { start: '▶️ Start ALL channels', pause: '⏸ Pause ALL channels', resume: '⏯ Resume ALL channels' };

module.exports = async function posting(ctx, action, args) {
  const [act, target] = action === 'pick' ? [args[0], null] : [args[0], args[1]];
  if (!TITLES[act]) return undefined;

  if (action === 'pick') {
    const p = await channelPicker({
      title: TITLES[act], make: (n) => `po:do:${act}:${n}`,
      all: ALL_LABEL[act] ? { label: ALL_LABEL[act], data: `po:do:${act}:all` } : null,
    });
    return show(ctx, p.text, p.keyboard);
  }

  if (target === 'all') {
    const lines = await controls.applyToAll(act);
    return show(ctx, `<b>${TITLES[act]}</b>\n\n${lines.join('\n') || 'No channels.'}`, build([[backBtn()]]));
  }

  const ch = await channelsSvc.getByNumber(Number(target));
  if (!ch) return show(ctx, notFound('Channel'), build([[backBtn()]]));

  if (act === 'restart' && action === 'do') {
    return show(ctx, `Restart <b>${channelLabel(ch)}</b> from the first image? Posting history is kept.`,
      build([[btn('✅ Yes, restart', `po:go:restart:${ch.number}`), btn('Cancel', `ch:open:${ch.number}`)]]));
  }
  const r = await controls.ACTIONS[act](ch);
  return show(ctx, `${r.ok ? '✅' : '⚠️'} <b>${channelLabel(ch)}</b>: ${r.message}`, build([[btn('Open channel', `ch:open:${ch.number}`)], [backBtn()]]));
};
