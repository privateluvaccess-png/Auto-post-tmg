# monitoring module

**What it does:** Owner alerts (throttled), system status, watchdog (DB down / scheduler stalled), /health endpoint.

**Files:** alerts.js, status.service.js, watchdog.js, health.server.js

**Depends on:** telegram.service, database.service, heartbeat utility

**How to modify safely:** Alert wording and thresholds live here only.

**How to test:** `npm test` (see tests/ (add as needed)).
