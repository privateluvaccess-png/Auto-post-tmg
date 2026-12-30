'use strict';
/**
 * Mixes the chosen song into a video before upload. The picture is copied untouched; only audio is
 * re-encoded. Uses temporary files, removed afterwards. ffmpeg is preinstalled on Render.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const MAX_VIDEO = 500 * 1024 * 1024; // protects the small temporary disk

const run = (args) => new Promise((resolve) => {
  execFile(FFMPEG, args, { timeout: 180000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => resolve({ error, stderr: String(stderr) }));
});

/** Length in seconds and whether there is a sound track, read from ffmpeg's own report. */
async function probe(file) {
  const { error, stderr } = await run(['-hide_banner', '-i', file]);
  if (error && error.code === 'ENOENT') throw new Error('ffmpeg is not installed on this server');
  const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  if (!m) throw new Error('Could not read the video or song file');
  return { seconds: Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]), audio: /Stream #.*Audio:/.test(stderr) };
}

function ffmpegArgs({ video, song, out, seconds, hasAudio, songVolume, videoVolume }) {
  const music = `[1:a]volume=${songVolume / 100}[m]`;
  const filter = hasAudio && videoVolume > 0
    ? `[0:a]volume=${videoVolume / 100}[v];${music};[v][m]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.95[a]`
    : `${music};[m]anull[a]`;
  return ['-y', '-hide_banner', '-loglevel', 'error', '-i', video, '-stream_loop', '-1', '-i', song,
    '-filter_complex', filter, '-map', '0:v:0', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
    '-t', String(seconds), '-movflags', '+faststart', out]; // -t: the song loops or is cut to the video's length
}

async function mix({ video, song, out, songVolume, videoVolume }) {
  const info = await probe(video);
  const { error, stderr } = await run(ffmpegArgs({ video, song, out, seconds: info.seconds, hasAudio: info.audio, songVolume, videoVolume }));
  if (error) throw new Error(`Adding music failed: ${stderr.trim().slice(-200) || error.message}`);
}

async function write(file, source) {
  const handle = await fs.promises.open(file, 'w');
  try {
    for await (const part of source) await handle.write(part);
  } finally {
    await handle.close();
  }
}

/** Takes the Telegram video and returns one of the same shape with the song in it, plus cleanup(). */
async function addMusic(video, settings, fetchSong) {
  if (video.size > MAX_VIDEO) throw Object.assign(new Error('Video is over 500 MB, too large to add music'), { permanent: true });
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ytm-'));
  const cleanup = () => fs.promises.rm(dir, { recursive: true, force: true });
  try {
    const input = path.join(dir, 'in');
    const song = path.join(dir, 'song');
    const out = path.join(dir, 'out.mp4');
    await write(input, video.source(0));
    await fs.promises.writeFile(song, await fetchSong(settings.song_file_id));
    await mix({ video: input, song, out, songVolume: settings.song_volume, videoVolume: settings.video_volume });
    const { size } = await fs.promises.stat(out);
    return { size, mimeType: 'video/mp4', source: (start) => fs.createReadStream(out, { start }), cleanup };
  } catch (err) {
    await cleanup();
    throw err;
  }
}

/** Downloads the song the admin sent to the bot (Bot API limit: 20 MB). */
async function fetchSong(fileId) {
  const { api } = require('../../services/telegram.service');
  const { getConfig } = require('../../config/environment');
  const file = await api((a) => a.getFile(fileId));
  const res = await fetch(`https://api.telegram.org/file/bot${getConfig().botToken}/${file.file_path}`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`Could not download the song (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

module.exports = { addMusic, fetchSong, mix, probe, ffmpegArgs };
