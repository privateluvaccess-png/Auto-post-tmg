'use strict';
/** "YouTube Automation" admin screens. Callback data: yt:action:accountId[:arg] */
const repo = require('../../repositories/youtube.repository');
const channels = require('../../repositories/channels.repository');
const auth = require('../../modules/youtube/auth');
const { youtubeConfig } = require('../../modules/youtube/config');
const { channelPicker } = require('../../modules/admin/pickers');
const { show, reply } = require('../../utilities/ui');
const { btn, build, chunk, backBtn } = require('../../utilities/keyboard');
const { escapeHtml } = require('../../utilities/html');

const HOURS = [1, 24, 168, 720, 1440, 2160, 0]; // 0 = never delete
const PRIVACY = ['private', 'unlisted', 'public'];
const ICON = { queued: '🕒', uploading: '⬆️', processing: '⚙️', waiting: '✅', failed: '❌' };
let connecting = false;
const schedule = require('../../modules/youtube/schedule');
const { age } = require('../../modules/youtube/age');
const stateRouter = require('../../modules/admin/stateRouter');

const PROMPTS = {
  count: 'How many videos per day? Send a number from 1 to 100 (0 = no schedule, upload immediately).',
  times: 'What time(s)? Example: <code>18:00</code> or <code>09:00, 14:00, 20:00</code>',
  cap: 'Send the caption to add to every video (send <code>-</code> to clear).',
  song: 'Send the song as an audio file (MP3 or M4A, up to 20 MB), or <code>-</code> to remove it. Use music you have the rights to, or YouTube may block the video.',
  songvol: 'Song volume in percent, 1 to 200 (30 is soft background music).',
  vidvol: 'Volume of the video’s own sound in percent, 0 to 200 (0 = mute it, 100 = unchanged).',
  tags: 'Send your hashtags, e.g. <code>#football #shorts</code> (send <code>-</code> to clear).',
};

/** Changing the plan must not fire slots that already passed today. */
async function savePlan(id, patch) {
  const s = { ...(await repo.settings(id)), ...patch };
  const now = schedule.local();
  await repo.saveSettings(id, { ...patch, day: now.day, day_count: Math.max(schedule.doneToday(s, now), schedule.target(s, now)) });
}

async function typed(ctx, { field, id }) {
  const text = (ctx.message.text || '').trim();
  const again = (msg) => reply(ctx, `⚠️ ${msg}\n${PROMPTS[field]}`);
  const audio = ctx.message.audio || ctx.message.document;
  if (field === 'song' && audio) {
    const name = audio.title || audio.file_name || 'song';
    if (ctx.message.document && !/^audio\//.test(audio.mime_type || '')) return again('That is not an audio file.');
    if (audio.file_size > 20 * 1024 * 1024) return again('The file is over 20 MB.');
    await repo.saveSettings(id, { song_file_id: audio.file_id, song_title: name.slice(0, 100) });
  } else if (!text) return again(field === 'song' ? 'Please send an audio file.' : 'Please send text.');
  else if (field === 'song') {
    if (text !== '-') return again('Please send an audio file.');
    await repo.saveSettings(id, { song_file_id: null, song_title: null, music_on: false });
  } else if (field === 'songvol' || field === 'vidvol') {
    const n = Number(text.replace('%', ''));
    if (!Number.isInteger(n) || n < (field === 'songvol' ? 1 : 0) || n > 200) return again('Not a valid number.');
    await repo.saveSettings(id, { [field === 'songvol' ? 'song_volume' : 'video_volume']: n });
  } else if (field === 'count') {
    const n = Number(text);
    if (!Number.isInteger(n) || n < 0 || n > 100) return again('Not a valid number.');
    await savePlan(id, { per_day: n });
  } else if (field === 'times') {
    const times = schedule.parseTimes(text);
    if (!times) return again('Use 24-hour HH:MM.');
    await savePlan(id, { publish_times: times.join(', ') });
  } else {
    if (text.length > 2000) return again('Keep it under 2000 characters.');
    await repo.saveSettings(id, { [field === 'cap' ? 'custom_caption' : 'hashtags']: text === '-' ? '' : text });
  }
  await stateRouter.clearState(ctx);
  return home(ctx, id);
}
stateRouter.register('yt_input', typed);

async function accounts(ctx) {
  const list = await repo.list();
  const rows = list.map((a) => [btn(`${a.enabled ? '🟢' : '⚪️'} ${a.channel_title || `New channel ${a.id}`} ← ${a.source_title || 'no source'}`, `yt:open:${a.id}`)]);
  rows.push([btn('➕ Add YouTube channel', 'yt:add')], [backBtn()]);
  return show(ctx, '<b>📺 YouTube Automation</b>\nEach YouTube channel has its own Telegram source channel. Tap one to manage it.', build(rows));
}

async function home(ctx, id) {
  const s = await repo.settings(id);
  if (!s) return accounts(ctx);
  const account = s.auth_error ? `⚠️ ${s.auth_error}` : s.refresh_token ? `✅ ${s.channel_title}` : 'not connected';
  const text = `<b>📺 YouTube Automation</b>\nStatus: ${s.enabled ? '🟢 enabled' : '⚪️ disabled'}\n` +
    `YouTube channel: ${escapeHtml(account)}\nTelegram source: ${escapeHtml(s.source_title || 'not selected')}\n` +
    `Visibility: ${s.privacy}\nDelete Telegram post after: ${age(s.delete_after_hours)}\n\n` +
    `Per day: ${s.per_day || 'no limit'}\nTimes: ${s.publish_times || 'not set'} (${process.env.TIMEZONE || 'UTC'})\n` +
    `Waiting in queue: ${await repo.queuedCount(id)}\n` +
    `Music: ${s.music_on ? '🟢 ON' : '⚪️ OFF'}${s.song_file_id ? ` · ${escapeHtml(s.song_title)} at ${s.song_volume}%, video sound ${s.video_volume}%` : ' · no song saved'}\n` +
    `Caption: ${escapeHtml((s.custom_caption || 'none').slice(0, 200))}\nHashtags: ${escapeHtml((s.hashtags || 'none').slice(0, 200))}` +
    (s.per_day && !s.publish_times ? '\n⚠️ Set the times, or nothing will publish.' : '');
  return show(ctx, text, build([
    [btn(s.refresh_token ? '🔁 Change YouTube account' : '🔗 Connect YouTube', `yt:connect:${id}`)],
    [btn(s.enabled ? '⏸ Disable' : '▶️ Enable', `yt:toggle:${id}`), btn('📣 Source channel', `yt:src:${id}`)],
    [btn('👁 Visibility', `yt:priv:${id}`), btn('⏱ Delete after', `yt:hours:${id}`)],
    [btn('🔢 Videos per day', `yt:ask:${id}:count`), btn('🕒 Publish times', `yt:ask:${id}:times`)],
    [btn('📝 Caption', `yt:ask:${id}:cap`), btn('#️⃣ Hashtags', `yt:ask:${id}:tags`)],
    [btn(s.music_on ? '🎶 Music: ON' : '🔇 Music: OFF', `yt:music:${id}`)],
    [btn('🎵 Song', `yt:ask:${id}:song`), btn('🔊 Song volume', `yt:ask:${id}:songvol`), btn('🎙 Video volume', `yt:ask:${id}:vidvol`)],
    [btn('📋 Upload status', `yt:jobs:${id}`)],
    [...(s.refresh_token ? [btn('🔌 Disconnect', `yt:disconnect:${id}`)] : []), btn('🗑 Remove', `yt:remove:${id}`)],
    [backBtn('yt:menu')],
  ]));
}

async function connect(ctx, id) {
  if (connecting) return reply(ctx, 'A connection is already waiting for approval.');
  connecting = true;
  let flow;
  try { flow = await auth.connect(id); } catch (err) { connecting = false; return reply(ctx, `⚠️ ${escapeHtml(err.message)}`); }
  // Not awaited: waiting here would block all other bot updates.
  flow.done()
    .then((title) => reply(ctx, `✅ Connected to <b>${escapeHtml(title)}</b>`, build([[btn('📺 Open', `yt:open:${id}`)]])))
    .catch((err) => reply(ctx, `⚠️ Not connected: ${escapeHtml(err.message)}`))
    .catch(() => {})
    .finally(() => { connecting = false; });
  return reply(ctx, `1. Open ${escapeHtml(flow.url)}\n2. Enter <code>${escapeHtml(flow.code)}</code>\n3. Choose the Google account and <b>YouTube channel</b> to upload to.`);
}

async function jobs(ctx, id) {
  const list = await repo.recent(id);
  const lines = list.map((j) => `${ICON[j.status]} #${j.id} ${escapeHtml(j.title.slice(0, 40))} — ${j.status === 'waiting' ? 'uploaded' : j.status}` +
    (j.video_id ? ` https://youtu.be/${j.video_id}` : '') + (j.last_error ? `\n<i>${escapeHtml(j.last_error.slice(0, 120))}</i>` : ''));
  const retries = list.filter((j) => j.status === 'failed').map((j) => btn(`🔄 Retry #${j.id}`, `yt:retry:${id}:${j.id}`));
  return show(ctx, `<b>📋 Recent uploads</b>\n${lines.join('\n') || 'None pending.'}`,
    build([...chunk(retries, 2), [btn('🔄 Refresh', `yt:jobs:${id}`), backBtn(`yt:open:${id}`)]]));
}

module.exports = async function youtube(ctx, action, args) {
  const { missing } = youtubeConfig();
  if (missing.length) return show(ctx, `<b>📺 YouTube Automation</b>\nAdd these environment variables, then redeploy:\n${missing.join('\n')}`, build([[backBtn()]]));

  if (action === 'menu') return accounts(ctx);
  if (action === 'add') {
    const empty = (await repo.list()).find((a) => !a.refresh_token && !a.source_chat_id);
    return home(ctx, (empty || await repo.createAccount()).id);
  }
  const id = Number(args[0]);
  const s = await repo.settings(id);
  if (!s) return accounts(ctx); // also covers buttons on messages from before this update
  const arg = args[1];

  if (action === 'connect') return connect(ctx, id);
  if (action === 'jobs') return jobs(ctx, id);
  if (action === 'ask' && PROMPTS[arg]) {
    await stateRouter.setState(ctx, 'yt_input', { field: arg, id });
    return reply(ctx, PROMPTS[arg]);
  }
  if (action === 'retry') { await repo.retry(id, Number(arg)); return jobs(ctx, id); }
  if (action === 'src') {
    const p = await channelPicker({ title: 'YouTube source channel', make: (n) => `yt:setsrc:${id}:${n}`, back: `yt:open:${id}` });
    return show(ctx, p.text, p.keyboard);
  }
  if (action === 'hours') {
    return show(ctx, '<b>Delete the Telegram post after:</b>',
      build([...chunk(HOURS.map((h) => btn(h ? age(h) : '🚫 Off', `yt:sethours:${id}:${h}`)), 3), [backBtn(`yt:open:${id}`)]]));
  }
  if (action === 'remove') {
    return show(ctx, 'Remove this YouTube channel and its queue from the bot? Videos already on YouTube and Telegram posts stay.',
      build([[btn('✅ Yes, remove', `yt:removec:${id}`), btn('Cancel', `yt:open:${id}`)]]));
  }
  if (action === 'removec') { await auth.disconnect(id); await repo.removeAccount(id); return accounts(ctx); }

  if (action === 'music') {
    if (!s.music_on && !s.song_file_id) return reply(ctx, 'To turn music on, first tap 🎵 Song and send a track.');
    await repo.saveSettings(id, { music_on: !s.music_on });
  }
  if (action === 'toggle') {
    if (!s.enabled && (!s.refresh_token || !s.source_chat_id)) return reply(ctx, 'Connect YouTube and select a source channel first.');
    await repo.saveSettings(id, { enabled: !s.enabled });
  }
  if (action === 'priv') await repo.saveSettings(id, { privacy: PRIVACY[(PRIVACY.indexOf(s.privacy) + 1) % PRIVACY.length] });
  if (action === 'sethours' && HOURS.includes(Number(arg))) {
    await repo.saveSettings(id, { delete_after_hours: Number(arg) });
    await repo.rescheduleDeletes(id, Number(arg));
  }
  if (action === 'setsrc') {
    const c = await channels.getByNumber(Number(arg));
    if (c) {
      const other = (await repo.list()).find((a) => a.id !== id && Number(a.source_chat_id) === Number(c.telegram_chat_id));
      if (other) return reply(ctx, `⚠️ That Telegram channel already feeds ${escapeHtml(other.channel_title || `channel ${other.id}`)}. Pick another.`);
      await repo.saveSettings(id, { source_chat_id: c.telegram_chat_id, source_title: c.title || c.username || `Channel ${c.number}` });
    }
  }
  if (action === 'disconnect') await auth.disconnect(id);
  return home(ctx, id);
};
