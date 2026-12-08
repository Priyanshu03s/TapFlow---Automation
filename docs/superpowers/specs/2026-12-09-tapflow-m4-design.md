# TapFlow Milestone 4 Design Addendum — Dual AI Control Plane (`Remote MCP` + `WebMCP`), Security Hardening & SEO/AEO

**Date:** 2026-12-09  
**Brand Name:** TapFlow  
**Status:** Design Approved (`Dual Safe Gate` + SDK v2 Unified Control Plane)  
**Parent Spec:** `docs/superpowers/specs/2026-12-08-tapflow-design.md`

---

## 1. Architecture Choice (`Approach A`: SDK v2 + `use-webmcp-tool` Unified Control Plane)

TapFlow Milestone 4 unifies **Remote Streamable HTTP MCP** (`/api/mcp`), **Browser WebMCP** (`document.modelContext` via `useWebMCP`), **Human-Safe Staged Mutations** (`change_proposals` + Dashboard/Telegram Ops approval), and **SEO/AEO + Security Hardening** over the existing Drizzle/Next.js 15 modular monolith (`src/modules/`).

- **Remote MCP Runtime:** `@modelcontextprotocol/server` (`^2.5.0`) + `zod` (`^4.2.0`) using a per-request `createTapFlowMcpServer(db, authCtx)` factory and stateless `WebStandardStreamableHTTPServerTransport` (`sessionIdGenerator: undefined`) inside Next.js App Router (`src/app/api/mcp/route.ts`). Strictly Bearer-authenticated (never reads session cookies -> CSRF-immune) and DB rate-limited (`ba_rate_limit`).
- **Browser WebMCP Runtime (`modern-web-guidance` Opt-In Unlocked):** React hooks via `use-webmcp-tool` (`useWebMCP`) + `webmcp-types` for lifecycle-managed imperative tools, alongside progressive-enhancement Declarative Agentic Forms (`toolname`, `tooldescription`, `toolparamdescription`, `agentInvoked` / `respondWith()`) without `toolautosubmit` on high-risk actions.
- **Zero-Key Cost Guard:** Every remote MCP call, staged proposal diff, Telegram approval callback, and WebMCP tool runs on `$0` native infrastructure without mandatory paid LLM keys.

---

## 2. Human-Safe `Dual Safe Gate` Policy, Threat Mitigations & Scopes

| Scope / Role | Allowed Behavior | Safety Boundary |
|---|---|---|
| `mcp:read` | Execute workspace reads (`list_offers`, `list_orders`, `get_workspace_summary`, `list_proposals`). | Scoped strictly to token's `workspaceId`; runtime re-checks `mintedByUserId` is still an active member of `workspaceId`. Never returns encrypted secrets, raw token hashes, or private keys. |
| `agency:workspaces:read` / `agency:reports:read` | List workspaces owned/administered by token creator (`token.mintedByUserId`) and inspect aggregated analytics. | Never grants access to workspaces where caller lacks active membership. |
| `mcp:draft` | Create/update `draft` products (`draft_steps_json` flows, draft offers). | Cannot modify `live_steps_json`, prices on published SKUs, or settlement records. |
| `mcp:propose` | Stage `change_proposals` diffs (`beforeJson` vs `afterJson`) for `low_risk_copy`, `live_catalog`, or `live_flow_publish` and notify Telegram Ops. | Both `beforeJson` and `afterJson` pass strict per-entity Zod allowlists (`storefront_theme`, `product_copy`, `product_price`, `automation_flow_publish`). Writes strictly `status: 'pending_approval'`; atomic apply verifies `beforeJson` matches current DB row to prevent TOCTOU overwrites. |
| `agency:approvals:write` | Remotely approve/apply **only** `riskLevel === "low_risk_copy"` proposals **when both**: token has `agency:approvals:write` AND `mintedByUserId` **still holds `"owner"` at approval time** with `allowLowRiskApprove = true`. | Fails closed (`isError: true`) on `billing_sensitive`, `live_catalog`, `live_flow_publish`, owner demotion, or `allowLowRiskApprove === false`. Financial, tax, UPI, and live publish approvals remain strictly human-only in Dashboard `/dashboard/ai` or Telegram Ops Bot. |

---

## 3. Component & Route Map

1. **`src/db/schema.ts` & `src/db/index.ts`:**
   - Extend `mcp_tokens` with `mintedByUserId` (`text`) and `allowLowRiskApprove` (`boolean default false`), plus safe `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` statements for existing PGlite/Neon DBs.
2. **`src/modules/mcp/` (`types.ts`, `tokens.ts`, `proposals.ts`, `server.ts`, `catalog.ts`, `actions.ts`, `dashboard-queries.ts`):**
   - SHA-256 hashed bearer tokens (`tf_mcp_...`), plaintext shown once at mint time.
   - Atomic transaction application (`status === 'pending_approval'` -> `'applied'`) enforcing RBAC and Dual Safe Gate.
   - Stateless `McpServer` v2 tool registrations with `z.strictObject` input schemas, `outputSchema` (`structuredContent`), `annotations`, `limit`/`offset` pagination, and `20,000`-character budget caps.
3. **Telegram Proposal Bridge (`src/modules/automations/telegram-ops.ts`):**
   - Compact (`<= 64` UTF-8 bytes) HMAC-signed `p1:<a|r>:<proposalId>:<expBase36>:<hmac16>` inline callbacks dispatched when `change_proposals` are staged, routed identically through authorized numeric operator IDs and replay protection.
4. **Dashboard AI Control Plane (`src/app/dashboard/ai/page.tsx`, `AiControlPlane.tsx`, `TapFlowWebMcpBridge.tsx`):**
   - Token Mint/Revoke UI (`owner` / `agency_admin`), Owner-only `Allow remote low-risk copy approvals` opt-in toggle, Pending Diff Queue (`beforeJson` vs `afterJson` side-by-side + Approve & Apply / Reject), and live WebMCP tool inspection + Declarative Agentic Forms on low-risk Simulator/Draft workflows.
5. **Public `/mcp` Portal, SEO/AEO Twin Routes & Security Hardening:**
   - `/mcp` (`src/app/(marketing)/mcp/page.tsx` + `McpPortalExplorer.tsx`), `/mcp.md`, `/pricing.md`, `/compare.md`, `/llms.txt`, `sitemap.xml` (`src/app/sitemap.ts`), `robots.txt` (`src/app/robots.ts`), `schema-dts` JSON-LD across public routes, and hardened CSP / `Cache-Control: no-store` headers in `next.config.ts`.

---

## 4. Verification Criteria

- `pnpm typecheck` (`tsc --noEmit`) exits `0`.
- `pnpm test` passes all unit & integration tests covering: token hashing & once-only secret handling, Dual Safe Gate negative tests, `@modelcontextprotocol/client` end-to-end protocol calls on `/api/mcp`, Telegram `p1:` proposal callbacks, RBAC boundaries on `/dashboard/ai`, and SEO/security header assertions.
- `pnpm build` succeeds cleanly.
- `pnpm test:e2e` passes all specs including new `tests/e2e/milestone-4.spec.ts` on Desktop (`1440×900`) and Mobile (`390×844`) with zero console/page errors or horizontal overflow.
