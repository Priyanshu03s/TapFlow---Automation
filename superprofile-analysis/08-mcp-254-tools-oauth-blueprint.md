# Blueprint 08: MCP Server, OAuth 2.0 PKCE & 254-Tool OpenAPI Specification

**Target Control Plane:** `https://mcp.superprofile.bio` (Transport: `https://mcp.superprofile.bio/mcp`, OpenAPI v`3.1.0` Spec v`0.5.0`)  
**Companion Data:** [`data/mcp-tools-catalog.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/mcp-tools-catalog.json), [`mcp-oauth-metadata.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/rea/mcp-oauth-metadata.json)

---

## 1. OAuth 2.0 Authorization Server & Consent Architecture

`https://mcp.superprofile.bio/.well-known/oauth-authorization-server` defines an RFC 8414 OAuth 2.0 server with mandatory **PKCE (`S256`)** and dynamic client registration:

| Property | Observed Value |
|---|---|
| **Issuer** | `https://mcp.superprofile.bio` |
| **Authorization / Token** | `https://mcp.superprofile.bio/authorize` / `https://mcp.superprofile.bio/token` |
| **Dynamic Registration / Revocation** | `https://mcp.superprofile.bio/register` / `https://mcp.superprofile.bio/revoke` |
| **Grant Types / PKCE** | `["authorization_code", "refresh_token"]` / `code_challenge_methods_supported: ["S256"]` |
| **Media Upload Pattern** | Large media uploads bypass MCP JSON-RPC via presigned PUT URLs returned by `POST /tools/prepare_asset_upload` |
| **Creator Consent UI** | `/creator/agent-access` & `/creator/agent-assets` backed by `/agent-platform/browser/*` (`agentAccessToggle`, `MCP connection URL`, `Agent access revoked.`) |

---

## 2. Scope & Tool Inventory Reconciliation (`104` Scopes vs `254` OpenAPI Ops vs `299` Marketed)

```mermaid
flowchart LR
  OAuth[".well-known OAuth\n104 scopes_supported"]
  OpenAPI["openapi.json v0.5.0\n254 POST /tools/* ops\n95 scopes + 2 unscoped ops"]
  Marketing["/mcp docs\n299 advertised tools"]
  Hidden["9 OAuth-only scopes\n(leads:* + agency:*)"]

  OAuth --> OpenAPI
  OAuth --> Hidden
  OpenAPI -. "45-tool delta" .- Marketing
```

### Exact OpenAPI Domain Breakdown (`254` Operations, `all POST /tools/*`)

| Primary Scope Family | OpenAPI Ops Count | Example Endpoints |
|---|---|---|
| `courses` | `38` | `/tools/list_courses`, `/tools/get_course`, `/tools/prepare_course`, `/tools/get_course_context` |
| `webinars` | `37` | Event creation, publishing, checkin, email rules, Zoom/connections |
| `telegram_communities` | `29` | Community config, members read/write, analytics, connections |
| `lead_magnets` | `24` | Creation, publishing, customer leads, email rules |
| `products` | `23` | Generic digital product CRUD, publishing, deletion |
| `locked_content` | `22` | Paywalled content CRUD, store placement, analytics |
| `bookings` | `22` | 1:1 session setup, publishing, customers, analytics |
| `instagram_schedule` | `17` | Scheduled IG/FB posts (`read`, `write`, `publish`) |
| `autodm` | `9` | DM triggers, activations, automation CRUD (`read`, `write`, `activate`, `delete`) |
| `product_email` | `6` | Automated buyer/product email sequences |
| `product_assets` & `assets` | `5` + `4` | Presigned asset upload (`prepare_asset_upload`) & attachment management |
| `moderation` | `5` | Instagram comment moderation rules (`read`, `write`) |
| `brand_collab` | `4` | Brand collaboration inbox/deals (`read`, `write`) |
| `accounts` | `3` | Connected social accounts (`read`, `connect`) |
| `analytics` & `integrations` & `diagnostics` | `2` + `1` + `1` | Creator performance, external integrations, health checks |
| **Unscoped (`creatorOAuth: []`)** | **`2`** | **`/tools/report_missing_capability`**, **`/tools/get_operation`** |

### `9` OAuth Scopes Omitted from `openapi.json` (`UNK-04`)
Present in `.well-known/oauth-authorization-server` (`104` total) but absent from `openapi.json` (`95` scopes):
- **Leads:** `leads:read`, `leads:write`
- **Agency Multi-Tenant Management:** `agency:read`, `agency:autodm:write`, `agency:autodm:activate`, `agency:posting:write`, `agency:team:write`, `agency:reports:write`, `agency:agents:write`

*(Browser-side WebMCP `navigator.modelContext` check via `discover_webmcp_tools` returned `0` page-registered tools on `/in`, `/mcp`, and `/signup` — all MCP functionality is server-hosted at `mcp.superprofile.bio/mcp`.)*

---

## 3. Clean-Room MCP Tool Registry & Handler Contract

```ts
export type McpScope =
  | `${'courses' | 'locked_content' | 'lead_magnets' | 'webinars' | 'bookings' | 'telegram_communities' | 'products'}:${'read' | 'write' | 'publish' | 'delete' | 'customers:read' | 'analytics:read'}`
  | `autodm:${'read' | 'write' | 'activate' | 'delete'}`
  | `instagram_schedule:${'read' | 'write' | 'publish'}`
  | `leads:${'read' | 'write'}`
  | `agency:${'read' | 'autodm:write' | 'autodm:activate' | 'posting:write' | 'team:write' | 'reports:write' | 'agents:write'}`
  | string;

export interface McpToolDefinition {
  path: `/tools/${string}`;
  method: 'POST';
  requiredScopes: McpScope[];
  hasRequestBody: boolean;
  presignedUploadOutsideMcp?: boolean; // True for prepare_asset_upload binary bytes
}
```
