'use strict';
const collectionsSvc = require('../../modules/collections/collections.service');
const assignSvc = require('../../modules/collections/assign.service');
const stateRouter = require('../../modules/admin/stateRouter');
const { collectionPicker, notFound } = require('../../modules/admin/pickers');
const { show, reply } = require('../../utilities/ui');
const { btn, build, backBtn } = require('../../utilities/keyboard');
const { escapeHtml: h } = require('../../utilities/html');
const { parseRange, parseNumber } = require('../../utilities/parse');

const done = (ctx, text) => show(ctx, text, build([[btn('Assign more', 'as:menu')], [backBtn()]]));
const back = build([[backBtn('as:menu', '❌ Cancel')]]);

stateRouter.register('await_assign_range', async (ctx, p) => {
  const col = await collectionsSvc.getByNumber(p.no);
  const r = parseRange(ctx.message.text);
  if (!col) { await stateRouter.clearState(ctx); return reply(ctx, notFound('Collection')); }
  if (!r) return reply(ctx, 'Send a range like <code>1-500</code>.');
  const n = await assignSvc.assignRange(col, r.from, r.to);
  await stateRouter.clearState(ctx);
  return reply(ctx, `✅ Added <b>${n}</b> image(s) (#${r.from}–#${r.to}) to <b>${h(col.name)}</b>. Images already there were skipped.`, build([[btn('Assign more', 'as:menu')], [backBtn()]]));
});
stateRouter.register('await_assign_one', async (ctx, p) => {
  const col = await collectionsSvc.getByNumber(p.no);
  const n = parseNumber(ctx.message.text);
  if (!col) { await stateRouter.clearState(ctx); return reply(ctx, notFound('Collection')); }
  if (!n) return reply(ctx, 'Send one image number, e.g. <code>42</code>.');
  const ok = await collectionsSvc.addImageByNumber(col, n);
  if (!ok) return reply(ctx, `⚠️ No image #${n}. Try another number.`);
  await stateRouter.clearState(ctx);
  return reply(ctx, `✅ Image #${n} added to <b>${h(col.name)}</b>.`, build([[btn('Assign more', 'as:menu')], [backBtn()]]));
});

module.exports = async function assign(ctx, action, args) {
  switch (action) {
    case 'menu':
      return show(ctx, '<b>🔀 Assign Images</b>\nMove library images into collections. The same image can be in many collections.',
        build([[btn('📥 All unassigned images', 'as:un')], [btn('🔢 A number range', 'as:range')], [btn('☝️ One image by number', 'as:one')],
          [btn('📋 Copy a whole collection', 'as:copy')], [backBtn()]]));
    case 'un': { const p = await collectionPicker({ title: 'Add all unassigned images to:', make: (n) => `as:unto:${n}`, back: 'as:menu' }); return show(ctx, p.text, p.keyboard); }
    case 'unto': {
      const col = await collectionsSvc.getByNumber(Number(args[0]));
      if (!col) return show(ctx, notFound('Collection'), build([[backBtn('as:menu')]]));
      const n = await assignSvc.assignUnassigned(col);
      return done(ctx, `✅ Added <b>${n}</b> unassigned image(s) to <b>${h(col.name)}</b>.`);
    }
    case 'range': { const p = await collectionPicker({ title: 'Assign a range to which collection?', make: (n) => `as:rangeto:${n}`, back: 'as:menu' }); return show(ctx, p.text, p.keyboard); }
    case 'rangeto':
      await stateRouter.setState(ctx, 'await_assign_range', { no: Number(args[0]) });
      return show(ctx, 'Send the range of image numbers, e.g. <code>1-500</code>.', back);
    case 'one': { const p = await collectionPicker({ title: 'Assign one image to which collection?', make: (n) => `as:oneto:${n}`, back: 'as:menu' }); return show(ctx, p.text, p.keyboard); }
    case 'oneto':
      await stateRouter.setState(ctx, 'await_assign_one', { no: Number(args[0]) });
      return show(ctx, 'Send the image number, e.g. <code>42</code>.', back);
    case 'copy': { const p = await collectionPicker({ title: 'Copy FROM which collection?', make: (n) => `as:copyfrom:${n}`, back: 'as:menu' }); return show(ctx, p.text, p.keyboard); }
    case 'copyfrom': {
      const src = Number(args[0]);
      const p = await collectionPicker({ title: 'Copy INTO which collection?', make: (n) => `as:copyto:${src}:${n}`, back: 'as:menu', exclude: src });
      return show(ctx, p.text, p.keyboard);
    }
    case 'copyto': {
      const [src, dst] = await Promise.all([collectionsSvc.getByNumber(Number(args[0])), collectionsSvc.getByNumber(Number(args[1]))]);
      if (!src || !dst) return show(ctx, notFound('Collection'), build([[backBtn('as:menu')]]));
      const n = await assignSvc.copyCollection(src, dst);
      return done(ctx, `✅ Copied <b>${n}</b> image(s) from <b>${h(src.name)}</b> into <b>${h(dst.name)}</b>. No re-upload needed.`);
    }
    default: return undefined;
  }
};
