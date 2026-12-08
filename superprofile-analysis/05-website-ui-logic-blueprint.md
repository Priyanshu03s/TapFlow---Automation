# Blueprint 05: Website UI, Design System, Geo-Localization & Marketing Logic

**Scope:** Public web surface across Framer (`/`, `/in`, `/pricing`, `/in/pricing`, `/in/auto-dm`, `/changelog/*`), Custom Static HTML (`/products/*`, `/mcp/*`, `/auto-dm/*`, `/compare/*`, `/guides/*`), Webflow (`/blog/*`), and Legacy HTML (`/about/*`, `/superads`).  
**Companion Data:** [`data/pages-and-copy-index.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/pages-and-copy-index.json), [`data/pricing-and-geo-rules.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/pricing-and-geo-rules.json), [`data/tracking-and-pixels.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/tracking-and-pixels.json)

---

## 1. Multi-Stack Frontend Delivery Model

| Layer | Route Families | Rendering & Styling Mechanism | Evidence / Source |
|---|---|---|---|
| **Framer Marketing** | `/`, `/in`, `/pricing`, `/in/pricing`, `/in/auto-dm`, `/partner-program*`, `/changelog*` (+ 27 internal routes incl. `/global-draft`, `/pricing-global-draft`, `/in/doctors`) | React 18 SSR + Rolldown ESM (`framerusercontent.com/sites/7ipz45VBUEhxqQNyKdCnx2/*.mjs`), Smooth Scroll (`Lenis`), Framer Motion | `ev_ed7e5d...`, `ev_9a925d...`, `script_main.Bjb12DqM.mjs` |
| **Static Feature HTML** | `/products/*` (8), `/mcp/*` (15), `/auto-dm/*` (6), `/compare/*` (4), `/guides/*` (3), `/instagram-dm-automation`, `/verified-meta-business-partner`, `/announcement/*` | Hand-authored semantic HTML + `/features/site.css` + `.md` alternates via Next.js `afterFiles` rewrites | `_buildManifest.js`, `03-all-pages-catalog.md` |
| **Webflow CMS** | `/blog`, `/blog/:match*` (`376` articles, `/blog/sitemap.xml -> /api/sitemap`) | Webflow CSS/JS proxied at edge | `_buildManifest.js`, `raw/blog_crawl_report.json` |
| **Meta Bot Cloaking** | `/` (`User-Agent: facebookexternalhit \| meta-externalads \| meta-externalagent`) | Edge rewrite to static `/og/home.html` | `_buildManifest.js` `afterFiles` rule |

---

## 2. Design Tokens, Breakpoints & Hydration Logic

### Visual & Typographic System (Observed in Framer Runtime & Static CSS)
- **Typography:**
  - Display Headings: `Instrument Serif` (regular, `-0.02em` letter spacing, `70px` desktop / `50px` tablet/mobile on `/in/pricing`).
  - Body / UI Copy: `Hind Madurai` (`regular` / `600`, `28px` line height) + `Inter` (`600` Latin/Cyrillic/Greek/Vietnamese subsets loaded from `framerusercontent.com/assets/*.woff2`).
- **Framer Breakpoints:**
  - `/in`: `min-width: 1440px` (`oac6gj`), `1200..1439.98px` (`1knlsrg`), `810..1199.98px` (`rt1n8o`), `<= 809.98px` (`1fwp1ep`).
  - `/in/pricing`: `>= 1200px` (`vngvn7`), `810..1199.98px` (`5drjy2`), `<= 809.98px` (`e5ss8f`).
  - `/in/auto-dm`: `>= 1440px` (`wEFLbra5Z` / `18a7gir`), `810..1439.98px` (`fx1oI36ua` / `kvzp86`), `<= 809.98px` (`KWbsHZdDd` / `16frqfv`).

### Hydration Contract & Recommended Fix
In `-p1onc0...mjs` (`/in/auto-dm`), `N = () => typeof document < "u"` gates four responsive conditionals (`S()`, `Xe()`, `$e()`, `M()`), emitting all breakpoint trees during SSR and removing mismatches on client mount (`9` React hydration errors: `1x #425`, `7x #418`, `1x #422`). By contrast, `/in/pricing` (`K84Esy2...mjs`) uses pure CSS media-query hiding (`0` `!N()` conditionals -> `0` React errors).

```ts
// Recommended clean-room UI contract (replaces !N() / typeof document conditionals)
export interface ResponsiveVisibilityPolicy {
  ssrRenderStrategy: 'css-media-queries-only'; // Never branch JSX trees on typeof document
  hiddenClassMap: Record<'desktop' | 'tablet' | 'mobile', string>;
  avoidClientStyleMutationOnMount: true;
}
```

---

## 3. Geo-Localization & Dual-Currency Pricing Matrix

Runtime storage captures verify `/in` and `/in/pricing` write `localStorage.setItem('superprofile_origin', 'india')` (`sha256`: `fb54e9062429a93785559529beda15c55f62c29be22267811c0e8346c14846d3`), while Next.js `/signup` calls `GET /site/get_geo_details` to fork India (`IN`) vs Global onboarding.

| Tier | India (`/in/pricing`, INR / Razorpay) | Global (`/pricing`, USD / Stripe & PayPal) | Core Entitlements |
|---|---|---|---|
| **Starter** | `FREE Forever` | `FREE Forever` | Link-in-bio Store, Unlimited AutoDMs on Reels & Posts, up to `10` Leads via Lead Magnets, Monetization apps |
| **Creator** (`MOST POPULAR`) | `₹99` first month, then `₹499/mo` | `$4.99` first month (`83% Off`), then `$29/mo` (`Monthly`/`Annual`) | Unlimited AutoDM (posts, stories, lives), `5` IG accounts, Unlimited Leads, Courses/Digital Products/Bookings/Events, IG+FB Scheduler, AI replies, Brand Collab |
| **Pro** | `Let's talk` | `Let's Talk` | Custom Landing Pages, Dedicated Growth Manager, Dedicated Ads Manager, WhatsApp Support Group |

---

## 4. Attribution, UTM Persistence & Telemetry Specification

SuperProfile's live site runs **4 competing attribution mutators** plus **2 broken GTM rules** (`G-WFD7LMD71V`) and **4 Microsoft Clarity projects**. Any clean rebuild must consolidate these into one deterministic attribution module:

```mermaid
flowchart LR
  Entry["Landing URL (?utm_*, ?referralCode, ?referralType) + document.referrer"]
  Session["Single Attribution Store (sessionStorage: spf_attribution_v1)"]
  CTA["Declarative CTA Link Builder (preserves target=_blank & single-encoded referrer)"]
  Conversion["Server/Client Event Dispatcher (fires sign_up_Complete ONLY after verified OTP/OAuth)"]

  Entry --> Session --> CTA --> Conversion
```

```ts
// Consolidated, bug-fixed attribution contract (replaces Inline #14, #20, #21 & RedirectToSignupWithQuery)
export interface AttributionState {
  originalReferrer: string | null; // Strictly origin-validated; never indexOf substring check
  referralCode?: string;
  referralType?: 'creatorReferral' | 'partnerReferral' | string;
  source?: string;
  utm: Partial<Record<'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_content' | 'utm_term', string>>;
}

export interface AnalyticsPolicy {
  ga4MeasurementId?: string;
  fireSignUpCompleteOn: 'verified_account_creation'; // FIX: Never on page_location eq /signup load (tag_id 16 bug)
  preserveTargetBlankOnNavigation: true;            // FIX: Inline #20 forced window.location.href
  singleEncodeReferrerParam: true;                  // FIX: Inline #20 double-encoded encodeURIComponent inside URLSearchParams
}
```
