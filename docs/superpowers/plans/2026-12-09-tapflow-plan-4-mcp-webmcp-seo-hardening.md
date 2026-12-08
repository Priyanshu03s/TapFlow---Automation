# TapFlow Milestone 4 Implementation Plan — Dual AI Control Plane (`Remote MCP` + `WebMCP`), Security Hardening & SEO/AEO

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver TapFlow's stateless Remote MCP server (`/api/mcp`), human-safe `ChangeProposal` approval queue (Dashboard `/dashboard/ai` + Telegram Ops bridge) obeying the **Dual Safe Gate**, browser `useWebMCP` + Declarative Agentic Forms, searchable public `/mcp` portal, SEO/AEO discovery endpoints (`sitemap.xml`, `robots.txt`, `/llms.txt`, `.md` twins, JSON-LD), and security header hardening.

**Architecture:** Modular Next.js App Router + Drizzle ORM additions over `@modelcontextprotocol/server` (`2.5.0`) + `zod` (`^4.2.0`), `use-webmcp-tool` (`^0.4.0`), `webmcp-types` (`^0.2.1`), and `schema-dts` (`^2.1.0`). Each HTTP MCP request spins up a fresh per-request `McpServer` bound to SHA-256 verified token context and stateless `WebStandardStreamableHTTPServerTransport`. Live mutations stage `change_proposals` rows and honor the **Dual Safe Gate** so billing/publish/catalog changes always require explicit human approval.

**Tech Stack:** Next.js 15 App Router, TypeScript, Tailwind CSS v4, Drizzle ORM (`PGlite` / `Neon`), Better Auth (`1.7.30`), `@modelcontextprotocol/server` `2.5.0`, `@modelcontextprotocol/client` `2.5.0`, `zod` `^4.2.0`, `use-webmcp-tool`, `webmcp-types`, `schema-dts`, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-tapflow-m4-design.md`

## Global Constraints

- Brand: `TapFlow` (`tapflow.bio/@handle`), `#001389` / `#0052FF` / `#CDDFFF` / `#E8F0FF`, `$0` launch cost, `0%` platform fee.
- **Dual Safe Gate & Threat Mitigations (`security-threat-model`):** `agency:approvals:write` remotely approves ONLY `riskLevel === "low_risk_copy"` proposals when BOTH `token.allowLowRiskApprove === true` AND `token.mintedByUserId` STILL holds `"owner"` role on `workspaceId` at execution time. `billing_sensitive`, `live_catalog`, and `live_flow_publish` ALWAYS fail closed remotely. `/api/mcp` accepts strictly `Authorization: Bearer` tokens (zero cookie session auth -> CSRF-immune), enforces DB rate limits (`ba_rate_limit`), validates proposal `beforeJson`/`afterJson` against strict per-entity Zod allowlists (`product_copy`, `product_price`, `storefront_theme`, `automation_flow_publish`), and checks optimistic concurrency (`beforeJson` must match current DB row) before atomic apply.
- **WebMCP Rules (`modern-web-guidance`):** Use `useWebMCP` from `use-webmcp-tool` in React components (never manual `document.modelContext.registerTool()` inside components, never deprecated `navigator.modelContext`). Omit `toolautosubmit` on financial, checkout, live-publish, and approval forms.
- **MCP SDK v2 Rules (`mcp-builder`):** Use `@modelcontextprotocol/server` + `zod@^4.2.0` (`z.strictObject`), never `@modelcontextprotocol/sdk`. Return fresh `McpServer` per request, cap list payloads via pagination + `CHARACTER_LIMIT`, declare `outputSchema` + `structuredContent` on JSON tools, and expose zero plaintext tokens/secrets.
- **Database Discipline:** No `SELECT *` queries; use explicit column projections; integer minor units; non-sequential IDs; safe `ADD COLUMN IF NOT EXISTS` statements in `src/db/index.ts`.

---

### Task 1: Upgrade Dependencies (`MCP v2`, `WebMCP`, `Zod 4`), `mcp_tokens` Schema Update, Token Service & `ChangeProposal` Safe Execution Engine

**Files:**
- Modify: `package.json`, `tsconfig.json`
- Modify: `src/lib/env.ts` (verify/adapt any Zod v4 compatibility)
- Modify: `src/db/schema.ts:350-377`, `src/db/index.ts:80-86`
- Create: `src/modules/mcp/types.ts`
- Create: `src/modules/mcp/tokens.ts`
- Create: `src/modules/mcp/proposals.ts`
- Test: `tests/integration/mcp-tokens-proposals.test.ts`

**Interfaces:**
- Consumes: `src/db/schema.ts` (`workspaces`, `workspaceMembers`, `products`, `automationFlows`, `mcpTokens`, `changeProposals`), `src/modules/workspaces/rbac.ts` (`requireWorkspaceRole`).
- Produces:
  - `MCP_SCOPES`, `ProposalRiskLevel`, `ProposalTargetEntity`, `McpAuthContext`, `ChangeProposalDto`, `MaskedMcpTokenDto` in `src/modules/mcp/types.ts`.
  - `mintMcpToken(db, userId, workspaceId, input)`, `listMcpTokens(db, userId, workspaceId)`, `revokeMcpToken(db, userId, workspaceId, tokenId)`, `verifyMcpBearerToken(db, rawToken)` in `src/modules/mcp/tokens.ts`.
  - `stageChangeProposal(db, input)`, `listWorkspaceProposals(db, workspaceId, options)`, `approveAndApplyProposal(db, input)`, `rejectProposal(db, input)` in `src/modules/mcp/proposals.ts`.

- [ ] **Step 1: Install Milestone 4 packages and verify `webmcp-types` & Zod v4 alignment**

Run:
```powershell
pnpm add @modelcontextprotocol/server@^2.5.0 zod@^4.2.0 use-webmcp-tool@^0.4.0 schema-dts@^2.1.0
pnpm add -D @modelcontextprotocol/client@^2.5.0 webmcp-types@^0.2.1
pnpm typecheck
```
Expected: `package.json` updated cleanly; inspect `tsconfig.json` and ensure `types` either remains unset (with triple-slash / module import for `webmcp-types`) or explicitly lists `["node", "react", "react-dom", "webmcp-types"]` if needed; `pnpm typecheck` exits `0` (if Zod 4 alters `src/lib/env.ts` or `src/modules/storefront/actions.ts` `ZodError`, fix cleanly and re-run `pnpm typecheck`).

- [ ] **Step 2: Write the failing test (`tests/integration/mcp-tokens-proposals.test.ts`)**

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { createDb, mcpTokens, products, user, workspaceMembers, applyCoreSqlConstraints } from "@/db";
import { createWorkspaceForUser } from "@/modules/workspaces/service";
import { upsertProduct } from "@/modules/storefront/service";
import {
  listMcpTokens,
  mintMcpToken,
  revokeMcpToken,
  verifyMcpBearerToken,
} from "@/modules/mcp/tokens";
import {
  approveAndApplyProposal,
  rejectProposal,
  stageChangeProposal,
} from "@/modules/mcp/proposals";

describe("Milestone 4 Task 1: MCP Tokens, Scopes & Dual Safe Gate ChangeProposals", () => {
  let db: Awaited<ReturnType<typeof createDb>>;
  let wsId: string;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    await db.insert(user).values([
      { id: "u_owner", name: "Owner", email: "owner@example.com", emailVerified: true },
      { id: "u_agency", name: "Agency", email: "agency@example.com", emailVerified: true },
      { id: "u_editor", name: "Editor", email: "editor@example.com", emailVerified: true },
    ]);
    const ws = await createWorkspaceForUser(db, {
      userId: "u_owner",
      handle: "m4creator",
      displayName: "M4 Creator",
    });
    wsId = ws.id;
    await db.insert(workspaceMembers).values([
      { id: "wm_agency", workspaceId: wsId, userId: "u_agency", role: "agency_admin", invitedBy: "u_owner" },
      { id: "wm_editor", workspaceId: wsId, userId: "u_editor", role: "editor", invitedBy: "u_owner" },
    ]);
  }, 30_000);

  it("mints hashed tokens, shows plaintext once, enforces RBAC & owner-only allowLowRiskApprove, and revokes cleanly", async () => {
    await expect(
      mintMcpToken(db, "u_editor", wsId, { label: "Forbidden", scopes: ["mcp:read"] })
    ).rejects.toThrow(/owner|agency_admin/i);

    await expect(
      mintMcpToken(db, "u_agency", wsId, {
        label: "Illegal Self Opt-In",
        scopes: ["mcp:read", "agency:approvals:write"],
        allowLowRiskApprove: true,
      })
    ).rejects.toThrow(/owner/i);

    const minted = await mintMcpToken(db, "u_owner", wsId, {
      label: "Claude Ops",
      scopes: ["mcp:read", "mcp:propose", "agency:approvals:write"],
      allowLowRiskApprove: true,
    });
    expect(minted.plaintextToken.startsWith("tf_mcp_")).toBe(true);

    const listed = await listMcpTokens(db, "u_agency", wsId);
    expect(listed).toHaveLength(1);
    expect(JSON.stringify(listed)).not.toContain(minted.plaintextToken);
    expect(listed[0].allowLowRiskApprove).toBe(true);

    const authCtx = await verifyMcpBearerToken(db, minted.plaintextToken);
    expect(authCtx?.workspaceId).toBe(wsId);
    expect(authCtx?.allowLowRiskApprove).toBe(true);

    await revokeMcpToken(db, "u_agency", wsId, minted.token.id);
    expect(await verifyMcpBearerToken(db, minted.plaintextToken)).toBeNull();
  });

  it("enforces Dual Safe Gate on staged ChangeProposals and applies approved edits atomically once", async () => {
    const product = await upsertProduct(db, "u_owner", wsId, {
      title: "Original Offer Title",
      slug: "original-offer",
      kind: "digital",
      priceMinor: 99900,
      currency: "INR",
      status: "published",
    });

    const optInToken = await mintMcpToken(db, "u_owner", wsId, {
      label: "Agency Dual Safe Token",
      scopes: ["mcp:read", "mcp:propose", "agency:approvals:write"],
      allowLowRiskApprove: true,
    });
    const optInCtx = await verifyMcpBearerToken(db, optInToken.plaintextToken);

    const copyProp = await stageChangeProposal(db, {
      workspaceId: wsId,
      actorType: "remote_mcp",
      targetEntity: "product_copy",
      targetId: product.id,
      beforeJson: { title: "Original Offer Title" },
      afterJson: { title: "Updated Copy Title" },
      riskLevel: "low_risk_copy",
    });

    const priceProp = await stageChangeProposal(db, {
      workspaceId: wsId,
      actorType: "remote_mcp",
      targetEntity: "product_price",
      targetId: product.id,
      beforeJson: { priceMinor: 99900 },
      afterJson: { priceMinor: 49900 },
      riskLevel: "live_catalog",
    });

    await expect(
      approveAndApplyProposal(db, {
        workspaceId: wsId,
        proposalId: priceProp.id,
        actor: { kind: "remote_mcp", auth: optInCtx! },
      })
    ).rejects.toThrow(/human approval/i);

    const appliedCopy = await approveAndApplyProposal(db, {
      workspaceId: wsId,
      proposalId: copyProp.id,
      actor: { kind: "remote_mcp", auth: optInCtx! },
    });
    expect(appliedCopy.status).toBe("applied");

    const humanAppliedPrice = await approveAndApplyProposal(db, {
      workspaceId: wsId,
      proposalId: priceProp.id,
      actor: { kind: "human_dashboard", userId: "u_owner" },
    });
    expect(humanAppliedPrice.status).toBe("applied");

    const [updatedProd] = await db
      .select({ title: products.title, priceMinor: products.priceMinor })
      .from(products)
      .limit(1);
    expect(updatedProd).toEqual({ title: "Updated Copy Title", priceMinor: 49900 });

    await expect(
      rejectProposal(db, {
        workspaceId: wsId,
        proposalId: priceProp.id,
        actorUserId: "u_owner",
      })
    ).rejects.toThrow(/already|pending_approval/i);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm vitest run tests/integration/mcp-tokens-proposals.test.ts`
Expected: FAIL (`@/modules/mcp/tokens` module not found).

- [ ] **Step 4: Update schema (`mcp_tokens`), `src/db/index.ts`, and implement `types.ts`, `tokens.ts`, `proposals.ts`**

Add `mintedByUserId: text("minted_by_user_id")` and `allowLowRiskApprove: boolean("allow_low_risk_approve").notNull().default(false)` to `mcpTokens` in `src/db/schema.ts` and `ALTER TABLE mcp_tokens ADD COLUMN IF NOT EXISTS ...` in `src/db/index.ts`. Implement typed scope validation, constant-time SHA-256 verification (`hashSha256Hex`), single-return `mintMcpToken`, transactional `approveAndApplyProposal` (supporting `storefront_theme`, `product_copy`, `product_price`, `automation_flow_publish`), and `rejectProposal`.

- [ ] **Step 5: Run tests & commit**

Run:
```powershell
pnpm vitest run tests/integration/mcp-tokens-proposals.test.ts
pnpm typecheck
git add package.json pnpm-lock.yaml tsconfig.json src/lib/env.ts src/db/schema.ts src/db/index.ts src/modules/mcp/types.ts src/modules/mcp/tokens.ts src/modules/mcp/proposals.ts tests/integration/mcp-tokens-proposals.test.ts
git commit -m "feat(m4): add MCP token vault and Dual Safe Gate ChangeProposal engine"
```
Expected: PASS & committed cleanly.

---

### Task 2: Stateless Remote MCP v2 Server (`/api/mcp`), Telegram Proposal Bridge & Dashboard Actions

**Files:**
- Create: `src/modules/mcp/queries.ts` (shared read-model seam for `/api/mcp` & `/dashboard/ai`)
- Create: `src/modules/mcp/server.ts`
- Modify: `src/modules/automations/telegram-ops.ts`, `src/app/api/webhooks/channels/[channel]/[workspaceId]/route.ts`
- Create: `src/app/api/mcp/route.ts`
- Create: `src/modules/mcp/actions.ts`
- Create: `src/modules/mcp/dashboard-queries.ts`
- Test: `tests/integration/mcp-server-api.test.ts`

**Interfaces:**
- Consumes: Task 1 (`tokens.ts`, `proposals.ts`, `types.ts`), `storefront/service.ts`, `automations/engine.ts`, `automations/telegram-ops.ts`, `commerce/analytics.ts`.
- Produces:
  - `getWorkspaceSummaryForMcp`, `listAccessibleWorkspacesForMcp`, `listPaginatedOffersForMcp`, `listPaginatedOrdersForMcp`, `getAnalyticsReportForMcp` in `src/modules/mcp/queries.ts`.
  - `createTapFlowMcpServer(db, authCtx)` + `handleMcpHttpRequest(db, req)` in `src/modules/mcp/server.ts`.
  - `GET`, `POST`, `DELETE` Route Handlers in `src/app/api/mcp/route.ts` (`Cache-Control: no-store`).
  - `buildTelegramProposalCallbackData`, `dispatchTelegramProposalAlert`, and proposal callback routing inside `src/modules/automations/telegram-ops.ts`.
  - Server Actions (`mintMcpTokenAction`, `revokeMcpTokenAction`, `approveProposalAction`, `rejectProposalAction`, `stageWebMcpProposalAction`) & queries (`getDashboardAiControlState`).

- [ ] **Step 1: Write the failing test (`tests/integration/mcp-server-api.test.ts`)**

Tests using real `@modelcontextprotocol/server` + `@modelcontextprotocol/client` (`Client` + `StreamableHTTPClientTransport` or custom `fetch` bound to `POST /api/mcp` / `createTapFlowMcpServer`):
1. Unauthenticated / invalid / revoked bearer token calls to `/api/mcp` return `401` with `WWW-Authenticate: Bearer` and `Cache-Control: no-store`.
2. Authenticated `tools/list` returns the documented `tapflow_*` catalog with Zod input schemas, `outputSchema`, and annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`).
3. `tapflow_list_offers` & `tapflow_get_analytics_report` support `limit`/`offset` pagination, exclude secrets, and reject cross-workspace access.
4. `tapflow_upsert_draft_flow` creates/updates **only `draftStepsJson`** without changing `liveStepsJson`.
5. `tapflow_propose_live_change` creates a `pending_approval` `ChangeProposal` + Telegram `p1:` alert (`dispatchTelegramProposalAlert`); `tapflow_approve_low_risk_proposal` rejects `live_catalog` (`isError: true`) while allowing `low_risk_copy` ONLY on an Owner opt-in token; Telegram `p1:` inline approval settles the pending proposal idempotently.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/integration/mcp-server-api.test.ts`
Expected: FAIL (`@/modules/mcp/server` / `/api/mcp` not found).

- [ ] **Step 3: Implement `queries.ts`, `server.ts`, `/api/mcp/route.ts`, Telegram `p1:` callbacks, `actions.ts`, and `dashboard-queries.ts`**

Follow `mcp-builder` SDK v2 + `codebase-design` + `security-threat-model` checklists strictly:
- Build shared deep read seam in `src/modules/mcp/queries.ts` (projection-only, paginated, zero secrets) consumed by both `server.ts` and `dashboard-queries.ts`.
- Build fresh `new McpServer({ name: "tapflow-mcp-server", version: "1.0.0" })` on every HTTP call inside `createTapFlowMcpServer(db, authCtx)`.
- Enforce strict Bearer-only auth (`401` + `WWW-Authenticate: Bearer` without cookie fallback) and DB-backed sliding-window rate limits (`ba_rate_limit`, `60 req / 60s` per token/IP) inside `/api/mcp/route.ts`, delegating to `WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })`.
- Use `import * as z from "zod/v4"` with `z.strictObject({...})`, `.describe(...)`, `outputSchema`, matching `structuredContent`, and `CHARACTER_LIMIT = 20_000`.
- Extend `telegram-ops.ts` cleanly with `p1:<a|r>:<proposalId>:<expBase36>:<hmac16>` (`<= 64` UTF-8 bytes) alongside `op1:` (`u`/`o`) callbacks!

- [ ] **Step 4: Run tests & typecheck & commit**

Run:
```powershell
pnpm vitest run tests/integration/mcp-server-api.test.ts tests/integration/autodm-engine.test.ts
pnpm typecheck
git add src/modules/mcp/queries.ts src/modules/mcp/server.ts src/modules/mcp/actions.ts src/modules/mcp/dashboard-queries.ts src/modules/automations/telegram-ops.ts src/app/api/webhooks/channels/[channel]/[workspaceId]/route.ts src/app/api/mcp/route.ts tests/integration/mcp-server-api.test.ts
git commit -m "feat(m4): add stateless MCP v2 server (/api/mcp), actions, and Telegram proposal bridge"
```
Expected: PASS & committed cleanly.

---

### Task 3: Dashboard AI & MCP Control Plane (`/dashboard/ai`), Official `useWebMCP` Hook + Agentic Forms

**Files:**
- Create: `src/components/ai/TapFlowWebMcpBridge.tsx`
- Create: `src/components/dashboard/AiControlPlane.tsx`
- Create: `src/app/dashboard/ai/page.tsx`
- Modify: `src/components/dashboard/DashboardShellHeader.tsx`, `src/components/dashboard/AutomationsStudio.tsx` (low-risk Simulator & Draft declarative attributes without `toolautosubmit`), `src/app/dashboard/storefront/page.tsx` or `StorefrontStudio.tsx`
- Test: `tests/integration/mcp-dashboard-actions.test.ts`

**Interfaces:**
- Consumes: Task 2 (`actions.ts`, `dashboard-queries.ts`), `useWebMCP` (`use-webmcp-tool`).
- Produces:
  - `TapFlowWebMcpBridge` mounted inside Dashboard client views using official `useWebMCP` hooks (`tapflow_get_dashboard_context`, `tapflow_stage_proposal_via_webmcp`).
  - `/dashboard/ai` server page + `AiControlPlane` client component.

- [ ] **Step 1: Write the failing test (`tests/integration/mcp-dashboard-actions.test.ts`)**

Test server actions (`mintMcpTokenAction`, `revokeMcpTokenAction`, `approveProposalAction`, `rejectProposalAction`, `stageWebMcpProposalAction`, `getDashboardAiControlState`) verifying:
- Better Auth session required (`Unauthorized` when anonymous).
- `analyst` cannot stage WebMCP proposals or mint tokens.
- `editor` can stage WebMCP proposals but cannot approve live proposals or mint tokens.
- `agency_admin` can mint non-opt-in tokens and approve only `low_risk_copy`; `owner` controls opt-in tokens and all approvals.
- Plaintext token is returned solely in `mintMcpTokenAction` result and never present in `getDashboardAiControlState`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/integration/mcp-dashboard-actions.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `TapFlowWebMcpBridge.tsx`, `AiControlPlane.tsx`, `/dashboard/ai/page.tsx`, nav link & safe Agentic Forms**

Check `use-webmcp-tool` TypeScript types inside `node_modules/use-webmcp-tool/useWebMCP.d.ts` right before editing so every option (`name`, `description`, `inputSchema`, `outputSchema`, `handler`/`execute`, `annotations`) matches the installed `0.4.0` package 100%!
In `AutomationsStudio.tsx`, support Declarative Agentic Forms (`toolname`, `tooldescription`, `toolparamdescription`, `toolautosubmit`) on the low-risk Shadow Dry-Run Simulator and wire `(event.nativeEvent as SubmitEvent & { agentInvoked?: boolean; respondWith?: (p: Promise<unknown>) => void })` to call `respondWith(...)` when invoked by an AI browser agent.
Mount clean responsive UI (`1 H1`, `min-h-[44px]` interactive targets, `role="status"`/`role="alert"`, responsive `@container` tables) matching TapFlow's palette (`#ffffff`, `#f7f9fa`, `#0052ff`, `#0b0b0b`).

- [ ] **Step 4: Run tests & commit**

Run:
```powershell
pnpm vitest run tests/integration/mcp-dashboard-actions.test.ts
pnpm typecheck
git add src/components/ai/TapFlowWebMcpBridge.tsx src/components/dashboard/AiControlPlane.tsx src/app/dashboard/ai/page.tsx src/components/dashboard/DashboardShellHeader.tsx src/components/dashboard/AutomationsStudio.tsx tests/integration/mcp-dashboard-actions.test.ts
git commit -m "feat(m4): add /dashboard/ai Control Plane, useWebMCP bridge, and Agentic Forms"
```
Expected: PASS & committed cleanly.

---

### Task 4: Public Searchable `/mcp` Portal, SEO/AEO Endpoints & Security Hardening Audit

**Files:**
- Create: `src/modules/mcp/catalog.ts`
- Create: `src/components/marketing/McpPortalExplorer.tsx`
- Create: `src/app/(marketing)/mcp/page.tsx`
- Modify: `src/components/nav/Navbar.tsx`, `src/components/nav/Footer.tsx`, `src/modules/workspaces/reserved-handles.ts`
- Create: `src/app/sitemap.ts`, `src/app/robots.ts`, `src/app/llms.txt/route.ts`, `src/app/mcp.md/route.ts`, `src/app/pricing.md/route.ts`, `src/app/compare.md/route.ts`
- Modify: `src/app/(marketing)/page.tsx`, `src/app/(marketing)/pricing/page.tsx`, `src/app/(marketing)/compare/page.tsx`, `src/app/[handle]/page.tsx`, `next.config.ts`
- Test: `tests/integration/seo-security-hardening.test.ts`

**Interfaces:**
- Consumes: `src/modules/mcp/catalog.ts` (`MCP_PUBLIC_TOOLS`, `MCP_SCOPES_CATALOG`), Drizzle `workspaces` / `products` public queries.
- Produces: Public `/mcp` portal, `.md` Markdown twins, `sitemap.xml`, `robots.txt`, `/llms.txt`, `schema-dts` JSON-LD scripts, and hardened HTTP security headers (`object-src 'none'`, `Cache-Control: no-store` on `/api/mcp` & `/api/auth` & `/api/checkout`).

- [ ] **Step 1: Write the failing test (`tests/integration/seo-security-hardening.test.ts`)**

Test:
1. `sitemap()` includes `/`, `/pricing`, `/compare`, `/mcp` and published workspaces (`/@handle`) while excluding unpublished/reserved routes and private `/dashboard` / `/orders` paths.
2. `robots()` allows `/` & `/mcp` and disallows `/dashboard`, `/api`, `/signin`, `/signup`, `/orders`.
3. `GET /llms.txt`, `GET /mcp.md`, `GET /pricing.md`, `GET /compare.md` return HTTP `200` `text/markdown; charset=utf-8` (or `text/plain; charset=utf-8` for `llms.txt`) without leaking private credentials/env values.
4. `next.config.ts` headers include `object-src 'none'`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, plus `no-store` header policy on `/api/mcp` / `/api/auth`.
5. `isReservedHandle` rejects `mcp`, `mcp.md`, `pricing.md`, `compare.md`, `llms.txt`, `robots.txt`, `sitemap.xml`, `orders`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/integration/seo-security-hardening.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `/mcp` Portal, SEO/AEO routes, JSON-LD enhancements & `next.config.ts` hardening**

Implement cleanly using `schema-dts` types (`WithContext<SoftwareApplication | FAQPage | Organization | Product | ProfilePage>`) and `.replace(/</g, "\\u003c")` escaping in `<script type="application/ld+json">`. Keep `/mcp` clean with searchable scope/keyword filtering and Copy JSON snippets for Claude Desktop / Cursor / VS Code Streamable HTTP.
Audit `[handle]/page.tsx` JSON-LD `Product` entries so every product includes required `image` (`${baseUrl}/@${workspace.handle}/opengraph-image`) and real `aggregateRating` strictly when verified reviews exist (`reviews.length > 0`), and keep visible-only Q&A alignment in `FAQPage` markup (note: per `schema-markup`, FAQ JSON-LD serves semantic AEO visibility rather than deprecated Google FAQ rich snippets).

- [ ] **Step 4: Run tests & commit**

Run:
```powershell
pnpm vitest run tests/integration/seo-security-hardening.test.ts tests/unit/security-headers.test.ts
pnpm typecheck
git add src/modules/mcp/catalog.ts src/components/marketing/McpPortalExplorer.tsx src/app/(marketing)/mcp/page.tsx src/components/nav/Navbar.tsx src/components/nav/Footer.tsx src/modules/workspaces/reserved-handles.ts src/app/sitemap.ts src/app/robots.ts src/app/llms.txt/route.ts src/app/mcp.md/route.ts src/app/pricing.md/route.ts src/app/compare.md/route.ts src/app/(marketing)/page.tsx src/app/(marketing)/pricing/page.tsx src/app/(marketing)/compare/page.tsx src/app/[handle]/page.tsx next.config.ts tests/integration/seo-security-hardening.test.ts
git commit -m "feat(m4): add searchable /mcp portal, SEO/AEO twins, JSON-LD, and security headers"
```
Expected: PASS & committed cleanly.

---

### Task 5: End-to-End Playwright Verification (`tests/e2e/milestone-4.spec.ts`), Full Audit & Merge to `main`

**Files:**
- Create: `tests/e2e/milestone-4.spec.ts`
- Modify: `C:\Users\priyanshu.rajput\.gemini\antigravity\brain\59c7f5be-f71e-4083-8560-aeaeadd334c5\task.md`

- [ ] **Step 1: Write `tests/e2e/milestone-4.spec.ts` covering desktop (`1440×900`) and mobile (`390×844`)**

End-to-end checks:
1. Public `/mcp` portal renders `1 H1`, filters tools by keyword & scope, copies client JSON config; `/mcp.md`, `/pricing.md`, `/compare.md`, `/llms.txt`, `/sitemap.xml`, `/robots.txt` return valid `200` responses; public storefront JSON-LD parses cleanly.
2. Creator signs up -> visits `/dashboard/ai` -> mints workspace MCP bearer token -> captures once-only token -> reloads page and asserts plaintext token does not reappear.
3. Fires real MCP Streamable HTTP (`initialize` + `tools/list` + `tapflow_propose_live_change` for storefront display name/bio copy) using the minted bearer token against `/api/mcp`, confirms `401` without token, confirms Dual Safe Gate blocks `live_catalog` remote approval with `isError: true`, confirms live storefront `@handle` is still untouched.
4. Creator approves pending proposal in `/dashboard/ai` -> reloads public `/@handle` and confirms updated copy is live.
5. Verifies `390×844` mobile layout & `0` horizontal overflow + `0` console/page errors across `/mcp` and `/dashboard/ai`.

- [ ] **Step 2: Run full pre-merge verification suite on `feat/tapflow-m4`**

Run:
```powershell
pnpm typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm test:e2e
```
Fix any issue inline until all `typecheck`, `vitest`, `build`, and `playwright` specs pass `100%`.

- [ ] **Step 3: Commit Task 5, merge `feat/tapflow-m4` -> `main`, and re-verify on `main`**

```powershell
git add tests/e2e/milestone-4.spec.ts
git commit -m "test(m4): add Milestone 4 Playwright E2E spec"
git checkout main
git merge --no-ff feat/tapflow-m4 -m "merge: Milestone 4 Dual AI Control Plane, SEO/AEO & Security Hardening"
git branch -d feat/tapflow-m4
pnpm typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm test:e2e
```
Start live production preview (`pnpm start`) and confirm `http://localhost:3000` is healthy.
