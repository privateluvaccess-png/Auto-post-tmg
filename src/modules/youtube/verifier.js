'use strict';
/** Asks YouTube whether an uploaded video finished processing. */
const { accessToken } = require('./auth');

/** Returns { state: 'processed'|'pending'|'failed', reason } */
async function check(videoId, accountId) {
  const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=status,processingDetails&id=${encodeURIComponent(videoId)}`,
    { headers: { Authorization: `Bearer ${await accessToken(accountId)}` }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`YouTube status check failed (${res.status})`);
  const video = ((await res.json()).items || [])[0];
  if (!video) return { state: 'failed', reason: 'Video not found on YouTube' };
  const { uploadStatus, failureReason, rejectionReason } = video.status;
  const processing = video.processingDetails && video.processingDetails.processingStatus;
  if (['failed', 'rejected', 'deleted'].includes(uploadStatus) || processing === 'failed' || processing === 'terminated') {
    return { state: 'failed', reason: `YouTube ${uploadStatus}: ${rejectionReason || failureReason || processing}` };
  }
  return { state: uploadStatus === 'processed' ? 'processed' : 'pending' };
}

module.exports = { check };
