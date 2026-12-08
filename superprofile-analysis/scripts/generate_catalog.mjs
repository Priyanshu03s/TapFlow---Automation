import fs from 'node:fs';
import path from 'node:path';

const main = JSON.parse(fs.readFileSync('superprofile-analysis/raw/main_crawl_report.json', 'utf8'));
const blog = JSON.parse(fs.readFileSync('superprofile-analysis/raw/blog_crawl_report.json', 'utf8'));

function esc(s) {
  return String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function getGroup(url) {
  const p = new URL(url).pathname;
  if (p === '/' || p === '/in') return '1. Home & Regional Entry';
  if (p === '/pricing' || p === '/in/pricing') return '2. Pricing (Global & India)';
  if (p === '/partner-program' || p === '/in/partner-program') return '3. Partner Program (Global & India)';
  if (p.startsWith('/products')) return '4. Product Suite (/products/*)';
  if (p === '/auto-dm' || p === '/in/auto-dm' || p.startsWith('/auto-dm/')) return '5. Auto-DM & Use Cases (/auto-dm*, /in/auto-dm)';
  if (p.startsWith('/mcp')) return '6. AI Assistants & MCP Ecosystem (/mcp*)';
  if (p.startsWith('/for-creators')) return '7. Creator Verticals (/for-creators*)';
  if (p.startsWith('/compare')) return '8. Competitor Comparisons (/compare*)';
  if (p.startsWith('/guides')) return '9. Guides & Templates Hub (/guides*)';
  if (p.startsWith('/changelog') || p.startsWith('/in/changelog')) return '10. Changelog Entries (Global & India)';
  if (p.startsWith('/about')) return '11. About & Legal Policies';
  return '12. Standalone Landing, Blog Index & Auth Routes';
}

const groups = new Map();
for (const item of main) {
  const g = getGroup(item.url);
  if (!groups.has(g)) groups.set(g, []);
  groups.get(g).push(item);
}

const lines = [];
lines.push('# SuperProfile Complete All-Pages Inventory & Metrics Catalog');
lines.push('');
lines.push('> **Scope & Verification:** Generated directly from the verified full-site crawl (`superprofile.bio/sitemap.xml` [188 URLs], `superprofile.bio/blog/sitemap.xml` [376 URLs], plus key unlisted/app/subdomain routes) conducted on **2026-12-08**.');
lines.push('');
lines.push('## Summary Totals');
lines.push('');
lines.push('| Dataset | Total URLs | HTTP 200 (Crawl) | Notes |');
lines.push('|---|---|---|---|');
lines.push(`| Main Sitemap + Extra Routes (\`main_crawl_report.json\`) | ${main.length} | ${main.filter(x => x.finalStatus === 200).length} | Non-200 in headless fetch: \`/signup\` & \`/signin\` (HTTP 429 Vercel Security Checkpoint — inspected in Chrome), \`support.superprofile.bio\` (failed TLS/connection in Node & \`ERR_CONNECTION_CLOSED\` in Chrome) |`);
lines.push(`| Blog Sitemap (\`/blog/sitemap.xml\`) | ${blog.length} | ${blog.filter(x => x.finalStatus === 200).length} | 100% HTTP 200 across all 376 Webflow blog posts; avg ${Math.round(blog.reduce((a,b)=>a+(b.wordCount||0),0)/blog.length)} words/post |`);
lines.push(`| **Combined Crawled URLs** | **${main.length + blog.length}** | **${main.filter(x => x.finalStatus === 200).length + blog.filter(x => x.finalStatus === 200).length}** | Plus verified subdomains: \`mcp.superprofile.bio\` (\`.well-known/oauth-authorization-server\`, \`/docs\`, \`/openapi.json\`) and \`help.cosmofeed.com/portal/en/kb\` |`);
lines.push('');
lines.push('---');
lines.push('');
lines.push('## Part A: All Main Sitemap & Core Routes (`191` URLs)');
lines.push('');

const sortedGroups = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
for (const [groupName, items] of sortedGroups) {
  lines.push(`### ${groupName} (${items.length} URLs)`);
  lines.push('');
  lines.push('| # | URL | Status | Stack | Words | Title (len) | H1s | Canonical | JSON-LD Types |');
  lines.push('|---:|---|---:|---|---:|---|---:|---|---|');
  items.sort((a, b) => a.url.localeCompare(b.url)).forEach((p, idx) => {
    const pathOnly = p.url.replace('https://superprofile.bio', '') || '/';
    const status = p.finalStatus ?? 'ERR';
    const stack = p.info?.stack || (p.url.includes('signup') || p.url.includes('signin') ? 'Next.js (WAF 429)' : 'Unreachable');
    const words = p.info?.wordCount ?? '-';
    const title = p.info?.title ? `${esc(p.info.title)} (${p.info.titleLen})` : '-';
    const h1Count = p.info?.headings?.h1?.length ?? '-';
    const canon = p.info?.canonicals?.[0] ? p.info.canonicals[0].replace('https://superprofile.bio', '') || '/' : '-';
    const schemas = p.info?.jsonLdTypes?.join(', ') || '-';
    const hopNote = p.hops?.length > 1 ? ` (via ${p.hops[0].status}→${p.finalUrl.replace('https://superprofile.bio','')})` : '';
    lines.push(`| ${idx + 1} | [${esc(pathOnly)}](${p.url})${hopNote} | ${status} | ${stack} | ${words} | ${title} | ${h1Count} | \`${esc(canon)}\` | ${esc(schemas)} |`);
  });
  lines.push('');
}

lines.push('---');
lines.push('');
lines.push('## Part B: Subdomains, App Routes & Unlisted Internal Paths');
lines.push('');
lines.push('| Route / Subdomain | Observed Behavior / HTTP Status | Source / Discovery | Notes |');
lines.push('|---|---|---|---|');
lines.push('| `https://www.superprofile.bio/` & `/partner-program` | `308` Permanent Redirect → apex `https://superprofile.bio/...` | `/in` & `/pricing` footer/banner links | Unnecessary redirect hop on footer links |');
lines.push('| `https://superprofile.bio/creator/auto-dm` | `307` Redirect → `/signup?redirect=/creator/auto-dm` | `/in/auto-dm` Hero CTA | Authenticated app route |');
lines.push('| `https://superprofile.bio/bookings/aditya`, `/bookings/forestfall`, `/bookings/superprofile4creators` | Live creator booking pages (429 in headless fetch; linked from `/pricing`, `/in/pricing`, `/partner-program`) | Pricing Pro CTAs & Partner Program Book-a-Call | Live Next.js booking storefronts |');
lines.push('| `https://cosmofeed.com/bookings/Sourabh1382?...` | Legacy `cosmofeed.com` booking URL | `/in/partner-program` Book-a-Call CTA | Legacy brand domain still live in CTA |');
lines.push('| `https://superprofile.bio/partner-form` | Linked from Partner Program `Join Now` (429 in headless fetch) | `/partner-program` & `/in/partner-program` | Partner signup form |');
lines.push('| `https://superprofile.bio/blogs` | Discovered in HTML internal links (not in sitemap) | Internal link scan | Variant of `/blog` |');
lines.push('| `https://mcp.superprofile.bio/mcp` | Streamable HTTP remote MCP endpoint (OAuth 2.x + PKCE) | `llms.txt`, `/mcp`, `/mcp/docs` | Production MCP server (299 public tools) |');
lines.push('| `https://mcp.superprofile.bio/.well-known/oauth-authorization-server` | `200 OK` JSON (`application/json`, 2,943 bytes) | `/mcp/docs` | Advertises OAuth endpoints & granular scopes |');
lines.push('| `https://mcp.superprofile.bio/docs` | `200 OK` standalone HTML (`favicon.ico` 404 in Chrome) | `/mcp/docs`, `/mcp/tools` | Full developer docs |');
lines.push('| `https://mcp.superprofile.bio/openapi.json` | `200 OK` OpenAPI 3.1.0 spec v0.5.0 (`1,397,980` bytes) | `mcp.superprofile.bio/docs` | Public creator-tools API schema |');
lines.push('| `https://support.superprofile.bio/` | `ERR_CONNECTION_CLOSED` in Chrome; `fetch failed` in Node (CNAME `us.intercomhelpcenter.com`) | `/in` desktop footer & 41 `/features/*` pages | Broken Help Center custom domain |');
lines.push('| `https://help.cosmofeed.com/portal/en/kb` | `200 OK` (Zoho Desk knowledge base) | `/in` mobile drawer, JSON-LD `@graph`, `/guides/instagram-auto-dm-not-working` | Legacy Help Center still active |');
lines.push('');
lines.push('---');
lines.push('');
lines.push('## Part C: Full Blog Archive Inventory (`/blog/sitemap.xml` — 376 Posts)');
lines.push('');
lines.push('All 376 blog posts returned **HTTP 200** on Webflow (`cosmofeed-2-0.webflow.shared...`), carry `BlogPosting` JSON-LD and self-referencing canonicals, and range from **634 to 6,062 words** (mean **2,373 words**).');
lines.push('');
lines.push('### Key Blog Archive Anomalies');
lines.push('- **Year Staleness:** 110 posts contain `2025` in title/URL, 20 contain `2024`, 6 contain `2023`, and only 7 contain `2026`.');
lines.push('- **Multi-H1 Posts (13):** `building-a-brand-from-corporate-to-entrepreneurship-meet-anamika-who-now-has-218k-followers`, `building-your-creator-brand`, `from-ca-at-the-age-of-23-to-being-a-mompreneur-know-krushnalis-journey-of-empowering-moms-in-small-towns`, `from-endometriosis-to-yoga-guru-sunaums-journey-of-healing-and-growth`, `from-zero-to-earning-in-6-figure-as-a-digital-coach-heres-how-rajinder-soni-did-it`, `how-he-made-it-to-the-big-screen-from-a-stammering-student-to-shikhar-theaterwala`, `instagram-micro-influencer`, `top-25-instagram-investing-influencers`, `top-authors-on-instagram`, `top-dtc-brand-founders-on-instagram`, `top-instagram-real-estate-investing-influencers` (includes empty ZWJ `<h1>`), `top-instagram-sustainable-living-influencers`, `top-instagram-video-creator`.');
lines.push('- **Exact Duplicate Post Title:** `how-an-independent-illustrator-turned-their-passion-into-a-lucrative-digital-art-business` and `...-63a66` share identical title and Cosmofeed meta description.');
lines.push('- **Duplicate Meta Descriptions (2 pairs):** (`creating-awareness` & `million-dollar-business`), plus the duplicate illustrator pair.');
lines.push('');
lines.push('<details>');
lines.push(`<summary>Complete Table of All ${blog.length} Blog URLs (Words, Title, H1s, Images)</summary>`);
lines.push('');
lines.push('| # | Blog Slug | Words | Title (len) | H1s | Imgs (Missing Alt) |');
lines.push('|---:|---|---:|---|---:|---|');
blog.sort((a, b) => a.url.localeCompare(b.url)).forEach((b, idx) => {
  const slug = b.url.replace('https://superprofile.bio', '');
  lines.push(`| ${idx + 1} | [${esc(slug)}](${b.url}) | ${b.wordCount} | ${esc(b.title)} (${b.titleLen}) | ${b.h1?.length ?? 0} | ${b.imgCount ?? 0} (${b.imgMissingAlt ?? 0}) |`);
});
lines.push('');
lines.push('</details>');
lines.push('');

fs.writeFileSync('superprofile-analysis/03-all-pages-catalog.md', lines.join('\n'), 'utf8');
console.log('Generated 03-all-pages-catalog.md with', main.length, 'main routes and', blog.length, 'blog routes!');
