# TapFlow Milestone 3 (Omnichannel AutoDM Engine, Telegram Ops & Live Shadow Simulator) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build TapFlow's complete Omnichannel AutoDM & Channel Automation Engine on branch `feat/tapflow-m3`: encrypted multi-channel adapters (`whatsapp_cloud`, `instagram_graph`, `messenger_graph`, `telegram_bot`), Zero-Key Hinglish & phonetic fuzzy intent matcher with negative stop-word protection, automatic HMAC DM Secret Price + First-Party `tf_attr` link injection inside replies, strict `draftStepsJson` vs `liveStepsJson` separation, Side-by-Side **Shadow Dry-Run Flight Recorder**, `(workspaceId, channel, externalMessageId)` webhook deduplication, Meta 24h window guard, atomic `dm_jobs` delayed follow-up & cart-recovery processor, Telegram Creator Ops Bot (Bot API 10.5 HTML escaping + signed nonce `[Approve]`/`[Reject]` inline buttons for Direct UPI UTR approvals), `/dashboard/channels`, `/dashboard/automations`, and full Playwright E2E coverage.

**Architecture:** Reuses Milestone 1–2 schema tables (`channel_connections`, `automation_flows`, `automation_runs`, `dm_jobs`, `leads`, `orders`, `products`, `attribution_touches`), AES-256-GCM secrets vault (`src/lib/crypto.ts`), server DM Secret Pricing (`createSecretOfferToken`), First-Party Attribution (`recordAttributionTouch`), and atomic paid settlement (`settleOrderAsPaid`) with zero new schema tables required (or purely additive optional indexes if needed). Keeps local dev & CI 100% `$0`-budget with injectable/test sinks for outbound Meta/Telegram HTTP calls unless live channels are explicitly enabled.

**Tech Stack:** TypeScript, Next.js 15 App Router, Drizzle ORM (`PGlite` / `Neon HTTP`), `node:crypto` (`AES-256-GCM`, `HMAC-SHA256`), Better Auth (`disableCookieCache: true` + Workspace RBAC), Tailwind CSS v4, Vitest, Playwright.

**Spec:** [`docs/superpowers/specs/2026-12-08-tapflow-design.md`](../../specs/2026-12-08-tapflow-design.md) (Section 4)

## Selected Skills (`/project-skill-selector`)
- `writing-plans`, `brainstorming`, `tdd`, `verification-before-completion`, `clean-frontend-ui`, `varlock-claude-skill`, `telegram-bot-ui`

## Creative Free & Pro Differentiators (`/brainstorming`)
1. **Free (`$0` API Cost) — Zero-Key Hinglish Intent & Typo Engine + Negative Stop-Word Guard:** Normalizes creator commerce Hinglish (`"bhai link bhej do"`, `"price kitna h"`, `"guide dedu"`) plus Damerau-Levenshtein typo distance (`<= 2` edits) with stop-word suppression (`"stop"`, `"mat bhejo"`, `"refund"`, `"unsubscribe"`).
2. **Free/Pro — Interactive Shadow Dry-Run Simulator (`draftStepsJson` vs `liveStepsJson`):** Every incoming test phrase runs against BOTH Draft and Live versions side-by-side (`isSimulation: true`) so creators audit changes before publishing without touching active Reels/WhatsApp buyers.
3. **Free/Pro — Auto-Injected Signed DM Secret Offer + `tf_attr` Attribution:** DM steps optionally mint a time-limited HMAC `dm_secret` discount link (`createSecretOfferToken`) + signed `tf_attr` touch (`recordAttributionTouch`), seamlessly triggering Milestone 2 dynamic checkout pricing & channel ROAS tracking.
4. **Pro — Telegram Creator Ops Bot (`Bot API 10.5`):** Escaped HTML notifications to authorized numeric `operatorChatIds` with signed single-use `[Approve & Unlock]` / `[Reject]` inline buttons settling UPI UTR orders from Telegram in 1 tap.

## Pre-Agreed Seams Under Test (`tdd` Gate)
1. **Channel Vault & Webhook Security (`src/modules/channels/*`):** Meta `X-Hub-Signature-256` constant-time HMAC verification, `GET` verify-token handshake, Telegram `X-Telegram-Bot-Api-Secret-Token` validation, 24h window calculation, AES-256-GCM token isolation (`hasToken` only).
2. **Zero-Key Hinglish & Fuzzy Matcher (`src/modules/automations/matcher.ts`):** Stop-word guard, exact match priority, Hinglish normalization + edit-distance typo matching, lead email/phone extraction, untrusted inbound text boundaries.
3. **AutoDM Execution, Shadow Dry-Run & `dm_jobs` Runner (`src/modules/automations/engine.ts`, `telegram-ops.ts`):** Draft vs Live isolation, unique `(workspaceId, channel, externalMessageId)` dedupe, 24h Meta window enforcement, idempotent `dm_jobs` (`queued -> processing -> done/failed`), signed Bot API 10.5 callback verification (`<= 64`-byte `callback_data`, numeric `operatorChatIds` check, server-side `pending|awaiting_proof` state verification).
4. **Authenticated Channels/AutoDM Actions & Webhook Routes:** Better Auth `disableCookieCache: true` + `agency_admin` / `editor` / `analyst` RBAC, `/api/webhooks/channels/[channel]/[workspaceId]`, `/api/cron/dm-jobs`, zero plaintext channel secret leakage.
5. **End-to-End Creator Studio & Simulator (`Playwright`):** `/dashboard/channels` + `/dashboard/automations` Draft/Publish + Shadow Dry-Run Simulator + webhook/Telegram Ops integration (`1440×900` & `390×844` `0` overflow, `0` console errors).

## File Structure (Milestone 3)
- Create: `src/modules/channels/types.ts`, `src/modules/channels/vault.ts`, `src/modules/channels/adapters.ts`
- Create: `src/modules/automations/matcher.ts`, `src/modules/automations/engine.ts`, `src/modules/automations/telegram-ops.ts`, `src/modules/automations/actions.ts`, `src/modules/automations/dashboard-queries.ts`
- Create: `src/app/api/webhooks/channels/[channel]/[workspaceId]/route.ts`, `src/app/api/cron/dm-jobs/route.ts`
- Create: `src/app/dashboard/channels/page.tsx`, `src/components/dashboard/ChannelsSettingsForm.tsx`, `src/app/dashboard/automations/page.tsx`, `src/components/dashboard/AutomationsStudio.tsx`
- Modify: `src/components/dashboard/DashboardShellHeader.tsx`, `src/app/dashboard/page.tsx`
- Create: `tests/unit/channels-webhooks.test.ts`, `tests/unit/autodm-matcher.test.ts`, `tests/integration/autodm-engine.test.ts`, `tests/integration/channels-webhooks-routes.test.ts`, `tests/e2e/milestone-3.spec.ts`

---

### Task 1: Encrypted Channel Vault & Omnichannel Webhook/Outbound Adapters

**Files:**
- Test (write FIRST): `tests/unit/channels-webhooks.test.ts`
- Create: `src/modules/channels/types.ts`, `src/modules/channels/vault.ts`, `src/modules/channels/adapters.ts`

**Interfaces & Invariants:**
- Channels supported: `"whatsapp" | "instagram" | "messenger" | "telegram"`.
- `encryptChannelSecrets(secrets, key)` / `decryptChannelSecrets(cipher, key)` via `@/lib/crypto` (`AES-256-GCM`). Mask secrets strictly in dashboard DTOs (`{ id, channel, externalAccountId, status, hasAccessToken, hasWebhookSecret, operatorCount }`).
- `verifyMetaWebhookChallenge({ mode, verifyToken, challenge, expectedVerifyToken })`: constant-time comparison returning `{ ok, challenge }` (`403` otherwise).
- `verifyChannelWebhookSignature({ channel, rawBody, headers, secrets })`:
  - `whatsapp` / `instagram` / `messenger`: constant-time `verifyHmacToken` on `X-Hub-Signature-256` (`sha256=<hex>`) using `appSecret`.
  - `telegram`: constant-time comparison on `X-Telegram-Bot-Api-Secret-Token` using `botSecretToken`.
- `parseInboundChannelEvents({ channel, rawBody })`: extracts normalized events `{ externalMessageId, contactRef, text, triggerKind: "dm_message" | "comment_trigger" | "telegram_callback", timestampEpoch, callbackData?, telegramFromUserId?, telegramCallbackQueryId? }`.
- `isWithinMetaCustomerWindow(messageTimestampEpoch, nowEpoch)`: enforces strict `<= 86400`s window for direct DM follow-ups cleanly.
- Outbound message dispatcher supporting dry-run / injectable transport sink for zero-network offline & E2E verification (`sendChannelTextReply`, `sendTelegramOpsMessage`, `answerTelegramCallbackQuery`).

- [ ] **Step 1:** Write `tests/unit/channels-webhooks.test.ts` FIRST covering Meta challenge verification (`hub.mode=subscribe`), `X-Hub-Signature-256` pass/reject, Telegram `X-Telegram-Bot-Api-Secret-Token` pass/reject, WhatsApp/Instagram/Messenger/Telegram inbound payload normalization, 24h Meta window check (`86399s` pass vs `86401s` expired), and AES-256-GCM channel secret vault round-trip.
- [ ] **Step 2:** Run `pnpm exec vitest run tests/unit/channels-webhooks.test.ts` -> verify RED failure.
- [ ] **Step 3:** Implement `types.ts`, `vault.ts`, and `adapters.ts`.
- [ ] **Step 4:** Run `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm exec vitest run tests/unit/channels-webhooks.test.ts }` -> verify GREEN & commit cleanly on `feat/tapflow-m3`.

---

### Task 2: Zero-Key Hinglish Fuzzy Intent Matcher, Lead Extractor & Dynamic Secret Offer Linker

**Files:**
- Test (write FIRST): `tests/unit/autodm-matcher.test.ts`
- Create: `src/modules/automations/matcher.ts`

**Interfaces & Invariants:**
- `matchFlowKeywords(input: { text: string; keywords: string[]; fuzzyHinglish: boolean; excludeKeywords?: string[] }): MatchResult`
  - Strict order: Negative Stop-Words / `excludeKeywords` suppress immediately (`matched: false, reason: "stop_word"`) -> Exact token/phrase match (`matchType: "exact"`) -> Hinglish canonicalizer + Damerau-Levenshtein typo tolerance (`fuzzyHinglish === true`, `matchType: "hinglish_fuzzy"`).
  - Hinglish normalizer handles commerce phrases (`"bhej do" | "bhejo" | "dedo" | "chahiye" | "link" | "guide" | "kitna" | "kya rate"`, etc.) cleanly without any external API call.
  - Treats all inbound text strictly as data (strip control chars, reject/escape prompt-injection patterns before optional BYO AI classifier hook).
- `extractContactLead(text: string): { email?: string; phone?: string }`: cleanly extracts valid email / Indian+E.164 phone from conversational replies for `leads` capture.
- `buildAutoDmReplyText(input: { template: string; contactRef: string; productLink?: string; secretOfferUrl?: string })`: clean placeholder interpolation (`{{product_link}}`, `{{secret_link}}`) with URL scheme guard (`http://`, `https://`, `/`).

- [ ] **Step 1:** Write `tests/unit/autodm-matcher.test.ts` covering stop-word suppression (`"bhai mat bhejo"`), exact match, Hinglish & typo matching (`"plzz macro guid bhej do"` matching `["macro", "guide"]`), `fuzzyHinglish: false` strict mode, email/phone lead extraction, and safe optional BYO AI hook isolation.
- [ ] **Step 2:** Run `pnpm exec vitest run tests/unit/autodm-matcher.test.ts` -> verify RED failure.
- [ ] **Step 3:** Implement `src/modules/automations/matcher.ts`.
- [ ] **Step 4:** Run `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm exec vitest run tests/unit/autodm-matcher.test.ts }` -> verify GREEN & commit.

---

### Task 3: AutoDM Engine (`Draft` vs `Live`), Shadow Simulator, `dm_jobs` Runner & Telegram Ops Bot

**Files:**
- Test (write FIRST): `tests/integration/autodm-engine.test.ts`
- Create: `src/modules/automations/engine.ts`, `src/modules/automations/telegram-ops.ts`

**Interfaces & Invariants:**
- `executeInboundAutomation(db, input)`:
  - Evaluates ONLY `liveStepsJson` when `mode === "live"`, and evaluates BOTH `draftStepsJson` and `liveStepsJson` side-by-side when `mode === "dry_run_shadow"` (`isSimulation: true`, never mutating live `leads`/`dm_jobs` or calling live Meta/Telegram endpoints).
  - Live webhook execution inserts into `automationRuns` with unique `(workspaceId, channel, externalMessageId)`: duplicate webhook replay returns `{ deduplicated: true }` cleanly without sending a second reply (`23505` guard!).
  - Enforces 24h Meta customer-service window on non-comment DM follow-ups cleanly (`skipped_24h_window`).
  - Step runner supports `send_reply`, `attach_product_offer` (with optional HMAC `createSecretOfferToken` DM price + `recordAttributionTouch` attribution link!), `capture_lead` -> `leads` insert, and `delay_followup` -> queued `dm_jobs` (`idempotencyKey`).
- `processDueDmJobs(db, { now?, workspaceId?, limit?, emailSender?, channelDispatcher? })`:
  - Claims due rows atomically (`UPDATE dm_jobs SET status = 'processing' WHERE id IN (...) AND status = 'queued' AND run_at <= now RETURNING *`), skips/never touches `cancelled` Milestone 2 abandoned-cart rows, executes `abandoned_cart` / `delayed_dm`, updates `done` or `failed`.
- `telegram-ops.ts` (`Bot API 10.5`):
  - `buildTelegramCallbackData({ action, targetId, nonce })` (`<= 64` UTF-8 bytes) + HMAC-signed nonce table/verification (`verifyTelegramOpsAction`).
  - `dispatchTelegramUpiAlert(db, { orderId })`: escapes buyer/offer fields via `escapeTelegramHtml`, builds Bot API 10.5 inline keyboard `[Approve & Unlock]` (`style: "success"`) & `[Reject]` (`style: "danger"`), sends to workspace `operatorChatIds` cleanly via `adapters.ts`.
  - `handleTelegramOpsCallback(db, { workspaceId, fromUserId, callbackData, callbackQueryId })`: answers callback query first (`answerTelegramCallbackQuery`), checks numeric `fromUserId` against workspace `operatorChatIds` (`Forbidden` otherwise), checks server order state is `pending | awaiting_proof` ("disabled is not authorized"), settles via `settleOrderAsPaid` cleanly (`approve`) or marks rejected/flagged cleanly (`reject`).

- [ ] **Step 1:** Write `tests/integration/autodm-engine.test.ts` verifying draft vs live isolation, Shadow Dry-Run side-by-side diff output, duplicate webhook dedupe (`automation_runs`), 24h Meta window skip, DM Secret Offer + `tf_attr` injection inside reply, `processDueDmJobs` skipping cancelled abandoned-cart orders, and Telegram Ops inline `[Approve & Unlock]` settling a `upi_direct` order end-to-end while rejecting unauthorized non-operator `fromUserId` & expired callbacks.
- [ ] **Step 2:** Run `pnpm exec vitest run tests/integration/autodm-engine.test.ts` -> verify RED failure.
- [ ] **Step 3:** Implement `src/modules/automations/engine.ts` and `src/modules/automations/telegram-ops.ts`.
- [ ] **Step 4:** Run `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm exec vitest run tests/integration/autodm-engine.test.ts }` -> verify GREEN & commit.

---

### Task 4: Webhook Route Handlers, Cron Runner & Authenticated AutoDM Server Actions

**Files:**
- Test (write FIRST): `tests/integration/channels-webhooks-routes.test.ts`
- Create:
  - `src/app/api/webhooks/channels/[channel]/[workspaceId]/route.ts`
  - `src/app/api/cron/dm-jobs/route.ts`
  - `src/modules/automations/actions.ts`
  - `src/modules/automations/dashboard-queries.ts`

**Interfaces & Invariants:**
- `GET /api/webhooks/channels/[channel]/[workspaceId]`: Meta verify-token challenge (`403` on mismatch).
- `POST /api/webhooks/channels/[channel]/[workspaceId]`: reads raw body text first, decrypts workspace `channelConnections.encryptedToken`, validates `X-Hub-Signature-256` or `X-Telegram-Bot-Api-Secret-Token` (`401` on fail), routes `telegram` `callback_query` -> `handleTelegramOpsCallback` and inbound DM/comments -> `executeInboundAutomation`.
- `POST /api/cron/dm-jobs`: verifies constant-time bearer/HMAC secret matching `loadEnvConfig().authSecret`, triggers `processDueDmJobs`, returns `{ processed, done, failed }`.
- `src/modules/automations/actions.ts` (`"use server"`):
  - `saveChannelConnectionAction` (`agency_admin`+; AES-256-GCM encrypted token vault; partial rotation merge preserving blank unmodified secrets, NEVER returns secrets!)
  - `saveAutomationFlowDraftAction` (`editor`+; updates `triggerRulesJson` and `draftStepsJson` ONLY, never mutates `liveStepsJson`!)
  - `publishAutomationFlowAction` (`editor`+; snapshots `draftStepsJson` -> `liveStepsJson` and sets `status: "live"`!)
  - `runShadowSimulatorAction` (`analyst`+; runs `executeInboundAutomation` with `mode: "dry_run_shadow"`)
  - `processWorkspaceDueJobsAction` (`editor`+; processes due queued `dm_jobs` scoped strictly to `workspaceId`!).

- [ ] **Step 1:** Write `tests/integration/channels-webhooks-routes.test.ts` covering Meta challenge, invalid signature `401`, valid webhook + dedupe replay, Telegram Ops callback HTTP settle, `cron/dm-jobs` auth gate, and `automations/actions.ts` RBAC + partial channel token rotation masking.
- [ ] **Step 2:** Run `pnpm exec vitest run tests/integration/channels-webhooks-routes.test.ts` -> verify RED failure.
- [ ] **Step 3:** Implement the 2 route handlers + `actions.ts` + `dashboard-queries.ts`.
- [ ] **Step 4:** Run `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm test }` -> verify ALL suites GREEN & commit.

---

### Task 5: Creator AutoDM Studio (`/dashboard/automations`), Channel Vault UI (`/dashboard/channels`) & Milestone 3 E2E

**Files:**
- Modify: `src/components/dashboard/DashboardShellHeader.tsx`, `src/app/dashboard/page.tsx`
- Create:
  - `src/app/dashboard/channels/page.tsx`, `src/components/dashboard/ChannelsSettingsForm.tsx`
  - `src/app/dashboard/automations/page.tsx`, `src/components/dashboard/AutomationsStudio.tsx`
  - `tests/e2e/milestone-3.spec.ts`

**UI & E2E Requirements:**
- `DashboardShellHeader.tsx`: add crisp `Automations` (`/dashboard/automations`) and `Channels` (`/dashboard/channels`) navigation pills (`min-h-[44px]`).
- `ChannelsSettingsForm.tsx`: WhatsApp Cloud, Instagram Graph, Messenger, and Telegram Bot + numeric `operatorChatIds` setup cards showing masked `Token Saved (AES-256-GCM)` status, webhook endpoint preview (`/api/webhooks/channels/<channel>/<workspaceId>`), and clean `agency_admin` role guard.
- `AutomationsStudio.tsx`:
  - Left column: Flow list (`Draft` vs `Live` pill, `Unsaved Draft Changes` badge when `draftStepsJson` differs from `liveStepsJson`), Keyword + Hinglish Fuzzy toggle + Negative stop-words, Product offer link attachment + optional DM Secret Discount (`%` off / expiry) + optional Delay Follow-Up step (`minutes`), `Save Draft` + `Publish to Live` buttons.
  - Right column / Tabbed Live Shadow Simulator: Enter inbound test phrase (`"bhai strength plan link bhej do"`), pick channel (`WhatsApp` / `Instagram` / `Telegram`), click `Run Shadow Dry-Run` -> shows side-by-side **Draft Reply Preview** vs **Live Reply Preview**, matched rule badge (`exact` / `hinglish_fuzzy` / `stop_word`), generated DM Secret link if configured, recent `automation_runs` execution log, and due `dm_jobs` queue runner (`Process Due Jobs` button).
  - Uses `@container (width < 600px)` `.tf-data-table` for runs/jobs tables, `0` emojis (`lucide-react` icons only), single `<h1>` per page, `min-h-[44px]` buttons.
- `tests/e2e/milestone-3.spec.ts`: Full Chromium E2E across `1440×900` desktop & `390×844` mobile verifying channel configuration (`WhatsApp` + `Telegram` Ops), creating/saving draft flow -> publishing -> editing draft -> running **Shadow Dry-Run Simulator** (`Draft` vs `Live` side-by-side diff), posting signed webhook trigger + Telegram Ops inline approve check, verifying mobile `390×844` layout (`0` overflow, `0` console errors).

- [ ] **Step 1:** Update `DashboardShellHeader.tsx` + `dashboard/page.tsx` and build `/dashboard/channels` + `/dashboard/automations`.
- [ ] **Step 2:** Write `tests/e2e/milestone-3.spec.ts` cleanly.
- [ ] **Step 3:** Run complete verification gate: `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm build }; if ($LASTEXITCODE -eq 0) { pnpm test:e2e }` -> verify 100% pass & commit.

---

## Self-Review Check
1. **Spec Coverage:** Covers Section 4 completely (`whatsapp_cloud`, `instagram_graph`, `messenger_graph`, `telegram_bot`, `flow_simulator`, 3-layer Zero-Key Hinglish/typo + stop-word + optional sandboxed AI seam, webhook deduplication, 24h Meta window, `dm_jobs` delayed/recovery queue, `draftStepsJson` vs `liveStepsJson`, Telegram Ops Bot API 10.5 HTML escaping + signed single-use inline buttons).
2. **Placeholder Scan:** Exact table/column names, exact function interfaces, exact test suites & commands named.
3. **Security & Brand Alignment:** Zero plaintext secret exposure (`encryptedToken` vault), untrusted inbound text treated strictly as data, zero client-derived pricing (reuses Milestone 2 `createSecretOfferToken`), crisp non-slop editorial dashboard chrome.
