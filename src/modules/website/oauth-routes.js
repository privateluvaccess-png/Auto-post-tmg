'use strict';
/** Web route that receives Google's redirect after you tap "Connect Blogger". */
const blogger = require('./blogger');
const notifications = require('./notifications');
const logger = require('../logging/logger');
const { escapeHtml: h } = require('../../utilities/html');

const page = (ok, message) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Blogger</title></head>` +
  `<body style="font-family:sans-serif;max-width:480px;margin:15vh auto;padding:0 20px;text-align:center"><h2>${ok ? '✅ Connected' : '❌ Not connected'}</h2><p>${h(message)}</p></body></html>`;

function register(registerRoute) {
  registerRoute('/oauth/blogger/callback', async (req, res, url) => {
    try {
      const { adminId } = await blogger.handleCallback(url.searchParams);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(page(true, 'Blogger is connected. Go back to Telegram.'));
      notifications.sendBlogChooser(adminId);
    } catch (e) {
      logger.warn('website', 'Blogger login failed', { message: e.message });
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(page(false, e.message));
    }
  });
}

module.exports = { register };
