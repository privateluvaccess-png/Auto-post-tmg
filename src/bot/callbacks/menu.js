'use strict';
const { show } = require('../../utilities/ui');
const { mainMenu } = require('../../modules/admin/menu');

module.exports = async function menu(ctx) {
  const m = mainMenu();
  return show(ctx, m.text, m.keyboard);
};
