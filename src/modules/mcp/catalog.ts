import {
  MCP_SCOPES,
  PROPOSAL_RISK_LEVELS,
  PROPOSAL_TARGET_ENTITIES,
  type McpScope,
} from "./types";

export type McpClientKind = "claude" | "cursor" | "vscode";

export type McpRiskTier =
  | "read_only"
  | "draft_only"
  | "proposal_staged"
  | "low_risk_copy_opt_in";

export interface RemoteMcpToolDoc {
  name: string;
  title: string;
  description: string;
  requiredScopes: readonly McpScope[];
  scopeLabel: string;
  riskTier: McpRiskTier;
  riskLabel: string;
  readOnly: boolean;
  targetEntities: readonly string[];
  parametersSummary: string;
}

export interface WebMcpToolDoc {
  name: string;
  title: string;
  surface: "imperative_useWebMCP" | "declarative_form";
  surfaceLabel: string;
  routePath: string;
  description: string;
  readOnly: boolean;
  riskLabel: string;
  targetEntities: readonly string[];
}

export interface McpFaqItem {
  question: string;
  answer: string;
}

/**
 * Resolves the canonical public base URL for sitemap, robots, llms.txt, JSON-LD, and MCP snippets.
 */
export function getPublicBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://tapflow.bio").replace(/\/+$/, "");
}

export const MCP_SCOPE_DESCRIPTIONS: Record<McpScope, string> = {
  "mcp:read": "Read workspace summary, offers, orders, proposals, and workspace analytics.",
  "mcp:draft": "Create or edit draft offers and draftStepsJson automation flows only.",
  "mcp:propose": "Stage pending_approval ChangeProposals (beforeJson vs afterJson) without live mutation.",
  "agency:workspaces:read": "List accessible creator workspaces where the token owner holds active RBAC membership.",
  "agency:reports:read": "Read closed-window ROAS and revenue reports across authorized agency workspaces.",
  "agency:approvals:write":
    "Remote approve low_risk_copy proposals only (requires Owner-minted token with allowLowRiskApprove=true and live Owner role).",
};

export const MCP_SCOPE_CATALOG: readonly { scope: McpScope; description: string }[] = MCP_SCOPES.map(
  (scope) => ({
    scope,
    description: MCP_SCOPE_DESCRIPTIONS[scope],
  })
);

export const REMOTE_MCP_TOOLS: readonly RemoteMcpToolDoc[] = [
  {
    name: "tapflow_list_workspaces",
    title: "List Accessible Workspaces",
    description:
      "List TapFlow creator workspaces where the token owner currently holds an active membership.",
    requiredScopes: ["mcp:read", "agency:workspaces:read"],
    scopeLabel: "mcp:read OR agency:workspaces:read",
    riskTier: "read_only",
    riskLabel: "Read-only",
    readOnly: true,
    targetEntities: ["workspace"],
    parametersSummary: "limit (1-100), offset (>=0)",
  },
  {
    name: "tapflow_get_workspace_summary",
    title: "Get Workspace Summary",
    description:
      "Return non-secret storefront configuration, offer/flow/order/proposal counts, connected channels, and active payment rail types.",
    requiredScopes: ["mcp:read"],
    scopeLabel: "mcp:read",
    riskTier: "read_only",
    riskLabel: "Read-only",
    readOnly: true,
    targetEntities: ["workspace", "payment_rail", "channel_connection"],
    parametersSummary: "none",
  },
  {
    name: "tapflow_list_offers",
    title: "List Storefront Offers",
    description:
      "List digital offers, bookings, webinars, courses, and links in the token's workspace with status filter and pagination.",
    requiredScopes: ["mcp:read"],
    scopeLabel: "mcp:read",
    riskTier: "read_only",
    riskLabel: "Read-only",
    readOnly: true,
    targetEntities: ["product"],
    parametersSummary: "status (all|draft|published|archived), limit, offset",
  },
  {
    name: "tapflow_list_orders",
    title: "List Workspace Orders",
    description:
      "List non-secret customer orders in the token's workspace with status filter, invoice numbers, and UTR references.",
    requiredScopes: ["mcp:read"],
    scopeLabel: "mcp:read",
    riskTier: "read_only",
    riskLabel: "Read-only",
    readOnly: true,
    targetEntities: ["order"],
    parametersSummary: "status (all|pending|awaiting_proof|settling|paid|refunded|failed), limit, offset",
  },
  {
    name: "tapflow_get_analytics_report",
    title: "Get Analytics Report",
    description:
      "Compute closed-window paid-only revenue, GST tax, channel ROAS attribution, and checkout funnel metrics.",
    requiredScopes: ["mcp:read", "agency:reports:read"],
    scopeLabel: "mcp:read (own) / agency:reports:read (cross-workspace)",
    riskTier: "read_only",
    riskLabel: "Read-only",
    readOnly: true,
    targetEntities: ["analytics", "attribution_touch"],
    parametersSummary: "workspaceId (optional), windowDays (1-365)",
  },
  {
    name: "tapflow_list_proposals",
    title: "List Change Proposals",
    description:
      "List staged AI change proposals (pending_approval, approved, rejected, applied) for the token's workspace.",
    requiredScopes: ["mcp:read"],
    scopeLabel: "mcp:read",
    riskTier: "read_only",
    riskLabel: "Read-only",
    readOnly: true,
    targetEntities: [...PROPOSAL_TARGET_ENTITIES],
    parametersSummary: "status (all|pending_approval|approved|rejected|applied), limit, offset",
  },
  {
    name: "tapflow_prepare_offer_draft",
    title: "Prepare Offer Draft",
    description:
      "Create a new draft offer or update an existing draft offer strictly with status='draft'. Rejects published offers.",
    requiredScopes: ["mcp:draft"],
    scopeLabel: "mcp:draft",
    riskTier: "draft_only",
    riskLabel: "Draft-only",
    readOnly: false,
    targetEntities: ["product"],
    parametersSummary: "targetId?, slug?, title, description?, kind?, priceMinor, currency?, taxRateBps?",
  },
  {
    name: "tapflow_upsert_draft_flow",
    title: "Upsert Draft Automation Flow",
    description:
      "Create a draft AutoDM flow or update draftStepsJson and triggerRulesJson without altering liveStepsJson or publish status.",
    requiredScopes: ["mcp:draft"],
    scopeLabel: "mcp:draft",
    riskTier: "draft_only",
    riskLabel: "Draft-only",
    readOnly: false,
    targetEntities: ["automation_flow"],
    parametersSummary: "flowId?, name, channelScope, keywords, fuzzyHinglish, steps[]",
  },
  {
    name: "tapflow_propose_live_change",
    title: "Propose Live Change",
    description:
      "Stage a pending_approval ChangeProposal diff (beforeJson vs afterJson) for product copy, pricing, storefront theme, or flow publish, and dispatch an optional Telegram Ops alert.",
    requiredScopes: ["mcp:propose"],
    scopeLabel: "mcp:propose",
    riskTier: "proposal_staged",
    riskLabel: "Dual Safe Gate (pending_approval)",
    readOnly: false,
    targetEntities: [...PROPOSAL_TARGET_ENTITIES],
    parametersSummary: "targetEntity, targetId, beforeJson, afterJson, riskLevel, notifyTelegram?",
  },
  {
    name: "tapflow_approve_low_risk_proposal",
    title: "Approve Low-Risk Proposal",
    description:
      "Remotely approve and apply ONLY low_risk_copy proposals when Owner-minted allowLowRiskApprove=true and live Owner role pass. Blocks live_catalog, live_flow_publish, and billing_sensitive.",
    requiredScopes: ["agency:approvals:write"],
    scopeLabel: "agency:approvals:write + Owner opt-in",
    riskTier: "low_risk_copy_opt_in",
    riskLabel: "low_risk_copy opt-in only",
    readOnly: false,
    targetEntities: ["product_copy"],
    parametersSummary: "proposalId",
  },
] as const;

export const WEBMCP_TOOLS: readonly WebMcpToolDoc[] = [
  {
    name: "tapflow_get_dashboard_context",
    title: "Get Dashboard Context",
    surface: "imperative_useWebMCP",
    surfaceLabel: "Imperative useWebMCP",
    routePath: "/dashboard/ai",
    description:
      "Return non-secret workspace summary (handle, displayName, planTier, role), live published offers, and pending AI proposal count.",
    readOnly: true,
    riskLabel: "Read-only",
    targetEntities: ["workspace", "product"],
  },
  {
    name: "tapflow_stage_proposal_via_webmcp",
    title: "Stage Proposal via WebMCP",
    surface: "imperative_useWebMCP",
    surfaceLabel: "Imperative useWebMCP",
    routePath: "/dashboard/ai",
    description:
      "Stage a validated ChangeProposal (actorType='webmcp') in pending_approval status with Dual Safe Gate human review before applying.",
    readOnly: false,
    riskLabel: "Consequential (pending_approval)",
    targetEntities: [...PROPOSAL_TARGET_ENTITIES],
  },
  {
    name: "tapflow_preview_storefront_theme_diff",
    title: "Preview Storefront Theme Diff",
    surface: "imperative_useWebMCP",
    surfaceLabel: "Imperative useWebMCP",
    routePath: "/dashboard/ai",
    description:
      "Preview a non-mutating before/after storefront theme preset and layout diff against the active workspace.",
    readOnly: true,
    riskLabel: "Read-only preview",
    targetEntities: ["storefront_theme"],
  },
  {
    name: "tapflow_shadow_simulate_autodm",
    title: "Shadow Simulate AutoDM",
    surface: "declarative_form",
    surfaceLabel: "Declarative Agentic Form",
    routePath: "/dashboard/automations",
    description:
      "Test an inbound follower DM or Reel comment against Draft and Live AutoDM flows without sending real messages.",
    readOnly: true,
    riskLabel: "Dry-run shadow mode",
    targetEntities: ["automation_flow"],
  },
] as const;

export const DUAL_SAFE_GATE_SUMMARY = {
  endpoint: "/api/mcp",
  transport: "Streamable HTTP (stateless JSON response mode)",
  authHeader: "Authorization: Bearer tf_mcp_...",
  tokenStorage: "SHA-256 hashed in mcp_tokens (plaintext shown once at mint)",
  rateLimit: "60 requests / 60s per token in ba_rate_limit",
  cacheControl: "no-store",
  riskLevels: PROPOSAL_RISK_LEVELS,
  targetEntities: PROPOSAL_TARGET_ENTITIES,
} as const;

export const MCP_FAQ_ITEMS: readonly McpFaqItem[] = [
  {
    question: "How does TapFlow's Dual Safe Gate protect live creator storefronts from AI edits?",
    answer:
      "Remote MCP and WebMCP tools can read non-secret workspace metrics and write strictly to drafts or stage ChangeProposals with beforeJson and afterJson diffs. Live pricing, storefront themes with branding removal, and AutoDM flow publishes stay in pending_approval until a human Owner or Agency Admin approves them in /dashboard/ai or Telegram Ops.",
  },
  {
    question: "How are Remote MCP Bearer tokens authenticated and scoped on /api/mcp?",
    answer:
      "Creators and Agency Admins mint scoped Bearer tokens (tf_mcp_...) in /dashboard/ai. TapFlow stores only the SHA-256 tokenHash in mcp_tokens, checks live workspace RBAC membership on every request, rejects mismatched browser Origins, enforces 60 requests per minute rate limiting, and sets Cache-Control: no-store on every response.",
  },
  {
    question: "Which MCP clients can connect to TapFlow's Streamable HTTP server?",
    answer:
      "Any MCP-compatible client supporting Streamable HTTP and Bearer headers—including Claude Desktop, Cursor, and VS Code—can connect directly to /api/mcp without running a local stdio binary.",
  },
  {
    question: "What is the difference between Remote MCP and browser WebMCP tools?",
    answer:
      "Remote MCP exposes 10 authenticated Streamable HTTP tools on /api/mcp for external agents and agency workflows. WebMCP exposes 3 imperative useWebMCP browser tools inside /dashboard/ai plus the declarative tapflow_shadow_simulate_autodm agentic form inside /dashboard/automations for in-browser copilot workflows.",
  },
] as const;

/**
 * Builds a copy-ready MCP client JSON configuration snippet for Claude Desktop, Cursor, or VS Code.
 */
export function buildMcpClientConfigSnippet(
  baseUrl: string,
  clientKind: McpClientKind
): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, "") || "https://tapflow.bio";
  const endpointUrl = `${cleanBase}/api/mcp`;
  const authHeaders = {
    Authorization: "Bearer <YOUR_TF_MCP_TOKEN>",
  };

  if (clientKind === "vscode") {
    return JSON.stringify(
      {
        servers: {
          tapflow: {
            type: "http",
            transport: "streamableHttp",
            url: endpointUrl,
            headers: authHeaders,
          },
        },
      },
      null,
      2
    );
  }

  if (clientKind === "cursor") {
    return JSON.stringify(
      {
        mcpServers: {
          tapflow: {
            transport: "streamableHttp",
            url: endpointUrl,
            headers: authHeaders,
          },
        },
      },
      null,
      2
    );
  }

  return JSON.stringify(
    {
      mcpServers: {
        tapflow: {
          type: "streamableHttp",
          url: endpointUrl,
          headers: authHeaders,
        },
      },
    },
    null,
    2
  );
}

/**
 * Renders structured Markdown documentation for `/mcp.md` directly from the single-source catalog.
 */
export function renderMcpMarkdown(baseUrl: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, "") || "https://tapflow.bio";
  const scopeLines = MCP_SCOPE_CATALOG.map((item) => `- \`${item.scope}\`: ${item.description}`).join(
    "\n"
  );
  const remoteLines = REMOTE_MCP_TOOLS.map(
    (tool) =>
      `### \`${tool.name}\`\n- **Title:** ${tool.title}\n- **Scopes:** \`${tool.scopeLabel}\`\n- **Mode:** ${tool.readOnly ? "Read-only" : "Write / Staged"} (${tool.riskLabel})\n- **Entities:** ${tool.targetEntities.join(", ")}\n- **Inputs:** ${tool.parametersSummary}\n- **Summary:** ${tool.description}`
  ).join("\n\n");

  const webMcpLines = WEBMCP_TOOLS.map(
    (tool) =>
      `### \`${tool.name}\`\n- **Title:** ${tool.title}\n- **Surface:** ${tool.surfaceLabel} (\`${tool.routePath}\`)\n- **Mode:** ${tool.readOnly ? "Read-only" : "Consequential"} (${tool.riskLabel})\n- **Entities:** ${tool.targetEntities.join(", ")}\n- **Summary:** ${tool.description}`
  ).join("\n\n");

  const faqLines = MCP_FAQ_ITEMS.map(
    (faq) => `### ${faq.question}\n${faq.answer}`
  ).join("\n\n");

  return `# TapFlow Remote MCP & WebMCP Portal

TapFlow provides a stateless Streamable HTTP MCP v2 server at \`${cleanBase}/api/mcp\` plus browser-native WebMCP tools, protected by TapFlow's **Dual Safe Gate**.

## Dual Safe Gate Security Architecture

- **Endpoint:** \`${cleanBase}/api/mcp\` (\`GET\`, \`POST\`, \`DELETE\`, stateless JSON mode)
- **Authentication:** Cookie-immune \`Authorization: Bearer <YOUR_TF_MCP_TOKEN>\` minted in \`/dashboard/ai\`; only SHA-256 \`tokenHash\` values are stored in \`mcp_tokens\`.
- **Headers & Isolation:** Browser Origin validation, 60 req/60s rate limit per token, live workspace RBAC verification, and \`Cache-Control: no-store\` on every response (including errors).
- **Risk Tiers (${PROPOSAL_RISK_LEVELS.join(", ")}):** Draft creation stays in \`draft\`; live changes to \`${PROPOSAL_TARGET_ENTITIES.join("`, `")}\` stage as \`pending_approval\` diffs. Remote auto-apply is strictly limited to \`low_risk_copy\` when an Owner explicitly opts in (\`allowLowRiskApprove=true\`) and holds \`agency:approvals:write\`.

## Scopes

${scopeLines}

## Client Configuration (Claude Desktop, Cursor, VS Code)

\`\`\`json
${buildMcpClientConfigSnippet(cleanBase, "claude")}
\`\`\`

## Remote MCP Tools (${REMOTE_MCP_TOOLS.length})

${remoteLines}

## Browser WebMCP Tools (${WEBMCP_TOOLS.length})

${webMcpLines}

## Frequently Asked Questions

${faqLines}
`;
}
