import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = 'superprofile-analysis/raw';
const main = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'main_crawl_report.json'), 'utf8'));
const blog = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'blog_crawl_report.json'), 'utf8'));

// 1. Stack & section breakdown for main
const bySection = {};
const byStack = {};
const secByStack = {};

function getSection(url) {
  const p = new URL(url).pathname;
  if (p === '/' || p === '/in') return 'home';
  if (p === '/pricing' || p === '/in/pricing') return 'pricing';
  if (p.startsWith('/in/changelog') || p.startsWith('/changelog')) return 'changelog';
  if (p.startsWith('/in/')) return 'in_other';
  const seg = '/' + p.split('/').filter(Boolean)[0];
  return seg;
}

const titleMap = new Map();
const descMap = new Map();
const inboundCounts = new Map();
for (const p of main) inboundCounts.set(p.url.replace(/\/$/, ''), 0);

for (const p of main) {
  const sec = getSection(p.url);
  bySection[sec] = bySection[sec] || { total: 0, ok: 0, wordsSum: 0, stacks: {} };
  bySection[sec].total++;
  if (p.finalStatus === 200) {
    bySection[sec].ok++;
    const st = p.info?.stack || 'Unknown';
    bySection[sec].stacks[st] = (bySection[sec].stacks[st] || 0) + 1;
    bySection[sec].wordsSum += p.info?.wordCount || 0;
    byStack[st] = (byStack[st] || 0) + 1;

    secByStack[st] = secByStack[st] || { count: 0, hsts: 0, csp: 0, xfo: 0, xcto: 0, rp: 0, pp: 0 };
    secByStack[st].count++;
    if (p.secHeaders?.hsts) secByStack[st].hsts++;
    if (p.secHeaders?.csp) secByStack[st].csp++;
    if (p.secHeaders?.xfo) secByStack[st].xfo++;
    if (p.secHeaders?.xcto) secByStack[st].xcto++;
    if (p.secHeaders?.referrerPolicy) secByStack[st].rp++;
    if (p.secHeaders?.permissionsPolicy) secByStack[st].pp++;

    if (p.info?.title) {
      titleMap.set(p.info.title, [...(titleMap.get(p.info.title) || []), p.url]);
    }
    if (p.info?.metaDescription) {
      descMap.set(p.info.metaDescription, [...(descMap.get(p.info.metaDescription) || []), p.url]);
    }
    for (const link of (p.info?.internalLinks || [])) {
      const clean = link.split('?')[0].replace(/\/$/, '');
      if (inboundCounts.has(clean) && clean !== p.url.replace(/\/$/, '')) {
        inboundCounts.set(clean, inboundCounts.get(clean) + 1);
      }
    }
  }
}

const seoIssuesMain = {
  shortTitles: [],
  longTitles: [],
  missingDesc: [],
  shortDesc: [],
  longDesc: [],
  dupTitles: [...titleMap.entries()].filter(([, urls]) => urls.length > 1),
  dupDescs: [...descMap.entries()].filter(([, urls]) => urls.length > 1),
  zeroH1: [],
  multiH1: [],
  missingCanon: [],
  canonMismatch: [],
  missingOg: [],
  missingSchema: [],
  imgMissingAltPages: [],
  imgMissingDimsPages: [],
  orphanMainPages: [],
};

for (const p of main.filter(x => x.finalStatus === 200 && x.info)) {
  const i = p.info;
  if (i.titleLen < 30) seoIssuesMain.shortTitles.push({ url: p.url, len: i.titleLen, title: i.title });
  if (i.titleLen > 65) seoIssuesMain.longTitles.push({ url: p.url, len: i.titleLen, title: i.title });
  if (!i.metaDescription) seoIssuesMain.missingDesc.push(p.url);
  else if (i.metaDescriptionLen < 70) seoIssuesMain.shortDesc.push({ url: p.url, len: i.metaDescriptionLen, desc: i.metaDescription });
  else if (i.metaDescriptionLen > 165) seoIssuesMain.longDesc.push({ url: p.url, len: i.metaDescriptionLen });
  if (i.headings.h1.length === 0) seoIssuesMain.zeroH1.push(p.url);
  if (i.headings.h1.length > 1) seoIssuesMain.multiH1.push({ url: p.url, count: i.headings.h1.length, h1s: [...new Set(i.headings.h1)] });
  if (!i.canonicals.length) seoIssuesMain.missingCanon.push(p.url);
  else if (!i.canonicals.includes(p.finalUrl) && !i.canonicals.includes(p.url)) {
    seoIssuesMain.canonMismatch.push({ url: p.url, finalUrl: p.finalUrl, canon: i.canonicals[0] });
  }
  if (!i.ogKeys.length) seoIssuesMain.missingOg.push(p.url);
  if (!i.jsonLdCount) seoIssuesMain.missingSchema.push(p.url);
  if (i.imgMissingAlt > 0) seoIssuesMain.imgMissingAltPages.push({ url: p.url, missingAlt: i.imgMissingAlt, totalImgs: i.imgCount });
  if (i.imgMissingDims > 0) seoIssuesMain.imgMissingDimsPages.push({ url: p.url, missingDims: i.imgMissingDims, totalImgs: i.imgCount });
  const inbound = inboundCounts.get(p.url.replace(/\/$/, '')) || 0;
  if (inbound === 0) seoIssuesMain.orphanMainPages.push(p.url);
}

// Hreflang audit
const hreflangAudit = [];
for (const p of main.filter(x => x.info?.hreflangs?.length)) {
  hreflangAudit.push({ url: p.url, stack: p.info.stack, canonical: p.info.canonicals[0], hreflangs: p.info.hreflangs });
}

// Blog audit
const blogOk = blog.filter(b => b.finalStatus === 200);
const blogStats = {
  total: blog.length,
  ok: blogOk.length,
  non200: blog.filter(b => b.finalStatus !== 200).map(b => ({ url: b.url, status: b.finalStatus })),
  stacks: {},
  avgWords: Math.round(blogOk.reduce((a, b) => a + b.wordCount, 0) / blogOk.length),
  minWords: Math.min(...blogOk.map(b => b.wordCount)),
  maxWords: Math.max(...blogOk.map(b => b.wordCount)),
  thinUnder300: blogOk.filter(b => b.wordCount < 300).map(b => ({ url: b.url, words: b.wordCount, title: b.title })),
  missingDesc: blogOk.filter(b => !b.metaDescription).map(b => b.url),
  zeroH1: blogOk.filter(b => b.h1.length === 0).map(b => b.url),
  multiH1: blogOk.filter(b => b.h1.length > 1).map(b => ({ url: b.url, h1: b.h1 })),
  missingCanon: blogOk.filter(b => !b.canonicals.length).map(b => b.url),
  canonMismatch: blogOk.filter(b => b.canonicals.length && !b.canonicals.includes(b.finalUrl) && !b.canonicals.includes(b.url)).map(b => ({ url: b.url, canon: b.canonicals })),
  dupTitles: [],
  dupDescs: [],
  missingSchema: blogOk.filter(b => !b.jsonLdTypes.length).length,
  schemaTypes: {},
  totalImg: blogOk.reduce((a, b) => a + b.imgCount, 0),
  totalImgMissingAlt: blogOk.reduce((a, b) => a + b.imgMissingAlt, 0),
};
const bTitleMap = new Map(), bDescMap = new Map();
for (const b of blogOk) {
  blogStats.stacks[b.stack] = (blogStats.stacks[b.stack] || 0) + 1;
  if (b.title) bTitleMap.set(b.title, [...(bTitleMap.get(b.title) || []), b.url]);
  if (b.metaDescription) bDescMap.set(b.metaDescription, [...(bDescMap.get(b.metaDescription) || []), b.url]);
  for (const t of b.jsonLdTypes) blogStats.schemaTypes[t] = (blogStats.schemaTypes[t] || 0) + 1;
}
blogStats.dupTitles = [...bTitleMap.entries()].filter(([, u]) => u.length > 1);
blogStats.dupDescs = [...bDescMap.entries()].filter(([, u]) => u.length > 1);

const report = {
  bySection,
  byStack,
  secByStack,
  seoIssuesMain: {
    ...seoIssuesMain,
    longTitlesCount: seoIssuesMain.longTitles.length,
    longDescCount: seoIssuesMain.longDesc.length,
    imgMissingDimsCount: seoIssuesMain.imgMissingDimsPages.length,
  },
  hreflangAudit,
  blogStats,
};

fs.writeFileSync(path.join(OUT_DIR, 'site_audit_summary.json'), JSON.stringify(report, null, 2));
console.log('=== BY SECTION ===');
console.table(Object.entries(bySection).map(([k, v]) => ({ section: k, total: v.total, ok: v.ok, avgWords: Math.round(v.wordsSum / Math.max(1, v.ok)), stacks: JSON.stringify(v.stacks) })));
console.log('=== BY STACK & SECURITY HEADERS ===');
console.table(secByStack);
console.log('=== MAIN SEO ISSUES ===');
console.log('shortTitles:', seoIssuesMain.shortTitles);
console.log('longTitles:', seoIssuesMain.longTitles.length, seoIssuesMain.longTitles.slice(0, 10));
console.log('missingDesc:', seoIssuesMain.missingDesc);
console.log('shortDesc:', seoIssuesMain.shortDesc);
console.log('longDesc:', seoIssuesMain.longDesc.length);
console.log('dupTitles:', seoIssuesMain.dupTitles);
console.log('dupDescs:', seoIssuesMain.dupDescs);
console.log('zeroH1:', seoIssuesMain.zeroH1);
console.log('multiH1:', seoIssuesMain.multiH1);
console.log('missingCanon:', seoIssuesMain.missingCanon);
console.log('canonMismatch:', seoIssuesMain.canonMismatch);
console.log('missingOg:', seoIssuesMain.missingOg);
console.log('missingSchema:', seoIssuesMain.missingSchema);
console.log('imgMissingAltPages:', seoIssuesMain.imgMissingAltPages.length, seoIssuesMain.imgMissingAltPages.slice(0, 15));
console.log('imgMissingDimsPages:', seoIssuesMain.imgMissingDimsPages.length);
console.log('orphanMainPages (' + seoIssuesMain.orphanMainPages.length + '):', seoIssuesMain.orphanMainPages);
console.log('=== HREFLANG PAGES (' + hreflangAudit.length + ') ===');
console.log(hreflangAudit.slice(0, 10));
console.log('=== BLOG STATS ===');
console.log({ ...blogStats, dupTitlesCount: blogStats.dupTitles.length, dupDescsCount: blogStats.dupDescs.length, missingDescCount: blogStats.missingDesc.length, missingCanonCount: blogStats.missingCanon.length });
