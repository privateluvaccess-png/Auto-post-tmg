'use strict';
const sessions = require('../../repositories/uploadSessions.repository');
const collectionsSvc = require('../../modules/collections/collections.service');
const { show } = require('../../utilities/ui');
const { btn, build, chunk, backBtn } = require('../../utilities/keyboard');
const { escapeHtml: h } = require('../../utilities/html');

async function render(ctx, notice = '') {
  const targetId = await sessions.getTarget(ctx.from.id);
  const cols = await collectionsSvc.overview();
  const current = cols.find((c) => c.id === targetId);
  const where = current ? `📁 <b>${h(current.name)}</b>` : '📚 <b>General library</b> (assign later)';
  const rows = [[btn('📚 General library', 'up:target:0')], ...chunk(cols.slice(0, 40).map((c) => btn(`📁 ${c.name}`, `up:target:${c.number}`)), 2), [backBtn()]];
  const text = `${notice}<b>📤 Upload Images</b>\nDestination: ${where}\n\nJust send images to this chat now: single photos, albums, or hundreds at once. ` +
    'Duplicates are skipped automatically and every image gets a number.\n\n<i>Tip: send them as photos (not files) so Telegram keeps them fast to reuse.</i>\n\nChange destination:';
  return show(ctx, text, build(rows));
}

module.exports = async function upload(ctx, action, args) {
  if (action === 'menu') return render(ctx);
  if (action === 'target') {
    const no = Number(args[0]);
    if (!no) { await sessions.setTarget(ctx.from.id, null); return render(ctx, '✅ Destination set to the general library.\n\n'); }
    const col = await collectionsSvc.getByNumber(no);
    if (!col) return render(ctx, '⚠️ Collection not found.\n\n');
    await sessions.setTarget(ctx.from.id, col.id);
    return render(ctx, `✅ New uploads go to <b>${h(col.name)}</b>.\n\n`);
  }
};
module.exports.render = render;
