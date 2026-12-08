# System Architecture Summary: SuperProfile (`superprofile.bio`)

## 1. Edge Routing & Frontend Stacks
Next.js (`pages/_buildManifest.js`, `97` `afterFiles` rewrites, `153` `sortedPages`) acts as the unified Vercel edge router across 5 frontend stacks:
1. **Framer:** `/`, `/in`, `/pricing`, `/in/pricing`, `/in/auto-dm`, `/partner-program*`, `/changelog*` (`27` routes in `script_main.Bjb12DqM.mjs`, incl. unlisted `/global-draft`, `/pricing-global-draft`, `/in/doctors`).
2. **Custom Static Feature HTML:** `/products/*`, `/mcp/*`, `/auto-dm/*`, `/compare/*`, `/guides/*`, `/about`, `/superads` (served via `afterFiles` rewrites to `/.../index.html`).
3. **Webflow:** `/blog`, `/blog/:match*` (`376` posts, `/blog/sitemap.xml -> /api/sitemap`).
4. **Next.js App (`cdn.cosmofeed.com/_next/static/`):** `/signup`, `/signin`, `/creator/*`, `/store/[username]/*`, `/site/[username]/*`, `/bookings/[username]`, `/app/*`, `/e/*`.
5. **Cloaked Static OG:** `/` with `User-Agent` matching `facebookexternalhit|meta-externalads|meta-externalagent` rewrites to `/og/home.html`.

## 2. Backend Hosts (`15`) & Client State (`14` Redux Slices)
- **Core APIs:** `prod.api.cosmofeed.com`, `prod-chat.api.cosmofeed.com`, `eventstream-gateway.cosmofeed.com`, `ping-bes-orchestration-service.cosmofeed.com`, `cargo-bulk-service.cosmofeed.com`, `picasso.cosmofeed.com`, `media-cdn.cosmofeed.com`, `admin.cosmofeed.com`, `www.spf.bio`.
- **Redux Slices:** `events`, `app`, `audienceData`, `audienceFilters`, `audienceSelection`, `audienceUi`, `countryState`, `customerSlice`, `handoffs`, `saas`, `scripts`, `sessionDashboard`, `superProfile`, `user`.
- **Payment Rails (`6`):** Razorpay, Stripe, Cashfree, PayU, PhonePe, PayPal (`/wallet/*`, `/user/*_payment_*`, `/user/update_active_gateway`).

## 3. Auth & Onboarding FSM
1. `GET /site/get_geo_details` checks `"IN"` vs global (`220` country formats in `85442`).
2. Auth via `/user/authenticate` (Phone/Email OTP) or `/user/googleAuth` (`gapi.auth2`).
3. `signupState.nextStep.id` drives `signup-screen` -> `creator-confirmation` -> `category-socialMedia` -> `primary-goal` -> `domestic-saas-subscription` / `saas-subscription` -> `product-checklist` -> `/creator` (or `/app/lead_magnet` / `query.redirect`).

## 4. MCP Control Plane (`mcp.superprofile.bio`)
- OAuth 2.0 (`authorization_code`, `refresh_token`, PKCE `S256`) at `/authorize`, `/token`, `/register`, `/revoke` (`104` scopes).
- OpenAPI 3.1.0 (`v0.5.0`): `254` `POST /tools/*` endpoints across `95` scopes (`2` empty-scope ops: `report_missing_capability`, `get_operation`). Large media uploads use `prepare_asset_upload` presigned PUT outside MCP.
