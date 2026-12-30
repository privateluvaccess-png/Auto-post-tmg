'use strict';
const collectionsSvc = require('../../modules/collections/collections.service');
const sessions = require('../../repositories/uploadSessions.repository');
const stateRouter = require('../../modules/admin/stateRouter');
const { notFound } = require('../../modules/admin/pickers');
const { MEDIA_ICON, IMAGE_STATUS_ICON } = require('../../modules/admin/format');
const { show, reply } = require('../../utilities/ui');
const { btn, build, chunk, backBtn } = require('../../utilities/keyboard');
const { escapeHtml: h } = require('../../utilities/html');
const { parseRange } = require('../../utilities/parse');

async function menu(ctx) {
  const list = await collectionsSvc.overview();
  const rows = [...chunk(list.slice(0, 40).map((c) => btn(`📁 #${c.number} ${c.name} (${c.active})`, `col:open:${c.number}`)), 1), [btn('➕ New collection', 'col:new')], [backBtn()]];
  const text = `<b>📁 Collections</b>\n${list.length ? 'Tap one to manage it.' : 'No collections yet. Create your first one.'}`;
  return show(ctx, text, build(rows));
}

async function open(ctx, no, notice = '') {
  const col = await collectionsSvc.getByNumber(no);
  if (!col) return show(ctx, notFound('Collection'), build([[backBtn('col:menu')]]));
  const d = await collectionsSvc.details(col);
  const used = d.usedBy.length ? d.usedBy.map((c) => h(c.title || c.username || `#${c.number}`)).join(', ') : 'none';
  const text = `${notice}<b>📁 ${h(col.name)}</b> (#${col.number})\nImages: <b>${d.total}</b>\nUsed by channels: ${used}`;
  return show(ctx, text, build([
    [btn('⭐ Paid media', `pm:open:${no}`)],
    [btn('📤 Add images here', `col:upload:${no}`), btn('📄 Browse', `col:imgs:${no}:0`)],
    [btn('✏️ Rename', `col:rename:${no}`), btn('➖ Remove image #', `col:rmimg:${no}`)],
    [btn('🧹 Empty collection', `col:clear:${no}`), btn('🗑 Delete', `col:del:${no}`)],
    [backBtn('col:menu')],
  ]));
}

async function browse(ctx, no, p) {
  const col = await collectionsSvc.getByNumber(no);
  if (!col) return show(ctx, notFound('Collection'), build([[backBtn('col:menu')]]));
  const r = await collectionsSvc.page(col, p);
  const lines = r.rows.filter((x) => x.images).map((x) => `${x.position}. #${x.images.number} ${MEDIA_ICON[x.images.media_type] || ''} ${IMAGE_STATUS_ICON[x.images.status] || ''}`);
  const nav = [];
  if (p > 0) nav.push(btn('⬅️ Prev', `col:imgs:${no}:${p - 1}`));
  if (p < r.pages - 1) nav.push(btn('Next ➡️', `col:imgs:${no}:${p + 1}`));
  const text = `<b>📁 ${h(col.name)}</b> — page ${p + 1}/${r.pages} (${r.total})\n<i>position. #image-number</i>\n\n${lines.join('\n') || 'Empty.'}`;
  return show(ctx, text, build([nav, [backBtn(`col:open:${no}`)]].filter((x) => x.length)));
}

stateRouter.register('await_collection_name', async (ctx) => {
  const r = await collectionsSvc.create(ctx.message.text);
  if (!r.ok) return reply(ctx, `⚠️ ${r.error} Try another name.`);
  await stateRouter.clearState(ctx);
  return reply(ctx, `✅ Collection <b>${h(r.collection.name)}</b> created (#${r.collection.number}).`, build([[btn('Open it', `col:open:${r.collection.number}`)], [backBtn('col:menu')]]));
});
stateRouter.register('await_collection_rename', async (ctx, p) => {
  const col = await collectionsSvc.getByNumber(p.no);
  if (!col) { await stateRouter.clearState(ctx); return reply(ctx, notFound('Collection')); }
  const r = await collectionsSvc.rename(col, ctx.message.text);
  if (!r.ok) return reply(ctx, `⚠️ ${r.error}`);
  await stateRouter.clearState(ctx);
  return reply(ctx, '✅ Renamed.', build([[btn('Open', `col:open:${p.no}`)]]));
});
stateRouter.register('await_collection_rmimg', async (ctx, p) => {
  const col = await collectionsSvc.getByNumber(p.no);
  const range = parseRange(ctx.message.text);
  if (!col || !range) return reply(ctx, 'Send an image number like <code>12</code> or a range like <code>10-20</code>.');
  let removed = 0;
  for (let n = range.from; n <= Math.min(range.to, range.from + 999); n += 1) if (await collectionsSvc.removeImageByNumber(col, n)) removed += 1;
  await stateRouter.clearState(ctx);
  return reply(ctx, `✅ Removed ${removed} image(s) from this collection (they stay in the library).`, build([[btn('Open', `col:open:${p.no}`)]]));
});

module.exports = async function collections(ctx, action, args) {
  const no = Number(args[0]);
  switch (action) {
    case 'menu': return menu(ctx);
    case 'new':
      await stateRouter.setState(ctx, 'await_collection_name');
      return show(ctx, 'Send a name for the new collection (max 50 characters).', build([[backBtn('col:menu', '❌ Cancel')]]));
    case 'open': return open(ctx, no);
    case 'imgs': return browse(ctx, no, Number(args[1]) || 0);
    case 'upload': {
      const col = await collectionsSvc.getByNumber(no);
      if (!col) return show(ctx, notFound('Collection'), build([[backBtn('col:menu')]]));
      await sessions.setTarget(ctx.from.id, col.id);
      return show(ctx, `📤 Ready! Send images now and they will be added to <b>${h(col.name)}</b>.`, build([[btn('Done', `col:open:${no}`)]]));
    }
    case 'rename':
      await stateRouter.setState(ctx, 'await_collection_rename', { no });
      return show(ctx, 'Send the new name.', build([[backBtn(`col:open:${no}`, '❌ Cancel')]]));
    case 'rmimg':
      await stateRouter.setState(ctx, 'await_collection_rmimg', { no });
      return show(ctx, 'Send the image number (or range like <code>10-20</code>) to remove from this collection. The images stay in the library.', build([[backBtn(`col:open:${no}`, '❌ Cancel')]]));
    case 'clear': return show(ctx, 'Remove ALL images from this collection? (They stay in the library.)', build([[btn('✅ Yes, empty it', `col:clearc:${no}`), btn('Cancel', `col:open:${no}`)]]));
    case 'clearc': {
      const col = await collectionsSvc.getByNumber(no);
      if (col) await collectionsSvc.clear(col);
      return open(ctx, no, '🧹 Emptied.\n\n');
    }
    case 'del': return show(ctx, 'Delete this collection? Images stay in the library; channels using it lose it.', build([[btn('✅ Yes, delete', `col:delc:${no}`), btn('Cancel', `col:open:${no}`)]]));
    case 'delc': {
      const col = await collectionsSvc.getByNumber(no);
      if (col) await collectionsSvc.remove(col);
      return menu(ctx);
    }
    default: return undefined;
  }
};
