# Blueprint 06: Application Architecture, Routing, Redux Store & State Machines

**Scope:** Master Next.js Edge Router (`153` `sortedPages`, `97` `afterFiles` rewrites), Auth/Onboarding FSM (`84423`, `11760`, `pages/signup`, `pages/signin`), `14` Redux Store Slices, and Creator Workspace (`mozart`, `auto-dm`, `super-ads`, `agent-access`, `store/[username]`, `bookings/[username]`).  
**Companion Data:** [`data/routes-manifest.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/routes-manifest.json), [`data/api-endpoints.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/api-endpoints.json)

---

## 1. Master Edge Routing & Domain Topology

Next.js `_buildManifest.js` serves as the unified ingress router for `superprofile.bio` and legacy `cosmofeed.com`:
- **Static Rewrite Pages (`destination: /.../index.html`):** `/superads`, `/in/superads`, `/about`, `/auto-dm`, `/auto-dm/use-cases/*`, `/products/*`, `/mcp/*`, `/instagram-dm-automation`, `/verified-meta-business-partner`, `/announcement/*`, `/guides/*`, `/compare/*`.
- **Edge-Proxied Origins (`afterFiles` host rewrites):** Framer (`/`, `/in`, `/pricing`, `/in/pricing`, `/in/auto-dm`, `/changelog/*`, `/partner-program*`) & Webflow (`/blog`, `/blog/:match*`, `/blog/sitemap.xml -> /api/sitemap`, `/sitemap.xml -> /sp-sitemap.xml`).
- **Creator Workspace Routes (`pages/creator/*`):**
  `/creator`, `/creator/auto-dm`, `/creator/mozart`, `/creator/mozart/onboarding`, `/creator/mozart/[tab]`, `/creator/superai`, `/creator/superai/connect`, `/creator/superai/connect-account`, `/creator/agent-access`, `/creator/agent-assets`, `/creator/analytics`, `/creator/audience`, `/creator/community`, `/creator/email-marketing`, `/creator/payments`, `/creator/settlement`, `/creator/super-ads`, `/creator/super-links`, `/creator/settings`, `/creator/whatsapp`.
- **Storefront Dual-Prefix Routes:** Both `/store/[username]/*` and `/site/[username]/*` mirror identical sub-views (`chats`, `courses/[id]`, `discover`, `more`, `purchases`, `settings`, `signin`, `transactions`), alongside `/bookings/[username]` and `/e/[...slug]`.

---

## 2. Authentication & Multi-Step Onboarding State Machine

Extracted from `84423.6ebe0b042619e713.js`, `61457` & `78803` (`pages/signup-40689d01a8dbe072.js`), `11760.4a123c6ce9a00de3.js`, and `85442-8096c5ebd8d24f46.js`:

```mermaid
stateDiagram-v2
  [*] --> GeoCheck: GET /site/get_geo_details
  GeoCheck --> PhoneOTP: countryIso == "IN" (default +91)
  GeoCheck --> EmailOTP: countryIso != "IN" (lazy chunk 11398)
  GeoCheck --> GoogleAuth: OAuth click (lazy chunk 11760 gapi.auth2)

  PhoneOTP --> PostAuthFetch: 6-digit OTP verified via /user/authenticate
  EmailOTP --> PostAuthFetch
  GoogleAuth --> PostAuthFetch: POST /user/googleAuth -> HTTP 200
  GoogleAuth --> SignupRedirect: Error == "sign-up-required"

  PostAuthFetch --> CreatorConfirm: needsCreatorConfirmation || (!isCreator && buyer)
  PostAuthFetch --> CategorySocial: nextStep == otp_verification/category_social
  CategorySocial --> CreatorGoals: nextStep == creator_goals
  CreatorGoals --> DomesticSaaS: saas_upgrade && needToPurchaseSaasForDomesticOnboardingCreator
  CreatorGoals --> GlobalSaaS: saas_upgrade (global; hides Skip if partnerReferral)
  DomesticSaaS --> InitialChecklist: POST /user/update_user_journey
  GlobalSaaS --> InitialChecklist
  InitialChecklist --> DestinationRedirect: signupState.isComplete

  DestinationRedirect --> LeadMagnetApp: query.source == "leadFormPage" && query.templateCode
  DestinationRedirect --> CustomRedirect: query.redirect && query.redirect != "back"
  DestinationRedirect --> CreatorDashboard: Default -> /creator
```

### TypeScript Application State Contracts

```ts
export type OnboardingStepId =
  | 'signup-screen'
  | 'creator-confirmation'
  | 'category-socialMedia'
  | 'primary-goal'
  | 'domestic-saas-subscription'
  | 'saas-subscription'
  | 'product-checklist';

export interface AuthSessionContract {
  // Observed shipped implementation stores tokens in localStorage (vulnerable to XSS).
  // Recommended architecture moves tokens to HttpOnly + Secure cookies.
  accessTokenStorage: 'localStorage:accessToken' | 'httpOnlyCookie';
  refreshTokenStorage: 'localStorage:refreshToken' | 'httpOnlyCookie';
  loginMode: 'phoneNumber' | 'emailId';
  impersonationQueryHook?: {
    impersonate: string; // Token override in ?impersonate=
    sessionId?: string;  // Stored as impersonation_sessionId
  };
}

export interface SignupStepResolutionInput {
  isComplete: boolean;
  needsCreatorConfirmation?: boolean;
  isCreator: boolean;
  buyer: boolean;
  isGlobalCreator: boolean;
  needToPurchaseSaasForDomesticOnboardingCreator?: boolean;
  referredBy?: { userId?: string };
  queryParams?: { referralType?: string; source?: string; templateCode?: string; redirect?: string };
  nextStep?: { id: 'otp_verification' | 'category_social' | 'creator_goals' | 'saas_upgrade' | 'initial_checklist' };
}
```

---

## 3. Redux Store Architecture (`14` Observed Slices)

Static mining across `cdn.cosmofeed.com/_next/static/chunks/` recovered **14 Redux Toolkit slices** (`name:"...",initialState`):

| Domain | Slices | Primary Responsibilities |
|---|---|---|
| **Core & Identity** | `app`, `user`, `countryState`, `customerSlice` | Auth tokens, geo/dial codes (`220` countries in `85442`), active creator context, buyer/customer views |
| **Storefront & Products** | `superProfile`, `events`, `sessionDashboard`, `saas` | Bio-storefront config, ticketing/webinars, 1:1 booking sessions, SaaS subscription tier/trial modals |
| **Audience CRM** | `audienceData`, `audienceFilters`, `audienceSelection`, `audienceUi` | Paginated contacts, filter state, bulk selection for `cargo-bulk-service` & `ping-bes-orchestration-service` |
| **Agent / Scripts / Handoffs** | `handoffs`, `scripts` | Agent consent handoffs (`/creator/agent-access`, `mozart`), embedded script/pixel state |

---

## 4. Creator Workspace & AI Subsystems (`auto-dm`, `mozart`, `agent-access`, `super-ads`)

1. **Auto-DM & Mozart (`pages/creator/auto-dm`, `pages/creator/mozart`, `90440`, `85268`):**
   - Tabs discovered via route literals: `?tab=automations`, `?tab=agents`, `?tab=mustHaves&leadQualifier=leads`.
   - Mozart organizes AI DM/assistant workflows into `/creator/mozart/onboarding`, `/creator/mozart/goals-knowledge`, `/creator/mozart/dashboard`, and `/mozart/oauth-callback`.
   - Note: `pages/creator/auto-dm-f29d34279fcb719f.js` contains a hardcoded UAT host reference (`https://shivam-uat.cosmofeed.com`).
2. **Agent Platform & Browser Consent (`pages/creator/agent-access`, `agent-assets`):**
   - Exposes `MCP connection URL` management, `agentAccessToggle`, `Agent access revoked.`, and Telegram bot/session onboarding (`agent-telegram-phone`, `agent-telegram-code`) backed by `/agent-platform/browser/*`.
3. **SuperAds & Shopify (`pages/creator/super-ads` — `1.83 MB` bundle):**
   - Combines Meta Ads Manager deep links (`business.facebook.com`, `adsmanager.facebook.com`), conversion pixel configuration, Razorpay/Stripe checkout, and Shopify catalog sync (`/integrations/shopify/*`).
