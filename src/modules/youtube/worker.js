'use strict';
/** Background loops: upload (one at a time), verify processing, delete expired posts. */
const repo = require('../../repositories/youtube.repository');
const logger = require('../logging/logger');
const { notifyOwner } = require('../../services/telegram.service');
const auth = require('./auth');
const uploader = require('./uploader');
const mtproto = require('./mtproto');
const music = require('./music');
const verifier = require('./verifier');
const dedupe = require('./dedupe');
const deletion = require('./deletion');
const { youtubeConfig } = require('./config');
const schedule = require('./schedule');
const { age } = require('./age');

const LOCK_MS = 5 * 60000;
const DELAYS_MIN = [1, 5, 15, 60, 180]; // then the job is marked failed
const later = (min) => new Date(Date.now() + min * 60000).toISOString();

/** Decides what a failed upload attempt does next. */
function retryPlan(err, attempts) {
  const wait = (min) => ({ status: 'queued', attempts, next_attempt_at: later(min) });
  if (err.auth) return wait(10);
  if (/quota|uploadLimit|rateLimit/i.test(err.reason || '')) return wait(360);
  if (err.permanent || attempts >= DELAYS_MIN.length) return { status: 'failed', attempts: attempts + 1 };
  return { ...wait(DELAYS_MIN[attempts]), attempts: attempts + 1 };
}

async function upload(job, s) {
  // A remixed file may differ between attempts, so an unfinished session is never resumed with music:
  // first ask whether it already finished (no second upload), otherwise start again.
  const withMusic = Boolean(s.music_on && s.song_file_id);
  if (withMusic && job.session_url) {
    try {
      const done = await uploader.querySession(job.session_url);
      if (done.videoId) return done.videoId;
    } catch (err) {
      if (err.status !== 404 && err.status !== 410) throw err;
    }
    job = { ...job, session_url: null };
  }
  const original = await mtproto.openVideo(job.chat_id, job.message_id);
  if (!withMusic) return send(job, s, original);
  const mixed = await music.addMusic(original, s, music.fetchSong);
  try {
    await repo.updateJob(job.id, { locked_until: new Date(Date.now() + LOCK_MS).toISOString() });
    return await send(job, s, mixed);
  } finally {
    await mixed.cleanup();
  }
}

async function send(job, s, video) {
  let url = job.session_url;
  let state = { offset: 0 };
  if (url) {
    try {
      state = await uploader.querySession(url, video.size); // finished already? then no second upload
    } catch (err) {
      if (err.status !== 404 && err.status !== 410) throw err;
      url = null;
    }
  }
  if (!url) {
    url = await uploader.createSession({
      token: await auth.accessToken(s.id), size: video.size, mimeType: video.mimeType,
      ...schedule.compose(job, s), privacy: s.privacy, madeForKids: youtubeConfig().madeForKids,
    });
    await repo.updateJob(job.id, { session_url: url });
  }
  return state.videoId || uploader.sendBytes({
    url, size: video.size, offset: state.offset, source: video.source,
    onProgress: () => repo.updateJob(job.id, { locked_until: new Date(Date.now() + LOCK_MS).toISOString() }),
  });
}

async function uploadFor(s) {
  if (!s.enabled || !s.refresh_token || s.auth_error) return;
  const started = schedule.local();
  if (!schedule.isDue(s, started)) return;
  const used = s.per_day ? schedule.slot(s, started) : schedule.doneToday(s, started);
  const job = await repo.claim(s.id, LOCK_MS);
  if (!job) return;
  try {
    const videoId = await upload(job, s);
    await repo.updateJob(job.id, {
      status: 'processing', video_id: videoId, session_url: null, locked_until: null, last_error: null, next_attempt_at: later(1),
    });
    await repo.saveSettings(s.id, { day: started.day, day_count: used + 1 });
  } catch (err) {
    const plan = retryPlan(err, job.attempts);
    await repo.updateJob(job.id, { ...plan, locked_until: null, last_error: String(err.message).slice(0, 300) });
    logger.warn('youtube', 'Upload attempt failed', { id: job.id, message: err.message });
    if (plan.status === 'failed') await notifyOwner(`❌ YouTube upload failed (${s.channel_title}): ${job.title}\n${err.message}\nThe Telegram post was kept.`);
  }
}

/** Runs fn for every YouTube channel; one channel failing does not stop the rest. */
async function eachAccount(name, fn) {
  for (const account of await repo.list()) {
    try {
      await fn(account);
    } catch (err) {
      logger.warn('youtube', `${name} failed`, { account: account.id, message: err.message });
    }
  }
}

/** One upload at a time, to keep memory low on a small server. */
const uploadNext = () => eachAccount('upload', uploadFor);

async function verifyFor(s) {
  for (const job of await repo.due(s.id, 'processing', 'next_attempt_at')) {
    const v = await verifier.check(job.video_id, s.id);
    if (v.state === 'pending') {
      await repo.updateJob(job.id, { next_attempt_at: later(2) });
    } else if (v.state === 'failed') {
      await repo.updateJob(job.id, { status: 'failed', last_error: v.reason });
      await notifyOwner(`❌ ${s.channel_title}: ${job.title}\n${v.reason}\nThe Telegram post was kept.`);
    } else {
      await dedupe.remember(s.id, job.file_key);
      await repo.updateJob(job.id, { status: 'waiting', delete_at: s.delete_after_hours ? later(s.delete_after_hours * 60) : null });
      await notifyOwner(`✅ On YouTube (${s.channel_title}): ${job.title}\nhttps://youtu.be/${job.video_id}\n${s.delete_after_hours ? `Telegram post will be deleted in ${age(s.delete_after_hours)}.` : 'Auto-delete is off; the Telegram post stays.'}`);
    }
  }
}
const verify = () => eachAccount('verify', verifyFor);

/** Runs fn every ms, never overlapping itself. */
function loop(name, fn, ms) {
  let busy = false;
  return setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await fn(); } catch (err) { logger.warn('youtube', `${name} failed`, { message: err.message }); }
    busy = false;
  }, ms);
}

function startYoutubeWorker() {
  const { missing } = youtubeConfig();
  if (missing.length) {
    logger.info('youtube', `YouTube automation off. Missing: ${missing.join(', ')}`);
    return () => {};
  }
  const timers = [
    loop('upload', uploadNext, 20000),
    loop('verify', verify, 60000),
    loop('deletion', deletion.sweep, 60000),
    loop('cleanup', () => repo.pruneFailed(), 6 * 3600000),
  ];
  return () => timers.forEach(clearInterval);
}

module.exports = { startYoutubeWorker, retryPlan, uploadNext, verify };
