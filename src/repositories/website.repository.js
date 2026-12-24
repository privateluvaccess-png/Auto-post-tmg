'use strict';
const { db, unwrap } = require('../services/database.service');

const t = (name) => db().from(`website_${name}`);
const run = async (query, what) => unwrap(await query, `website.${what}`);
const iso = (ms = 0) => new Date(Date.now() + ms).toISOString();
const today = () => iso().slice(0, 10);

const getSettings = () => run(t('settings').select('*').eq('id', 1).single(), 'settings');
const updateSettings = (patch) => run(t('settings').update(patch).eq('id', 1), 'updateSettings');

const listSources = () => run(t('sources').select('*').order('id'), 'sources');
const addSource = (row) => run(t('sources').upsert(row, { onConflict: 'site_url' }), 'addSource');
const updateSource = (id, patch) => run(t('sources').update(patch).eq('id', id), 'updateSource');
const removeSource = (id) => run(t('sources').delete().eq('id', id), 'removeSource');

const listCategories = (activeOnly) => {
  const q = t('categories').select('*').order('name');
  return run(activeOnly ? q.eq('is_active', true) : q, 'categories');
};
const addCategory = (name) => run(t('categories').upsert({ name }, { onConflict: 'name' }), 'addCategory');
const removeCategory = (id) => run(t('categories').delete().eq('id', id), 'removeCategory');

async function findDuplicate({ url, wpId, sourceId, hash, titleNorm }) {
  const checks = [['canonical_url', url], ['content_hash', hash], ['title_normalized', titleNorm]];
  for (const [col, value] of checks) {
    if (value && (await run(t('articles').select('id').eq(col, value).limit(1), 'duplicate')).length) return { duplicate: true, reason: col };
  }
  if (wpId && (await run(t('articles').select('id').eq('source_id', sourceId).eq('wp_post_id', String(wpId)).limit(1), 'duplicate')).length) return { duplicate: true, reason: 'wp_post_id' };
  return { duplicate: false, reason: null };
}
async function enqueue(row) {
  const res = await t('articles').insert(row).select('*').single();
  if (res.error && res.error.code === '23505') return null;
  return unwrap(res, 'website.enqueue');
}
const update = (id, patch) => run(t('articles').update({ ...patch, updated_at: iso() }).eq('id', id), 'update');
async function claim(limit) {
  const rows = await run(t('articles').select('id').eq('status', 'queued').lte('next_attempt_at', iso()).order('number').limit(limit), 'claim');
  if (!rows.length) return [];
  return run(t('articles').update({ status: 'processing', updated_at: iso() }).in('id', rows.map((r) => r.id)).eq('status', 'queued').select('*'), 'claim');
}
/** Turn order: the website that waited longest goes next, with its newest article. */
function pickNext(queued, turns) {
  const lastTurn = (id) => { const t = turns.find((x) => x.source_id === id); return t ? Date.parse(t.processed_at) : 0; };
  const time = (a) => Date.parse(a.source_date || '') || 0;
  return [...queued].sort((a, b) => lastTurn(a.source_id) - lastTurn(b.source_id) || time(b) - time(a) || b.number - a.number)[0] || null;
}
/** Claims one article, or none if the last one was processed less than intervalMinutes ago. */
async function claimNext(intervalMinutes) {
  // Newest first, so the first match per website is its latest turn.
  const turns = await run(t('articles').select('source_id,processed_at').not('processed_at', 'is', null).order('processed_at', { ascending: false }).limit(500), 'turns');
  if (turns.length && Date.now() - Date.parse(turns[0].processed_at) < intervalMinutes * 60000) return [];
  const queued = await run(t('articles').select('id,number,source_id,source_date').eq('status', 'queued').lte('next_attempt_at', iso()).order('number', { ascending: false }).limit(1000), 'claimNext');
  const next = pickNext(queued, turns);
  if (!next) return [];
  return run(t('articles').update({ status: 'processing', updated_at: iso() }).eq('id', next.id).eq('status', 'queued').select('*'), 'claimNext');
}
const recoverStale = () => run(t('articles').update({ status: 'queued' }).eq('status', 'processing').lt('updated_at', iso(-15 * 60000)), 'recover');
const requeue = (a, { atMs = 0, countAttempt = true, error = null } = {}) => update(a.id, {
  status: 'queued', attempts: (a.attempts || 0) + (countAttempt ? 1 : 0), next_attempt_at: iso(atMs), last_error: error,
});
async function countProcessedSince(since) {
  const res = await t('articles').select('id', { count: 'exact', head: true }).gte('processed_at', since);
  unwrap(res, 'website.count');
  return res.count || 0;
}
const getByNumber = (n) => run(t('articles').select('*').eq('number', n).maybeSingle(), 'byNumber');
const listPending = (offset = 0) => run(t('articles').select('number,title_original,status').in('status', ['queued', 'processing', 'awaiting_approval', 'failed']).order('number').range(offset, offset + 7), 'pending');

const getAuth = () => run(t('auth').select('*').eq('id', 1).maybeSingle(), 'auth');
const saveAuth = (enc) => run(t('auth').upsert({ id: 1, refresh_token_enc: enc }), 'saveAuth');
const clearAuth = () => run(t('auth').delete().eq('id', 1), 'clearAuth');

const getProviderStates = () => run(t('ai_state').select('*'), 'aiState');
const setProviderBlock = (provider, until, reason) => run(t('ai_state').upsert({ provider, blocked_until: until, reason }), 'aiBlock');
const trackUsage = ({ provider, model, requests = 0, errors = 0, rateLimited = 0, tokensIn = 0, tokensOut = 0 }) => run(
  t('ai_usage').insert({ provider, model, requests, errors, rate_limited: rateLimited, tokens_in: tokensIn, tokens_out: tokensOut }), 'usage');
const usageForDay = (day = today()) => run(t('ai_usage').select('*').eq('day', day), 'usageForDay');

module.exports = {
  getSettings, updateSettings, listSources, addSource, updateSource, removeSource, listCategories, addCategory, removeCategory,
  findDuplicate, enqueue, update, claim, claimNext, pickNext, recoverStale, requeue, countProcessedSince, getByNumber, listPending,
  getAuth, saveAuth, clearAuth, getProviderStates, setProviderBlock, trackUsage, usageForDay,
};
