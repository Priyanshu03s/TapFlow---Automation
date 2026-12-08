# SuperProfile — UX/UI, Accessibility, CRO, Legal & Conversion Flows Audit

**Audit Date:** 2026-12-08  
**Frameworks Applied:** `page-cro`, `web-design-guidelines`, `competitor-profiling`  
**Scope:** Live Chrome DevTools inspections (`1440×900`, `1351px`, `980px`, `810–1199px`, `390×844`) across `/in`, `/`, `/in/pricing`, `/pricing`, `/in/auto-dm`, `/auto-dm`, `/in/partner-program`, `/partner-program`, `/in/changelog`, `/products/*`, `/mcp/*`, `/auto-dm/use-cases/*`, `/for-creators/*`, `/compare/*`, `/guides/*`, `/blog/*`, `/superads`, `/about*`, `/signup`, `/signin`, and `support.superprofile.bio`.

---

## 1. Conversion Rate Optimization (CRO) Audit Across Core Funnels

### 1.1 Landing Page (`/in`)
- **5-Second Clarity:** Strong headline (*"The complete creator toolkit to Grow and Monetize"*) + YouTube walkthrough + press marquee + Meta Business Partner badge quickly establish legitimacy for Indian creators.
- **Value & Objection Friction:**
  1. **No pricing transparency above/mid-fold:** Visitors only learn about `₹99` inside FAQ #4 (`y > 7000px`, collapsed by default) and never learn on `/in` that selling carries a **5% per-sale platform fee** in India.
  2. **Mismatched UI mockups on mobile & carousel:** At `390×844`, the hero video container renders as a blank white box with a dark Play icon; the *"Sell Digital Products with ease"* card displays a **Lead Magnet (`853 Leads Generated`)** UI graphic; and the *"Launch your Community Business"* card displays a **`$15 Stripe`** USD graphic inside `/in` (India).
  3. **Click Interceptor Risk:** Custom body JS calls `e.preventDefault()` on every `a[href^="https://superprofile.bio"]` click to rewrite UTMs/referral params and appends `?original_referrer=...` — risking interference with modifier-key new-tab clicks (`Ctrl`/`Cmd`+click) or middle-clicks unless handled cleanly.

### 1.2 Pricing Pages (`/in/pricing` vs. `/pricing`)
- **Pricing Friction & Trust Leaks (High Impact):**
  1. **Undisclosed 5% India Transaction Fee (`/in/pricing`):** Headline states *"No hidden fees, no surprises"*, yet omits the **5% + GST per-sale fee** disclosed on `/about` and `/compare/manychat-alternatives` — creating high checkout shock after KYC. Meanwhile `/pricing` prominently displays **`0% Commission Fee Charged`**.
  2. **Starter Card Visual Confusion:** `Starter — FREE Forever` lists `Advanced AutoDM flows (ask to follow, email collection etc.)` and `Monetization apps` with red `✕` icons. On mobile/scanners or screen readers (no accessible `"not included"` text), users can misread them as included — or be confused by `/in` FAQ #4 saying *"free forever - Unlimited AutoDMs, launch your Store, and create lead magnets"*.
  3. **Annual Toggle Bug (`/pricing`):** Toggling `Monthly` → `Annual` changes the top Creator card to `$299/year` (`2 months off`, strikethrough `$360/year` despite `$29×12 = $348`), **but fails to update** the comparison table header (`$4.99` / `$29/mo`) or `"Why Pay for Multiple Tools?"` summary (`$4.99` / `$29/mo`). Also has a stray `,` between competitor logos.
  4. **Tablet Data Contradiction (`/in/pricing`):** `Lead Magnets → Number of Responses` for Starter displays **`10 free responses`** at `1440px` desktop, **`100/mo`** at `980px` tablet, and hides the table completely at `390px` mobile.
  5. **Undisclosed AI Quotas:** Monthly/daily limits on Creator-plan AI tools (`Lead Qualifier: 100/mo`, `Comment Moderation: 1,000/mo`, `Brand Collab: 50/mo`, `Intent Matching: 1,000 reads/day`) are absent from `/in/pricing` and `/pricing`.
  6. **Dead End on Pricing:** Neither `/in/pricing` nor `/pricing` has an FAQ section or a `<footer>`, stranding undecided visitors at the bottom of the page.

### 1.3 Auth & Onboarding (`/signup` and `/signin`)
- **`/signup` Friction & Analytics Corruption:**
  - Uses `cdn.cosmofeed.com` Next.js + `prod.api.cosmofeed.com` (`+91` pre-filled). Requires **3 fields** (`Full Name`, `+91 Phone`, `Email`) upfront with **zero Google/Instagram social sign-up** (`Continue with Google` exists on `/signin` via legacy `gapi.auth2`, NOT `/signup`!).
  - **Broken Telemetry Bug:** Fires `en=sign_up_Complete` measurement event **immediately on page load** before the user enters a character or submits the form — inflating acquisition conversion rates and corrupting ad-spend optimization.
  - Left-side social proof panel displays **blank white circular avatar placeholders** and a clipped `"Featured in"` strip.
- **`/signin` UX Friction:**
  - `Continue with Google` appears visually clickable before its OAuth iframe initializes (`disabled` in accessibility tree); `Continue with Email` failed on initial click before settling; no password option, no Instagram login, no SuperProfile logo, and no Terms/Privacy links on `/signin`.

### 1.4 Partner Program, SuperAds & MCP Conversion Paths
- **Partner Program (`/in/partner-program` vs `/partner-program`):**
  - **Self-Contradictory Commission Math:** `/in/partner-program` advertises **"up to 50% recurring"** (`*$14.5/user/mo` footnote), yet the default `100` referral slider displays **`$6,900 / year`** (`$69/yr/user`, whereas `$14.5 × 100 × 12 = $17,400`), AND payouts are **Stripe-only in USD** — unsuitable for Indian creators expecting INR bank/UPI payouts. Book-a-Call still routes to `cosmofeed.com/bookings/Sourabh1382`. Meanwhile `/partner-program` advertises **`20%`** in Hero/card, **`50:50 partnership`** in subtitle, and **`up to 50%`** in `How it Works`.
- **SuperAds (`/superads`):**
  - Charges a vague *"monthly subscription, about the price of a burger"* with no exact price; all CTAs route off-site to `https://events.atmeta.com/igd-ads-program/SuperProfile`; and `10–11 × HTTP 429` asset errors break hero/press images and `styles.css`.
- **MCP Ecosystem (`/mcp*`):**
  - `/mcp` includes a working `Copy` button for `https://mcp.superprofile.bio/mcp`, but `/mcp/claude`, `/mcp/chatgpt`, and `/mcp/cursor` lack `Copy` buttons on their server URL / JSON snippets, and `/mcp/tools` (`299` tools) has **no search or filter UI**.
- **Cross-Page CTA Tension:**
  - `/auto-dm/use-cases/instagram-dm-menu` states `"Paid plan required"` right above a `"Create a free account"` CTA without clarifying the upgrade boundary.
  - `/blog/*` sidebar/footer CTAs (`GET STARTED` / `SIGNUP FOR FREE`) route back to homepage `/?utm_source=blog...` (triggering a `307` to `/in`) instead of `/signup`.

---

## 2. Social Proof & Copy Consistency Audit (Observed Contradictions)

| Topic | Claim A (Source) | Claim B (Source) | Claim C (Source) |
|---|---|---|---|
| **Total Creators** | `100,000+ Creators` (`/in/auto-dm` Hero strip) | `500,000+ creators` (`/in` & `/in/auto-dm` Testimonials) | `2M+` / `2 million creators` (`/about`) |
| **India Platform Fee** | *"No hidden fees"* / omitted (`/in/pricing`) | `5% per sale` (`/about`) & `5% + GST` (`/compare/manychat-alternatives`) | `0% Commission Fee` (`/pricing` Global) |
| **Free Plan Monetization** | *"free forever - Unlimited AutoDMs, launch your Store..."* (`/in` FAQ #4) | Red `✕` on `Monetization apps` (`/in/pricing` Starter) | *"Selling ... is on a paid plan"* (`/about`, `/products/*`, `/guides/*`) |
| **Lead Qualifier Quota & Tab** | `25/mo`, `Must-haves` tab (`/changelog` Nov 4) | `100/mo`, `Agents` tab (`/auto-dm/use-cases/lead-qualifier` Dec 4) | Omitted from `/in/pricing` & `/pricing` |
| **Partner Commission** | `up to 50%` (`/in/partner-program`) | `20%` vs `50:50` (`/partner-program`) | `max 20% for 12 months` (`terms-and-conditions.html` Sec 19) |
| **Auto-DM Follow-up Window** | *"counts from when the primary DM goes out, not from the person's message"* (`/instagram-dm-automation`, `/auto-dm/use-cases`) | *"within 23 hours of the person's message"* (`/blog/best-instagram-dm-automation-tools...`) | — |
| **ManyChat Cost in Table** | `Free vs $100/mo` for `10,000 DMs` (`/in/auto-dm` desktop) | `Free vs $100/mo` (`20K DMs`) vs `$125/mo` (`20K DMs`) (`/in/auto-dm` pre-hydration/mobile) | `$17/mo (250 contacts)` to `$164/mo (5,000 contacts)` (`/compare/manychat-alternatives`) |

---

## 3. UI/UX, Accessibility (`web-design-guidelines`) & Mobile Audit

### Desktop & Cross-Platform UI/UX Defects
- **Framer DOM & Placeholder Leakage:**
  - `/in/pricing` & `/pricing` hide `"Hello"`, `"Recording"`, `"Collaboration"`, `"Support"`, and `"Compare our plans"` via `opacity: 0` inside empty comparison cells — read aloud by assistive tech and indexed in text extraction.
  - `/in/auto-dm` renders `"This is a text reply Does"` 5× inside the mockup card and splits `"T u r n E n g a g e m e n t..."` letter-by-letter as `<h1>`.
  - `/in/changelog` shows **12 diagonal-striped grey placeholder thumbnail cards** (`0` images) and clips summaries with orphan `"..."` lines.
- **Accessibility Violations:**
  - **Missing `alt` attributes:** `90/124` images on `/in`, `41/47` on `/in/auto-dm`, `23/23` on both Partner Program pages, `9/9` on `/pricing`, `5/5` on `/in/pricing`. Brand logo on `/in` carries leftover **`"Framer University logo"`** accessibility label.
  - **Multiple `<h1>` headings:** `12` on `/in` & `/`, `8` on Partner pages, `7` on `/in/auto-dm`, `5` on `/pricing`, `3` on `/in/pricing`, `2–11` on `13` Webflow blog posts.
  - **Forms without labels/autocomplete:** `/signup` and `/signin` console logged missing `<label>`, `id`/`name`, and `autocomplete` attributes.
  - **Focus & Motion:** `/features/site.css` lacks `:focus-visible` ring styling on `.copy`/`.copy-btn`/links; Framer pages lack explicit `prefers-reduced-motion` handling on marquee/autoplay video elements.
  - **Quirks Mode:** `/about/terms-and-conditions.html`, `/about/privacy-policy.html`, and `/signin` trigger Chrome **Quirks Mode** alerts (`missing <!DOCTYPE html>` on Notion exports).
- **Broken Assets & Code Leaks:**
  - `https://superprofile.bio/compare/linkdm-alternatives`: Raw anchor markup leaked into visible text & FAQ JSON-LD (`Yes.com/pricing" rel="nofollow">com/pricing" rel="nofollow">so/pricing" rel="nofollow">`).
  - `https://superprofile.bio/auto-dm/use-cases/brand-collab`: Image `brand-collab-settings.webp` fails with `403` (`naturalWidth: 0`).
  - `/auto-dm/use-cases/lead-qualifier` FAQ documents a live broken file-attachment field in the Agents feedback UI.
  - `/products/email-marketing` & `/products/lead-magnets` contain copy-paste boilerplate (*"share the link in your bio... Preview it, publish it"*, *"How do payments and payouts work?"*).
  - `/products` table omits `Facebook Page scheduler` & `LinkedIn post scheduler` while leaving `Paid Discord communities` unlinked.

### Responsive Mobile (`390×844`) & Tablet (`810–1199px`) Findings
- **`CustomStaticFeatures` (`/features/site.css` — 140 pages):** `@media (max-width: 720px)` sets **`.pill { display: none }`** with **zero hamburger/drawer menu**, completely hiding `Home | AutoDM | Products | Pricing | Learn` navigation on mobile across all 140 product, guide, MCP, and comparison pages!
- **`/in/pricing` (`390×844`):** Inside the mobile drawer, **`Sign In` and `Help` are non-clickable plain text** (not links). No comparison table and no footer appear on mobile.
- **`/in` (`810–1199px` tablet):** Drops `Sign In` from navbar, drops `Pricing` & `Help` from footer, drops `Inc42` badge from Hero, and changes `"Meta Business Partner"` text to `"Meta Tech Provider"`.

---

## 4. Legal & Compliance Audit (`/about/terms-and-conditions.html`, `/about/privacy-policy.html`)

1. **Client-Side Entity Switching Conflict:** Both files embed two separate legal documents (`#cosmofeed-page-body` for Indian **Cosmofeed Technologies Private Limited** under Indian law/New Delhi courts/18+ age vs. `#superprofile-page-body` for **Superprofile Inc.** under Delaware law/AAA US arbitration/13+ age). Because `<script>` checks `window.location.href.toLowerCase().includes('superprofile.bio')`, **visitors on `https://superprofile.bio/in` are shown Delaware/US entity terms**, contradicting the `/in` footer (`© 2026 SuperProfile by Cosmofeed Technologies Pvt. Ltd.`), `/about`, and Indian KYC/UPI/GST compliance.
2. **Typos & Broken Redressal Contacts:**
   - Addresses contain `"Guragon"`, `"1995"` (missing `8`), `"Lawes Delaware 19958, Country of Sussex"`, `"Uou may"`, `"Superpower and its affiliates"`, unexpanded `"("CTPL" or "Website")"`, and a stray LawInsider link on the word `"In"`.
   - Privacy Policy Sec 17 ("Deleting your information") tells users to *"send an email request to us at `https://superprofile.bio`"* instead of an email address, and Sec 19 names no individual Grievance Officer (required under India's IT Rules / DPDP Act if serving Indian users).

---

## 5. CRO Action Plan: Quick Wins, High-Impact Fixes, Tests & Copy

### Quick Wins (Implement Immediately)
1. **Fix `/signup` GA conversion trigger:** Stop firing `en=sign_up_Complete` on page load; fire strictly upon OTP/signup completion.
2. **Restore `/in/pricing` mobile drawer links & remove dead placeholders:** Convert `Sign In` and `Help` in `/in/pricing` mobile drawer into working `<a>` tags; delete `"Hello"` / `"Recording"` / `"Collaboration"` / `"Support"` spacer text, `"Framer University logo"` alt, `"This is a text reply Does"`, and `compare/linkdm-alternatives` broken HTML.
3. **Add mobile navigation to `/features/site.css`:** Replace `.pill { display: none }` below `720px` with a lightweight CSS `<details>` or collapsible nav toggle so mobile visitors on 140 guide/product pages can navigate.
4. **Fix Partner Program & `/in/auto-dm` broken links:** Wire `href=""` footer links on Framer pages; replace `cosmofeed.com/bookings/...` on `/in/partner-program`; add `Copy` buttons to `/mcp/claude`, `/mcp/chatgpt`, `/mcp/cursor`; add a live JS search box to `/mcp/tools`.

### High-Impact Changes (Prioritize Next)
1. **Transparent India Fee & Feature Gating on `/in/pricing`:** Clearly state the **`5% + GST` per-sale platform fee** alongside `₹99 -> ₹499/mo`, reconcile Starter `10` vs `100/mo` Lead Magnet limits, add an Annual INR option (if offered), list Creator-plan AI monthly quotas, and add a footer + FAQ.
2. **Fix `/pricing` Annual Toggle & `/in/auto-dm` Hydration:** Sync Annual state across all pricing sections (fixing `$360/yr` vs `$348/yr` math) and resolve React `#418`/`#422` hydration mismatches on `/in/auto-dm` (removing `$29/mo` mobile leaks and aligning `100K+` vs `500K+` vs `2M+` creator stats).
3. **Add Google & Instagram OAuth to `/signup`:** Reduce 3-field manual entry friction by offering 1-click Google / Meta login on `/signup` (matching `/signin` + India phone verification post-auth) and replacing blank testimonial avatars.
4. **Separate Legal Terms Properly:** Serve Indian **Cosmofeed Technologies Pvt. Ltd.** T&Cs/Privacy cleanly on `/in/*` (or via explicit India vs. International jurisdiction routing) with `<!DOCTYPE html>`, valid grievance email (`care@superprofile.bio` / DPO name), and corrected addresses.

### A/B Test Hypotheses
- **Test 1 (`/in` Hero & `/in/pricing`):** Surface a transparent **"₹99/mo trial · 5% per sale · T+1 bank payouts (No gateway needed)"** sub-badge below the Hero CTA vs. current no-price Hero → measure `/signup` start-to-KYC completion rate and refund/churn rate.
- **Test 2 (`/signup` Auth Methods):** Test **1-click Google OAuth + Phone** vs. current **3-field Name/Phone/Email form** → measure signup completion rate.
- **Test 3 (`/in/pricing` Starter vs. Creator):** Split Free AutoDM limits into a clean visual badge (`Free: 1 Keyword + Store Drafts`) instead of red `✕` rows inside the Starter card → measure Creator trial conversion.
- **Test 4 (`/mcp/*` Client Guides):** Add one-click **`Copy MCP URL`** + **`Copy JSON Config`** buttons above the fold on `/mcp/claude`, `/mcp/chatgpt`, `/mcp/cursor` → measure OAuth `/authorize` connection starts.

### Copy Alternatives (Key Elements)
- **India Pricing Hero Subtitle (`/in/pricing`):**
  - *Current:* `"Choose a plan that fits your needs. No hidden fees, no surprises — just powerful toolkit for you."`
  - *Recommended:* `"Start free with Auto-DM on Reels & Posts. Sell with UPI & T+1 bank payouts from ₹99 for your first month (then ₹499/mo + 5% per sale, no gateway needed)."`
- **India Hero CTA Micro-copy (`/in`):**
  - *Current:* `"Get Started"` (no micro-copy below button)
  - *Recommended:* `"Start Free with Auto-DM"` + subtext `"Free Starter plan · UPI checkout & T+1 payouts after KYC"`
- **Partner Program Hero (`/in/partner-program`):**
  - *Current:* `"Earn up to 50% recurring commissions..."` (while payouts say Stripe USD & T&Cs cap at 20% × 12 mo)
  - *Recommended:* Align exact tier percentages across `/partner-program`, `/in/partner-program`, calculator footnote math, and T&Cs Sec 19, and clarify INR/Indian payout support for `/in/partner-program`.
