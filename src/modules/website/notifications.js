'use strict';
/** Telegram messages for Website Automation. Never includes keys, tokens or other secrets. */
const { api } = require('../../services/telegram.service');
const { getConfig } = require('../../config/environment');
const alerts = require('../monitoring/alerts');
const logger = require('../logging/logger');
const { btn, build } = require('../../utilities/keyboard');
const { escapeHtml: h } = require('../../utilities/html');
const { formatDateTime } = require('../../utilities/time');

async function send(chatId, text, keyboard) {
  try {
    await api((a) => a.sendMessage(chatId, String(text).slice(0, 4000), { parse_mode: 'HTML', reply_markup: keyboard, link_preview_options: { is_disabled: true } }), { retries: 2 });
  } catch (e) {
    logger.warn('website', 'Could not send Telegram notification', { message: e.message });
  }
}
const toOwner = (text, keyboard) => send(getConfig().ownerId, text, keyboard);

const link = (url, label) => (url ? `<a href="${h(url)}">${h(label)}</a>` : '—');
const aiLine = (a) => (a.ai_provider && a.ai_provider !== 'none' ? `✅ Improved by ${h(a.ai_provider)}${a.ai_model ? ` (${h(a.ai_model)})` : ''}` : '⚠️ Original text (no AI)');

function published(article, { draft, bloggerLink }) {
  return toOwner([
    draft ? '📝 <b>Saved as draft on Blogger</b>' : '✅ <b>Published on Blogger</b>',
    `<b>${h(article.ai_title || article.title_original)}</b>`,
    `Category: ${h(article.category || '—')}`,
    `Labels: ${h((article.labels || []).join(', ') || '—')}`,
    `Source: ${h(article.source_site || '—')}`,
    `Original: ${link(article.canonical_url, 'open original')}`,
    `Blogger: ${link(bloggerLink, draft ? 'open draft in Blogger' : 'open published post')}`,
    `AI: ${aiLine(article)}`,
    `Status: ${draft ? 'Draft (not public yet)' : 'Published'}`,
  ].join('\n'), draft ? build([[btn('🚀 Publish now', `web:art:pub:${article.number}`)]]) : undefined);
}

const failed = (article, reason) => toOwner(
  `❌ <b>Article failed</b>\n<b>${h(article.title_original)}</b>\nReason: ${h(String(reason).slice(0, 300))}\nOpen 🌐 Website Automation → 📋 Pending Articles to retry, publish the original, or skip.`,
  build([[btn('📋 Pending Articles', 'web:pend:0')]])
);

const quota = (retryAtMs) => alerts.notify('web-quota',
  `⏳ <b>Free AI quota used up</b>\nArticles are waiting in the queue and will resume automatically around ${h(formatDateTime(retryAtMs))}. Nothing paid is ever used.`, 6 * 3600 * 1000);

const sourceError = (source, msg) => alerts.notify(`web-src-${source.id}`,
  `⚠️ <b>Cannot read source</b> ${h(source.site_url)}\n${h(String(msg).slice(0, 200))}`, 3 * 3600 * 1000);

const bloggerNotReady = () => alerts.notify('web-blogger',
  '⚠️ <b>Blogger is not ready</b>. Open 🌐 Website Automation → 🌐 Connect Blogger and choose your blog. Articles wait in the queue meanwhile.', 6 * 3600 * 1000);

function approval(article) {
  const n = article.number;
  return toOwner([
    '🕵️ <b>Article ready for your approval</b>',
    `<b>${h(article.ai_title || article.title_original)}</b>`,
    `Category: ${h(article.category || '—')} · Labels: ${h((article.labels || []).join(', ') || '—')}`,
    `Source: ${h(article.source_site || '—')}`,
    `Original: ${link(article.canonical_url, 'open original')}`,
    `AI: ${aiLine(article)}`,
  ].join('\n'), build([
    [btn('✅ Publish live', `web:art:live:${n}`), btn('📝 Save as draft', `web:art:draft:${n}`)],
    [btn('🗂 Change category', `web:art:cat:${n}`), btn('❌ Reject', `web:art:rej:${n}`)],
  ]));
}

/** Sent after Google login: auto-selects a single blog or asks which one to use. */
async function sendBlogChooser(adminId) {
  const blogger = require('./blogger');
  const dbm = require('../../repositories/website.repository');
  try {
    const blogs = await blogger.listBlogs();
    if (blogs.length === 1) {
      await dbm.updateSettings({ blogger_blog_id: blogs[0].id, blogger_blog_name: blogs[0].name, blogger_blog_url: blogs[0].url });
      return send(adminId, `✅ <b>Blogger connected</b>\nBlog selected: <b>${h(blogs[0].name)}</b>\nPublishing mode is <b>Draft only</b> until you change it.`, build([[btn('🌐 Website Automation', 'web:menu')]]));
    }
    if (!blogs.length) return send(adminId, '✅ Blogger connected, but this Google account has no blogs. Create one at blogger.com, then reconnect.');
    return send(adminId, '✅ <b>Blogger connected</b>\nWhich blog should articles go to?', build(blogs.slice(0, 10).map((b) => [btn(b.name.slice(0, 40), `web:bl:set:${b.id}`)])));
  } catch (e) {
    return send(adminId, `✅ Connected, but the blog list failed: ${h(e.message)}. Open 🌐 Connect Blogger and try again.`);
  }
}

module.exports = { send, toOwner, published, failed, quota, sourceError, bloggerNotReady, approval, sendBlogChooser };
