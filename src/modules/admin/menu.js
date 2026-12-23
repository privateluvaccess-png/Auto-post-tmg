'use strict';
const { btn, build } = require('../../utilities/keyboard');

/** The main admin dashboard. To add a menu button, add one entry here. */
function mainMenu() {
  return {
    text: '<b>📸 Image Bot — Admin Menu</b>\nChoose an option:',
    keyboard: build([
      [btn('📤 Upload Images', 'up:menu'), btn('🖼 Image Library', 'lib:menu')],
      [btn('📁 Manage Collections', 'col:menu'), btn('📣 Manage Channels', 'ch:menu')],
      [btn('🔀 Assign Images', 'as:menu'), btn('⏱ Set Posting Interval', 'iv:menu')],
      [btn('🔗 Set Caption and Link', 'cl:menu')],
      [btn('▶️ Start Posting', 'po:pick:start'), btn('⏸ Pause Posting', 'po:pick:pause')],
      [btn('⏯ Resume Posting', 'po:pick:resume'), btn('⏭ Skip Image', 'po:pick:skip')],
      [btn('🔄 Restart Collection', 'po:pick:restart')],
      [btn('📊 Posting Statistics', 'st:menu'), btn('🩺 System Status', 'sy:menu')],
      [btn('🧾 Error Logs', 'lg:menu')],
      [btn('📺 YouTube Automation', 'yt:menu')],
      [btn('🌐 Website Automation', 'web:menu')],
    ]),
  };
}

module.exports = { mainMenu };
