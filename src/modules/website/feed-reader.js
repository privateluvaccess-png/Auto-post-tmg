'use strict';
/** RSS / Atom / sitemap parsing and feed discovery. */
const cheerio = require('cheerio');
const { XMLParser } = require('fast-xml-parser');

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', trimValues: true });
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const text = (v) => (v == null ? '' : typeof v === 'object' ? String(v['#text'] == null ? '' : v['#text']) : String(v));
const toIso = (s) => { const d = s ? new Date(s) : null; return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null; };

function parseXml(xml) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Unsafe XML rejected');
  return parser.parse(xml);
}

/** Returns { title, items:[{ title, link, id, content, date }] } or throws if the XML is not a feed. */
function parseFeed(xml) {
  const doc = parseXml(xml);
  if (doc.rss && doc.rss.channel) {
    const ch = doc.rss.channel;
    return {
      title: text(ch.title),
      items: arr(ch.item).map((i) => ({
        title: text(i.title), link: text(i.link) || text(i.guid), id: text(i.guid),
        content: text(i['content:encoded']) || text(i.description), date: toIso(text(i.pubDate) || text(i['dc:date'])),
      })),
    };
  }
  if (doc.feed) {
    return {
      title: text(doc.feed.title),
      items: arr(doc.feed.entry).map((e) => {
        const links = arr(e.link);
        const alt = links.find((l) => !l['@_rel'] || l['@_rel'] === 'alternate') || links[0] || {};
        return { title: text(e.title), link: alt['@_href'] || '', id: text(e.id), content: text(e.content) || text(e.summary), date: toIso(text(e.published) || text(e.updated)) };
      }),
    };
  }
  throw new Error('Not an RSS or Atom feed');
}

/** Returns { kind: 'index'|'urlset', entries:[{ loc, lastmod }] }. */
function parseSitemap(xml) {
  const doc = parseXml(xml);
  if (doc.sitemapindex) return { kind: 'index', entries: arr(doc.sitemapindex.sitemap).map((s) => ({ loc: text(s.loc), lastmod: toIso(text(s.lastmod)) })) };
  if (doc.urlset) return { kind: 'urlset', entries: arr(doc.urlset.url).map((u) => ({ loc: text(u.loc), lastmod: toIso(text(u.lastmod)) })) };
  throw new Error('Not a sitemap');
}

/** Finds feed URLs and the WordPress API link advertised in a page's <head>. */
function discoverFromHtml(html, baseUrl) {
  const $ = cheerio.load(html);
  const feeds = [];
  $('link[rel="alternate"]').each((_, el) => {
    const type = ($(el).attr('type') || '').toLowerCase();
    const href = $(el).attr('href');
    if (href && (type.includes('rss') || type.includes('atom'))) { try { feeds.push(new URL(href, baseUrl).toString()); } catch { /* ignore */ } }
  });
  return { feeds, title: $('title').first().text().trim() };
}

module.exports = { parseFeed, parseSitemap, discoverFromHtml };
