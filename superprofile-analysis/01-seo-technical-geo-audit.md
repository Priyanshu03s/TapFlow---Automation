# SuperProfile — Technical SEO, International (`/in`), Performance & AI/GEO Audit

**Audit Date:** 2026-12-08  
**Frameworks Applied:** `seo-audit`, `international-seo`, `seomator-seo-audit`, `web-design-guidelines`  
**Coverage:** `188 / 188` URLs in `sitemap.xml` + `376 / 376` URLs in `/blog/sitemap.xml` + `robots.txt` + `llms.txt` + `.md` alternates + Chrome DevTools runtime checks.

---

## 1. Crawlability, Sitemaps & WAF Bot Mitigation

### Observed
- **`https://superprofile.bio/robots.txt`** (`HTTP 200`, 300 bytes):
  - Explicitly allows `OAI-AdsBot`, `OAI-SearchBot`, and `*` (`Disallow:` empty).
  - Declares two sitemaps: `https://superprofile.bio/sitemap.xml` (`188` URLs) and `https://superprofile.bio/blog/sitemap.xml` (`376` URLs) = **564 total sitemap URLs**.
- **Discovered Internal / Subdomain URLs Missing from Sitemaps:**
  - Listed internally or live: `/about` (linked in `llms.txt` and footer of CustomStaticFeatures), `/blogs`, `/partner-form`, `/creator/auto-dm` (`307 -> /signup`), `/bookings/aditya`, `/bookings/forestfall`, `/bookings/superprofile4creators`, `mcp.superprofile.bio/*`, `support.superprofile.bio/`, `help.cosmofeed.com/portal/en/kb`.
- **Automated Crawler Blocking (`Vercel WAF`):**
  - Running `@seomator/seo-audit` (`v8.0.1`) against `https://superprofile.bio/in` failed immediately with `<error code="http-error"><message>The page returned HTTP 403.</message>`.
  - Burst HTTP fetching (>8 req/sec) and direct hits to `/auto-dm/use-cases`, `/about`, `/blog/*`, and `/superads/*` returned **`HTTP 403` (`x-vercel-mitigated: deny`)** or **`HTTP 429` (`Vercel Security Checkpoint`)**.
  - On `/superads`, even first-load browser requests for CSS/JS/fonts/images triggered **10–11 × HTTP `429` errors**, leaving the page unstyled on reload.
- **Broken Support Subdomain & Redirect Hops:**
  - `https://support.superprofile.bio/` (`CNAME us.intercomhelpcenter.com`) repeatedly failed in both Chrome (`ERR_CONNECTION_CLOSED`) and Node (`fetch failed`). Yet **41** `CustomStaticFeatures` pages and the `/in` desktop footer link to it.
  - `https://www.superprofile.bio/` and `https://www.superprofile.bio/partner-program` (linked from `/in` footer and `/pricing` top bar) return **`HTTP 308`** permanent redirects to apex `https://superprofile.bio/...`.

### SEO Impact & Fixes
1. **Tune Vercel Firewall / Rate-Limiting Rules (High Impact):** Whitelist static assets (`/superads/*`, `/seo-img/*`, `*.webp`, `*.css`, `*.woff2`) from aggressive per-IP rate limits (to eliminate `/superads` 429 failures and `brand-collab-settings.webp` 403 failure) and verify search/AI crawlers aren't tripped by `x-vercel-mitigated: deny`.
2. **Fix or Redirect `support.superprofile.bio` (Critical):** Restore TLS/custom-domain routing on Intercom (`us.intercomhelpcenter.com`) or 301-redirect `support.superprofile.bio` to `help.cosmofeed.com/portal/en/kb` and unify the `/in` desktop footer and mobile drawer links.
3. **Fix `www.` Footer Links:** Update `https://www.superprofile.bio/partner-program` links to apex `https://superprofile.bio/in/partner-program` (on `/in`) and `https://superprofile.bio/partner-program` (on global pages) to eliminate unnecessary `308` hops.

---

## 2. International SEO & `/in` Regionalization Audit

### Observed
- **Server-Side Geolocation Redirect on Root `/`:**
  - From Mumbai/India (`x-vercel-id: bom1`, `country;desc="IN"`), `GET https://superprofile.bio/` returns **`HTTP 307 Location: /in`** (`data-redirect-timezone="1"` on `<html>`).
  - Meanwhile, `/pricing`, `/auto-dm`, `/partner-program`, and `/changelog` return `HTTP 200` directly without redirecting to `/in/*`.
- **Hreflang Inventory (`44` URLs across Framer + `/auto-dm`):**
  - All 18 `/changelog*` + 18 `/in/changelog*` URLs, `/` + `/in`, `/pricing` + `/in/pricing`, `/auto-dm` + `/in/auto-dm`, and `/partner-program` + `/in/partner-program` declare 3 hreflang tags (`en`, `en-IN`, `x-default`).
  - **Defect 1 — Root `/` Redirect + Hreflang Conflict:** Because `/` issues a `307` redirect to `/in` for India requests while declaring `hreflang="en"` and `hreflang="x-default"` pointing to `/`, IP-based redirection on `/` violates Google's locale-adaptive page guidance (if Googlebot crawls from a geolocated proxy or experiences inconsistent `/` vs `/in` canonicals). Wait: when Chrome/Node followed `/` → `307` → `/in`, the resolved document's canonical was `/in` while its `hreflang` cluster still listed `/` as `en`/`x-default`.
  - **Defect 2 — Exact-Duplicate `/in/changelog*` Cluster (18 pages):** All 18 `/in/changelog` + `/in/changelog/*` URLs have **100% identical** titles, meta descriptions (`"What's new in SuperProfile: product updates for creators."`), and English body text as their `/changelog` counterparts (even mentioning USD/generic text identically). Per Google's duplicate same-language guidance, identical regional URLs risk consolidation or wasted crawl budget.
  - **Defect 3 — Stack Split Between `en` and `en-IN` Auto-DM:** `hreflang="en"` (`/auto-dm`) runs on the fast, semantic, 1,899-word `CustomStaticFeatures` stack with `.md` twin and 0 console errors, whereas `hreflang="en-IN"` (`/in/auto-dm`) runs on Framer with 7 `<h1>` tags, `41/47` missing image `alt`s, React hydration errors (`#418`/`#422`), `$29/month` mobile FAQ leak, and `"100,000+ Creators"` stale hero copy.
  - **Defect 4 — Hardcoded `<html lang="en-IN">` on Global Pages:** All 140 `CustomStaticFeatures` pages hardcode `<html lang="en-IN">`, even on global/USD-explicit pages like `/compare/manychat-alternatives` (`pricing in US dollars`) and `/mcp/*`.
  - **Defect 5 — Cross-Locale Nav Leaks:** `/in/partner-program` navbar `Pricing` points to global `/pricing`; `/in` mobile drawer `AutoDM` points to global `/auto-dm`; `/in/auto-dm` footer `Changelog` points to global `/changelog`.

### Fixes
1. Replace server-side `307` auto-redirect on `/` with a non-blocking regional banner/switcher (or ensure Googlebot/non-redirected `/` serves self-canonical `https://superprofile.bio/` without IP redirects).
2. Consolidate `/in/changelog/*` via canonicals or `301` redirects to `/changelog/*` unless localized pricing/India-only release notes are genuinely maintained.
3. Migrate `/in/auto-dm` (or sync its content/stack) and fix `<html lang="en">` vs `<html lang="en-IN">` dynamically per global vs India page.

---

## 3. On-Page SEO, Content Quality & Structured Data (All 564 Sitemap Pages)

### Main Sitemap & Core Routes (`188` HTTP 200 Pages)

| Check | Result | Affected Pages / Details |
|---|---|---|
| **Title Tags** | 3 short (`<30` chars), 60 long (`>65` chars), **19 duplicate pairs** | Short: `/about` (`18`), `privacy-policy.html` (`14`), `terms-and-conditions.html` (`20`). Long: `60` pages up to `131` chars (`/changelog/superprofile-mcp-server-october-2026`). Duplicates: all `18` `/changelog*` & `/in/changelog*` pairs + `/` & `/in`. |
| **Meta Descriptions** | 0 missing; **34 short (`<70` chars)**, **75 long (`>165` chars)**, **3 duplicate clusters** | All `34` changelog entries share the identical 57-char boilerplate `"What's new in SuperProfile: product updates for creators."`; `/pricing` & `/in/pricing` share a 171-char description (with typo `"monetization Get started"` missing period); `/mcp/instagram-auto-dm` hits `252` chars; `/guides/we-suspect-automated-behavior-instagram` hits `273` chars. |
| **Heading Hierarchy (`<h1>`)** | **0 missing `<h1>`**; **10 multi-`<h1>` pages (all Framer or legacy HTML)** | `/in` & `/` (**12** `<h1>`s), `/partner-program` & `/in/partner-program` (**8** `<h1>`s), `/in/auto-dm` (**7** `<h1>`s, split letter-by-letter `"T u r n..."`), `/pricing` (**5** `<h1>`s), `/in/pricing` (**3** `<h1>`s), `/changelog` & `/in/changelog` (**2** `<h1>`s), `privacy-policy.html` (**2** `<h1>`s). Meanwhile **140/140 `CustomStaticFeatures` pages have exactly 1 `<h1>`**. |
| **Canonical Tags** | **100% present & self-referencing** (except `/` redirected to `/in`) | Clean across all 188 pages. *(Note: Framer injects a runtime script updating `canonical` + `og:url` on client and injecting `noindex,nofollow` only on `*.framer.app` / `*.framer.website` preview hosts.)* |
| **Orphan Pages (0 inbound internal links from crawled main pages)** | **8 URLs** | `/superads` (completely isolated in `sitemap.xml`), `/partner-program` & `/in/partner-program` (because footer links to `www.`), plus 5 `/in/changelog/*` entries (`/in/changelog` page skips or links to `/changelog/*`). |
| **Open Graph & Twitter** | Missing on `3` `/about*` pages | `/about`, `/about/terms-and-conditions.html`, `/about/privacy-policy.html` lack OG tags. |
| **JSON-LD Schema** | `115+` main pages (`0` parse errors), missing only on 2 legal `.html` files | **Framer `/in` schema bug:** `/in` embeds `@graph` referencing global `/` URLs (`priceCurrency: "USD"`, `https://superprofile.bio/pricing`, `https://superprofile.bio/#homepage`) and `https://help.cosmofeed.com/portal/en/kb#help` instead of `/in` / `INR` / `support.superprofile.bio`! **Broken link leak in schema:** `/compare/linkdm-alternatives` `FAQPage` JSON-LD embeds corrupted text `"Yes.com/pricing\" rel=\"nofollow\">..."`. |
| **Images (`alt` & dimensions)** | **296 missing `alt` tags** across 12 Framer/Webflow/legal pages | `/in` (`90/124` missing alt), `/in/auto-dm` (`41/47`), `/partner-program` & `/in/partner-program` (`23/23` each), `/pricing` (`9/9`), `/in/pricing` (`5/5`). On `CustomStaticFeatures`, `0` missing `alt` tags, **but** Chrome flagged `Lazy-loaded images should have explicit dimensions` (CLS risk) on `.webp` screenshots. |

### Blog Archive Audit (`/blog/sitemap.xml` — `376` Webflow Posts)

- **Word Depth & Baseline Hygiene:** Mean **2,373 words** (min `634`, max `6,062`, **0 thin posts <300 words**); **100%** have meta description, self-referencing canonical, and `BlogPosting` JSON-LD. Only `30` of `6,871` images (`0.4%`) lack `alt` text.
- **Keyword Cannibalization & Brand/Year Decay:**
  - **110 posts (29.3%)** carry **`2025`** in title/URL, **20** carry **`2024`**, **6** carry **`2023`**, and **only 7** carry **`2026`** (with mismatches where URL slug says `...-in-2025` while H3 says `2026`).
  - **55 comparison/alternative blog posts** (e.g., `/blog/stan-store-alternatives-digital-creators`, `/blog/gumroad-alternatives`, `/blog/best-instagram-dm-automation-tools-for-creators-and-brands`) compete directly against the newer, higher-quality **2026 `/compare/*` and `/guides/*`** cluster.
  - **4 posts** still carry legacy **Cosmofeed** branding in titles/descriptions/URLs (including generic case-study placeholders like `john-smiths-journey-to-online-success-with-cosmofeed`).
  - **13 posts have 2–11 `<h1>` tags** (including a blank zero-width joiner `\u200d` `<h1>` in `top-instagram-real-estate-investing-influencers`), **1 exact duplicate post** (`...-lucrative-digital-art-business` vs `...-63a66`), and **2 duplicate meta-description pairs**.

---

## 4. Security Headers, Performance & AI/GEO Readiness

### Security Headers Across `188` Pages

| Header | Framer (`43`) | Webflow (`/blog`) | `CustomStaticFeatures` (`140`) | Standalone/Legal (`4`) | Risk Assessment |
|---|---:|---:|---:|---:|---|
| `Strict-Transport-Security` | 43 / 43 | 1 / 1 | 140 / 140 | 4 / 4 | Present everywhere |
| `X-Content-Type-Options` | 43 / 43 | 1 / 1 | **0 / 140** | **0 / 4** | Missing MIME-sniff protection on 144 pages |
| `Content-Security-Policy` | **0 / 43** | **0 / 1** | **0 / 140** | **0 / 4** | Missing site-wide |
| `X-Frame-Options` | **0 / 43** | **0 / 1** | **0 / 140** | **0 / 4** | Clickjacking protection absent |
| `Referrer-Policy` | **0 / 43** | **0 / 1** | **0 / 140** | **0 / 4** | Missing site-wide |
| `Permissions-Policy` | **0 / 43** | **0 / 1** | **0 / 140** | **0 / 4** | Missing site-wide |

### Performance & Client-Side Telemetry Overhead
- **Framer `/in` & `/in/auto-dm`:** Loads **4 separate Microsoft Clarity projects simultaneously** (`v8vvkum8wp`, `rxskkpt7rr`, `px68kq9tu8`, `txq8jl421i`), plus Meta Pixel (`711961981320219`), GA4 (`G-WFD7LMD71V`), Ahrefs Analytics, Framer Events, YouTube embed iframe, and custom click-interception JS. Both `/pricing` and `/in/pricing` timed out Playwright/Chrome DevTools 10s `load` waits due to tracking script stalls.
- **Webflow `/blog`:** Fires 14 sequential Finsweet pagination requests (`?d549e762_page=2..14`) on load alongside jQuery 3.5.1, GSAP 3.12.2, Typed.js, Cloudflare Turnstile, legacy `cf_homepage_css_1..8.js`, and 8+ ad/analytics scripts — throwing uncaught `$ is not defined`, `tagName` `TypeError`, and `<` `SyntaxError` in Chrome console.
- **`CustomStaticFeatures` (`/products/*`, `/mcp/*`, `/guides/*`, `/compare/*`, `/for-creators/*`):** Ultra-lightweight (`4 KB` CSS, zero JS bundles on most pages), fastest rendering across the entire domain.

### AI & Generative Engine Optimization (GEO / AEO)
- **Major Strengths:**
  - `https://superprofile.bio/llms.txt` (`200 OK`, 13.5 KB) cleanly structures company facts, products, 299-tool MCP server, `.md` alternates, comparisons, and Hinglish/DM template guides.
  - All `140` `CustomStaticFeatures` pages expose `<link rel="alternate" type="text/markdown" href="...md">` and return `200 text/markdown` cleanly, paired with sourced tables (citing exact verification dates Oct–Dec 2026) and Hinglish summary blocks (`"...kaise lagaye"`, `"seedhi baat"`).
  - `mcp.superprofile.bio` exposes `.well-known/oauth-authorization-server` and a **1.4 MB OpenAPI 3.1.0 spec** (`/openapi.json`).
- **Gaps to Fix:**
  - Requesting `.md` on Framer/Webflow/Standalone URLs (`/in.md`, `/pricing.md`, `/about.md`, `/blog.md`, `/superads.md`) hits a wildcard route returning **`HTTP 429` Security Checkpoint** (`21,153` bytes) instead of `404` or Markdown.
  - `llms.txt` still lists `x.com/cosmofeedapp` and `youtube.com/c/Cosmofeed` under Social, whereas `/in` footer lists `linkedin.com/showcase/superprofile-for-creators/` and `youtube.com/@superprofileforcreators`.
  - `/guides` (`76` pages) and `/compare` (`10` pages) only include partial lists in `llms.txt`, and `support.superprofile.bio` is unreachable.

---

## 5. Prioritized SEO & Technical Action Plan

1. **[Critical] Fix `support.superprofile.bio` TLS/DNS & broken assets:** Restore Intercom Help Center DNS/SSL or redirect to `help.cosmofeed.com`; fix `brand-collab-settings.webp` (`403`) and `/superads/*` rate limits (`429`).
2. **[Critical] Fix `/in` Schema & Root Redirect:** Update Framer `/in` JSON-LD `Product`/`WebPage` (`INR`, `₹99`/`₹499`, `superprofile.bio/in`); remove `307` IP redirect on `/` in favor of a banner/selector so Googlebot & global visitors can reach `/` reliably.
3. **[High] Deduplicate & Repair On-Page Markup:** Reduce Framer `<h1>` tags to 1 per page (replace responsive duplicate `<h1>`s with `<p>`/styled elements); write unique 140–155 char meta descriptions for all 34 changelog posts; canonicalize or consolidate `/in/changelog*`; add `width`/`height` to `.webp` screenshots on `/features/site.css` and `alt` text to the `90` unlabelled images on `/in`.
4. **[High] Resolve Blog vs. Guides/Compare Cannibalization:** Audit the `55` comparison/alternative Webflow blog posts and `110` `2025`-titled posts — `301`-redirect redundant comparison blog posts to `/compare/*` and `/guides/*`, delete/canonicalize the duplicate `...-63a66` illustrator post, and clean multi-`<h1>` headings on the 13 affected blog posts.
5. **[Medium] Harden Security Headers & Cut Analytics Bloat:** Configure Vercel `vercel.json` headers for `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `X-Frame-Options`; remove 3 of the 4 redundant Microsoft Clarity scripts on `/in`; fix `linkdm-alternatives` HTML/JSON-LD regex bug (`com/pricing" rel="nofollow">`); replace `www.superprofile.bio` links with apex URLs.
