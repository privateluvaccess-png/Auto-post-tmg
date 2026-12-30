'use strict';
/** One upload per Telegram file (file_unique_id), before and after cleanup. */
const repo = require('../../repositories/youtube.repository');

/** Queues the job unless this video was already queued or uploaded. */
async function queueOnce(job) {
  if (await repo.wasUploaded(job.account_id, job.file_key)) return false;
  return repo.insertJob(job);
}

module.exports = { queueOnce, remember: repo.remember };
