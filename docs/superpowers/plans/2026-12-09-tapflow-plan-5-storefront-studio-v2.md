# TapFlow Storefront Studio v2 — 4-Tab Beginner-First Studio Implementation Plan

> **For agentic workers:** Follow TDD discipline, keep all changes additive and strictly typed, preserve Milestone 1–4 compatibility selectors (`role="tabpanel"`, `Creator niche`, `Generate Starter Store`, `Bento Pro`, `Add Offer`, `Download Story Offer SVG`, `Export Workspace JSON`), and verify every public/storefront edit with zero hardcoded secrets or unsafe HTML/URLs.

**Goal:** Build a crisp, approachable **4-Tab Storefront Studio** (`Store` · `Appearance` · `Analytics` · `Settings`) designed simultaneously for:
1. **Beginner Creators:** Plain-English UI labels, guided 3-step launch checklist, instant starter presets, one-click offer cards, full offer editing, copy link & Story SVG export, progressive disclosure for Pro pricing/GST/splits/order bumps.
2. **Business / Conversion Optimization:** Real funnel & offer telemetry (`Store Visits -> Offer Clicks -> Checkouts -> Paid Orders`), Top Traffic Channels, live Google Search SEO Snippet customizer, social proof icon bar, Share/QR tools.
3. **Buyers / End-Users:** WCAG-AA contrast-safe theme pairings & subtle backgrounds/patterns, accessible font pairs (`Plus Jakarta Sans`, `Instrument Serif`, `JetBrains Mono`), responsive mobile/desktop previews with zero clipping, optional 18+ / Sensitive Content gate.
4. **Developers:** Backward-compatible Drizzle schema + `ADD COLUMN IF NOT EXISTS` migration in `src/db/index.ts`, strict Zod validation & URL/pixel sanitization, RBAC-gated server actions, zero raw CSS/HTML injection, clean sub-components (`<= 450` lines each), full unit/integration/E2E tests.

**Selected Skills (`/project-skill-selector`):**
- `clean-frontend-ui`: crisp visual hierarchy, semantic controls, zero AI slop gradients/confetti, `44px+` touch targets (`48px` on mobile coarse inputs).
- `modern-web-guidance` (`forms` + `validate-input-after-interaction`): `<fieldset>`/`<legend>`, labels & helper hints positioned above controls, deferred `aria-invalid` after interaction/submit, `aria-live="polite"`, `text-base sm:text-sm` to prevent iOS auto-zoom.
- `ui-ux-pro-max`: validated WCAG AA color contrast, progressive disclosure, SVG/Lucide iconography.
- `page-cro`: persistent top `Copy Link` + `Share / QR` + `View Live Storefront` CTA, outcome-focused copy, zero fake/placeholder analytics overlays.

---

### Task 1: Schema, Theme Tokens, Settings Validation, & Analytics Funnel Queries

**Files:**
- Modify: `src/db/schema.ts`
- Modify: `src/db/index.ts`
- Modify: `src/modules/storefront/themes.ts`
- Create: `src/modules/storefront/settings.ts` (strict Zod schemas & sanitizers for SEO, social links, footer position, sensitive warning, GA4 & Meta Pixel IDs, Story QR SVG generator)
- Modify: `src/modules/storefront/service.ts`
- Modify: `src/modules/storefront/queries.ts`
- Modify: `src/modules/storefront/actions.ts`
- Modify: `src/modules/mcp/proposals.ts` (preserve new optional `themeConfigJson` appearance properties in `applyStorefrontThemeProposal`)
- Create: `src/app/api/storefront/event/route.ts` (`POST` first-party lightweight telemetry beacon for `storefront_view` and `offer_click` into `analytics_events`)
- Create: `src/modules/storefront/studio-analytics.ts` (closed-window storefront visits, clicks, CTR, top offers, channel breakdown + plain-English insights, strictly gated by `requireWorkspaceRole(..., "analyst")`)

**Key Data Contracts:**
1. **`workspaces.themeConfigJson` (extended cleanly with optional fields):**
   - Existing required keys: `preset`, `layout`, `hideBrandBadge?`
   - Optional v2 keys:
     - `bgMode?: "solid" | "gradient" | "pattern"`
     - `patternId?: "grid" | "dots" | "diagonal"`
     - `buttonShape?: "sharp" | "rounded" | "pill"`
     - `cardStyle?: "filled" | "outline" | "soft_shadow" | "hard_shadow"`
     - `fontPair?: "jakarta" | "serif" | "mono"`
2. **`workspaces.storeSettingsJson` (nullable JSONB column `store_settings_json` added via `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS`):**
   - `metaTitle?: string` (max 70 chars)
   - `metaDescription?: string` (max 160 chars)
   - `sensitiveWarning?: boolean` (default `false`)
   - `footerPosition?: "bottom" | "pinned"` (default `"bottom"`)
   - `gaMeasurementId?: string` (strict `/^G-[A-Z0-9]{6,20}$/`)
   - `metaPixelId?: string` (strict `/^\d{10,20}$/`)
   - `socialLinks?: { instagram?: string; youtube?: string; x?: string; linkedin?: string; whatsapp?: string; website?: string }` (validated strictly `https:` only — `@handle` shorthand normalized safely for Instagram/X!)
3. **RBAC & Security:**
   - All mutations (`updateStorefrontThemeAction`, `updateStorefrontSettingsAction`, `upsertProductAction`) enforce `editor`+ RBAC via `requireWorkspaceRole`.
   - `getStorefrontStudioAnalytics` / SSR load enforces `analyst`+ RBAC.
   - Zero secret leakage; `exportWorkspaceJson` exports strictly non-secret workspace metadata (safe `storeSettingsJson` without any credentials, `payment_rails` untouched).

---

### Task 2: Public Storefront Rendering (`StorefrontShell.tsx` + `/[handle]/page.tsx` + Telemetry + SEO + Sensitive Gate)

**Files:**
- Modify: `src/components/storefront/StorefrontShell.tsx`
- Create: `src/components/storefront/StorefrontTrackingPixels.tsx` (safe, non-automated client script injector for validated GA4 / Meta Pixel IDs; exposes non-executable `data-*` attributes + `window.dataLayer` without emitting offline/CI 404 console errors under `navigator.webdriver`)
- Modify: `src/app/[handle]/page.tsx`

**Key Requirements:**
1. **Dynamic SEO Metadata (`generateMetadata` in `/[handle]/page.tsx`):**
   - Use custom `storeSettingsJson.metaTitle` (fallback: `${displayName} (@${handle})`) and `storeSettingsJson.metaDescription` (fallback: bio / default copy) for `<title>`, OpenGraph, and Twitter cards.
2. **Appearance Rendering in `StorefrontShell.tsx`:**
   - Apply contrast-verified background surface (`solid`, subtle CSS `gradient`, or SVG-encoded CSS `pattern` with `opacity` keeping foreground contrast `>= 7:1`).
   - Apply `cardStyle` (`filled`, `outline`, `soft_shadow`, `hard_shadow`), `buttonShape` (`sharp` = `rounded-lg`, `rounded` = `rounded-2xl`, `pill` = `rounded-full`), `fontPair` (`--font-sans`, `serif` heading pairing, or `mono` typographic accents).
   - Render verified **Social Icon Links Row** cleanly below Creator Bio when configured (`noopener noreferrer`, strict `https://`).
   - Support **`footerPosition`** (`"bottom"` vs `"pinned"` safe bottom footer bar with extra `pb-24` padding so last offer card never clips!).
3. **Optional 18+ / Sensitive Content Gate:**
   - When `storeSettings.sensitiveWarning` is `true` and `!previewMode`, render an accessible overlay notice before showing offers (`"This storefront contains 18+ or sensitive content"` -> `"I understand, continue"` / `"Leave"`), while preview mode shows a subtle top notice chip so creators can still edit & preview cards uninterrupted!
4. **First-Party Storefront Telemetry:**
   - When `!previewMode`: send once-per-mount `POST /api/storefront/event` (`eventName: "storefront_view"`) using `keepalive: true` (best-effort, zero uncaught promise or console errors).
   - When opening an offer (`openCheckoutDialog`) and `!previewMode`: send `POST /api/storefront/event` (`eventName: "offer_click"`, `productId: product.id`).

---

### Task 3: Beginner-Friendly 4-Tab Studio UI (`Store` · `Appearance` · `Analytics` · `Settings`)

**Files:**
- Modify: `src/app/dashboard/storefront/page.tsx` (loads workspace, products, `hasPaymentRail` boolean, 30d storefront analytics summary via `Promise.all` cleanly, accepts optional `searchParams.tab`)
- Modify: `src/components/dashboard/StorefrontBuilder.tsx` (top header bar with `Copy Link`, `Share / QR`, `Export Workspace JSON`, `View Live Storefront`; `<nav aria-label="Storefront studio sections">` with `Store`, `Appearance`, `Analytics`, `Settings`; mobile 2-tab toggle preserved strictly for `< 768px` regression compatibility; sticky unclipped desktop preview on `Store` & `Appearance`)
- Create: `src/components/dashboard/storefront/StoreLaunchChecklist.tsx`
- Create: `src/components/dashboard/storefront/StoreOffersPanel.tsx` (Prompt-to-Store Starter + Beginner Quick-Pick Offer Type Cards + Clean Offer Create/Edit Form with progressive disclosure + Offer List with Edit / Publish / Reorder / Copy Offer Link / Story SVG Export + Quick Layout selector `"Classic List"` / `"Bento Pro"`)
- Create: `src/components/dashboard/storefront/StoreAppearanceTab.tsx` (Theme Presets, Background Style `Solid/Gradient/Pattern`, Card Style `Filled/Outline/Soft/Hard Shadow`, Button Radius `Sharp/Rounded/Pill`, Font Pair `Modern/Editorial/Tech`, Layout sync on Appearance)
- Create: `src/components/dashboard/storefront/StoreAnalyticsTab.tsx` (30d/7d storefront funnel metrics, Top Offers table/list, Top Traffic Sources, zero fake placeholder data, beginner actionable growth tips)
- Create: `src/components/dashboard/storefront/StoreSettingsTab.tsx` (Profile Identity & Bio, Social Links with post-interaction validation, Live Google SEO Preview + Meta Title/Description counters, Experience toggles: White-label badge, Footer Position, Sensitive Warning, Optional GA4 / Meta Pixel IDs)

**CRITICAL Selector Compatibility Guardrails (Milestone 1–4 E2E):**
- Desktop (`1440×900`): `page.locator('[role="tabpanel"]')` MUST have count **`0`** (achieved by using semantic `<nav aria-label="Storefront studio sections">` + `<section>` rather than ARIA `tab`/`tabpanel` on desktop!).
- Mobile (`390×844`): Preserve exact `role="tablist"` (`"Builder Controls"` & `"Live Preview"`) and 2 `role="tabpanel"` nodes with `ArrowRight` / `ArrowLeft` keyboard switching!
- Exact existing labels on default `Store` tab:
  - `Creator niche` (`#niche-select`) & `Generate Starter Store` button
  - `Add Offer` button & `Checkout Options (GST, Order Bump & Co-Creator Split)` `<details>` `<summary>`
  - `Offer title`, `Offer type`, `Price (INR)` / `Price (USD)`, `Visibility`, `Short description`, `GST rate`, `Order bump offer`, `Bump discount (%)`, `Co-creator / affiliate name`, `Split role`, `Split share (%)`, `Share-to-unlock bonus title`, `Bonus / access URL`, `Share unlock visits`, `Save Offer`
  - `Classic List` & `Bento Pro` (`aria-pressed`) — strictly 1 instance of each visible button in DOM at a time (`Store` tab renders them inline when `studioTab === "store"`, `Appearance` tab renders them inside its Layout card when `studioTab === "appearance"`!)
  - `Download Story Offer SVG`, `Export Workspace JSON`, `View Live Storefront`
  - Offer heading `<h3>` on cards & `<h2>` inside `<aside aria-label="Live storefront mobile preview">`.

---

### Task 4: Comprehensive Tests & Full Verification

**Files:**
- Create: `tests/unit/storefront-studio-v2.test.ts` (themes/appearance normalization, social URL & `javascript:` XSS rejection, GA4/Meta Pixel ID strict validation, Story QR SVG generation, SEO fallback helpers, `updateStorefrontSettings` RBAC/validation, `recordStorefrontEvent` + `getStorefrontStudioAnalytics` closed-window CTR computation)
- Create: `tests/e2e/storefront-studio-v2.spec.ts` (Full end-to-end Playwright flow on desktop `1440×900` & mobile `390×844`: signup -> guided checklist -> Quick Offer create & Edit existing offer -> switch to `Appearance` tab (`Soft Gradient`, `Pill` buttons, `Hard Shadow` cards, `Editorial Serif` font) -> switch to `Settings` tab (Social links validation, Custom Google Meta Title/Description + preview, Sensitive Warning toggle) -> live `/@handle` verifies meta `<title>`, `<meta name="description">`, social icons, sensitive gate accept -> real `storefront_view` & `offer_click` telemetry appears inside `Analytics` tab -> mobile responsive check with zero overflow & zero console errors!)
- Run & verify:
  - `pnpm typecheck`
  - `pnpm test`
  - `pnpm build`
  - `pnpm test:e2e` (all existing `milestone-1..4` specs + new `storefront-studio-v2.spec.ts`)
