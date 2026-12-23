'use strict';
/**
 * HTML handling: cleaning, image placeholders, chunking, final sanitizing.
 * Article text is always treated as untrusted data.
 */
const cheerio = require('cheerio');
const sanitizeHtml = require('sanitize-html');
const crypto = require('crypto');

const ALLOWED_TAGS = ['h2', 'h3', 'h4', 'p', 'br', 'hr', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'u', 'blockquote', 'a', 'img', 'figure', 'figcaption',
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'pre', 'code', 'sup', 'sub'];

function sanitizeOptions(extra = {}) {
  return {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: { a: ['href', 'title', 'rel'], img: ['src', 'alt', 'title', 'width', 'height'], th: ['colspan', 'rowspan'], td: ['colspan', 'rowspan'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowProtocolRelative: false,
    transformTags: { h1: 'h2', h5: 'h4', h6: 'h4', ...(extra.transformTags || {}) },
  };
}

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function htmlToText(html) {
  const spaced = String(html || '').replace(/<\/(p|div|h[1-6]|li|tr|blockquote|figcaption)>|<br\s*\/?>/gi, ' $&');
  const $ = cheerio.load(`<body>${spaced}</body>`);
  $('script,style').remove();
  return $('body').text().replace(/\s+/g, ' ').trim();
}

const normalizeTitle = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const contentHash = (text) => crypto.createHash('sha256').update(String(text).toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex');

function resolveUrl(href, base) {
  try { return new URL(href, base).toString(); } catch { return null; }
}

/** Cleans raw article HTML: removes junk, fixes lazy images, makes URLs absolute, sanitizes. */
function cleanArticleHtml(rawHtml, baseUrl) {
  const $ = cheerio.load(`<div id="wa-root">${rawHtml || ''}</div>`);
  const root = $('#wa-root');
  root.find('script,style,iframe,noscript,form,button,input,select,textarea,svg,nav,aside,footer,object,embed').remove();
  root.find('.sharedaddy,.jp-relatedposts,.addtoany_share_save_container,.post-share,.social-share,.wp-block-buttons,.yarpp-related').remove();
  root.find('picture').each((_, el) => { const img = $(el).find('img').first(); if (img.length) $(el).replaceWith(img); else $(el).remove(); });
  root.find('img').each((_, el) => {
    const img = $(el);
    let src = img.attr('src');
    if (!src || src.startsWith('data:')) {
      src = img.attr('data-src') || img.attr('data-lazy-src') || img.attr('data-original') || (img.attr('srcset') || img.attr('data-srcset') || '').split(',')[0].trim().split(' ')[0];
    }
    const abs = src ? resolveUrl(src, baseUrl) : null;
    const w = Number(img.attr('width'));
    const h = Number(img.attr('height'));
    if (!abs || (w && w <= 2) || (h && h <= 2)) { img.remove(); return; }
    img.attr('src', abs);
  });
  root.find('a[href]').each((_, el) => { const abs = resolveUrl($(el).attr('href'), baseUrl); if (abs) $(el).attr('href', abs); else $(el).removeAttr('href'); });
  const clean = sanitizeHtml(root.html() || '', sanitizeOptions());
  return clean.replace(/<p>\s*(&nbsp;|\s)*<\/p>/gi, '').trim();
}

/** Extracts the article from a full web page (used when feeds only give a summary). */
function extractFromPage(pageHtml, pageUrl) {
  const $ = cheerio.load(pageHtml);
  const title = ($('meta[property="og:title"]').attr('content') || $('h1').first().text() || $('title').text() || '').trim();
  const dateStr = $('meta[property="article:published_time"]').attr('content') || $('time[datetime]').first().attr('datetime');
  const featured = $('meta[property="og:image"]').attr('content') || null;
  let best = null;
  let bestLen = 0;
  for (const sel of ['.entry-content', '.post-content', '.article-content', '[itemprop="articleBody"]', 'article', 'main', '#content']) {
    $(sel).each((_, el) => {
      const len = $(el).text().replace(/\s+/g, ' ').length;
      if (len > bestLen) { best = el; bestLen = len; }
    });
    if (bestLen > 600) break;
  }
  if (!best) best = $('body').get(0);
  const html = cleanArticleHtml($(best).html() || '', pageUrl);
  const d = dateStr ? new Date(dateStr) : null;
  return { title, html, featuredImage: featured ? resolveUrl(featured, pageUrl) : null, dateGmt: d && !Number.isNaN(d.getTime()) ? d.toISOString() : null };
}

/** Replaces images with [[IMG_n]] placeholders so the AI can never alter or invent image URLs. */
function prepareForAI(cleanHtml) {
  const $ = cheerio.load(`<div id="wa-root">${cleanHtml || ''}</div>`);
  const images = [];
  $('#wa-root figure').each((_, fig) => {
    const f = $(fig);
    const img = f.find('img').first();
    if (!img.length) return;
    images.push({ src: img.attr('src'), alt: img.attr('alt') || '', caption: f.find('figcaption').text().trim() });
    f.replaceWith(`<p>[[IMG_${images.length}]]</p>`);
  });
  $('#wa-root img').each((_, el) => {
    const img = $(el);
    images.push({ src: img.attr('src'), alt: img.attr('alt') || '', caption: '' });
    const token = `[[IMG_${images.length}]]`;
    const link = img.parent('a');
    const target = link.length && !link.text().trim() ? link : img;
    if (target.parent('p').length) target.replaceWith(token); else target.replaceWith(`<p>${token}</p>`);
  });
  return { html: $('#wa-root').html() || '', images };
}

const figureHtml = (img) => `<figure><img src="${esc(img.src)}" alt="${esc(img.alt)}">${img.caption ? `<figcaption>${esc(img.caption)}</figcaption>` : ''}</figure>`;

/** Puts original images back. Missing placeholders are appended; unknown ones are dropped. Returns { html, missing }. */
function restoreImages(aiHtml, images) {
  const used = new Set();
  const put = (n) => {
    const img = images[Number(n) - 1];
    if (!img || used.has(n)) return '';
    used.add(n);
    return figureHtml(img);
  };
  let out = String(aiHtml).replace(/<p[^>]*>\s*\[\[IMG_(\d+)\]\]\s*<\/p>/g, (_, n) => put(n)).replace(/\[\[IMG_(\d+)\]\]/g, (_, n) => put(n));
  const missing = [];
  images.forEach((img, i) => { if (!used.has(String(i + 1))) { missing.push(i + 1); out += figureHtml(img); } });
  return { html: out, missing };
}

/** Final sanitizing of AI output. Links that were not in the original article are removed. */
function sanitizeOutput(html, allowedHrefs) {
  const norm = (h) => String(h || '').replace(/\/+$/, '');
  const allowed = new Set([...(allowedHrefs || [])].map(norm));
  return sanitizeHtml(html, sanitizeOptions({
    transformTags: {
      a: (tagName, attribs) => (attribs.href && allowed.has(norm(attribs.href)) ? { tagName: 'a', attribs: { href: attribs.href, rel: 'noopener' } } : { tagName: 'span', attribs: {} }),
    },
  }));
}

function collectHrefs(html) {
  const $ = cheerio.load(`<div>${html}</div>`);
  const out = new Set();
  $('a[href]').each((_, el) => out.add($(el).attr('href')));
  return out;
}

/** Splits HTML into chunks of whole top-level blocks (for providers with small per-minute token limits). */
function splitBlocks(html, maxChars) {
  const $ = cheerio.load(`<div id="wa-root">${html}</div>`);
  const chunks = [];
  let cur = '';
  $('#wa-root').children().each((_, el) => {
    const part = $.html(el);
    if (cur && cur.length + part.length > maxChars) { chunks.push(cur); cur = ''; }
    cur += part;
  });
  if (cur) chunks.push(cur);
  return chunks.length ? chunks : [html];
}

module.exports = { htmlToText, normalizeTitle, contentHash, cleanArticleHtml, extractFromPage, prepareForAI, restoreImages, sanitizeOutput, collectHrefs, splitBlocks, resolveUrl, esc };
