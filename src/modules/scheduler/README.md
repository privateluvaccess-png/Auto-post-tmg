# scheduler module

**What it does:** When and what to post. selector.js chooses the next image (sequential/random/loop); runner.js processes one claimed channel (records the slot, reacts to errors, advances saved progress); ticker.js claims due channels with a DB lock and runs them independently; controls.service.js = start/pause/resume/skip/restart; intervals.service.js = intervals; recovery.js = startup repair.

**Files:** selector.js, runner.js, ticker.js, controls.service.js, intervals.service.js, recovery.js

**Depends on:** repositories; publishing (via injected publisher); config/constants

**How to modify safely:** Interval or timing change: intervals.service.js / runner.js progressPatch. Selection rules: selector.js. Never call Telegram from here directly.

**How to test:** `npm test` (see tests/scheduler).
