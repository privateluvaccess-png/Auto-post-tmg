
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

/**
 * Discover usable article sources without treating a blocked homepage as fatal.
 */
async function discoverSource(input) {
  const base = normalizeSiteUrl(input);
  if (!base) throw new Error('That is not a valid website address.');

  const diagnostics = [];
  const result = {
    siteUrl: base,
    title: new URL(base).hostname,
    kind: null,
    apiBase: null,
    feedUrl: null,
    sitemapUrl: null,
  };

  // Homepage is optional.
  try {
    const home = await safeFetch(base, fetchOpts('text/html'));
    if (home.status === 200) {
      const found = discoverFromHtml(home.body, home.url || base);
      result.title = found.title || result.title;
      result._htmlFeeds = found.feeds || [];
    } else {
      diagnostics.push(`homepage: HTTP ${home.status}`);
    }
  } catch (e) {
    diagnostics.push(`homepage: ${e.message}`);
  }

  // Find sitemap locations through robots.txt.
  const sitemapCandidates = new Set([
    `${base}/wp-sitemap.xml`,
    `${base}/sitemap_index.xml`,
    `${base}/sitemap-index.xml`,
    `${base}/sitemap.xml`,
    `${base}/sitemap/sitemap.xml`,
  ]);

  try {
    const robots = await safeFetch(
      new URL('/robots.txt', base).toString(),
      fetchOpts('text/plain')
    );

    if (robots.status === 200) {
      for (const line of robots.body.split(/\r?\n/)) {
        const m = line.match(/^\s*sitemap\s*:\s*(\S+)/i);
        if (m) {
          try {
            sitemapCandidates.add(new URL(m[1], base).toString());
          } catch {
            diagnostics.push('robots.txt: invalid sitemap URL');
          }
        }
      }
    } else {
      diagnostics.push(`robots.txt: HTTP ${robots.status}`);
    }
  } catch (e) {
    diagnostics.push(`robots.txt: ${e.message}`);
  }

  // Discover WordPress REST API routes.
  const apiCandidates = [
    {
      probe: `${base}/wp-json/wp/v2/posts?per_page=1&_fields=id`,
      api: `${base}/wp-json`,
    },
    {
      probe: `${base}/?rest_route=/wp/v2/posts&per_page=1&_fields=id`,
      api: `${base}/?rest_route=`,
    },
  ];

  for (const candidate of apiCandidates) {
    try {
      const j = await getJson(candidate.probe);

      if (Array.isArray(j) && (j.length === 0 || (j[0] && j[0].id))) {
        result.apiBase = candidate.api;
        break;
      }

      diagnostics.push(
        `WordPress API ${candidate.probe}: unexpected response`
      );
    } catch (e) {
      diagnostics.push(
        `WordPress API ${candidate.probe}: ${e.message}`
      );
    }
  }

  // Discover RSS and Atom feeds.
  const feedCandidates = new Set([
    // The address itself, in case the owner pasted a feed link.
    base,
    ...(result._htmlFeeds || []),
    `${base}/rss/headlines/`,
    `${base}/feed/`,
    `${base}/feed`,
    `${base}/rss/`,
    `${base}/rss.xml`,
    `${base}/atom.xml`,
    `${base}/feed.xml`,
    `${base}/?feed=rss2`,
    `${base}/feed/atom/`,
    `${base}/comments/feed/`,
  ]);

  for (const url of feedCandidates) {
    try {
      const r = await safeFetch(
        url,
        fetchOpts(
          'application/rss+xml, application/atom+xml, application/xml, text/xml'
        )
      );

      if (r.status === 200) {
        try {
          const feed = parseFeed(r.body);

          if (feed && Array.isArray(feed.items)) {
            result.feedUrl = r.url || url;
            break;
          }
        } catch {
          diagnostics.push(`Feed ${url}: not a valid RSS/Atom document`);
        }
      } else {
        diagnostics.push(`Feed ${url}: HTTP ${r.status}`);
      }
    } catch (e) {
      diagnostics.push(`Feed ${url}: ${e.message}`);
    }
  }

  // Discover standard and nested sitemaps.
  for (const url of sitemapCandidates) {
    try {
      const r = await safeFetch(
        url,
        fetchOpts('application/xml, text/xml')
      );

      if (r.status !== 200) {
        diagnostics.push(`Sitemap ${url}: HTTP ${r.status}`);
        continue;
      }

      const sm = parseSitemap(r.body);

      if (!sm || !Array.isArray(sm.entries)) continue;

      result.sitemapUrl = r.url || url;

      if (sm.kind === 'index' && sm.entries.length) {
        const children = sm.entries
          .filter((e) =>
            e.loc && /post|news|article|blog|story/i.test(e.loc)
          )
          .sort((a, b) =>
            String(b.lastmod || '').localeCompare(
              String(a.lastmod || '')
            )
          );

        for (const child of children.slice(0, 3)) {
          try {
            const cr = await safeFetch(
              child.loc,
              fetchOpts('application/xml, text/xml')
            );

            if (cr.status === 200) {
              const childMap = parseSitemap(cr.body);

              if (
                childMap.kind === 'urlset' &&
                childMap.entries.length
              ) {
                result.sitemapUrl = cr.url || child.loc;
                break;
              }
            }
          } catch (e) {
            diagnostics.push(
              `Child sitemap ${child.loc}: ${e.message}`
            );
          }
        }
      }

      break;
    } catch (e) {
      diagnostics.push(`Sitemap ${url}: ${e.message}`);
    }
  }

  delete result._htmlFeeds;

  result.kind = result.apiBase
    ? 'wp_api'
    : result.feedUrl
      ? 'feed'
      : result.sitemapUrl
        ? 'sitemap'
        : null;

  if (!result.kind) {
    const detail = diagnostics.slice(0, 12).join('; ');

    throw new Error(
      `No usable WordPress API, RSS/Atom feed or sitemap was found. Checks: ${detail || 'all discovery checks failed'}`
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
      needsPage: htmlToText(it.content || '').length < 400,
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
      needsPage: true,
    }));
}

/** Completes items that only have a summary by fetching the real page. */
async function completeItems(items) {
  const out = [];

  for (const it of items) {
    if (!it.needsPage) {
      out.push({
        ...it,
        html: cleanArticleHtml(it.html, it.url),
      });
      continue;
    }

    try {
      const r = await safeFetch(it.url, fetchOpts('text/html'));

      if (r.status !== 200) {
        throw new Error(`HTTP ${r.status}`);
      }

      const page = extractFromPage(r.body, it.url);

      out.push({
        ...it,
        title: it.title || page.title,
        html: page.html,
        featuredImage: it.featuredImage || page.featuredImage,
        dateGmt: it.dateGmt || page.dateGmt,
      });
    } catch (e) {
      out.push({
        ...it,
        html: cleanArticleHtml(it.html, it.url),
        failedPage: e.message,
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
  fetchNewItems,
};
