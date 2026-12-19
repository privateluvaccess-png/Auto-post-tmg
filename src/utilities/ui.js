'use strict';

/** Shows a screen: edits the pressed message when possible, otherwise sends a new one. */
async function show(ctx, text, keyboard) {
  const opts = { parse_mode: 'HTML', reply_markup: keyboard, link_preview_options: { is_disabled: true } };
  if (ctx.callbackQuery && ctx.callbackQuery.message) {
    try {
      return await ctx.editMessageText(text, opts);
    } catch (e) {
      const d = String(e.description || e.message || '');
      if (/not modified/i.test(d)) return undefined;
      // message may be a photo or too old: fall through and send a new one
    }
  }
  return ctx.reply(text, opts);
}

const reply = (ctx, text, keyboard) =>
  ctx.reply(text, { parse_mode: 'HTML', reply_markup: keyboard, link_preview_options: { is_disabled: true } });

module.exports = { show, reply };
