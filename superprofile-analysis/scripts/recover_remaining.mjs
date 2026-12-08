import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = 'superprofile-analysis/raw';
const PAGES_DIR = path.join(OUT_DIR, 'pages');
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
  const headMatch = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  const rawHead = headMatch ? headMatch[1] : html.slice(0, 20000);
  const cleanHead = rawHead.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  const titleMatch = cleanHead.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : '';

  const metas = [...cleanHead.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]);
  let metaDescription = '', metaRobots = '', generator = '', viewport = '';
  const og = {}, twitter = {};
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

  const links = [...cleanHead.matchAll(/<link\b[^>]*>/gi)].map(m => m[0]);
  const canonicals = [], hreflangs = [], alternates = [];
  for (const tag of links) {
    const rel = (getAttr(tag, 'rel') || '').toLowerCase().split(/\s+/);
    const href = getAttr(tag, 'href'), hl = getAttr(tag, 'hreflang'), type = getAttr(tag, 'type');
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
      const collect = (obj) => {
        if (!obj || typeof obj !== 'object') return;
        if (Array.isArray(obj)) return obj.forEach(collect);
        if (obj['@type']) (Array.isArray(obj['@type']) ? obj['@type'] : [obj['@type']]).forEach(t => jsonLdTypes.push(t));
        if (obj['@graph']) collect(obj['@graph']);
      };
      collect(parsed);
    } catch { jsonLdErrors++; }
  }

  const bodyOnly = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  const headings = {};
  for (let lvl = 1; lvl <= 6; lvl++) {
    headings[`h${lvl}`] = [...bodyOnly.matchAll(new RegExp(`<h${lvl}\\b[^>]*>([\\s\\S]*?)<\\/h${lvl}>`, 'gi'))].map(m => stripTags(m[1])).filter(Boolean);
  }

  const imgs = [...bodyOnly.matchAll(/<img\b[^>]*>/gi)].map(m => m[0]);
  let imgMissingAlt = 0, imgEmptyAlt = 0, imgMissingDims = 0;
  for (const img of imgs) {
    const alt = getAttr(img, 'alt'), w = getAttr(img, 'width'), h = getAttr(img, 'height');
    if (alt === null) imgMissingAlt++; else if (alt.trim() === '') imgEmptyAlt++;
    if (!w || !h) imgMissingDims++;
  }

  const anchors = [...bodyOnly.matchAll(/<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi)];
  const internalLinks = new Set(), externalLinks = new Set();
  for (const a of anchors) {
    const rawHref = decodeEntities(a[1] ?? a[2] ?? a[3] ?? '').trim();
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:') || rawHref.startsWith('javascript:')) continue;
    try {
      const resolved = new URL(rawHref, url);
      if (resolved.hostname === 'superprofile.bio' || resolved.hostname === 'www.superprofile.bio') {
        resolved.hash = '';
        internalLinks.add(resolved.toString());
      } else externalLinks.add(resolved.toString());
    } catch {}
  }

  const bodyMatch = bodyOnly.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const bodyText = stripTags(bodyMatch ? bodyMatch[1] : bodyOnly);
  const words = bodyText ? bodyText.split(/\s+/).filter(Boolean).length : 0;

  let stack = 'Unknown';
  if (html.includes('framerusercontent.com') || html.includes('Made in Framer') || html.includes('framer.com')) stack = 'Framer';
  else if (html.includes('/features/site.css') || html.includes('rel="alternate" type="text/markdown"')) stack = 'CustomStaticFeatures';
  else if (html.includes('__NEXT_DATA__') || html.includes('/_next/')) stack = 'Next.js';
  else if (html.includes('webflow')) stack = 'Webflow';
  else if (html.includes('astro')) stack = 'Astro';

  return {
    lang, title, titleLen: title.length, metaDescription, metaDescriptionLen: metaDescription.length,
    metaRobots, generator, viewport, canonicals, hreflangs, alternates,
    ogKeys: Object.keys(og), og, twitterKeys: Object.keys(twitter),
    jsonLdCount: jsonLdScripts.length, jsonLdTypes: [...new Set(jsonLdTypes)], jsonLdErrors,
    headings, imgCount: imgs.length, imgMissingAlt, imgEmptyAlt, imgMissingDims,
    internalLinksCount: internalLinks.size, internalLinks: [...internalLinks],
    externalLinksCount: externalLinks.size, externalLinks: [...externalLinks],
    wordCount: words, stack, bodyText,
  };
}

async function fetchManualRedirectChain(url, maxHops = 6) {
  const hops = [];
  let current = url, finalHtml = '', finalHeaders = {}, finalStatus = null, error = null;
  for (let i = 0; i < maxHops; i++) {
    try {
      const res = await fetch(current, {
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(20000),
      });
      const headers = {};
      for (const [k, v] of res.headers.entries()) headers[k.toLowerCase()] = v;
      hops.push({
        url: current, status: res.status, location: headers['location'] || null,
        server: headers['server'] || null, framerSiteId: headers['framer-site-id'] || null,
        xRobotsTag: headers['x-robots-tag'] || null, contentType: headers['content-type'] || null,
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

function slugify(url) {
  const u = new URL(url);
  return (u.pathname === '/' ? 'root' : u.pathname.replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9._-]+/g, '_')).slice(0, 120);
}

const main = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'main_crawl_report.json'), 'utf8'));
const blog = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'blog_crawl_report.json'), 'utf8'));

for (const entry of main.filter(p => p.finalStatus !== 200 && p.url !== 'https://superprofile.bio/signup' && p.url !== 'https://superprofile.bio/signin')) {
  await sleep(900);
  const res = await fetchManualRedirectChain(entry.url);
  if (res.finalStatus === 200 && res.finalHtml) {
    const info = extractPageInfo(res.finalUrl, res.finalHtml);
    fs.writeFileSync(
      path.join(PAGES_DIR, `${slugify(entry.url)}.txt`),
      `URL: ${entry.url}\nFINAL_URL: ${res.finalUrl}\nSTATUS: ${res.finalStatus}\nTITLE: ${info.title}\nMETA_DESC: ${info.metaDescription}\nCANONICAL: ${info.canonicals.join(', ')}\nH1: ${info.headings.h1.join(' | ')}\nH2: ${info.headings.h2.join(' | ')}\n\n${info.bodyText}`,
      'utf8'
    );
    entry.finalUrl = res.finalUrl;
    entry.finalStatus = res.finalStatus;
    entry.hops = res.hops;
    entry.error = res.error;
    entry.secHeaders = {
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
    entry.info = { ...info, bodyText: undefined };
    console.log('MAIN OK:', entry.url, 'words=', info.wordCount);
  } else {
    console.log('MAIN STILL:', res.finalStatus, entry.url, res.error || '');
  }
}
fs.writeFileSync(path.join(OUT_DIR, 'main_crawl_report.json'), JSON.stringify(main, null, 2));

const blogRem = blog.filter(b => b.finalStatus !== 200);
console.log('Remaining blog URLs:', blogRem.length);
let bOk = 0;
for (const b of blogRem) {
  await sleep(600);
  const res = await fetchManualRedirectChain(b.url);
  if (res.finalStatus === 200 && res.finalHtml) {
    const info = extractPageInfo(res.finalUrl, res.finalHtml);
    b.finalUrl = res.finalUrl;
    b.finalStatus = res.finalStatus;
    b.hops = res.hops.map(h => ({ url: h.url, status: h.status, location: h.location }));
    b.error = res.error;
    b.stack = info.stack;
    b.title = info.title;
    b.titleLen = info.titleLen;
    b.metaDescription = info.metaDescription;
    b.metaDescriptionLen = info.metaDescriptionLen;
    b.metaRobots = info.metaRobots;
    b.canonicals = info.canonicals;
    b.hreflangs = info.hreflangs;
    b.jsonLdTypes = info.jsonLdTypes;
    b.h1 = info.headings.h1;
    b.h2Count = info.headings.h2.length;
    b.wordCount = info.wordCount;
    b.imgCount = info.imgCount;
    b.imgMissingAlt = info.imgMissingAlt;
    b.internalLinksCount = info.internalLinksCount;
    b.externalLinksCount = info.externalLinksCount;
    bOk++;
  } else {
    console.log('BLOG STILL:', res.finalStatus, b.url, res.error || '');
    await sleep(1500);
  }
}
fs.writeFileSync(path.join(OUT_DIR, 'blog_crawl_report.json'), JSON.stringify(blog, null, 2));
console.log('Done! Main 200s:', main.filter(x => x.finalStatus === 200).length, '/', main.length, '| Blog 200s:', blog.filter(x => x.finalStatus === 200).length, '/', blog.length);
