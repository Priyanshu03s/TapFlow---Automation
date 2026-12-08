import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = 'superprofile-analysis/raw';
const PAGES_DIR = path.join(OUT_DIR, 'pages');
fs.mkdirSync(PAGES_DIR, { recursive: true });

const allUrls = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'all_sitemap_urls.json'), 'utf8'));

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function stripTags(html) {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

function getAttr(tag, attr) {
  const re = new RegExp(`\\b${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tag.match(re);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? '') : null;
}

function extractPageInfo(url, html) {
  const htmlTag = (html.match(/<html\b[^>]*>/i) || [''])[0];
  const lang = getAttr(htmlTag, 'lang');
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : '';

  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]);
  let metaDescription = '';
  let metaRobots = '';
  const og = {};
  const twitter = {};
  let generator = '';
  let viewport = '';
  for (const tag of metas) {
    const name = (getAttr(tag, 'name') || '').toLowerCase();
    const prop = (getAttr(tag, 'property') || '').toLowerCase();
    const content = getAttr(tag, 'content') || '';
    if (name === 'description') metaDescription = content;
    if (name === 'robots') metaRobots = content;
    if (name === 'generator') generator = content;
    if (name === 'viewport') viewport = content;
    if (prop.startsWith('og:')) og[prop] = content;
    if (name.startsWith('twitter:')) twitter[name] = content;
  }

  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map(m => m[0]);
  const canonicals = [];
  const hreflangs = [];
  const alternates = [];
  for (const tag of links) {
    const rel = (getAttr(tag, 'rel') || '').toLowerCase().split(/\s+/);
    const href = getAttr(tag, 'href');
    const hl = getAttr(tag, 'hreflang');
    const type = getAttr(tag, 'type');
    if (rel.includes('canonical') && href) canonicals.push(href);
    if (rel.includes('alternate') && hl && href) hreflangs.push({ hreflang: hl, href });
    if (rel.includes('alternate') && type && href) alternates.push({ type, href });
  }

  const jsonLdScripts = [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const jsonLdTypes = [];
  let jsonLdErrors = 0;
  for (const m of jsonLdScripts) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const collectTypes = (obj) => {
        if (!obj || typeof obj !== 'object') return;
        if (Array.isArray(obj)) return obj.forEach(collectTypes);
        if (obj['@type']) {
          if (Array.isArray(obj['@type'])) jsonLdTypes.push(...obj['@type']);
          else jsonLdTypes.push(obj['@type']);
        }
        if (obj['@graph']) collectTypes(obj['@graph']);
      };
      collectTypes(parsed);
    } catch {
      jsonLdErrors++;
    }
  }

  const headings = {};
  for (let lvl = 1; lvl <= 6; lvl++) {
    const matches = [...html.matchAll(new RegExp(`<h${lvl}\\b[^>]*>([\\s\\S]*?)<\\/h${lvl}>`, 'gi'))];
    headings[`h${lvl}`] = matches.map(m => stripTags(m[1])).filter(Boolean);
  }

  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map(m => m[0]);
  let imgMissingAlt = 0;
  let imgEmptyAlt = 0;
  let imgMissingDims = 0;
  for (const img of imgs) {
    const alt = getAttr(img, 'alt');
    const w = getAttr(img, 'width');
    const h = getAttr(img, 'height');
    if (alt === null) imgMissingAlt++;
    else if (alt.trim() === '') imgEmptyAlt++;
    if (!w || !h) imgMissingDims++;
  }

  const anchors = [...html.matchAll(/<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi)];
  const internalLinks = new Set();
  const externalLinks = new Set();
  for (const a of anchors) {
    const rawHref = decodeEntities(a[1] ?? a[2] ?? a[3] ?? '').trim();
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:') || rawHref.startsWith('javascript:')) continue;
    try {
      const resolved = new URL(rawHref, url);
      if (resolved.hostname === 'superprofile.bio' || resolved.hostname === 'www.superprofile.bio') {
        resolved.hash = '';
        internalLinks.add(resolved.toString());
      } else {
        externalLinks.add(resolved.toString());
      }
    } catch {}
  }

  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const bodyText = stripTags(bodyMatch ? bodyMatch[1] : html);
  const words = bodyText ? bodyText.split(/\s+/).filter(Boolean).length : 0;

  let stack = 'Unknown';
  if (html.includes('framerusercontent.com') || html.includes('Made in Framer') || html.includes('framer.com')) stack = 'Framer';
  else if (html.includes('__NEXT_DATA__') || html.includes('/_next/')) stack = 'Next.js';
  else if (html.includes('webflow')) stack = 'Webflow';
  else if (html.includes('astro')) stack = 'Astro';

  return {
    lang,
    title,
    titleLen: title.length,
    metaDescription,
    metaDescriptionLen: metaDescription.length,
    metaRobots,
    generator,
    viewport,
    canonicals,
    hreflangs,
    alternates,
    ogKeys: Object.keys(og),
    og,
    twitterKeys: Object.keys(twitter),
    jsonLdCount: jsonLdScripts.length,
    jsonLdTypes: [...new Set(jsonLdTypes)],
    jsonLdErrors,
    headings,
    imgCount: imgs.length,
    imgMissingAlt,
    imgEmptyAlt,
    imgMissingDims,
    internalLinksCount: internalLinks.size,
    internalLinks: [...internalLinks],
    externalLinksCount: externalLinks.size,
    externalLinks: [...externalLinks],
    wordCount: words,
    stack,
    bodyText,
  };
}

async function fetchManualRedirectChain(url, maxHops = 6) {
  const hops = [];
  let current = url;
  let finalHtml = '';
  let finalHeaders = {};
  let finalStatus = null;
  let error = null;
  for (let i = 0; i < maxHops; i++) {
    try {
      const res = await fetch(current, {
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(20000),
      });
      const headers = {};
      for (const [k, v] of res.headers.entries()) headers[k.toLowerCase()] = v;
      hops.push({
        url: current,
        status: res.status,
        location: headers['location'] || null,
        server: headers['server'] || null,
        framerSiteId: headers['framer-site-id'] || null,
        xRobotsTag: headers['x-robots-tag'] || null,
        contentType: headers['content-type'] || null,
      });
      if (res.status >= 300 && res.status < 400 && headers['location']) {
        current = new URL(headers['location'], current).toString();
        continue;
      }
      finalStatus = res.status;
      finalHeaders = headers;
      finalHtml = await res.text();
      break;
    } catch (e) {
      error = e.message;
      break;
    }
  }
  return { requestedUrl: url, finalUrl: current, finalStatus, hops, finalHeaders, finalHtml, error };
}

async function checkMdVersion(url) {
  if (url === 'https://superprofile.bio/' || url.endsWith('.html')) return { mdUrl: null, mdStatus: null };
  const mdUrl = url.replace(/\/$/, '') + '.md';
  try {
    const res = await fetch(mdUrl, {
      redirect: 'manual',
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(10000),
    });
    const ct = res.headers.get('content-type') || '';
    const text = res.status === 200 ? await res.text() : '';
    return { mdUrl, mdStatus: res.status, mdContentType: ct, mdBytes: text.length };
  } catch (e) {
    return { mdUrl, mdStatus: 'ERR:' + e.message };
  }
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return results;
}

function slugify(url) {
  const u = new URL(url);
  const p = (u.pathname === '/' ? 'root' : u.pathname.replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9._-]+/g, '_'));
  return p.slice(0, 120);
}

async function main() {
  const extraUrls = [
    'https://superprofile.bio/signup',
    'https://superprofile.bio/signin',
    'https://superprofile.bio/in/changelog',
    'https://superprofile.bio/changelog',
    'https://superprofile.bio/in/partner-program',
    'https://superprofile.bio/in/auto-dm',
    'https://superprofile.bio/about',
    'https://support.superprofile.bio/',
  ];
  const seen = new Set();
  const mainTargets = [];
  for (const item of [...allUrls.main, ...extraUrls.map(loc => ({ loc, source: 'extra' }))]) {
    if (!seen.has(item.loc)) {
      seen.add(item.loc);
      mainTargets.push({ ...item, source: item.source || 'main_sitemap' });
    }
  }
  const blogTargets = allUrls.blog.filter(b => !seen.has(b.loc)).map(b => ({ ...b, source: 'blog_sitemap' }));

  console.log(`Crawling ${mainTargets.length} main/extra pages and ${blogTargets.length} blog pages...`);

  const mainResults = await runPool(mainTargets, 8, async (item) => {
    const res = await fetchManualRedirectChain(item.loc);
    const info = res.finalHtml ? extractPageInfo(res.finalUrl, res.finalHtml) : null;
    const md = await checkMdVersion(item.loc);
    if (info && info.bodyText) {
      const slug = slugify(item.loc);
      fs.writeFileSync(
        path.join(PAGES_DIR, `${slug}.txt`),
        `URL: ${item.loc}\nFINAL_URL: ${res.finalUrl}\nSTATUS: ${res.finalStatus}\nTITLE: ${info.title}\nMETA_DESC: ${info.metaDescription}\nCANONICAL: ${info.canonicals.join(', ')}\nH1: ${info.headings.h1.join(' | ')}\nH2: ${info.headings.h2.join(' | ')}\n\n${info.bodyText}`,
        'utf8'
      );
    }
    const secHeaders = {
      hsts: res.finalHeaders['strict-transport-security'] || null,
      csp: res.finalHeaders['content-security-policy'] || null,
      xfo: res.finalHeaders['x-frame-options'] || null,
      xcto: res.finalHeaders['x-content-type-options'] || null,
      referrerPolicy: res.finalHeaders['referrer-policy'] || null,
      permissionsPolicy: res.finalHeaders['permissions-policy'] || null,
      cacheControl: res.finalHeaders['cache-control'] || null,
      server: res.finalHeaders['server'] || null,
      xPoweredBy: res.finalHeaders['x-powered-by'] || null,
      framerSiteId: res.finalHeaders['framer-site-id'] || null,
      serverTiming: res.finalHeaders['server-timing'] || null,
    };
    return {
      url: item.loc,
      source: item.source,
      lastmod: item.lastmod || null,
      priority: item.priority || null,
      finalUrl: res.finalUrl,
      finalStatus: res.finalStatus,
      hops: res.hops,
      error: res.error,
      secHeaders,
      md,
      info: info ? { ...info, bodyText: undefined } : null,
    };
  });

  fs.writeFileSync(path.join(OUT_DIR, 'main_crawl_report.json'), JSON.stringify(mainResults, null, 2));
  console.log('Saved main_crawl_report.json');

  const blogResults = await runPool(blogTargets, 12, async (item) => {
    const res = await fetchManualRedirectChain(item.loc);
    const info = res.finalHtml ? extractPageInfo(res.finalUrl, res.finalHtml) : null;
    return {
      url: item.loc,
      lastmod: item.lastmod || null,
      finalUrl: res.finalUrl,
      finalStatus: res.finalStatus,
      hops: res.hops.map(h => ({ url: h.url, status: h.status, location: h.location })),
      error: res.error,
      stack: info?.stack || null,
      title: info?.title || '',
      titleLen: info?.titleLen || 0,
      metaDescription: info?.metaDescription || '',
      metaDescriptionLen: info?.metaDescriptionLen || 0,
      metaRobots: info?.metaRobots || '',
      canonicals: info?.canonicals || [],
      hreflangs: info?.hreflangs || [],
      jsonLdTypes: info?.jsonLdTypes || [],
      h1: info?.headings?.h1 || [],
      h2Count: info?.headings?.h2?.length || 0,
      wordCount: info?.wordCount || 0,
      imgCount: info?.imgCount || 0,
      imgMissingAlt: info?.imgMissingAlt || 0,
      internalLinksCount: info?.internalLinksCount || 0,
      externalLinksCount: info?.externalLinksCount || 0,
    };
  });

  fs.writeFileSync(path.join(OUT_DIR, 'blog_crawl_report.json'), JSON.stringify(blogResults, null, 2));
  console.log('Saved blog_crawl_report.json');
}

main();
