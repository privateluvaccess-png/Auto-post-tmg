'use strict';
const http = require('http');
const { healthCheck } = require('../../services/database.service');
const { ageSeconds } = require('../../utilities/heartbeat');

/** Tiny /health endpoint (for Render Web Service health checks or uptime pings). */
function startHealthServer(port) {
  const server = http.createServer(async (req, res) => {
    if (req.url === '/health' || req.url === '/') {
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

module.exports = { startHealthServer };
