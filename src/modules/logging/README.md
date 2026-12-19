# logging module

**What it does:** Console + database logging (warn/error saved to system_logs). Never throws.

**Files:** logger.js

**Depends on:** systemLogs repository

**How to modify safely:** Keep the logger.info/warn/error(module, message, meta) signature.

**How to test:** `npm test` (see tests/ (add as needed)).
