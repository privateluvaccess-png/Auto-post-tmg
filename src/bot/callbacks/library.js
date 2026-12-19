'use strict';
const imagesSvc = require('../../modules/images/images.service');
const collectionsSvc = require('../../modules/collections/collections.service');
const { sendMedia } = require('../../modules/publishing/media');
const imagesRepo = require('../../repositories/images.repository');
const stateRouter = require('../../modules/admin/stateRouter');
const { collectionPicker } = require('../../modules/admin/pickers');
const { MEDIA_ICON, IMAGE_STATUS_ICON } = require('../../modules/admin/format');
const { show, reply } = require('../../utilities/ui');
const { btn, build, backBtn } = require('../../utilities/keyboard');
const { parseNumber, parseRange } = require('../../utilities/parse');

async function menu(ctx) {
  const s = await imagesSvc.stats();
  const text = `<b>🖼 Image Library</b>\nTotal: <b>${s.total}</b>\nUsable: ${s.active}\nMissing/unusable: ${s.missing}\nNot in any collection: ${s.unassigned}`;
  return show(ctx, text, build([
    [btn('🔍 View image by number', 'lib:view'), btn('📄 Browse list', 'lib:browse:0')],
    [btn('🗑 Remove by number range', 'lib:rmrange'), btn('🧹 Remove missing images', 'lib:rmmiss')],
    [btn('📤 Upload more', 'up:menu')],
    [backBtn()],
  ]));
}

async function browse(ctx, p) {
  const r = await imagesSvc.page(p);
  const lines = r.rows.map((i) => `#${i.number} ${MEDIA_ICON[i.media_type] || ''} ${IMAGE_STATUS_ICON[i.status] || ''}`);
  const nav = [];
  if (p > 0) nav.push(btn('⬅️ Prev', `lib:browse:${p - 1}`));
  if (p < r.pages - 1) nav.push(btn('Next ➡️', `lib:browse:${p + 1}`));
  const text = `<b>📄 Library</b> — page ${p + 1}/${r.pages} (${r.total} images)\n\n${lines.join('\n') || 'Empty.'}`;
  return show(ctx, text, build([nav, [btn('🔍 View one', 'lib:view')], [backBtn('lib:menu')]].filter((x) => x.length)));
}

async function viewImage(ctx, n) {
  const img = await imagesSvc.getByNumber(n);
  if (!img) return reply(ctx, `⚠️ No image #${n}.`, build([[backBtn('lib:menu')]]));
  const kb = build([[btn('➕ Add to collection', `lib:addto:${n}`), btn('🗑 Remove', `lib:rm:${n}`)], [backBtn('lib:menu')]]);
  try {
    await sendMedia(ctx.api, ctx.chat.id, img.media_type, img.file_id, { caption: `Image #${img.number} · ${img.media_type} · ${img.status}`, reply_markup: kb });
  } catch (err) {
    if (err.error_code === 400) await imagesRepo.setStatus(img.id, 'missing');
    return reply(ctx, `⚠️ Image #${n} could not be displayed (file unavailable). It was marked missing.`, build([[btn('🗑 Remove', `lib:rm:${n}`)], [backBtn('lib:menu')]]));
  }
}

stateRouter.register('await_image_number', async (ctx) => {
  const n = parseNumber(ctx.message.text);
  if (!n) return reply(ctx, 'Please send just the image number, e.g. <code>12</code>.');
  await stateRouter.clearState(ctx);
  return viewImage(ctx, n);
});
stateRouter.register('await_rm_range', async (ctx) => {
  const r = parseRange(ctx.message.text);
  if (!r) return reply(ctx, 'Send a range like <code>10-50</code> (or one number).');
  await stateRouter.clearState(ctx);
  return reply(ctx, `Remove images <b>#${r.from}–#${r.to}</b> from the library (and all collections)? Posts already in channels stay.`,
    build([[btn('✅ Yes, remove', `lib:rmrangec:${r.from}:${r.to}`), btn('Cancel', 'lib:menu')]]));
});

module.exports = async function library(ctx, action, args) {
  switch (action) {
    case 'menu': return menu(ctx);
    case 'browse': return browse(ctx, Number(args[0]) || 0);
    case 'view':
      await stateRouter.setState(ctx, 'await_image_number');
      return show(ctx, 'Send the image number you want to view (e.g. <code>12</code>).', build([[backBtn('lib:menu', '❌ Cancel')]]));
    case 'rm': return show(ctx, `Remove image <b>#${args[0]}</b> from the library and all collections? Posts already in channels stay.`, build([[btn('✅ Yes, remove', `lib:rmc:${args[0]}`), btn('Cancel', 'lib:menu')]]));
    case 'rmc': {
      const ok = await imagesSvc.removeByNumber(Number(args[0]));
      return show(ctx, ok ? `🗑 Image #${args[0]} removed.` : '⚠️ Image not found.', build([[backBtn('lib:menu')]]));
    }
    case 'rmrange':
      await stateRouter.setState(ctx, 'await_rm_range');
      return show(ctx, 'Send the range of image numbers to remove, e.g. <code>10-50</code>.', build([[backBtn('lib:menu', '❌ Cancel')]]));
    case 'rmrangec': {
      const n = await imagesSvc.removeRange(Number(args[0]), Number(args[1]));
      return show(ctx, `🗑 Removed ${n} images.`, build([[backBtn('lib:menu')]]));
    }
    case 'rmmiss': return show(ctx, 'Remove all images marked <b>missing</b>?', build([[btn('✅ Yes', 'lib:rmmissc'), btn('Cancel', 'lib:menu')]]));
    case 'rmmissc': {
      const n = await imagesSvc.removeMissing();
      return show(ctx, `🧹 Removed ${n} missing images.`, build([[backBtn('lib:menu')]]));
    }
    case 'addto': {
      const p = await collectionPicker({ title: `Add image #${args[0]} to which collection?`, make: (no) => `lib:addc:${args[0]}:${no}`, back: 'lib:menu' });
      return show(ctx, p.text, p.keyboard);
    }
    case 'addc': {
      const col = await collectionsSvc.getByNumber(Number(args[1]));
      if (!col) return show(ctx, '⚠️ Collection not found.', build([[backBtn('lib:menu')]]));
      const ok = await collectionsSvc.addImageByNumber(col, Number(args[0]));
      return show(ctx, ok ? `✅ Image #${args[0]} added to <b>${col.name}</b>.` : '⚠️ Image not found.', build([[backBtn('lib:menu')]]));
    }
    default: return undefined;
  }
};
