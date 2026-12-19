# admin module

**What it does:** Telegram admin dashboard plumbing: main menu, channel/collection pickers, typed-input state router, display helpers.

**Files:** menu.js, pickers.js, stateRouter.js, format.js (+ screens in src/bot/callbacks/*)

**Depends on:** channels, collections services; admin_states repository

**How to modify safely:** To add a menu button edit menu.js and add a handler in src/bot/callbacks/index.js. Callback data must stay under 64 bytes (use numbers, never names).

**How to test:** `npm test` (see tests/admin).
