'use strict';
const admins = require('../../repositories/admins.repository');
const { getConfig } = require('../../config/environment');
const { reply } = require('../../utilities/ui');

/** Multiple administrators. Only the owner (first ID in ADMIN_IDS) can add/remove. */
function registerAdminCommands(bot) {
  const isOwner = (ctx) => ctx.from.id === getConfig().ownerId;
  const idArg = (ctx) => { const n = Number(String(ctx.match || '').trim()); return Number.isInteger(n) && n > 0 ? n : null; };

  bot.command('admins', async (ctx) => {
    const list = await admins.list();
    return reply(ctx, `<b>Administrators</b>\n${list.map((a) => `${a.is_active ? '✅' : '🚫'} <code>${a.telegram_user_id}</code> ${a.role}`).join('\n')}`);
  });
  bot.command('addadmin', async (ctx) => {
    if (!isOwner(ctx)) return reply(ctx, 'Only the owner can add administrators.');
    const id = idArg(ctx);
    if (!id) return reply(ctx, 'Usage: <code>/addadmin 123456789</code> (their numeric Telegram ID)');
    await admins.add(id);
    return reply(ctx, `✅ <code>${id}</code> is now an administrator.`);
  });
  bot.command('removeadmin', async (ctx) => {
    if (!isOwner(ctx)) return reply(ctx, 'Only the owner can remove administrators.');
    const id = idArg(ctx);
    if (!id) return reply(ctx, 'Usage: <code>/removeadmin 123456789</code>');
    if (id === getConfig().ownerId) return reply(ctx, 'The owner cannot be removed.');
    await admins.deactivate(id);
    return reply(ctx, `🚫 <code>${id}</code> removed.`);
  });
}

module.exports = { registerAdminCommands };
