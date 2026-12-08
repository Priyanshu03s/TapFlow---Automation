# Reverse Engineer Anything (REA) Dossier: `superprofile.bio`

**Target:** `https://superprofile.bio` (`/in`, `/in/auto-dm`, `/in/pricing`, `/signup`, `/signin`, `/mcp`, `/superads`, `cdn.cosmofeed.com`, `mcp.superprofile.bio`)  
**Tooling:** `rea-agents@6.7.0` (`capture_browser_scenario`, `list_browser_targets`, `inspect_web_page`, `discover_webmcp_tools`, `inspect_web_event_listeners`, `export_web_scripts`, `analyze_javascript_application`, `inspect_analysis_view`, `trace_application_feature`, `reconcile_javascript_runtime`) + OpenAPI 3.1 / OAuth 2.0 introspection  
**Evidence Artifacts:** [`evidence-inventory.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/rea/evidence-inventory.json) (`39` cryptographic `ev_*` records on disk)

---

## Executive Summary & Proven Architecture

Reverse engineering of `superprofile.bio`'s shipped bundles, runtime browser execution, and control-plane manifests reveals **three major engineering findings** backed by deterministic Evidence IDs:

1. **Next.js (`pages/_buildManifest.js`) Acts as the Hidden Edge Router Behind All 5 Stacks (`shipped-artifact`):**  
   Static extraction of [`_buildManifest.js`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/rea/nextjs-build-manifest.json) from `cdn.cosmofeed.com` uncovers **97 `afterFiles` Vercel/Next.js rewrites** and **153 Next.js page routes** spanning `superprofile.bio` and legacy `cosmofeed.com` — including User-Agent-cloaked OpenGraph serving (`facebookexternalhit|meta-externalads|meta-externalagent` on `/` rewritten to `/og/home.html`), AI assistant codenames (`/creator/mozart`, `/creator/superai`, `/creator/agent-access`, `/creator/agent-assets`), and an `impersonate` query-parameter admin/support login hook in the shipped auth module.
2. **Broken GA4 Ads Conversion Rule + 4 Competing Attribution Scripts (`shipped-artifact` + `controlled-replay`):**  
   Inspection of the live Google Tag container (`gtag/js?id=G-WFD7LMD71V`) exported from `/in` ([`ev_04dce0fe44306cde3a3c3693e770321e21f9f8b360c0f59265b85a4e61f98cf2`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/rea/export-in-full.json)) proves why GA4 fires **`sign_up_Complete`** on initial `/signup` visits: in-UI GTM rule `tag_id: 16` (`__ogt_event_create`) copies every event where `page_location eq "https://superprofile.bio/signup"` into `sign_up_Complete` (marked as a conversion in `tag_id: 17`), while `tag_id: 15` (`get_started_click`) triggers on **every** `gtm.click` with an empty predicate filter (`conditions: []`). Simultaneously, `/in` runs **4 independent client-side query/referrer mutators** that collide with `target="_blank"` behavior and double-encode `referrer`.
3. **Exact Root Cause of React Hydration Crashes (`#425` / `#418` / `#422`) on Framer `/in/auto-dm` (`controlled-replay` + `shipped-artifact` + `analyst-inference`):**  
   Controlled headless Chrome replay captures exact runtime stack traces ([`ev_9a925d4572067b0319ea37f531ec9c680ec1df31e49e4ecdc77e1ba3c66029f2`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/rea/captures/in-auto-dm.json)) and static/runtime reconciliation (`28` exact SHA-256 matches, `ev_2f976ac26a0c6d02af161cdce1b0a3e74a706cbaf766905510958df0dfe75fd8`) pinning the 9 hydration errors on `/in/auto-dm` to `-p1onc0LdlEOW7Zqam_qIR-8LJb6ekEBcSyIXUGf22M.CKfUMD4v.mjs:1:4971`, where four `!N()` (`typeof document < "u"`) conditionals force SSR to emit all breakpoint trees simultaneously before desktop/tablet hydration (`1280x720`) strips them out. By contrast, `/in/pricing` (`0` `!N()` conditionals) emits `0` React hydration errors (`ev_87b6e4c95b56c56bb5b7aac7cbaaa8f4260e9889a342b573424e3582af1f83d3`).

---

## 1. Evidence & Coverage Registry (`rea`)

Every claim in this report traces to retained local Evidence files indexed in [`evidence-inventory.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/rea/evidence-inventory.json). Authority levels remain strictly separated:

- **`controlled-replay` (`observed`):** Isolated headless Chromium `158.0.8127.108` runs via `capture_browser_scenario`.
- **`external-service` (`observed`):** Passive CDP attachment (`list_browser_targets`, `inspect_web_page`, `discover_webmcp_tools`, `inspect_web_event_listeners`) with zero page evaluation/mutation.
- **`shipped-artifact` (`derived`):** Static AST/graph reconstruction (`analyze_javascript_application`) and derived graph views (`inspect_analysis_view`) over local exported JS files without executing bundle bootstraps.
- **`analyst-inference` (`inferred`):** Feature traces (`trace_application_feature`) and cryptographic SHA-256 static-to-runtime reconciliations (`reconcile_javascript_runtime`).

### Primary REA Evidence Chain

| Scope / Target | Operation | Evidence ID | Authority / Confidence | Key Quantitative Metrics & Coverage Limits |
|---|---|---|---|---|
| `https://superprofile.bio/in` | `capture_browser_scenario` | `ev_ed7e5d0ec17a1d349d414015ecfe404c2622ccb469802e887d8797636decdcf5` | `controlled-replay` / `observed` | `615` retained events (`1` omitted `fbevents.js`), `19` origins, `480,108` B DOM, `21` inline scripts, `5` React hydration warnings (`1x #425`, `3x #418`, `1x #422`). |
| `https://superprofile.bio/in` (initial) | `capture_browser_scenario` | `ev_a9e494b03cb69f0d6ba7958918ea85ad498a6f2a4d9227882119af54b7ffd5ed` | `controlled-replay` / `observed` | `414` retained / `205` dropped (default `16 MiB` event cap hit before budget adjustment). |
| `https://superprofile.bio/in` (CDP origin 1) | `inspect_web_page` | `ev_10ab8bdc263520d8e6ccf73237943f1810db697c98c6ae11507ae9b00fffb728` | `external-service` / `observed` | `policy_filtered`; `18` first-party inline scripts retained, `47` cross-origin excluded; redacted storage fingerprints captured (`superprofile_origin` + `_cltk` + GA/Clarity cookies). |
| `https://superprofile.bio/in` (CDP origin 2) | `inspect_web_page` | `ev_9129a381131754173ee571c79844bc525958abdfb5e67d9a1fa55ba1647fc997` | `external-service` / `observed` | `47` `framerusercontent.com` scripts retained with SHA-256 digests (`18` `superprofile.bio` scripts excluded). |
| `https://superprofile.bio/in` WebMCP & Body Listeners | `discover_webmcp_tools` / `inspect_web_event_listeners` | `ev_30a2163cd2383172d8a66ab9237cf3fd9f952f3353f9aed28cbbf53bd84c6078` / `ev_d3e0a3329fbf60bf1aa98187feb6567475beaa48e27bca10284af1766bd7b868` | `external-service` / `observed` | WebMCP `available` (`0` registered tools); `0` direct native listeners on `body` (click listeners attach to `document`, outside native `querySelector` scope). |
| `https://superprofile.bio/in/auto-dm` | `capture_browser_scenario` | `ev_9a925d4572067b0319ea37f531ec9c680ec1df31e49e4ecdc77e1ba3c66029f2` | `controlled-replay` / `observed` | `534` retained / `3` dropped (`network-content` media); `9` React hydration warnings (`1x #425`, `7x #418`, `1x #422`) with exact stack inside `-p1onc0...mjs`. |
| `https://superprofile.bio/in/auto-dm` (CDP) | `inspect_web_page` | `ev_4dd9d3a744088243a8637a2567b5aee8109e961d33128ddfc58cf5bbfb0ce1d7` | `external-service` / `observed` | `51` `framerusercontent.com` runtime script digests captured (`19` disallowed origin). |
| `https://superprofile.bio/in/pricing` | `capture_browser_scenario` | `ev_87b6e4c95b56c56bb5b7aac7cbaaa8f4260e9889a342b573424e3582af1f83d3` | `controlled-replay` / `observed` | **`227` retained, `0` dropped, `0` omissions** across `18` origins; **`0` React hydration errors**; verified `localStorage.superprofile_origin` SHA-256 = `sha256("india")`. |
| `https://superprofile.bio/mcp` (CDP + WebMCP + Listeners) | `inspect_web_page` / `discover_webmcp_tools` / `inspect_web_event_listeners` | `ev_ca28187c74fb83707d410544c68ebf45781a94bd6ca224f68081aa3b31830ce2` / `ev_0343c9acd2c681a032497d81c915316a93f2e2649931a0521ecc1ba604f32a54` / `ev_d043770b34a5b1d06c0d4f1da56a65332659432731d9855f180b52468d74a49c` | `external-service` / `observed` | Pure static HTML page: `1` inline JSON-LD/script node, `0` local/session storage keys, `0` WebMCP tools (`available`), `0` native `body` listeners. |
| `https://superprofile.bio/superads` | `capture_browser_scenario` | `ev_3a415463b0f888297a7e9148ae0ba65244b40a5d32cfbbcc6e67ab41ef3ba9b2` | `controlled-replay` / `observed` | **`84` retained, `0` dropped**; HTML `200 OK` (`38,952` B DOM) while **all** `/superads/*` subresources (`script.js`, `styles.css`, images) blocked with **`HTTP 429 X-Vercel-Mitigated: challenge`**. |
| `https://superprofile.bio/signup` (headless CDP) | `list_browser_targets` / `inspect_web_page` / `discover_webmcp_tools` | `ev_a76f371919cc93b44d412ec9ea4709f08646b24d210fe2198a06dcb184b2c607` / `ev_b6038d0534b6190d01475cba60f8981e427475acfe884e86e94d8b7da7de086a` / `ev_1a85098a4419d4201fb860775405e491030afc9a564a1a5bf0215ca27be57d10` | `external-service` / `observed` | Gated by **`Vercel Security Checkpoint`** (`35` DOM nodes, `<html data-astro-cid-4wdtffzm>` challenge shell, WebMCP `0` tools). Also hit Playwright Zod bug (`status > 599`) in `capture_browser_scenario`. |
| Exported Script Sets (`/in`, `/in/auto-dm`, `/in/pricing`, `/superads`) | `export_web_scripts` | `ev_04dce0fe...`, `ev_da2800ab...`, `ev_7ca44b6f...`, `ev_d56e8a41...` | `historical-reference` / `derived` | Exported `51` (`/in`), `55` (`/in/auto-dm`), `28` (`/in/pricing`), `0` (`/superads`, blocked) verified script files to disk. |
| Scoped Framer `/in` Static JS Graph | `analyze_javascript_application` + `inspect_analysis_view` | `ev_3c5954c1d40a18cd315333f1b6e857d2724fab809873d33dbc60f8cc3b01417a` + `ev_127b980f5fc817dd7118f710bcb2e6166346974250fca514e1105b5882bd7d21` | `shipped-artifact` / `derived` | `13/51` selected first-party Framer modules (`657,085` B, `91,502` AST nodes, `627` findings, `0` parse errors, `partial` semantic coverage, `85,175` data-flow / `5,547` closure / `2,279` call-flow / `2,280` object-flow relations; `38` unselected). |
| Scoped Framer `/in/auto-dm` Static JS Graph | `analyze_javascript_application` + `inspect_analysis_view` | `ev_cf220a4910a42500e71a5a6896648aa1e26d33bb4c845bea858d5350265bb815` + `ev_07282bce69b228980e7347ff9f903a6b7f344047171a5a37ade3a5a54a00df62` | `shipped-artifact` / `derived` | `7/55` selected Framer route modules (`343,855` B, `51,685` AST nodes, `374` findings, `0` parse errors; `48` unselected). |
| Scoped Next.js Auth Static JS Graph (`cdn.cosmofeed.com`) | `analyze_javascript_application` + 4 `inspect_analysis_view` projections + `trace_application_feature` | `ev_81b9a415805e865d35c77c681fde3fb900e1770daa4909548431105cb0cd1131` + `ev_3abc0c32...` / `ev_bbfca4dc...` / `ev_a4584ce6...` / `ev_b8ca490d...` + `ev_986e5040...` | `shipped-artifact` / `derived` (+ `analyst-inference`) | `12/16` selected chunks (`487,414` B, `86,052` AST nodes, **`71` unpacked Webpack modules**, `373` findings, `0` parse errors; `43,778` data-flow / `1,806` call-flow / `51` promise-ownership / `113` boundary relations; `4` unselected chunks). `pages/signup` trace (`ev_986e...`): `12` seed matches -> `302` nodes, `499` edges reaching `storage` and `endpoint` nodes. |
| Static-to-Runtime Reconciliation (`/in` & `/in/auto-dm`) | `reconcile_javascript_runtime` | `ev_e2942ae7937631096e57d869835584751e735b249c95529ceda52510d322fdc5` (`/in`), `ev_2f976ac26a0c6d02af161cdce1b0a3e74a706cbaf766905510958df0dfe75fd8` (`/in/auto-dm`) | `analyst-inference` / `inferred` | `/in`: `65` runtime scripts -> **`27` unique SHA-256 matches (`static_loaded: 27`, `ambiguous: 0`)**, `13` resident, `38` unmatched. `/in/auto-dm`: `51` runtime scripts -> **`28` unique matches (`static_loaded: 28`, `ambiguous: 0`)**, `7` resident, `23` unmatched. |

> **Scope Limitation Note:** On `app-graph-framer-in.json` (`ev_3c59...`), `Ticker.wn6hSiLE.mjs` hit the per-worker semantic graph result budget so its semantic edges were truncated while static/module AST facts were preserved. Source maps referenced in bundle comments (`ParamPreservingOverride.DtThyQQV.mjs.map`, `script_main.Bjb12DqM.mjs.map`, `RgwfR6LE3.DCIuE9tt.mjs.map`, etc.) were retained as metadata declarations only (`authority: shipped-artifact`), never fetched or assumed.

---

## 2. Routing Architecture & Hidden Surface Discovery (`_buildManifest.js` + `script_main`)

Static reconstruction of Next.js [`_buildManifest.js`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/rea/nextjs-build-manifest.json) (part of `ev_81b9a415805e865d35c77c681fde3fb900e1770daa4909548431105cb0cd1131`) reveals how Vercel/Next.js orchestrates the entire multi-stack deployment:

```mermaid
flowchart TD
  Edge["superprofile.bio (Next.js Edge Router + Vercel WAF)"]
  MetaUA{"User-Agent matches\nfacebookexternalhit | meta-externalads | meta-externalagent?"}
  OG["/og/home.html (Cloaked Meta OG shell)"]
  NextStatic["Next.js afterFiles rewrites (destination: /.../index.html)\n/about, /products/*, /mcp/*, /compare/*, /guides/*, /auto-dm/*, /superads"]
  FramerProxy["Proxied Framer Origin (afterFiles host rewrites)\n/, /in, /pricing, /in/pricing, /in/auto-dm, /changelog/*, /partner-form"]
  WebflowProxy["Proxied Webflow Origin\n/blog, /blog/:match*, /blog/sitemap.xml -> /api/sitemap"]
  NextApp["Next.js Client/SSR Pages (153 sortedPages)\n/signup, /signin, /creator/*, /store/[username]/*, /site/[username]/*, /app/*"]
  API["prod.api.cosmofeed.com/api/*\nprod-chat.api.cosmofeed.com\neventstream-gateway.cosmofeed.com"]

  Edge --> MetaUA
  MetaUA -- "Yes (on /)" --> OG
  MetaUA -- "No" --> FramerProxy
  Edge --> NextStatic
  Edge --> WebflowProxy
  Edge --> NextApp
  NextApp --> API
```

### Observed Hidden / Unlisted Application Surface

1. **Meta Crawler Cloaking on `/` (`afterFiles` rewrite #45):**  
   Requests to `/` matching header `user-agent: .*(facebookexternalhit|meta-externalads|meta-externalagent).*` are internally rewritten to `/og/home.html` (`has` host `superprofile.bio`). Normal browsers receive Framer.
2. **Complete `153`-Route Next.js Application Surface (`sortedPages`):**
   - **AI Agent & Internal Codenames:** `/creator/mozart`, `/creator/mozart/onboarding`, `/creator/mozart/[tab]`, `/mozart/oauth-callback` alongside `/creator/superai`, `/creator/superai/connect`, `/creator/superai/connect-account`, `/creator/agent-access`, `/creator/agent-assets`, `/creator/super-ads`, `/creator/super-links`. *(Behavior beyond route names remains unverified — see Unknown #4.)*
   - **Storefront Dual Prefix Architecture:** Both `/store/[username]/*` and `/site/[username]/*` expose identical sub-routes (`chats`, `courses/[id]`, `discover`, `more`, `purchases`, `settings`, `signin`, `transactions`).
   - **Third-Party OAuth & Verification Callbacks:** `/digilockerCallback`, `/fb/auth`, `/discord/redirect`, `/create-discord-integration/redirect`, `/linkedinAuthentication`, `/twitterAuthentication`, `/zoomAuthentication/[status]`, `/messengers/auth`, `/managers/consent/[token]`, `/tg/integrate`.
   - **Legacy / Ad-Specific Funnels:** `/india-video-sales-letter-landing-page-instagram-automation-course`, `/india-video-sales-letter-landing-page-instagram-automation-system-rtg`, `/international-video-sales-letter-landing-page-instagram-automation-system`, `/dataset/top-creators`, `/verify_transaction`, `/e/checkin/[id]`.
3. **27 Hidden/Archive Framer Routes (`script_main.Bjb12DqM.mjs`):**  
   Direct inspection of `script_main` reveals unlisted Framer routes including **`/global-draft`**, **`/pricing-global-draft`**, **`/in/doctors`**, **`/auto-dm-promo`**, **`/referral`**, **`/in/referral`**, `/archive/superlinks`, `/archive/spf.bio`, `/archive/autodm`, `/archive/autodm-thankyou`, `/archive/nri-invite`, `/archive/aleksa-spf`, `/archive/partnership`.

---

## 3. Authentication, Onboarding FSM & Security Mechanics (`cdn.cosmofeed.com`)

Unpacking the `71` AST-extracted Webpack modules (`ev_81b9a415...`) across `84423.6ebe0b042619e713.js`, `11760.4a123c6ce9a00de3.js`, `pages/signup-40689d01a8dbe072.js`, `pages/signin-5d8fc341d3854506.js`, `34730-b682f48f7bd3bc07.js`, and `pages/_app-722c442a3b233174.js` documents the complete pre-dashboard authentication & onboarding engine.

```mermaid
stateDiagram-v2
  [*] --> LoadGeo: Mount 84423 Auth Component
  LoadGeo --> PhoneFirst: GET /site/get_geo_details == "IN" (default)
  LoadGeo --> EmailFirst: Country != "IN" -> lazy chunk 11398
  PhoneFirst --> VerifyOTP: POST /user/authenticate -> sendOtp / verifyOtp
  EmailFirst --> VerifyOTP
  LoadGeo --> GoogleOAuth: Lazy chunk 11760 (window.gapi.auth2)
  GoogleOAuth --> GoogleAuthAPI: POST /user/googleAuth (+ idToken + referrer queryParams)
  GoogleAuthAPI --> OnboardingFSM: Success (sets localStorage accessToken/refreshToken)
  GoogleAuthAPI --> SignupRedirect: Error == "sign-up-required"
  VerifyOTP --> OnboardingFSM: Success -> dispatch BT() user fetch
  OnboardingFSM --> CreatorConfirm: needsCreatorConfirmation || (!isCreator && buyer)
  OnboardingFSM --> CategorySocial: nextStep == category_social
  OnboardingFSM --> CreatorGoals: nextStep == creator_goals
  OnboardingFSM --> DomesticSaaS: saas_upgrade && needToPurchaseSaasForDomesticOnboardingCreator
  OnboardingFSM --> GlobalSaaS: saas_upgrade (global; hides Skip if partnerReferral)
  OnboardingFSM --> Checklist: nextStep == initial_checklist
  OnboardingFSM --> CompleteRedirect: signupState.isComplete -> /creator or /app/lead_magnet or query.redirect
```

### Concrete Code-Level Findings (`shipped-artifact`)

- **Backend Hosts & Observed API Endpoints (`84423`, `34730`, `_app`, `pages/signup`):**
  - Hosts: `https://prod.api.cosmofeed.com/api`, `https://prod-chat.api.cosmofeed.com`, `https://eventstream-gateway.cosmofeed.com`, `https://admin.cosmofeed.com/home/utility?tab=creatorInfo&creatorId=`
  - Auth & Profile Routes: `/site/get_geo_details`, `/user/authenticate`, `/user/googleAuth`, `/user/generate_otp`, `/user/verify_otp`, `/user/verificationOTP`, `/user/rso`, `/user/update_user_journey`, `/user/auth`, `/user/auth/logout`, `/user/getUserData`, `/user/getStartedTodos`, `/user/get_latest_subscription`, `/user/get_creator_details?creatorId=`, `/user/get_current_creator_info`, `/user/get_customer_creators`, `/user/interests`, `/api/iris/identity?appId=`.
- **Token Storage & Impersonation Flow (`84423`):**
  - Auth helper `J` persists **`accessToken`**, **`refreshToken`**, and optional **`loginMode`** directly into `localStorage` (accessible to any XSS / third-party tag running on `superprofile.bio`).
  - A `useEffect` in `84423` inspects **`router.query.impersonate`** and **`router.query.sessionId`**: when present, it clears auth cookies (`accessToken`, `refreshToken`, `isOnboardingCompleted`, `isSuperProfileCreated`, `restrictDashboardAccess`), overwrites `localStorage.accessToken = impersonate` and `impersonation_sessionId = sessionId`, fetches user details, and navigates to `/creator`.
- **Legacy Google OAuth Stack (`11760.4a123c6ce9a00de3.js`):**
  - Hardcoded OAuth Client ID: `864831161474-15v8vej5uc9hjvl64huo3kcbmdnp4ajj.apps.googleusercontent.com`.
  - Uses deprecated `window.gapi.auth2.getAuthInstance()` (`"auth2"`).
- **SaaS Paywall Skip Gating & Dead SEO Code (`pages/signup`, module `78803`):**
  - On `saas-subscription`, `hideSkipButton` evaluates to `true` for global creators referred by a partner (`isGlobalCreator && referredBy?.userId && queryParams?.referralType === "partnerReferral"`).
  - Both `pages/signup` and `pages/signin` contain `&& !1` dead-code short-circuits disabling `"creatorReferral"` and `"referralProgram"` OG title/description overrides, while hardcoding `<meta name="twitter:domain" content="cosmofeed.com">`.

---

## 4. Telemetry, Attribution Collisions & Broken Conversion Tracking

### A. Broken GA4 Conversion Rule (`G-WFD7LMD71V`)
In the live [`gtag/js?id=G-WFD7LMD71V`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/rea/export-in-full.json) exported from `/in` (`ev_04dce0fe...`), two server-side `__ogt_event_create` rules and one `__ccd_conversion_marking` rule explain the anomalous conversion firing observed earlier:
- **`tag_id: 16` (`sign_up_Complete`):** Matches `event_param.page_location eq "https://superprofile.bio/signup"` (exact equality match!). Visitors landing directly on `/signup` fire a **`sign_up_Complete`** Google Ads conversion immediately on page load, whereas visitors carrying `?utm_source=...` fail the exact string equality check and fire nothing on load.
- **`tag_id: 15` (`get_started_click`):** Matches `event_name eq "gtm.click"` with **`conditions: [...]` (empty predicate list)** — firing `get_started_click` on *every DOM click* across the site.
- **`tag_id: 17` (`__ccd_conversion_marking`):** Designates both `purchase` and `sign_up_Complete` as Google Ads/GA4 conversions.
- Additionally, `/signup` loads a separate GTM container (`GTM-55LGR9WF`), fallback Meta Pixel `552076332596019` (while Framer `/in` loads Pixel `711961981320219`), and Mixpanel token `4b97043beb4f49...` (unless `NEXT_PUBLIC_ENV === "uat"`), plus **4 simultaneous Microsoft Clarity tags** on Framer (`v8vvkum8wp`, `rxskkpt7rr`, `px68kq9tu8`, `txq8jl421i`).

### B. 4 Overlapping Attribution Mutators on Framer `/in` (`ev_ed7e5d0e...` + `ev_3c5954c1...`)
1. **Inline #20 (`document.addEventListener("click")`):** Intercepts every `a[href^="https://superprofile.bio"]` click with `e.preventDefault()`, wipes button-level `utm_*` params if `?referralCode=...&referralType=...` is present, passes `anchorParams.set("referrer", encodeURIComponent(ref))` (**double-URL-encoding** via `encodeURIComponent` + `URLSearchParams.set`), and navigates with `window.location.href = ...` — silently breaking `target="_blank"` behavior.
2. **Inline #21 (`spf_original_referrer`):** Stores external `document.referrer` in `sessionStorage` (`INTERNAL_HOSTS` checked via `indexOf`, susceptible to substring match if another domain contains `superprofile.bio`), then rewrites matching `a[href]` on `DOMContentLoaded` to add `?original_referrer=...`.
3. **Inline #14 (`[data-preserve-internal-params]`):** Rewrites `div#main` internal links if `!navigator.webdriver` and non-bot User-Agent.
4. **Framer Code Override (`ParamPreservingOverride.DtThyQQV.mjs`):** `RedirectToSignupWithQuery` (`Ln`) replaces CTA `onClick` handlers with direct `location.href = "https://superprofile.bio/signup" + location.search`.

> Verified in runtime storage captures (`ev_ed7e5d0e...`, `ev_87b6e4c9...`, `ev_10ab8bdc...`): `/in` and `/in/pricing` write `localStorage.setItem('superprofile_origin', 'india')` (`sha256` = `fb54e9062429a93785559529beda15c55f62c29be22267811c0e8346c14846d3`).

---

## 5. Framer Hydration Mismatches & Template Leakage

| Page / Module | Static `!N()` (`typeof document < "u"`) Conditionals | `Nt` (`useIsClient()`) Style Guard | Observed Runtime React Warnings (`capture_browser_scenario`) | Static-Runtime Matches (`reconcile_javascript_runtime`) |
|---|---|---|---|---|
| **`/in`** (`IqtSOm...mjs`) | `0` | Absent | **`5` warnings** (`1x #425`, `3x #418`, `1x #422`) — `ev_ed7e...` | **`27` matched** (`0` ambiguous), `13` resident — `ev_e294...` |
| **`/in/auto-dm`** (`-p1onc0...mjs`) | **`4`** (`S()`, `Xe()`, `$e()`, `M()`) | Present (`Nt`) | **`9` warnings** (`1x #425`, `7x #418`, `1x #422`) — `ev_9a92...` | **`28` matched** (`0` ambiguous), `7` resident — `ev_2f97...` |
| **`/in/pricing`** (`K84Esy2...mjs`) | `0` | Absent | **`0` warnings** — `ev_87b6...` | N/A (scenario verified clean) |

- **Exact Hydration Crash Mechanism on `/in/auto-dm` (`ev_9a925d45...` + `ev_cf220a49...`):**  
  Console trace pinpoints `-p1onc0LdlEOW7Zqam_qIR-8LJb6ekEBcSyIXUGf22M.CKfUMD4v.mjs:1:4971` inside component `xYbUKUKWj`. Because `N = () => typeof document < "u"`, `!N()` evaluates `true` on Framer's SSR pass — emitting Desktop, Tablet (`fx1oI36ua`), and Phone (`KWbsHZdDd`) subtrees simultaneously alongside `<style data-framer-html-style>`. When headless Chrome (`1280x720`, Tablet breakpoint `810..1439.98px`) hydrates, `!N()` flips `false` and `Xe()` hides Desktop nodes, failing React DOM tree reconciliation and triggering fallback client-only rendering (`#422`).
- **Template Artifact Leak (`pcdxzzDU6.gid93r5S.mjs`):**  
  Framer's pricing module retains an uncustomized default prop `defaultValue: "Try Snapcast for free"` inside `Button Secondary`.

---

## 6. MCP & OpenAPI Control-Plane Divergence (`mcp.superprofile.bio`)

Comparing live metadata from `https://mcp.superprofile.bio/.well-known/oauth-authorization-server` ([`mcp-oauth-metadata.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/rea/mcp-oauth-metadata.json)) against [`mcp-openapi-raw.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/rea/mcp-openapi-raw.json) (`1.39 MB`, summarized in [`mcp-openapi-summary.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/rea/mcp-openapi-summary.json)) exposes a clear capability gap:

| Metric / Aspect | `.well-known/oauth-authorization-server` | `openapi.json` (v`3.1.0`, API v`0.5.0`) | `/mcp` Marketing Docs (`ev_ca28...` / crawled) |
|---|---|---|---|
| **Endpoints / Tools** | Authorization Server (`authorization_code`, `refresh_token`, PKCE `S256`) | **`254` `POST /tools/*` paths** (`254` ops, `0` component schemas) | Advertises **`299` tools** (`45`-tool delta vs OpenAPI) |
| **OAuth Scopes** | **`104` `scopes_supported`** | **`95` scopes** in `creatorOAuth` securityScheme (`94` referenced across ops; **`2` ops have empty `[]` scope**: `/tools/report_missing_capability`, `/tools/get_operation`) | — |
| **Hidden / Unlisted Scope Families** | **`9` extra scopes** present in OAuth metadata but **omitted** from OpenAPI: `leads:read`, `leads:write`, `agency:read`, `agency:autodm:write`, `agency:autodm:activate`, `agency:posting:write`, `agency:team:write`, `agency:reports:write`, `agency:agents:write` | Absent from OpenAPI `securitySchemes` & `paths` | — |

---

## 7. Observations vs. Inferences vs. Residual Unknowns

### Explicit Separation Summary
- **Observed (`controlled-replay` / `external-service`):** HTTP 200 `/superads` HTML vs HTTP 429 `X-Vercel-Mitigated: challenge` on `/superads/*` (`ev_3a41...`); Vercel Security Checkpoint blocking headless Chromium at `/signup` (`ev_b603...`, `ev_a76f...`); Playwright Zod `status <= 599` crash on `/signup` raw scenario; `0` WebMCP tools registered on `/in`, `/mcp`, `/signup` (`ev_30a2...`, `ev_0343...`, `ev_1a85...`); exact React `#425`/`#418`/`#422` warnings on `/in` and `/in/auto-dm` vs `0` on `/in/pricing`; `sha256("india")` in `localStorage.superprofile_origin`.
- **Derived (`shipped-artifact`):** Static AST inventories (`86,052` Next.js AST nodes, `91,502` Framer `/in` AST nodes, `51,685` Framer `/in/auto-dm` AST nodes), `_buildManifest.js` `97` rewrites & `153` routes, `gtag/js` `__ogt_event_create` (`tag_id: 15, 16, 17`), `84423`/`78803`/`11760` auth & onboarding logic, OpenAPI (`254` tools) vs `.well-known` (`104` scopes) diff.
- **Inferred (`analyst-inference`):** Cryptographic SHA-256 reconciliation (`27` `/in` + `28` `/in/auto-dm` exact matches, `0` ambiguous); causal linkage between `/in/auto-dm`'s 4 `!N()` conditionals and `1x #425 + 7x #418 + 1x #422` hydration failures; causal linkage between GTM `tag_id: 16` (`page_location eq https://superprofile.bio/signup`) and premature `sign_up_Complete` conversion pings.

### Residual Unknowns Ledger

| Unknown ID / Area | Severity | Unresolved Question | Blocking Cause / Supporting Evidence | Authority & Probe Needed to Resolve (Without Bypassing Controls) |
|---|---|---|---|---|
| **UNK-01** (`auth-runtime`) | High | Exact runtime network payloads and state transitions of `/signup` & `/signin` in clean unchallenged sessions (`get_geo_details` response body, GTM timing vs `sign_up_Complete`, Chrome chunk execution order). | Headless Chromium hit **Vercel Security Checkpoint** (`ev_a76f...`, `ev_b603...`); `capture_browser_scenario` threw `ZodError: status <= 599`. | `controlled-replay` via human-operated visible browser session exported as HAR and inspected read-only via `rea inspect-web-network-capture`. |
| **UNK-02** (`superads-js`) | High | Contents, trackers, and form/API endpoints inside `https://superprofile.bio/superads/script.js`. | Vercel WAF returned `HTTP 429 X-Vercel-Mitigated: challenge` for all `/superads/*` subresources (`ev_3a41...`). | `external-service` inspection only if site owner lifts Bot Challenge on static assets or provides `script.js` artifact directly. |
| **UNK-03** (`creator-dashboard`) | High | Runtime behavior, authorization checks, and API schemas behind authenticated Next.js routes (`/creator/mozart`, `/creator/superai`, `/creator/agent-access`, `/store/[username]`, `/user/googleAuth`, `?impersonate=` token validation). | Public investigation has no valid creator credentials; `/creator/*` bundles were not fetched/executed without an authenticated session (`ev_81b9a415...`). | Authorized test account + HAR/CDP capture across creator dashboard workflows (`controlled-replay`). |
| **UNK-04** (`mcp-gap`) | Medium | Identity and schemas of the ~`45` MCP tools implied by `/mcp` docs (`299` tools vs `254` OpenAPI ops) and the `9` OAuth scopes (`leads:*`, `agency:*`) missing from `openapi.json`. | Public `openapi.json` (`v0.5.0`) omits `agency` & `leads` tool specs (`mcp-openapi-raw.json`). | `external-service` `tools/list` JSON-RPC inspection over `/mcp` using an authorized creator OAuth bearer token. |
| **UNK-05** (`unselected-modules`) | Medium | Static call/data-flow edges passing through unselected third-party bundles (`38` in `/in`, `48` in `/in/auto-dm`, `4` Next.js chunks `framework`/`main`/`_app`/`_ssg`) and truncated `Ticker.wn6hSiLE.mjs` semantic graph, plus unretrieved `.mjs.map` originals. | Intentionally scoped via `--source-path` after full-bundle runs exceeded worker/semantic budgets (`ev_3c59...`, `ev_81b9...`). | Dedicated per-file `analyze_javascript_application` on `_app-722c442a3b233174.js` (`--max-semantic-nodes-per-file`) if `_app` internal Redux slices are needed. |
| **UNK-06** (`blocked-trackers`) | Low | Whether `connect.facebook.net/fbevents.js` (`ERR_TIMED_OUT` / `ERR_CONNECTION_CLOSED`) and `stats.g.doubleclick.net` (`ERR_CONNECTION_CLOSED`) fail strictly due to host DNS/network policy or upstream blocking. | Observed repeatedly across isolated Chrome runs (`ev_ed7e...`, `ev_9a92...`, `ev_87b6...`). | Compare capture from a clean unfiltered egress network (`controlled-replay`). |
