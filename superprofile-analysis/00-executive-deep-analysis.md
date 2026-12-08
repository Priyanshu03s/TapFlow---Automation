# SuperProfile (`superprofile.bio` / `/in`) — Executive Deep Website & Product Analysis

**Target:** `https://superprofile.bio/in` and full domain architecture (`superprofile.bio/*`, `mcp.superprofile.bio`, `support.superprofile.bio`)  
**Audit Date:** 2026-12-08  
**Methodology & Skills Applied:** `seo-audit` (+ International SEO), `page-cro`, `competitor-profiling` (Observed vs. Inferred vs. Implications), `seomator-seo-audit` (attempted CLI run; documented Vercel WAF HTTP `403` block), `web-design-guidelines`, and live multi-viewport Chrome DevTools inspections across 4 dedicated browser sessions plus full-site programmatic crawling (`188 / 188` URLs in `sitemap.xml` + `376 / 376` URLs in `/blog/sitemap.xml` = **564 sitemap URLs** + key app/subdomain endpoints).

---

## 1. Executive Summary

### Observed
SuperProfile (operated by **Cosmofeed Technologies Private Limited**, Gurugram, India; founded Sept 2021 by Vivek Yadav and Vishnu Pathak; SuperProfile launched 7 Feb 2023; ~US$2.3M raised) has evolved from an Indian creator link-in-bio and paid Telegram tool into a **full-stack creator commerce, social automation, and AI-agentic operating system**:

1. **Product Breadth:** Combines **13+ commercial & growth modules**: Instagram/Facebook Messenger Auto-DM (including AI intent matching for Hinglish/typos, Lead Qualifier, Comment Moderation, Brand Collab inbox, persistent DM menus/ice breakers), multi-network Social Scheduler (Instagram Posts/Carousels/Reels/Trial Reels/Stories with armed Auto-DM + Facebook Page + LinkedIn personal profiles), Digital Products & Payment Pages, Online Courses (drip, quizzes, certificates, live Zoom classes), Webinars/Events, 1:1 Bookings, Paid Telegram (with UPI Autopay) & Discord communities, Lead Magnets, Locked Content, Email Marketing, **Super AI** (in-dashboard beta assistant), **SuperAds** (AI-managed Click-to-DM Meta Ads), and a native **Remote MCP Server** (`https://mcp.superprofile.bio/mcp`, **299 public tools** across 16 areas).
2. **India-First Payment Wedge:** In India, creators complete KYC on SuperProfile's own merchant account to accept **UPI, UPI Autopay, cards, and netbanking** with **next-day (`T+1`) bank payouts**, invoicing with GST details, and **16 international buyer currencies** settled in INR — eliminating the Stripe/PayPal/payment-gateway barrier that excludes Indian creators on Linktree and Stan Store.
3. **5-Stack Web Architecture:** Behind Vercel Edge (`bom1` / `ap-south-1`), `superprofile.bio` stitches together **five distinct frontend/origin stacks** (`Framer`, `CustomStaticFeatures` + `.md` twins, `Webflow` Blog, `Next.js` Auth/Creator App via `cdn.cosmofeed.com`, and standalone/legacy static HTML) plus 3 external/subdomain systems (`mcp.superprofile.bio`, `support.superprofile.bio`, `help.cosmofeed.com`).

### Inferred (High Confidence)
SuperProfile's engineering and growth teams deliberately built a separate, ultra-fast **140-page static HTML + Markdown subsystem (`/features/site.css` + `llms.txt` + `*.md`)** in Oct–Dec 2026 to capture high-intent **SEO + AI Answer Engine (AEO/GEO)** traffic (`2026` guides, sourced competitor tables, Hinglish answers, and Claude/ChatGPT MCP directories) without migrating the marketing Framer site or the aging 376-post Webflow blog. However, rapid multi-stack expansion has left **severe cross-stack inconsistencies, broken support/asset links, conflicting pricing/fee disclosures, client-side legal entity mismatches, and accessibility/hydration defects**.

---

## 2. Multi-Engine Technical Architecture Map

```mermaid
flowchart TD
    Edge["Vercel Edge CDN / Firewall (bom1 / ap-south-1)<br/>403 x-vercel-mitigated: deny & 429 Security Checkpoint on burst/bot crawls"]

    Edge -->|"307 Location: /in (country=IN)<br/>www -> 308 apex"| Framer["1. Framer Sites (43 sitemap URLs)<br/>/, /in, /pricing, /in/pricing, /in/auto-dm,<br/>/partner-program*, /changelog*, /in/changelog*"]
    Edge -->|"/products/*, /mcp/*, /auto-dm, /auto-dm/use-cases/*,<br/>/for-creators/*, /compare/*, /guides/* (140 URLs + .md twins)"| Static["2. Custom Static HTML + /features/site.css<br/>lang=en-IN, JSON-LD, <link rel=alternate text/markdown>"]
    Edge -->|"/blog & /blog/* (377 URLs)<br/>/blog/sitemap.xml"| Webflow["3. Webflow CMS (cosmofeed-2-0)<br/>jQuery 3.5.1, GSAP, Finsweet, Turnstile"]
    Edge -->|"/signup, /signin, /creator/*, /bookings/*"| NextApp["4. Next.js App (cdn.cosmofeed.com)<br/>prod.api.cosmofeed.com (+91 geo detection)"]
    Edge -->|"/about, /about/*.html, /superads (4 URLs)"| Standalone["5. Standalone HTML & Legacy Notion Docs<br/>/superads (cream JS app), /about/*.html (Quirks Mode)"]

    MCP["mcp.superprofile.bio<br/>Streamable HTTP MCP + OAuth PKCE + OpenAPI 3.1 (v0.5.0)"]
    Support["support.superprofile.bio<br/>CNAME us.intercomhelpcenter.com (ERR_CONNECTION_CLOSED)"]
    HelpLegacy["help.cosmofeed.com/portal/en/kb<br/>Live Zoho Desk KB (linked by mobile drawer & JSON-LD)"]
```

### Architecture Matrix (Verified Across 567 Crawled URLs)

| Stack / Subsystem | URL Scope | Count | Rendering & Assets | Security Headers | Key Technical Observations |
|---|---|---:|---|---|---|
| **Framer** | `/`, `/in`, `/pricing`, `/in/pricing`, `/in/auto-dm`, `/partner-program*`, `/changelog*`, `/in/changelog*` | 43 | SSR + React Hydration (`framerusercontent.com`, Lenis) | `HSTS`, `XCTO`; **missing CSP, XFO, RP, PP** | 4× Clarity scripts on `/in`; multi-`<h1>` DOM copies (up to 12); React Hydration `#418`/`#422` on `/in/auto-dm`; `90/124` missing `alt` on `/in`. |
| **Custom Static Features** | `/products*`, `/mcp*`, `/auto-dm`, `/auto-dm/use-cases*`, `/for-creators*`, `/compare*`, `/guides*`, `/instagram-dm-automation`, `/verified-meta-business-partner`, `/announcement/*` | 140 | Static HTML + `/features/site.css` (4,076 B), zero JS bundle | `HSTS` only; **missing XCTO, CSP, XFO, RP, PP** | Cleanest SEO/AEO stack (`1` H1, `.md` twins, rich JSON-LD), but `.pill { display: none }` hides all nav below `720px`, lazy `.webp` lack dimensions, `<html lang="en-IN">` hardcoded on USD pages, `brand-collab-settings.webp` `403`. |
| **Webflow CMS** | `/blog` + `/blog/*` | 377 | `cosmofeed-2-0.webflow.shared`, jQuery, GSAP, Finsweet | `HSTS`, `XCTO` (on `/blog`); **missing CSP, XFO, RP, PP** | Exceeded 10s load timeout in Chrome (`14` pagination calls, JS `ReferenceError: $`, `TypeError`, `SyntaxError`); `110` posts still tagged `2025` vs `7` tagged `2026`. |
| **Next.js App** | `/signup`, `/signin`, `/creator/*`, `/bookings/*` | App | `cdn.cosmofeed.com/_next/static`, `prod.api.cosmofeed.com` | WAF `429` Security Checkpoint on headless fetch | `/signup` fires GA `sign_up_Complete` on page load before submission; `/signin` `Continue with Google` visually active while `disabled` until iframe loads; Quirks Mode console warning on `/signin`. |
| **Standalone / Notion Legacy** | `/superads`, `/about`, `/about/terms-and-conditions.html`, `/about/privacy-policy.html` | 4 | Custom HTML/CSS/JS (`/superads`), dark static HTML (`/about`), Notion HTML exports | `HSTS` only | `/superads` hit `10–11 × HTTP 429` asset errors breaking CSS/images; `/about/*.html` lack `<!DOCTYPE html>` (Quirks Mode) and toggle **Superprofile Inc. (Delaware)** over **Cosmofeed (India)** via JS `url.includes('superprofile.bio')`. |

---

## 3. Product, Business Model & Pricing Teardown

### 3.1 Pricing & Unit Economics (India `/in` vs. Global `/`)

| Dimension | India (`/in/pricing`, `/about`, `/compare/manychat-alternatives`) | Global (`/pricing`, `/about`) | Discrepancies / Observations |
|---|---|---|---|
| **Starter Tier** | `FREE Forever` (Store, Unlimited Post/Reel AutoDM with 1 keyword & `"Sent via"` footer, `10` [desktop] / `100/mo` [tablet] Lead Magnet responses; red ✕ on Advanced AutoDM & Monetization apps) | `FREE Forever` (identical inclusions) | `/in` FAQ #4 says *"free forever - Unlimited AutoDMs, launch your Store, and create lead magnets. To start selling ... upgrade to Creator Plan starting at ₹99"*; `/in/pricing` shows red ✕ next to Monetization apps. |
| **Creator Tier (Monthly)** | `₹99` 1st month, then `₹499/mo` (no Annual toggle) | `$4.99` 1st month (`83% Off`), then `$29/mo` | Global monthly is ~4.9× India monthly renewal (`$29 ≈ ₹2,400+` vs `₹499`), reflecting PPP pricing. |
| **Creator Tier (Annual)** | **Not offered on `/in/pricing`** | `$299/year` (`2 months off`, strikethrough `$360/year`) | Strikethrough `$360/year` implies `$30/mo × 12`, vs `$29/mo × 12 = $348`. Annual toggle fails to update comparison table & `"Why Pay"` box. |
| **Pro Tier** | `Let's talk` / `Custom` (`bookings/forestfall`) | `Let's Talk` (`bookings/aditya`) | Dedicated Growth Manager, Ads Manager, Custom Landing Pages, WhatsApp Support. |
| **Transaction / Platform Fee** | **`5% + GST` per sale** (stated on `/about` & `/compare/manychat-alternatives`) | **`0% Commission Fee Charged`** (creator keeps 100% minus Stripe/PayPal fees) | **Critical Disclosure Gap:** `/in/pricing` says *"No hidden fees, no surprises"* while **completely omitting** the 5% India transaction fee! |
| **Payment Rails & Settlement** | SuperProfile merchant account (UPI, UPI Autopay, cards, netbanking) after KYC; **`T+1` bank payout**; 16 buyer currencies paid in INR | Creator's own **Stripe or PayPal** directly | India gateway-free onboarding + T+1 settlement + UPI Autopay (Telegram) is SuperProfile's strongest structural moat. |
| **AI Feature Quotas (Creator Plan)** | Comment Moderation `1,000/mo`, Lead Qualifier `100/mo`, Brand Collab `50/mo`, Intent Matching `1,000 AI reads/day`, Rewrite `50/day`, Super AI public beta | Same feature caps | **Undisclosed on `/pricing` and `/in/pricing`:** None of these monthly/daily AI caps appear on either pricing page (only in `/auto-dm/use-cases/*`). Moreover, `/changelog` still states `25/mo` for Lead Qualifier vs `100/mo` on `/auto-dm/use-cases/lead-qualifier`. |

### 3.2 Partner Program Economics & Contradictions

| Page / Document | Headline Commission | Calculator Metric | Payout Rail & Terms |
|---|---|---|---|
| `/in/partner-program` | **Up to 50% recurring for lifetime** | `$6,900/yr` at 100 (`*$14.5/user/mo` → note `$14.5×100×12 = $17,400`!) | 30-day cookie, `$100` kickstart bonus, **15th monthly via Stripe (USD)**, `1` free Pro month/referral; Book-a-Call points to `cosmofeed.com`. |
| `/partner-program` | **20% recurring for lifetime** (yet subtitle says **"50:50 partnership"** & How it Works says **"up to 50%"**) | `$6,900/yr` at 100 (`*$5.8/user/mo` → `$5.8×100×12 = $6,960`) | Same Stripe-only USD payouts and `$6,900/yr` figure. |
| `Terms & Conditions` (Sec 19) | **No higher than 20% for up to 12 months** | Paid in non-transferable **Superprofile Credits** (USD via Stripe) | Bans Reddit, Wikipedia, coupon sites, blogs, and paid ads on referral links. |

---

## 4. Strategic Strengths vs. Critical Vulnerabilities

### Core Competitive Moats (Observed + Inferred)
1. **Closed-Loop Distribution-to-Checkout Stack:** Unlike ManyChat (no native digital product hosting/UPI), Linktree (no India Earn/Stripe), or Topmate (1:1-centric, no Messenger/Kit/Klaviyo/MCP), SuperProfile owns the full funnel: **Post Scheduling → Comment/Story Auto-DM (Hinglish AI Intent Matching) → Lead Qualification → Native Store/Course/Booking/Telegram Checkout (UPI + T+1) → Email Automation**.
2. **Official Meta Ecosystem Credibility:** Verified **Badged Meta Business Partner** (Messaging), **2026 Instagram Champion Award** winner (7 July 2026, Mumbai), and co-host of Meta × SuperProfile AutoDM Summit (Nov 2025, Gurgaon) — directly neutralizing creator fear of Instagram shadowbans/password theft.
3. **First-Mover AI/Agentic Infrastructure (`MCP` + `llms.txt` + `.md` Twins):** With **299 public MCP tools**, PKCE OAuth, `mcp.superprofile.bio/openapi.json`, Claude Directory listing, `OAI-AdsBot`/`OAI-SearchBot` allowlisting, and 140 dual-rendered HTML+Markdown `.md` pages, SuperProfile is unusually ahead in both **creator workflow AI** and **AI search visibility (GEO)**.

### Top Critical Issues & Business Risks (Prioritized)

| Priority | Category | Verified Issue | Business / SEO / Legal Impact |
|---|---|---|---|
| **P0** | **Support / Trust** | `https://support.superprofile.bio/` (linked in `/in` footer & 41 product/guide pages) fails with **`ERR_CONNECTION_CLOSED`** (`CNAME us.intercomhelpcenter.com`), while mobile drawer links legacy `help.cosmofeed.com`. | High bounce/support frustration for prospective & paying creators encountering a dead help domain. |
| **P0** | **Legal / Compliance** | `/about/terms-and-conditions.html` & `privacy-policy.html` use JS `url.includes('superprofile.bio')` to **hide Indian Cosmofeed T&Cs and display US Delaware Superprofile Inc. (13+, AAA arbitration)** to Indian users on `/in`, alongside Quirks Mode & broken grievance URL/typos (`Guragon`, `Lawes`, `Superpower`). | Direct legal/jurisdictional conflict for Indian creators using KYC/UPI/GST under Cosmofeed Technologies Pvt. Ltd. |
| **P0** | **Revenue / Funnel** | `/superads` hits **`10–11 × HTTP 429`** errors on its own CSS/JS/images and routes all CTAs to external `events.atmeta.com` instead of `/signup`; `/signup` fires `en=sign_up_Complete` immediately on page load; `/in/pricing` mobile drawer `Sign In` & `Help` are dead non-link text. | Broken paid-ad landing page, corrupted conversion telemetry, and blocked mobile signup navigation. |
| **P1** | **Pricing Transparency & Bugs** | `/in/pricing` omits the **5% + GST** platform fee (`"No hidden fees"`), shows `10 free responses` (desktop) vs `100/mo` (tablet), and hides footer; `/pricing` Annual toggle doesn't update the comparison table/summary & uses `$360/yr` strikethrough vs `$29/mo`; both pages leak `"Hello"`/`"Recording"`/`"Support"` placeholder strings in DOM. | Erodes trust at checkout, creates tablet/desktop discrepancy, and hurts screen-reader accessibility. |
| **P1** | **SEO / Internationalization** | `GET /` returns `307 Location: /in` for India IPs; `18` `/in/changelog*` pages duplicate `18` global `/changelog*` pages verbatim; Framer pages have `2–12` `<h1>` tags & `90/124` missing `alt` tags on `/in`; Webflow `/blog` (`110` posts tagged `2025`, `13` multi-H1, duplicate post) cannibalizes 2026 `/guides` & `/compare`; Vercel WAF `403`/`429` blocks SEO crawlers (`@seomator/seo-audit` blocked). | Dilutes international indexing, causes ranking cannibalization, and degrades accessibility/crawler visibility. |
| **P1** | **UX / Brand Hygiene** | `/in/auto-dm` emits React Hydration errors `#418`/`#422`, renders `"This is a text reply Does"`, `href=""` footer links, `100K+` vs `500K+` (vs `/about`'s `2M+` creators) & `$29/mo` mobile leak; `/in` mobile embeds `$15 Stripe` graphic and `"Framer University logo"` alt; `/features/site.css` hides `.pill` nav <`720px` with no menu; `compare/linkdm-alternatives` leaks raw `com/pricing" rel="nofollow">`; `brand-collab-settings.webp` 403s. | Undermines polish on high-intent commercial pages and strands mobile doc visitors without site navigation. |

---

## 5. Deep-Dive Reports in This Workspace

1. **[01-seo-technical-geo-audit.md](./01-seo-technical-geo-audit.md)** — Full Technical SEO, International `/in` vs `/`, Sitemap/Crawlability, On-Page, JSON-LD Schema, Security Headers, Webflow Blog vs CustomStaticFeatures Cannibalization, and AI/GEO Readiness (`llms.txt`, `.md` twins, WAF).
2. **[02-ux-ui-cro-flows-audit.md](./02-ux-ui-cro-flows-audit.md)** — Full UX/UI, Accessibility, Responsive Mobile/Tablet, Copy & Trust Contradictions, Pricing/Partner/Auth CRO Audits, Legal Audit, Quick Wins, High-Impact Fixes, A/B Tests & Copy Alternatives.
3. **[03-all-pages-catalog.md](./03-all-pages-catalog.md)** — Complete URL-by-URL Inventory covering all **191 main/extra routes**, **12 subdomain/unlisted routes**, and **376 blog posts** with exact status, stack, word counts, titles, H1s, canonicals, and JSON-LD types.
