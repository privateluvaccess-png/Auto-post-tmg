
'use strict';
/** Discovers and reads WordPress sites: REST API first, then RSS/Atom, then sitemap. */
const cheerio = require('cheerio');
const { safeFetch, validateUrl } = require('./safe-fetch');
const { parseFeed, parseSitemap, discoverFromHtml } = require('./feed-reader');
const { cleanArticleHtml, extractFromPage, htmlToText } = require('./extractor');
const { websiteConfig } = require('./config');

const fetchOpts = (accept) => ({ accept, maxBytes: websiteConfig().limits.fetchMaxBytes });

function normalizeSiteUrl(input) {
  let s = String(input || '').trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  const v = validateUrl(s);
  if (!v.ok) return null;
  return `${v.url.origin}${v.url.pathname.replace(/\/+$/, '')}`;
}

const decodeTitle = (t) => cheerio.load(`<p>${t || ''}</p>`).text().trim();

async function getJson(url) {
  const r = await safeFetch(url, fetchOpts('application/json'));
  if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
  return JSON.parse(r.body);
}

/** Works out how to read a site. */
async function discoverSource(input) {
  const base = normalizeSiteUrl(input);
  if (!base) throw new Error('That is not a valid website address.');

  // Homepage is only one discovery hint.
  // A homepage 403 must not stop API, feed or sitemap checks.
  let found = { title: null, feeds: [] };
  let homeError = null;

  try {
    const home = await safeFetch(base, fetchOpts('text/html'));
    if (home.status === 200) {
      found = discoverFromHtml(home.body, base);
    } else {
      homeError = `Homepage answered HTTP ${home.status}`;
    }
  } catch (err) {
    homeError = err.message;
  }

  const result = {
    siteUrl: base,
    title: found.title || new URL(base).hostname,
    kind: null,
    apiBase: null,
    feedUrl: null,
    sitemapUrl: null,
    homeError,
  };

  // Check WordPress REST API even if homepage failed.
  for (const url of [
    `${base}/wp-json/wp/v2/posts?per_page=1&_fields=id,date_gmt,link`,
    `${base}/?rest_route=/wp/v2/posts&per_page=1&_fields=id,date_gmt,link`
  ]) {
    try {
      const j = await getJson(url);
      if (Array.isArray(j) && (j.length === 0 || j[0].id)) {
        result.apiBase = url.includes('rest_route')
          ? `${base}/?rest_route=`
          : `${base}/wp-json`;
        break;
      }
    } catch {
      // Try the next API address.
    }
  }

  // Check RSS and Atom feeds.
  const feedCandidates = [
    ...found.feeds,
    `${base}/feed/`,
    `${base}/feed`,
    `${base}/?feed=rss2`,
    `${base}/feed/atom/`
  ];

  for (const url of [...new Set(feedCandidates)]) {
    try {
      const r = await safeFetch(
        url,
        fetchOpts('application/rss+xml, application/atom+xml, text/xml')
      );

      if (r.status === 200 && parseFeed(r.body)) {
        result.feedUrl = url;
        break;
      }
    } catch {
      // Try the next feed address.
    }
  }

  // Check sitemap addresses.
  for (const url of [
    `${base}/wp-sitemap.xml`,
    `${base}/sitemap_index.xml`,
    `${base}/sitemap.xml`
  ]) {
    try {
      const r = await safeFetch(
        url,
        fetchOpts('application/xml, text/xml')
      );

      if (r.status === 200 && parseSitemap(r.body)) {
        result.sitemapUrl = url;
        break;
      }
    } catch {
      // Try the next sitemap address.
    }
  }

  // Select the first working source.
  result.kind = result.apiBase
    ? 'wp_api'
    : result.feedUrl
      ? 'feed'
      : result.sitemapUrl
        ? 'sitemap'
        : null;

  if (!result.kind) {
    const detail = homeError
      ? ` (homepage check also failed: ${homeError})`
      : '';

    throw new Error(
      `Could not find a WordPress API, RSS/Atom feed or sitemap on that site${detail}.`
    );
  }

  return result;
}

function mapWpPost(p) {
  const media = p._embedded &&
    p._embedded['wp:featuredmedia'] &&
    p._embedded['wp:featuredmedia'][0];

  return {
    wpId: String(p.id),
    url: p.link,
    title: decodeTitle(p.title && p.title.rendered),
    html: (p.content && p.content.rendered) || '',
    dateGmt: p.date_gmt ? `${p.date_gmt}Z` : null,
    featuredImage: media && media.source_url
      ? media.source_url
      : null,
  };
}

async function fromApi(source, limit) {
  const sep = source.api_base.includes('?') ? '&' : '?';
  const fields = 'id,date_gmt,link,title,content,status,_links,_embedded';

  const url = `${source.api_base}/wp/v2/posts${sep}per_page=${limit}&orderby=date&order=desc&_embed=wp:featuredmedia&_fields=${fields}`;

  const list = await getJson(url);

  return list
    .filter((p) => !p.status || p.status === 'publish')
    .map(mapWpPost);
}

async function fromFeed(source, limit) {
  const r = await safeFetch(
    source.feed_url,
    fetchOpts('application/rss+xml, application/atom+xml, text/xml')
  );

  if (r.status !== 200) {
    throw new Error(`Feed answered HTTP ${r.status}`);
  }

  const feed = parseFeed(r.body);
  const items = [];

  for (const it of feed.items.slice(0, limit)) {
    if (!it.link) continue;

    items.push({
      wpId: null,
      url: it.link,
      title: decodeTitle(it.title),
      html: it.content || '',
      dateGmt: it.date,
      featuredImage: null,
      needsPage: htmlToText(it.content || '').length < 400
    });
  }

  return items;
}

async function fromSitemap(source, limit, sinceIso) {
  let r = await safeFetch(
    source.sitemap_url,
    fetchOpts('application/xml, text/xml')
  );

  let sm = parseSitemap(r.body);

  if (sm.kind === 'index') {
    const child = sm.entries
      .filter((e) => /post|news|article/i.test(e.loc))
      .sort((a, b) =>
        String(b.lastmod).localeCompare(String(a.lastmod))
      )[0] || sm.entries[0];

    if (!child) return [];

    r = await safeFetch(
      child.loc,
      fetchOpts('application/xml, text/xml')
    );

    sm = parseSitemap(r.body);
  }

  const withDates = sm.entries.filter((e) => e.lastmod);

  if (!withDates.length) {
    throw new Error(
      'This sitemap has no dates (lastmod), so new posts cannot be detected safely. Use a feed instead.'
    );
  }

  return withDates
    .filter((e) => !sinceIso || e.lastmod > sinceIso)
    .sort((a, b) => b.lastmod.localeCompare(a.lastmod))
    .slice(0, limit)
    .map((e) => ({
      wpId: null,
      url: e.loc,
      title: '',
      html: '',
      dateGmt: e.lastmod,
      featuredImage: null,
      needsPage: true
    }));
}

/** Completes items that only have a summary by fetching the real page. */
async function completeItems(items) {
  const out = [];

  for (const it of items) {
    if (!it.needsPage) {
      out.push({
        ...it,
        html: cleanArticleHtml(it.html, it.url)
      });
      continue;
    }

    try {
      const r = await safeFetch(
        it.url,
        fetchOpts('text/html')
      );

      if (r.status !== 200) {
        throw new Error(`HTTP ${r.status}`);
      }

      const page = extractFromPage(r.body, it.url);

      out.push({
        ...it,
        title: it.title || page.title,
        html: page.html,
        featuredImage: it.featuredImage || page.featuredImage,
        dateGmt: it.dateGmt || page.dateGmt
      });
    } catch (e) {
      out.push({
        ...it,
        html: cleanArticleHtml(it.html, it.url),
        failedPage: e.message
      });
    }
  }

  return out.filter((i) => i.html && i.html.length > 0);
}

/**
 * Returns articles newer than the source's watermark (oldest first).
 * options.history = N ignores the watermark and returns the latest N.
 */
async function fetchNewItems(source, { history = 0 } = {}) {
  const limit = history || 10;
  const since = history ? null : source.last_seen_at;
  const tries = [];

  if (source.kind === 'wp_api' && source.api_base) {
    tries.push(() => fromApi(source, limit));
  }

  if (source.feed_url) {
    tries.push(() => fromFeed(source, limit));
  }

  if (source.sitemap_url) {
    tries.push(() => fromSitemap(source, limit, since));
  }

  let lastErr = null;

  for (const t of tries) {
    try {
      let items = await t();

      if (since) {
        items = items.filter(
          (i) => i.dateGmt && i.dateGmt > since
        );
      }

      items.sort((a, b) =>
        String(a.dateGmt).localeCompare(String(b.dateGmt))
      );

      return completeItems(items);
    } catch (e) {
      lastErr = e;
    }
  }

  throw lastErr || new Error('No way to read this source');
}

module.exports = {
  normalizeSiteUrl,
  discoverSource,
  fetchNewItems
};
