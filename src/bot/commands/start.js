'use strict';
const { mainMenu } = require('../../modules/admin/menu');
const stateRouter = require('../../modules/admin/stateRouter');
const { reply } = require('../../utilities/ui');

const HELP = `<b>How to use</b>
1. <b>Upload Images</b>: pick a destination, then send photos here (albums and bulk are fine).
2. <b>Manage Collections</b>: create collections; <b>Assign Images</b> to organise the library.
3. <b>Manage Channels</b>: add the bot as admin in your channel, then connect it.
4. Attach collections to a channel, set <b>interval</b>, <b>caption &amp; link</b>, then <b>Start Posting</b>.

Commands: /menu /cancel /help /ping /admins /addadmin &lt;id&gt; /removeadmin &lt;id&gt;`;

function registerStartCommands(bot) {
  const menu = (ctx) => { const m = mainMenu(); return reply(ctx, m.text, m.keyboard); };
  bot.command(['start', 'menu'], async (ctx) => { await stateRouter.clearState(ctx); return menu(ctx); });
  bot.command('help', (ctx) => reply(ctx, HELP));
  bot.command('cancel', async (ctx) => { await stateRouter.clearState(ctx); await reply(ctx, '❌ Cancelled.'); return menu(ctx); });
  bot.command('ping', (ctx) => ctx.reply('pong'));
}

module.exports = { registerStartCommands, mainMenuReply: (ctx) => { const m = mainMenu(); return reply(ctx, m.text, m.keyboard); } };
