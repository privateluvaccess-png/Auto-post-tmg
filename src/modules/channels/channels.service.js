'use strict';
const channels = require('../../repositories/channels.repository');
const schedules = require('../../repositories/schedules.repository');
const { api, getBotInfo } = require('../../services/telegram.service');

/** Accepts @name, t.me/name, numeric id. Returns a value for getChat or null. */
function parseChannelRef(text) {
  const t = String(text || '').trim();
  const m = t.match(/(?:https?:\/\/)?t\.me\/([A-Za-z][A-Za-z0-9_]{3,})/i);
  if (m) return `@${m[1]}`;
  if (/^@?[A-Za-z][A-Za-z0-9_]{3,}$/.test(t)) return t.startsWith('@') ? t : `@${t}`;
  if (/^-?\d{5,}$/.test(t)) return Number(t);
  return null;
}

/** Works for a forwarded channel post or typed text. */
function refFromMessage(message) {
  const origin = message.forward_origin;
  if (origin && origin.type === 'channel' && origin.chat) return origin.chat.id;
  if (message.forward_from_chat) return message.forward_from_chat.id;
  return parseChannelRef(message.text);
}

/** Checks the bot is an administrator allowed to post. */
async function checkAccess(chatId) {
  try {
    const me = await getBotInfo();
    const member = await api((a) => a.getChatMember(chatId, me.id), { retries: 1 });
    if (member.status !== 'administrator' && member.status !== 'creator') return { ok: false, reason: 'The bot is not an administrator of this channel.' };
    if (member.status === 'administrator' && member.can_post_messages === false) return { ok: false, reason: 'The bot is an admin but lacks the "Post messages" permission.' };
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: `Telegram said: ${err.description || err.message}` };
  }
}

async function connect(ref) {
  let chat;
  try {
    chat = await api((a) => a.getChat(ref), { retries: 1 });
  } catch (err) {
    return { ok: false, error: `Could not find that channel (${err.description || err.message}). Add the bot as admin first.` };
  }
  if (chat.type !== 'channel' && chat.type !== 'supergroup') return { ok: false, error: 'That is not a channel.' };
  const access = await checkAccess(chat.id);
  if (!access.ok) return { ok: false, error: access.reason };

  const existing = await channels.getByChatId(chat.id);
  if (existing) return { ok: true, channel: existing, created: false };
  const channel = await channels.create({ telegram_chat_id: chat.id, title: chat.title || null, username: chat.username || null });
  return { ok: true, channel, created: true };
}

/** All channels, each with its schedule row attached as `.schedule`. */
async function listWithStatus() {
  const [list, scs] = await Promise.all([channels.list(), schedules.listAll()]);
  const byId = new Map(scs.map((s) => [s.channel_id, s]));
  return list.map((c) => ({ ...c, schedule: byId.get(c.id) || null }));
}

async function getDetails(channel) {
  const [settings, schedule, cols] = await Promise.all([
    channels.getSettings(channel.id), schedules.get(channel.id), channels.listCollections(channel.id),
  ]);
  return { settings, schedule, collections: cols };
}

const label = (c) => c.title || (c.username ? `@${c.username}` : `Channel ${c.number}`);

module.exports = {
  parseChannelRef, refFromMessage, checkAccess, connect, listWithStatus, getDetails, label,
  getByNumber: channels.getByNumber, remove: (c) => channels.remove(c.id), setEnabled: (c, v) => channels.update(c.id, { is_enabled: v }),
  updateSettings: (c, patch) => channels.updateSettings(c.id, patch),
  listCollections: (c) => channels.listCollections(c.id),
  linkCollection: (c, col) => channels.linkCollection(c.id, col.id),
  unlinkCollection: (c, col) => channels.unlinkCollection(c.id, col.id),
};
