'use strict';
/**
 * Batches upload notifications: one live-updating progress message per upload burst
 * (instead of thousands of replies), then a final summary after a quiet period.
 */
const QUIET_MS = 3000;
const UPDATE_EVERY = 20;
const batches = new Map();

function fresh(chatId) {
  return { chatId, added: 0, duplicates: 0, unsupported: 0, errors: 0, firstNo: null, lastNo: null, targetId: null, msgId: null, timer: null, lastShown: 0 };
}

function text(b, done, targetName, libraryTotal) {
  const lines = [done ? '✅ <b>Upload finished</b>' : '⏳ <b>Uploading…</b>'];
  lines.push(`New images: <b>${b.added}</b>${b.firstNo ? ` (#${b.firstNo}–#${b.lastNo})` : ''}`);
  if (b.duplicates) lines.push(`Duplicates skipped: ${b.duplicates}`);
  if (b.unsupported) lines.push(`Unsupported files: ${b.unsupported}`);
  if (b.errors) lines.push(`Errors: ${b.errors}`);
  lines.push(`Destination: ${targetName}`);
  if (done && libraryTotal != null) lines.push(`Library total: ${libraryTotal}`);
  return lines.join('\n');
}

/**
 * record(ctx, result, helpers) - helpers: { targetName(id), libraryTotal() }
 */
async function record(ctx, result, helpers) {
  const adminId = ctx.from.id;
  let b = batches.get(adminId);
  if (!b) { b = fresh(ctx.chat.id); batches.set(adminId, b); }

  if (result.status === 'added') {
    b.added += 1;
    if (!b.firstNo) b.firstNo = result.number;
    b.lastNo = result.number;
  } else if (result.status === 'duplicate') b.duplicates += 1;
  else if (result.status === 'error') b.errors += 1;
  else b.unsupported += 1;
  b.targetId = result.targetId || null;

  clearTimeout(b.timer);
  b.timer = setTimeout(() => flush(ctx, adminId, helpers).catch(() => {}), QUIET_MS);

  const total = b.added + b.duplicates + b.errors + b.unsupported;
  if (total === 1 || total - b.lastShown >= UPDATE_EVERY) {
    b.lastShown = total;
    const name = await helpers.targetName(b.targetId);
    try {
      if (!b.msgId) b.msgId = (await ctx.api.sendMessage(b.chatId, text(b, false, name), { parse_mode: 'HTML' })).message_id;
      else await ctx.api.editMessageText(b.chatId, b.msgId, text(b, false, name), { parse_mode: 'HTML' });
    } catch (e) { /* progress display is best-effort */ }
  }
}

async function flush(ctx, adminId, helpers) {
  const b = batches.get(adminId);
  if (!b) return;
  batches.delete(adminId);
  const name = await helpers.targetName(b.targetId);
  const total = await helpers.libraryTotal();
  const msg = text(b, true, name, total);
  try {
    if (b.msgId) await ctx.api.editMessageText(b.chatId, b.msgId, msg, { parse_mode: 'HTML' });
    else await ctx.api.sendMessage(b.chatId, msg, { parse_mode: 'HTML' });
  } catch (e) {
    await ctx.api.sendMessage(b.chatId, msg, { parse_mode: 'HTML' }).catch(() => {});
  }
}

module.exports = { record };
