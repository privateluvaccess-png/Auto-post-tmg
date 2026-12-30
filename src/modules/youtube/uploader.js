'use strict';
/** Resumable YouTube upload fed directly from a byte stream. Nothing is written to disk. */
const CHUNK = 8 * 1024 * 1024; // must be a multiple of 256 KiB
const UPLOAD_URL = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';

/** Caption -> YouTube title (first line, max 100) and description (max 5000 bytes). */
function toMetadata(caption, date = new Date()) {
  const clean = String(caption || '').replace(/[<>]/g, '').trim();
  const first = clean.split('\n')[0].trim();
  const title = Array.from(first || `Video ${date.toISOString().slice(0, 10)}`).slice(0, 100).join('');
  let description = clean;
  while (Buffer.byteLength(description) > 5000) description = description.slice(0, -50);
  return { title, description };
}

async function apiError(res) {
  const body = await res.json().catch(() => ({}));
  const e = body.error || {};
  const reason = (e.errors && e.errors[0] && e.errors[0].reason) || '';
  return Object.assign(new Error(`YouTube ${res.status}: ${reason || e.message || 'request failed'}`), { status: res.status, reason });
}

async function createSession({ token, size, mimeType, title, description, privacy, madeForKids, fetchImpl = fetch }) {
  const res = await fetchImpl(UPLOAD_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': mimeType,
    },
    body: JSON.stringify({ snippet: { title, description }, status: { privacyStatus: privacy, selfDeclaredMadeForKids: madeForKids } }),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw await apiError(res);
  return res.headers.get('location');
}

/** PUT to the session. Returns { videoId } when complete, else { offset } YouTube has received. */
async function put(url, range, body, fetchImpl) {
  const res = await fetchImpl(url, {
    method: 'PUT', redirect: 'manual', body,
    headers: { 'Content-Range': range, 'Content-Length': String(body ? body.length : 0) },
    signal: AbortSignal.timeout(240000),
  });
  if (res.status === 200 || res.status === 201) return { videoId: (await res.json()).id };
  if (res.status === 308) {
    const m = /-(\d+)$/.exec(res.headers.get('range') || '');
    return { offset: m ? Number(m[1]) + 1 : 0 };
  }
  throw await apiError(res);
}

const querySession = (url, size, fetchImpl = fetch) => put(url, `bytes */${size || '*'}`, undefined, fetchImpl);

/** source(offset) is an async iterable of Buffers starting exactly at offset. */
async function sendBytes({ url, size, offset, source, onProgress = async () => {}, fetchImpl = fetch, chunkSize = CHUNK }) {
  let pending = Buffer.alloc(0);
  let pos = offset;
  for await (const part of source(offset)) {
    pending = Buffer.concat([pending, part]);
    while (pending.length >= chunkSize || (pending.length && pos + pending.length >= size)) {
      const chunk = pending.subarray(0, Math.min(chunkSize, size - pos));
      const r = await put(url, `bytes ${pos}-${pos + chunk.length - 1}/${size}`, chunk, fetchImpl);
      if (r.videoId) return r.videoId;
      if (r.offset <= pos) throw new Error('Upload made no progress');
      pending = pending.subarray(r.offset - pos);
      pos = r.offset;
      await onProgress();
    }
  }
  throw new Error('Telegram download ended early');
}

module.exports = { toMetadata, createSession, querySession, sendBytes };
