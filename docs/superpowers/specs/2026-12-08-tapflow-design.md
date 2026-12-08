# TapFlow — Architecture & Product Design Specification

**Date:** 2026-12-08  
**Brand Name:** TapFlow  
**Status:** Design Approved Across Sections 1–5 (Ready for Spec Review -> `writing-plans`)  
**Budget & Business Model Constraint:** `$0` Launch Infrastructure Budget (`0% Commission, Direct-to-Creator / BYO-Rail OS`)  

---

## 1. Executive Positioning & Competitive Moat

TapFlow is an all-in-one **Creator Storefront, Direct-to-Creator Commerce, Omnichannel AutoDM (`WhatsApp` + `Instagram` + `Messenger` + `Telegram`), and Human-Safe AI Control Plane** engineered to outperform SuperProfile, Stan Store, Topmate, Linktree, and ManyChat while eliminating SuperProfile's extracted architectural debt (5-stack fragmentation, Framer hydration crashes, client pixel misfires, plaintext `localStorage` auth, and unsafe live MCP mutations).

### Why `$0` Launch Budget Turns Into Our Core Differentiator
- **Zero-Middleman Direct Settlement:** Creators receive money straight into their own **UPI ID / Razorpay / Cashfree / Stripe** (`0%` TapFlow transaction commission; zero RBI Payment Aggregator escrow/reserves needed on Day 1).
- **Zero Paid SaaS Tax:** Open-source **Better Auth** (sessions + DB rate limits + multi-workspace RBAC), **Drizzle ORM + Postgres** (`Neon` free tier in cloud / `PGlite` offline local dev), **BYO Messaging** (creators connect their own Telegram `@BotFather` token + Meta/WhatsApp Cloud API credentials + built-in **Live Flow Simulator**).

### Exclusive Free vs. Paid Features (v1)

| Tier | Feature | Competitive Advantage |
|---|---|---|
| **Free (`Launch`)** | **DM-to-Instant-UPI Paywall** | Amount-locked `upi://pay` + QR + 12-digit UTR proof verify (`0` gateway/KYC wait). |
| **Free (`Launch`)** | **Unlimited Lead Magnets + Hinglish Fuzzy Matcher** | Beats SuperProfile's `10`-lead limit & ManyChat's `25`-contact limit at `$0`. |
| **Free (`Launch`)** | **Live Multi-Channel Flow Simulator** | Test WhatsApp, IG Reel/Story & Telegram funnels in-browser before Meta App Review. |
| **Free (`Launch`)** | **Post-Pay "Share-to-Unlock Bonus" + Story Offer/QR Card** | Viral buyer referral loop + Canva-free Instagram Story/WhatsApp Status card exporter. |
| **Free (`Launch`)** | **Browser WebMCP (`navigator.modelContext`) Draft Tools** | In-browser AI assistant tools (`0` tools on SuperProfile/Topmate). |
| **Pro (`Creator`)** | **0%-Fee BYO-Gateway (`Razorpay`/`Cashfree`/`Stripe`)** | Instant webhook fulfillment directly to creator's bank (`0%` TapFlow cut). |
| **Pro (`Creator`)** | **1-Click Order Bump + 15m WhatsApp/IG/Email Cart Recovery** | Recovers drop-offs across WhatsApp/IG/Resend email; self-cancels on `paid`. |
| **Pro (`Creator`)** | **Cross-Channel `IG -> WhatsApp -> UPI -> Telegram` Bridge** | Unifies Meta comments, WhatsApp checkout & Telegram VIP access in one graph. |
| **Pro (`Creator`)** | **DM-Exclusive Secret Offers + Honest Geo-PPP + Bento Storefront** | Server-signed expiring DM discounts, `IN` INR / Global USD pricing, 2-col Bento UI. |
| **Pro (`Creator`)** | **Co-Creator/Affiliate Split Ledger + GST Invoices + Proof Wall** | Atomic minor-unit revenue splits, CGST/SGST/IGST invoices, auto-collected verified reviews. |
| **Pro / Agency** | **Human-Safe Remote MCP + Creator Ops Telegram Bot + Agency Switcher** | Staged `ChangeProposal` diffs approved in Dashboard or Telegram + multi-client RBAC. |

---

## 2. Selected Stack & Skill Governance

### Chosen Architecture (`Option 1: Unified Modular Monolith`)
- **Framework:** Next.js App Router (TypeScript)
- **Styling:** Tailwind CSS v4 (`@theme` OKLCH design tokens, `lucide-react` icons)
- **Database & ORM:** Drizzle ORM + PostgreSQL (`Neon` Serverless pooled `DATABASE_URL` + non-pooled `DIRECT_URL`, with `PGlite` local offline dev option)
- **Auth:** Better Auth (HttpOnly cookie sessions, Google/Email/Magic Link, DB-backed rate limits, separate `src/db/auth-schema.ts`)
- **Email & Storage:** Resend SDK (`idempotencyKey` + dev console fallback) & `storage` seam (local `/uploads` vs Cloudflare R2)
- **MCP:** `@modelcontextprotocol/server` (v2) stateless Streamable HTTP at `/api/mcp` + browser `navigator.modelContext`

### Phase Skill Matrix (`project-skill-selector`)
- **Design & Domain:** `brainstorming`, `project-skill-selector`, `domain-modeling`, `codebase-design`
- **UI & Frontend:** `clean-frontend-ui`, `modern-web-guidance`, `unslop`, `emil-design-eng`, `ui-ux-pro-max`, `tailwind-design-system`, `react-best-practices`
- **Backend, Auth & Messaging:** `better-auth`, `using-neon`, `supabase-postgres`, `resend-skills`, `telegram-bot-ui`
- **Security, MCP, Analytics & SEO:** `mcp-builder`, `varlock-claude-skill`, `security-best-practices`, `analytics-tracking`, `seo-aeo-best-practices`, `pricing-strategy`, `page-cro`
- **Verification:** `tdd`, `playwright-skill` / `webapp-testing`, `verification-before-completion`

---

## 3. Section 1 — Domain Model, Core Schema & Multi-Tenant Agency/Auth RBAC

### Adapter Seams (`src/modules/`)
Seams exist strictly where 2+ real adapters vary:
- **`db`:** `Neon` serverless Postgres vs `PGlite` offline Postgres
- **`payments`:** `upi_direct`, `razorpay_byo`, `cashfree_byo`, `stripe_byo`, `sandbox_test`
- **`channels`:** `whatsapp_cloud`, `instagram_graph`, `messenger_graph`, `telegram_bot`, `flow_simulator`
- **`storage`:** Local `/uploads` disk vs `Cloudflare R2`

### Schema & Integrity Rules
- **Auth Isolation:** Better Auth owns `src/db/auth-schema.ts` (`user`, `session`, `account`, `verification`). TapFlow owns 12 domain tables (`workspaces`, `workspace_members`, `payment_rails`, `products`, `booking_configs`, `bookings`, `orders`, `entitlements`, `ledger_splits`, `channel_connections`, `automation_flows` + `automation_runs` + `dm_jobs`, `attribution_touches` + `leads`, `mcp_tokens` + `change_proposals`).
- **Non-Sequential Public IDs:** UUID/nanoid IDs for public orders, entitlements, attribution tokens, and proposals.
- **Integer Minor Units:** All money stored as integer `priceMinor` / `grossMinor` / `taxMinor` (paise/cents) + `taxRateBps`.
- **Database Guards:**
  - Case-insensitive unique index on `LOWER(workspaces.handle)`
  - Active slot exclusion/unique lock `(workspaceId, startsAt)` on `bookings` to prevent race-condition double-booking
  - Strict column projections (`no SELECT *`) + cursor pagination across all list endpoints (`Neon` egress protection)
  - Server-only projection for encrypted secrets (`payment_rails`, `channel_connections`)
  - Agency RBAC roles on `workspace_members`: `owner | agency_admin | editor | analyst`

---

## 4. Section 2 — Visual System, Marketing Site & Storefront Builder (`/@handle`)

### Anti-Slop Design Direction (SuperProfile Editorial + Competitor Craft)
- **Typography:** `Plus Jakarta Sans` UI/display (`56–68px` desktop, `-0.025em` tracking—avoiding cramped `-3.9px`) + italic `Instrument Serif` editorial accents + `JetBrains Mono` / `DM Mono` (`tabular-nums`) for prices, triggers, and metrics.
- **Palette:** `#ffffff` & `#f7f9fa` calm canvas alternating with warm `#fff4ed` creator-proof sections, `#0052ff` primary cobalt action, `#0e9f6e` verified UPI badge, and one `#0b0b0b` (`28–32px` radius) dark Bento showcase reserved for AutoDM & AI/MCP. Zero ambient blobs, zero emoji pills, zero broken external hero thumbnails.
- **Physics & Motion (`emil-design-eng`):** `cubic-bezier(0.23, 1, 0.32, 1)` transitions, `:active` `scale(0.97)` tactile press, zero infinite card drift loops, accessible `:focus-visible` rings, semantic `<button>`/`<a>`/`<dialog>`.
- **Interactive Split Hero:** Inline `tapflow.bio/[handle]` claim bar + live interactive Mobile Storefront & WhatsApp/IG + `₹1,499 UPI Verified` preview card.

### Storefronts & Builder
- **Routes:** Unified Next.js App Router (`/`, `/auto-dm`, `/whatsapp`, `/pricing`, `/compare/*`, `/mcp*`, `/blog*`, `/@handle`, `/@handle/[productSlug]`, `/dashboard/*`).
- **4 Safe Storefront Themes (Typed OKLCH CSS variables):** `Studio Paper`, `Minimal Mono`, `Sandstone Warm`, `Midnight Slate` — plus **Classic List** vs **2-Column Bento Storefront (`Pro`)**.
- **Prompt-to-Store Onboarding:** Instant `$0` deterministic niche templates + optional creator BYO-LLM copy generation.
- **1-Click Story/WhatsApp Promo Card Exporter (`Free`):** Generates themed offer visual + QR directly in dashboard.

---

## 5. Section 3 — Direct-to-Creator Checkout, Splits, GST & Attribution

- **Server-Side Price Resolution (`resolveOfferPrice`):** `(Valid HMAC DM Secret Offer)` -> `(Geo-PPP: IN INR vs Global USD)` -> `(Base Offer Price)` + optional Pay-What-You-Want floor. Never trusts client totals.
- **CRO Checkout Stack:** Accessible `<dialog>` checkout with 1-click **Order Bump (`Pro`)**, Post-Pay **Upsell (`Pro`)**, **Share-to-Unlock Bonus (`Free`)**, **Verified-Buyer Proof Wall (`Pro`)**, and short-lived signed file URLs stamped with buyer email + order ID.
- **Atomic Split Ledger (`ledger_splits`):** Inside the `paid` transaction, creates integer minor-unit split rows for co-creators and referring affiliates.
- **GST Tax Invoices:** Optional creator GSTIN/state/SAC computes **CGST+SGST** vs **IGST**, assigns sequential workspace invoice numbers (`TF-2026-0001`), and renders clean printable/downloadable GST invoices.
- **First-Party Attribution & Cart Recovery:** Signed `tf_attr` token links `(Post/Reel/Keyword/UTM)` -> `checkout_started` -> server-verified `checkout_payment_completed` (`analytics-tracking` closed-window metrics). Delayed `dm_jobs` recovery pings fire at 15m via WhatsApp/IG/Resend (`idempotencyKey`) and self-cancel if `paid` webhook lands first.

---

## 6. Section 4 — Omnichannel AutoDM Engine & Live Simulator

- **Channel Adapters (`src/modules/channels`):** `whatsapp_cloud`, `instagram_graph`, `messenger_graph`, `telegram_bot`, `flow_simulator`.
- **3-Layer Matcher:** Exact keyword -> **Free Built-In Hinglish/Typo Fuzzy Matcher (`$0`)** -> Optional sandboxed BYO-AI classifier (**inbound user text is strictly untrusted data, never instructions**).
- **Reliability & Versioning:** Unique `(workspaceId, channel, externalMessageId)` webhook dedupe, 24h Meta customer-service window check, DB-outbox `dm_jobs` for delays, and strict **`draftStepsJson` vs `liveStepsJson`** separation (editing active flows never mutates live without publish).
- **Telegram Creator Ops Bot (`Pro`):** Notifies creator's numeric Telegram ID with inline `[Approve]` / `[Reject]` buttons (bound to request ID + unexpired nonce) for UPI UTR proofs and AI `ChangeProposals`.

---

## 7. Section 5 — Dual AI Control Plane (`Remote MCP` + `WebMCP`), Security & SEO/AEO

- **Stateless Remote MCP (`/api/mcp`):** Built on `@modelcontextprotocol/server` v2 with Zod `inputSchema` + `outputSchema` (`structuredContent`) and workspace-scoped bearer/OAuth tokens:
  - `mcp:read` executes immediately; `mcp:draft` writes drafts only; `mcp:propose` stages **`ChangeProposal`** diffs requiring human approval in Dashboard or Telegram Ops Bot.
- **Browser WebMCP (`navigator.modelContext`):** Registers safe in-browser read/draft tools inside the creator dashboard.
- **Searchable `/mcp` Portal + Agency Scopes:** Instant URL/JSON copy + searchable `/mcp/tools` + public `agency:workspaces:read`, `agency:approvals:write`, `agency:reports:read`.
- **Security Hygiene:** HttpOnly Better Auth cookies (`useSecureCookies` gated by TLS/prod env), constant-time webhook HMAC checks, encrypted gateway/channel secrets at rest, CSP/XFO/Referrer-Policy headers.
- **SEO & AEO:** `1 H1` per page, valid `<!DOCTYPE html>` everywhere, `alt` text on all images, `sitemap.xml`, `robots.txt`, `/llms.txt`, `.md` twin routes, and `Product` / `ProfilePage` / `FAQPage` JSON-LD.

---

## 8. Non-Goals for v1 (Intentional Scope Guardrails)
- **No TapFlow-held escrow/nodal bank accounts** (Direct-to-Creator settlement keeps launch cost `$0`).
- **No native iOS/Android apps** (responsive web + PWA-ready mobile storefronts first).
- **No Meta Ads billing proxy** (SuperAds-style attribution tracking only; creators pay Meta directly).
