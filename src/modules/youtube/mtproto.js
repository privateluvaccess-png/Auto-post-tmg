'use strict';
/** Downloads channel videos over MTProto (same bot token), avoiding the Bot API's 20 MB limit. */
const { getConfig } = require('../../config/environment');
const { youtubeConfig } = require('./config');

const PART = 512 * 1024;
let connecting;

async function connect() {
  const { TelegramClient } = require('telegram'); // lazy: not loaded unless used
  const { StringSession } = require('telegram/sessions');
  const cfg = youtubeConfig();
  // In-memory session: two instances sharing a saved key (during a deploy) could invalidate it.
  const client = new TelegramClient(new StringSession(''), cfg.apiId, cfg.apiHash, { connectionRetries: 5 });
  await client.start({ botAuthToken: getConfig().botToken });
  return client;
}

function getClient() {
  if (!connecting) connecting = connect().catch((e) => { connecting = null; throw e; });
  return connecting;
}

const timeout = (promise, ms = 120000) => {
  let t;
  return Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('Telegram timed out')), ms); })])
    .finally(() => clearTimeout(t));
};

/** Returns { size, mimeType, source(offset) } for a video post. */
async function openVideo(chatId, messageId) {
  const { Api } = require('telegram');
  const bigInt = require('big-integer');
  const client = await timeout(getClient());
  const channelId = bigInt(String(chatId).replace(/^-100/, ''));
  const found = await timeout(client.invoke(new Api.channels.GetChannels({
    id: [new Api.InputChannel({ channelId, accessHash: bigInt.zero })],
  })));
  const channel = new Api.InputChannel({ channelId, accessHash: found.chats[0].accessHash });
  const res = await timeout(client.invoke(new Api.channels.GetMessages({ channel, id: [new Api.InputMessageID({ id: Number(messageId) })] })));
  const media = res.messages[0] && res.messages[0].media;
  const doc = media && media.document;
  if (!doc) throw Object.assign(new Error('The Telegram post or its video no longer exists'), { permanent: true });

  async function* source(offset) {
    const start = offset - (offset % PART); // Telegram needs aligned offsets
    let skip = offset - start;
    const it = client.iterDownload({ file: media, offset: bigInt(start), requestSize: PART })[Symbol.asyncIterator]();
    for (;;) {
      const { value, done } = await timeout(it.next());
      if (done) return;
      yield skip ? value.subarray(skip) : value;
      skip = 0;
    }
  }
  return { size: Number(doc.size.toString()), mimeType: doc.mimeType || 'video/mp4', source };
}

module.exports = { openVideo };
