'use strict';

/** Creates the tick function: claims due schedules and runs each independently and in parallel. */
function createTicker({ schedules, runner, logger, beat, workerId, limit = 10, lockSeconds = 120 }) {
  let busy = false;
  return async function tick() {
    if (busy) return; // previous tick still running
    busy = true;
    try {
      const due = await schedules.claimDue(workerId, limit, lockSeconds);
      if (due.length) await Promise.allSettled(due.map((s) => runner.processSchedule(s)));
      beat('scheduler');
    } catch (err) {
      logger.error('scheduler', 'Tick failed', { message: err.message });
    } finally {
      busy = false;
    }
  };
}

module.exports = { createTicker };
