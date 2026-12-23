'use strict';
const http = require('http');
const { healthCheck } = require('../../services/database.service');
const { ageSeconds } = require('../../utilities/heartbeat');

const APP = 'Telegram YouTube Automation';
const CONTACT = 'preciousfrancisforever@gmail.com';

const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="font-family:sans-serif;max-width:640px;margin:auto;padding:20px;line-height:1.6">${body}</body></html>`;

const HOME = page(APP, `<h1>${APP}</h1>
<p>A private tool that uploads videos posted in the owner's Telegram channel to the owner's YouTube channel.</p>
<p><a href="/privacy">Privacy Policy</a></p><p>Contact: ${CONTACT}</p>`);

const PRIVACY = page(`Privacy Policy - ${APP}`, `<h1>Privacy Policy</h1>
<p>${APP} is a private tool run by its owner. It uses YouTube API Services.</p>
<h2>Data accessed</h2><p>With your permission, it reads your YouTube channel name, uploads videos to that channel and checks their processing status.</p>
<h2>Data stored</h2><p>The channel name, an encrypted Google access token, and details of uploaded videos (title, description, YouTube video ID and Telegram file ID). These are kept in the tool's private database, hosted on Supabase. The tool runs on Render.</p>
<h2>Sharing</h2><p>Google user data is not sold, shared for advertising or used for any purpose other than the features above. Use of information received from Google APIs follows the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
<h2>Website Automation (Blogger)</h2><p>If the owner connects Blogger, the tool stores an encrypted Google access token for the owner's blog and details of processed articles (original link, title, text, labels and Blogger post ID). Article text is sent to AI services (Google Gemini or Groq) to be improved before publishing to the owner's blog. This data is not sold or shared for advertising.</p>
<h2>Removing your data</h2><p>Disconnecting YouTube in the bot deletes the stored token and channel name. You can also revoke access at <a href="https://myaccount.google.com/permissions">Google account permissions</a>. To have other records deleted, email ${CONTACT}.</p>
<p>See also the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a> and <a href="https://policies.google.com/privacy">Google Privacy Policy</a>.</p>
<p><a href="/">Home</a></p>`);

const routes = new Map();
/** Lets a feature add its own web page (e.g. the Blogger sign-in redirect) without editing this file. */
function registerRoute(pathname, handler) {
  routes.set(pathname, handler);
}

/** Tiny /health endpoint (for Render Web Service health checks or uptime pings). */
function startHealthServer(port) {
  const server = http.createServer(async (req, res) => {
    const path = req.url.split('?')[0];
    if (routes.has(path)) {
      try { return await routes.get(path)(req, res, new URL(req.url, 'http://localhost')); } catch (e) { res.writeHead(500); return res.end(); }
    }
    if (path === '/' || path === '/privacy') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(path === '/' ? HOME : PRIVACY);
    }
    if (path === '/health') {
      const dbOk = await healthCheck();
      const tickAge = ageSeconds('scheduler');
      const stalled = tickAge !== null && tickAge > 120;
      const healthy = dbOk && !stalled;
      res.writeHead(healthy ? 200 : 503, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ status: healthy ? 'ok' : 'degraded', db: dbOk, schedulerTickAgeSeconds: tickAge, uptime: process.uptime() }));
    }
    res.writeHead(404);
    res.end();
  });
  server.listen(port);
  return server;
}

module.exports = { startHealthServer, registerRoute };
