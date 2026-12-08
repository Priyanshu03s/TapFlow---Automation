# Blueprint 07: Backend Services, REST APIs, Auth Security & Payment Rails

**Scope:** All `15` observed backend/CDN subdomains, `129` unique extracted REST endpoints, Auth/OTP/OAuth/Impersonation contracts, `6` Payment Gateways, Wallet/Settlement/KYC/Invoice endpoints, and External Integrations.  
**Companion Data:** [`data/api-endpoints.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/api-endpoints.json), [`data/pricing-and-geo-rules.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/pricing-and-geo-rules.json)

---

## 1. Backend Microservice Topology (`15` Observed Origins)

| Hostname | Role | Observed Provenance |
|---|---|---|
| `https://prod.api.cosmofeed.com` | Core REST API (`/api/*`: auth, geo, creator, products, wallet, integrations) | `84423.js`, `_app.js`, live `/signup` network |
| `https://prod-chat.api.cosmofeed.com` | Real-time creator/buyer chat & community messaging backend | `pages/_app-722c442a3b233174.js` |
| `https://eventstream-gateway.cosmofeed.com` | Product telemetry & conversion event ingestion | `scripts-nextjs-auth` |
| `https://ping-bes-orchestration-service.cosmofeed.com` | Email marketing & BES campaign orchestration | `pages/creator/email-marketing` |
| `https://cargo-bulk-service.cosmofeed.com` | Bulk audience import/export & batch messaging jobs | `pages/creator/audience` |
| `https://picasso.cosmofeed.com` & `https://media-cdn.cosmofeed.com` | Image/media transformation & asset CDN | `3432.js`, `bookings/[username]` |
| `https://cdn.cosmofeed.com` & `https://assets.cosmofeed.com` | Immutable Next.js JS/CSS chunks & static UI icons | Live `/signup` & `_app.js` |
| `https://admin.cosmofeed.com` | Internal staff portal (`/home/utility?tab=creatorInfo&creatorId=`) | `pages/_app-722c442a3b233174.js` |
| `https://www.spf.bio` | SuperLinks short-link & click-tracking domain | `pages/creator/audience` |
| `https://iris-widget.pages.dev` & `wa.aisensy.com` | Support chat widget (`/api/iris/identity?appId=`) & WhatsApp support | `pages/_app-722c442a3b233174.js` |
| `https://shivam-uat.cosmofeed.com` | Leaked developer UAT host in production bundle | `pages/creator/auto-dm` (defect) |

---

## 2. Extracted REST API Surface (`129` Endpoints)

### A. Geo, Auth, OTP, OAuth & Session Management
- `GET /site/get_geo_details` -> Returns visitor ISO country (`"IN"` branches to `+91` phone-first onboarding; non-`"IN"` loads email-first chunk `11398`).
- `POST /user/authenticate` -> Accepts `{ phoneNumber | emailId, countryCode: "+91", authScreen, otp?, referralCode?, referralType?, source?, creatorSelectedCountry?, queryParams? }`. Returns `{ accessToken, refreshToken, loginMode, userData, redirectToSignup? }`.
- `POST /user/googleAuth` -> Accepts `{ idToken, queryParams, referralCode, referralType, creatorSelectedCountry, profileObj, authScreen, countryCode }`. Uses legacy `gapi.auth2` Client ID `864831161474-15v8vej5uc9hjvl64huo3kcbmdnp4ajj.apps.googleusercontent.com`. Error code `"sign-up-required"` triggers `/signup` redirect preserving query params.
- `POST /user/generate_otp`, `/user/verify_otp`, `/user/verificationOTP`, `/user/verifyOTP`, `/user/rso`, `/user/update_user_journey`.
- Session Lifecycle: `GET /user/auth`, `GET /user/auth/devices`, `POST /user/auth/logout`, `POST /user/auth/logout-all`, `GET /user/getUserData`, `GET /user/getStartedTodos`.

### B. Creator Workspace, Profile, Leads & Agency Sharing
- Profile & Store: `GET /user/get_current_creator_info`, `/user/get_creator_details?creatorId=`, `/user/get_customer_creators`, `/user/Username`, `/user/cosmoSettings`, `/user/profile_c_settings`, `/user/interests`, `/user/has_setup_bookings`, `/user/get_latest_subscription`, `/user/billing_history`.
- Agency / Manager Collaboration: `/user/agency-sharing`, `/user/get_my_manager`, `/user/remove_my_manager`, `/managers/consent/[token]` (page route).
- Leads & Notifications: `GET/POST /leads`, `/leads/export`, `/user/get_leads_count`, `/user/fetch_user_notification_settings`, `/user/update_user_notification_settings`, `/user/give_marketing_consent`, `/user/withdraw_marketing_consent`, `/user/feedback`, `/user/update_support_contacts`, `/user/update_nudge_click`, `/user/get_active_review_step`, `/user/get_meta_data`.

### C. Payments, Wallet, Settlements, KYC & Multi-Gateway Routing (`6` Gateways)
Gateways detected in shipped bundles: **Razorpay**, **Stripe**, **Cashfree**, **PayU**, **PhonePe**, **PayPal**.
- **Gateway Orchestration (`/user/*`):** `/user/check_gateway_integration`, `/user/get_all_payment_integrations`, `/user/add_payment_integration`, `/user/delete_payment_integration`, `/user/update_active_gateway`, `/user/update_payment_options`, `/user/generate_paypal_authorisation_url`, `/user/save_paypal_authorisation_details`.
- **Wallet, Payouts, KYC & Tax Invoices (`/wallet/*` & `/site/*`):**
  - `/wallet/get_all_products_analytics_details`, `/wallet/Earnings/enterprise`
  - `/wallet/createPaymentDetails`, `/wallet/updatePaymentDetails`, `/wallet/payoutDetail`, `/wallet/payouts`, `/wallet/export_payouts`, `/wallet/withdrawals/overview`, `/wallet/get_settlement_details`, `/wallet/kyc_redo`
  - `/wallet/generateBillingInvoice`, `/site/send_invoice_by_orderId`, `/user/get_last_four_month_invoice`, `/user/get_platform_fee_invoice_for_month`

### D. Shopify, Social OAuth & Agent Platform Endpoints
- **Shopify (`/integrations/shopify/*`):** `/connect`, `/disconnect`, `/import`, `/oauth/install`, `/products`, `/status`, `/sync`, plus generic `/user/get_user_integrations`, `/user/disconnect_user_integration`.
- **Agent Browser Platform (`/agent-platform/browser/*`):** `/agent-platform/browser`, `/agency-activity`, `/assets`, `/product-assets`, `/telegram-connections`, `/complete-telegram-connection`, `/webinar-zoom-connections`.

---

## 3. Typed Auth & Payment Contract Spec (Recommended Clean-Room Model)

```ts
export type PaymentGatewayId = 'razorpay' | 'stripe' | 'cashfree' | 'payu' | 'phonepe' | 'paypal';

export interface GeoDetectionResponse {
  countryIso: string;       // e.g., "IN", "US"
  dialCode: string;         // e.g., "+91"
  isDomesticIndia: boolean; // Drives INR/Razorpay vs USD/Stripe & Phone vs Email auth
}

export interface AuthAuthenticateRequest {
  phoneNumber?: string;
  emailId?: string;
  countryCode: string;
  otp?: string;             // Present on verify step (6 digits)
  authScreen: 'signup-screen' | 'signin-screen' | string;
  referralCode?: string;
  referralType?: string;
  source?: string;
  queryParams?: Record<string, string>;
}

export interface PayoutAndSettlementContract {
  gateway: PaymentGatewayId;
  kycStatus: 'pending' | 'verified' | 'redo_required'; // Triggers /wallet/kyc_redo
  settlementSchedule: 'instant' | 't_plus_2' | 'custom';
  invoiceEndpoint: '/wallet/generateBillingInvoice' | '/site/send_invoice_by_orderId';
}
```

---

## 4. Security & Anti-Bot Architecture Notes (Observed)

1. **Vercel Edge Protections:** `/signup` and `/signin` enforce **Vercel Security Checkpoint** on headless browsers (`ev_a76f...`, `ev_b603...`), while `/superads/*` static assets enforce **`HTTP 429 X-Vercel-Mitigated: challenge`** (`ev_3a41...`). `3432.js` also integrates **Cloudflare Turnstile** (`challenges.cloudflare.com`).
2. **Client-Side Auth Security Debt (`84423.js`):**
   - Stores bearer `accessToken` and `refreshToken` in `localStorage` instead of `HttpOnly` cookies.
   - Exposes `?impersonate=<token>&sessionId=<id>` client-side token injection in production JS (`84423.js`).
   - Hardcodes staging host `https://shivam-uat.cosmofeed.com` in `pages/creator/auto-dm`.
