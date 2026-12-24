'use strict';
const { db, unwrap } = require('../services/database.service');

const jobs = () => db().from('youtube_jobs');
const now = () => new Date().toISOString();

async function settings() {
  return unwrap(await db().from('youtube_settings').select('*').eq('id', 1).single(), 'youtube.settings');
}
async function saveSettings(patch) {
  unwrap(await db().from('youtube_settings').update(patch).eq('id', 1), 'youtube.saveSettings');
}
async function wasUploaded(fileKey) {
  return !!unwrap(await db().from('youtube_uploaded').select('file_key').eq('file_key', fileKey).maybeSingle(), 'youtube.wasUploaded');
}
async function remember(fileKey) {
  unwrap(await db().from('youtube_uploaded').upsert({ file_key: fileKey }, { onConflict: 'file_key', ignoreDuplicates: true }), 'youtube.remember');
}
/** Returns false if this video already has a job. */
async function insertJob(job) {
  const res = await jobs().insert(job);
  if (res.error && res.error.code === '23505') return false;
  unwrap(res, 'youtube.insertJob');
  return true;
}
async function updateJob(id, patch) {
  unwrap(await jobs().update(patch).eq('id', id), 'youtube.updateJob');
}
async function removeJob(id) {
  unwrap(await jobs().delete().eq('id', id), 'youtube.removeJob');
}
/** Atomically locks the next due upload, so two instances (during a deploy) never share a job. */
async function claim(lockMs) {
  const free = `locked_until.is.null,locked_until.lt.${now()}`;
  const [next] = unwrap(await jobs().select('id').in('status', ['queued', 'uploading'])
    .lte('next_attempt_at', now()).or(free).order('id').limit(1), 'youtube.claim.find');
  if (!next) return null;
  const [job] = unwrap(await jobs().update({ status: 'uploading', locked_until: new Date(Date.now() + lockMs).toISOString() })
    .eq('id', next.id).or(free).select(), 'youtube.claim.lock');
  return job || null;
}
async function due(status, column) {
  return unwrap(await jobs().select('*').eq('status', status).lte(column, now()).order(column).limit(20), 'youtube.due');
}
async function recent() {
  return unwrap(await jobs().select('*').order('id', { ascending: false }).limit(10), 'youtube.recent');
}
async function queuedCount() {
  const res = await jobs().select('id', { count: 'exact', head: true }).in('status', ['queued', 'uploading']);
  unwrap(res, 'youtube.queuedCount');
  return res.count || 0;
}
/** Applies a new auto-delete setting to posts already waiting. The countdown restarts from now. */
async function rescheduleDeletes(hours) {
  const at = hours ? new Date(Date.now() + hours * 3600000).toISOString() : null;
  unwrap(await jobs().update({ delete_at: at }).eq('status', 'waiting'), 'youtube.rescheduleDeletes');
}
/** Manual retry. A video YouTube rejected restarts from zero; an unfinished upload resumes. */
async function retry(id) {
  const job = unwrap(await jobs().select('*').eq('id', id).eq('status', 'failed').maybeSingle(), 'youtube.retry');
  if (!job) return false;
  await updateJob(id, {
    status: 'queued', attempts: 0, last_error: null, locked_until: null, next_attempt_at: now(),
    video_id: null, session_url: job.video_id ? null : job.session_url,
  });
  return true;
}
async function pruneFailed(days = 30) {
  unwrap(await jobs().delete().eq('status', 'failed').lt('created_at', new Date(Date.now() - days * 86400000).toISOString()), 'youtube.prune');
}

module.exports = { settings, saveSettings, wasUploaded, remember, insertJob, updateJob, removeJob, claim, due, recent, queuedCount, retry, pruneFailed, rescheduleDeletes };
