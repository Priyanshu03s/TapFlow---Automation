import crypto from "node:crypto";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { sql } from "drizzle-orm";
import * as z from "zod/v4";
import type { TapFlowDb } from "@/db";
import { rateLimit } from "@/db/auth-schema";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { dispatchTelegramProposalAlert } from "@/modules/automations/telegram-ops";
import type { OutboundTransportSink } from "@/modules/channels/types";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";
import { approveAndApplyProposal, listWorkspaceProposals, stageChangeProposal } from "./proposals";
import {
  CHARACTER_LIMIT,
  getAnalyticsReportForMcp,
  getWorkspaceSummaryForMcp,
  listAccessibleWorkspacesForMcp,
  listPaginatedOffersForMcp,
  listPaginatedOrdersForMcp,
  upsertDraftFlowFromAi,
  upsertDraftOfferFromAi,
} from "./queries";
import { assertMcpScope, hasMcpScope, verifyMcpBearerToken } from "./tokens";
import {
  PROPOSAL_ACTOR_TYPES,
  PROPOSAL_RISK_LEVELS,
  PROPOSAL_STATUSES,
  PROPOSAL_TARGET_ENTITIES,
  type ChangeProposalDto,
  type McpAuthContext,
} from "./types";

const MCP_RATE_LIMIT_WINDOW_MS = 60_000;
const MCP_RATE_LIMIT_MAX = 60;
const BEARER_HEADER_RE = /^Bearer\s+(\S+)$/i;

const PaginationInputShape = {
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(20)
    .describe("Maximum number of items to return per page (1-100)"),
  offset: z
    .number()
    .int()
    .min(0)
    .default(0)
    .describe("Number of items to skip for pagination"),
};

const PaginationMetaShape = {
  total: z.number().int().nonnegative().describe("Total matching items across all pages"),
  count: z.number().int().nonnegative().describe("Number of items returned in this page"),
  offset: z.number().int().nonnegative().describe("Current page start offset"),
  has_more: z.boolean().describe("True when additional items exist beyond this page"),
  next_offset: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Offset to pass next when has_more is true"),
};

const ProposalOutputSchema = z.strictObject({
  id: z.string().describe("Unique proposal identifier"),
  workspaceId: z.string().describe("Workspace owning the target entity"),
  actorType: z.enum(PROPOSAL_ACTOR_TYPES).describe("Source AI control plane"),
  targetEntity: z.enum(PROPOSAL_TARGET_ENTITIES).describe("Entity type targeted by the proposal"),
  targetId: z.string().describe("Target record ID"),
  beforeJson: z.record(z.string(), z.unknown()).describe("Optimistic baseline values"),
  afterJson: z.record(z.string(), z.unknown()).describe("Proposed new values"),
  riskLevel: z.enum(PROPOSAL_RISK_LEVELS).describe("Dual Safe Gate risk classification"),
  status: z.enum(PROPOSAL_STATUSES).describe("Current approval lifecycle state"),
  reviewedByUserId: z.string().nullable().describe("Reviewer user ID or Telegram operator ID"),
  createdAt: z.string().describe("ISO-8601 creation timestamp"),
});

const McpStepInputSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("send_reply").describe("Step type: send a direct message reply"),
    text: z.string().trim().min(1).max(2000).describe("Reply text template (supports {{secret_link}})"),
  }),
  z.strictObject({
    type: z
      .literal("attach_product_offer")
      .describe("Step type: generate a signed secret offer checkout link"),
    productId: z.string().trim().min(1).describe("Workspace offer ID to attach"),
    secretDiscountBps: z
      .number()
      .int()
      .min(0)
      .max(9500)
      .optional()
      .describe("Optional discount in basis points (0-9500)"),
    secretExpiryMinutes: z
      .number()
      .int()
      .min(5)
      .max(10_080)
      .optional()
      .describe("Optional secret link expiration in minutes (5-10080)"),
  }),
  z.strictObject({
    type: z.literal("capture_lead").describe("Step type: extract and store lead email/phone"),
  }),
  z.strictObject({
    type: z.literal("delay_followup").describe("Step type: schedule a delayed follow-up DM job"),
    delayMinutes: z.number().int().min(1).max(43_200).describe("Delay in minutes (1-43200)"),
    text: z.string().trim().min(1).max(2000).describe("Follow-up message text"),
  }),
]);

function serializeProposal(proposal: ChangeProposalDto) {
  return {
    id: proposal.id,
    workspaceId: proposal.workspaceId,
    actorType: proposal.actorType,
    targetEntity: proposal.targetEntity,
    targetId: proposal.targetId,
    beforeJson: proposal.beforeJson,
    afterJson: proposal.afterJson,
    riskLevel: proposal.riskLevel,
    status: proposal.status,
    reviewedByUserId: proposal.reviewedByUserId,
    createdAt: proposal.createdAt.toISOString(),
  };
}

function formatJsonResult<S extends object>(structuredContent: S) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(structuredContent, null, 2) }],
    structuredContent,
  };
}

function formatPaginatedMcpOutput<T>(itemsInput: T[], total: number, offset: number) {
  const render = (slice: T[]) => {
    const nextOffset = offset + slice.length;
    const hasMore = total > nextOffset;
    const structured = {
      total,
      count: slice.length,
      offset,
      has_more: hasMore,
      ...(hasMore ? { next_offset: nextOffset } : {}),
      items: slice,
    };
    return {
      structured,
      text: JSON.stringify(structured, null, 2),
    };
  };

  let slice = itemsInput;
  let rendered = render(slice);
  while (slice.length > 1 && rendered.text.length > CHARACTER_LIMIT) {
    slice = slice.slice(0, Math.ceil(slice.length / 2));
    rendered = render(slice);
  }

  return {
    content: [{ type: "text" as const, text: rendered.text }],
    structuredContent: rendered.structured,
  };
}

async function runMcpTool<S extends object>(
  fn: () => Promise<{ content: Array<{ type: "text"; text: string }>; structuredContent: S }>
): Promise<
  | { content: Array<{ type: "text"; text: string }>; structuredContent: S; isError?: false }
  | { isError: true; content: Array<{ type: "text"; text: string }> }
> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof UserFacingError) {
      return {
        isError: true,
        content: [{ type: "text", text: error.message }],
      };
    }
    if (error instanceof z.ZodError) {
      return {
        isError: true,
        content: [{ type: "text", text: error.issues[0]?.message ?? "Invalid tool arguments" }],
      };
    }
    return {
      isError: true,
      content: [{ type: "text", text: "Internal tool execution error" }],
    };
  }
}

/**
 * Instantiates a fresh stateless `McpServer` (`@modelcontextprotocol/server` v2) for a single
 * authenticated Bearer token context (`authCtx`), registering all 10 TapFlow tools with strict Zod v4
 * input/output schemas, structured JSON content, Dual Safe Gate enforcement, and workspace isolation.
 */
export function createTapFlowMcpServer(
  db: TapFlowDb,
  authCtx: McpAuthContext,
  options?: { onProposalDispatch?: OutboundTransportSink }
): McpServer {
  const server = new McpServer({ name: "tapflow-mcp-server", version: "1.0.0" });

  server.registerTool(
    "tapflow_list_workspaces",
    {
      title: "List Accessible Workspaces",
      description:
        "List TapFlow creator workspaces where the token owner currently holds an active membership. Requires 'mcp:read' or 'agency:workspaces:read'.",
      inputSchema: z.strictObject({
        ...PaginationInputShape,
      }),
      outputSchema: z.strictObject({
        ...PaginationMetaShape,
        items: z
          .array(
            z.strictObject({
              id: z.string().describe("Workspace ID"),
              handle: z.string().describe("Public @handle slug"),
              displayName: z.string().describe("Storefront display name"),
              planTier: z.string().describe("Active billing plan tier"),
              currencyDefault: z.string().describe("Default workspace currency"),
              role: z.string().describe("Token owner's live RBAC role in this workspace"),
            })
          )
          .describe("Page of accessible workspaces"),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    ({ limit, offset }) =>
      runMcpTool(async () => {
        if (
          !hasMcpScope(authCtx, "mcp:read") &&
          !hasMcpScope(authCtx, "agency:workspaces:read")
        ) {
          throw new UserFacingError(
            "Forbidden: missing required MCP scope 'mcp:read' or 'agency:workspaces:read'"
          );
        }
        if (!authCtx.mintedByUserId) {
          throw new UserFacingError("Forbidden: token creator identity is missing");
        }
        const page = await listAccessibleWorkspacesForMcp(db, authCtx.mintedByUserId, {
          limit,
          offset,
        });
        return formatPaginatedMcpOutput(page.items, page.total, page.offset);
      })
  );

  server.registerTool(
    "tapflow_get_workspace_summary",
    {
      title: "Get Workspace Summary",
      description:
        "Return non-secret storefront configuration, offer/flow/order/proposal counts, connected channels, and active payment rail types for the token's workspace. Requires 'mcp:read'.",
      inputSchema: z.strictObject({}),
      outputSchema: z.strictObject({
        id: z.string().describe("Workspace ID"),
        handle: z.string().describe("Storefront handle"),
        displayName: z.string().describe("Storefront display name"),
        bio: z.string().describe("Public creator bio"),
        themeConfig: z
          .strictObject({
            preset: z.string().describe("Theme preset identifier"),
            layout: z.string().describe("Storefront layout mode"),
            hideBrandBadge: z.boolean().optional().describe("Whether brand footer badge is hidden"),
          })
          .describe("Storefront theme configuration"),
        currencyDefault: z.string().describe("Default currency code"),
        countryCode: z.string().describe("Workspace country code"),
        planTier: z.string().describe("Plan tier"),
        counts: z
          .strictObject({
            offersTotal: z.number().int().describe("Total products in workspace"),
            offersPublished: z.number().int().describe("Published live offers"),
            offersDraft: z.number().int().describe("Draft offers"),
            flowsTotal: z.number().int().describe("Total AutoDM flows"),
            flowsLive: z.number().int().describe("Live AutoDM flows"),
            ordersPaid: z.number().int().describe("Settled paid orders"),
            ordersPending: z.number().int().describe("Pending or awaiting proof orders"),
            pendingProposals: z.number().int().describe("Pending AI change proposals"),
          })
          .describe("Aggregate workspace entity counts"),
        connectedChannels: z
          .array(
            z.strictObject({
              channel: z.string().describe("Channel kind"),
              status: z.string().describe("Connection status"),
            })
          )
          .describe("Non-secret connected messaging channel statuses"),
        activeRailTypes: z.array(z.string()).describe("Live payment rail types enabled"),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    () =>
      runMcpTool(async () => {
        assertMcpScope(authCtx, "mcp:read");
        const summary = await getWorkspaceSummaryForMcp(db, authCtx.workspaceId);
        return formatJsonResult(summary);
      })
  );

  server.registerTool(
    "tapflow_list_offers",
    {
      title: "List Storefront Offers",
      description:
        "List digital offers, bookings, webinars, and links in the token's workspace with pagination and optional status filter. Requires 'mcp:read'.",
      inputSchema: z.strictObject({
        status: z
          .enum(["all", "draft", "published", "archived"])
          .default("all")
          .describe("Filter offers by lifecycle status"),
        ...PaginationInputShape,
      }),
      outputSchema: z.strictObject({
        ...PaginationMetaShape,
        items: z
          .array(
            z.strictObject({
              id: z.string().describe("Offer ID"),
              workspaceId: z.string().describe("Workspace ID"),
              slug: z.string().describe("Offer URL slug"),
              kind: z.string().describe("Offer fulfillment kind"),
              title: z.string().describe("Offer title"),
              description: z.string().describe("Offer description"),
              priceMinor: z.number().int().describe("Price in minor currency units"),
              compareAtMinor: z.number().int().nullable().describe("Optional compare-at price"),
              currency: z.string().describe("Currency code (INR or USD)"),
              taxRateBps: z.number().int().describe("GST/tax rate in basis points"),
              pwywMinMinor: z.number().int().nullable().describe("Minimum PWYW price if enabled"),
              geoPppUsdMinor: z.number().int().nullable().describe("PPP USD price override if set"),
              status: z.string().describe("Offer status (draft, published, archived)"),
              sortOrder: z.number().int().describe("Display sort order"),
              createdAt: z.string().describe("ISO-8601 creation timestamp"),
            })
          )
          .describe("Page of storefront offers"),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    ({ status, limit, offset }) =>
      runMcpTool(async () => {
        assertMcpScope(authCtx, "mcp:read");
        const page = await listPaginatedOffersForMcp(db, authCtx.workspaceId, {
          status,
          limit,
          offset,
        });
        const items = page.items.map((item) => ({
          ...item,
          createdAt: item.createdAt.toISOString(),
        }));
        return formatPaginatedMcpOutput(items, page.total, page.offset);
      })
  );

  server.registerTool(
    "tapflow_list_orders",
    {
      title: "List Workspace Orders",
      description:
        "List non-secret customer orders in the token's workspace with pagination and optional status filter. Requires 'mcp:read'.",
      inputSchema: z.strictObject({
        status: z
          .enum(["all", "pending", "awaiting_proof", "settling", "paid", "refunded", "failed"])
          .default("all")
          .describe("Filter orders by settlement status"),
        ...PaginationInputShape,
      }),
      outputSchema: z.strictObject({
        ...PaginationMetaShape,
        items: z
          .array(
            z.strictObject({
              id: z.string().describe("Order ID"),
              workspaceId: z.string().describe("Workspace ID"),
              productId: z.string().describe("Purchased product ID"),
              productTitle: z.string().describe("Purchased product title"),
              productSlug: z.string().describe("Purchased product slug"),
              buyerEmail: z.string().describe("Buyer email address"),
              railType: z.string().describe("Payment rail used"),
              grossMinor: z.number().int().describe("Total gross amount in minor units"),
              taxMinor: z.number().int().describe("Tax amount in minor units"),
              bumpMinor: z.number().int().describe("Order bump amount in minor units"),
              currency: z.string().describe("Order currency code"),
              status: z.string().describe("Order status"),
              invoiceNumber: z.string().nullable().describe("Sequential GST invoice number if paid"),
              utrReference: z.string().nullable().describe("UPI UTR reference if submitted"),
              createdAt: z.string().describe("ISO-8601 order timestamp"),
            })
          )
          .describe("Page of workspace orders"),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    ({ status, limit, offset }) =>
      runMcpTool(async () => {
        assertMcpScope(authCtx, "mcp:read");
        const page = await listPaginatedOrdersForMcp(db, authCtx.workspaceId, {
          status,
          limit,
          offset,
        });
        const items = page.items.map((item) => ({
          ...item,
          createdAt: item.createdAt.toISOString(),
        }));
        return formatPaginatedMcpOutput(items, page.total, page.offset);
      })
  );

  server.registerTool(
    "tapflow_get_analytics_report",
    {
      title: "Get Analytics Report",
      description:
        "Compute closed-window paid-only revenue, GST tax, channel ROAS attribution, and checkout funnel metrics. Defaults to token's workspace; cross-workspace reads require 'agency:reports:read' and live membership on the target workspace.",
      inputSchema: z.strictObject({
        workspaceId: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe(
            "Target workspace ID; defaults to the token's workspace. Cross-workspace access requires 'agency:reports:read' and active membership."
          ),
        windowDays: z
          .number()
          .int()
          .min(1)
          .max(365)
          .default(30)
          .describe("Trailing lookback window in days (1-365)"),
      }),
      outputSchema: z.strictObject({
        workspaceId: z.string().describe("Reported workspace ID"),
        window: z
          .strictObject({
            from: z.string().describe("ISO-8601 window start"),
            to: z.string().describe("ISO-8601 window end"),
          })
          .describe("Closed analytics window bounds"),
        paidRevenueMinor: z.number().int().describe("Total paid revenue in minor units"),
        paidTaxMinor: z.number().int().describe("Total paid tax in minor units"),
        paidOrdersCount: z.number().int().describe("Paid orders count"),
        directRevenueMinor: z.number().int().describe("Direct unattributed paid revenue"),
        directOrdersCount: z.number().int().describe("Direct unattributed paid orders count"),
        totalTouchesCount: z.number().int().describe("Recorded attribution touches in window"),
        channels: z
          .array(
            z.strictObject({
              sourceChannel: z.string().describe("Source channel name"),
              postOrKeywordRef: z.string().nullable().describe("Post or keyword reference"),
              touchesCount: z.number().int().describe("Attribution touch count"),
              paidOrdersCount: z.number().int().describe("Attributed paid orders"),
              paidRevenueMinor: z.number().int().describe("Attributed paid revenue"),
              currency: z.string().describe("Currency code"),
            })
          )
          .describe("Per-channel attribution breakdown"),
        currencyBreakdown: z
          .array(
            z.strictObject({
              currency: z.string().describe("Currency code"),
              paidRevenueMinor: z.number().int().describe("Paid revenue in this currency"),
              paidTaxMinor: z.number().int().describe("Paid tax in this currency"),
              paidOrdersCount: z.number().int().describe("Paid orders in this currency"),
              directRevenueMinor: z.number().int().describe("Direct revenue in this currency"),
              directOrdersCount: z.number().int().describe("Direct orders in this currency"),
            })
          )
          .describe("Per-currency revenue totals"),
        funnel: z
          .strictObject({
            checkoutStartedCount: z.number().int().describe("Checkout started events"),
            checkoutCompletedCount: z.number().int().describe("Paid checkout completions"),
            conversionRateBps: z.number().int().describe("Conversion rate in basis points"),
          })
          .describe("Checkout funnel metrics"),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    ({ workspaceId, windowDays }) =>
      runMcpTool(async () => {
        const hasBaseRead = hasMcpScope(authCtx, "mcp:read");
        const hasAgencyReports = hasMcpScope(authCtx, "agency:reports:read");
        if (!hasBaseRead && !hasAgencyReports) {
          throw new UserFacingError(
            "Forbidden: missing required MCP scope 'mcp:read' or 'agency:reports:read'"
          );
        }

        const targetWorkspaceId = workspaceId?.trim() || authCtx.workspaceId;
        if (targetWorkspaceId !== authCtx.workspaceId) {
          if (!hasAgencyReports) {
            throw new UserFacingError(
              "Forbidden: cross-workspace analytics reports require 'agency:reports:read' scope"
            );
          }
          if (!authCtx.mintedByUserId) {
            throw new UserFacingError("Forbidden: token creator identity is missing");
          }
          await requireWorkspaceRole(db, authCtx.mintedByUserId, targetWorkspaceId, "analyst");
        }

        const report = await getAnalyticsReportForMcp(db, targetWorkspaceId, { windowDays });
        return formatJsonResult({
          ...report,
          window: {
            from: report.window.from.toISOString(),
            to: report.window.to.toISOString(),
          },
        });
      })
  );

  server.registerTool(
    "tapflow_list_proposals",
    {
      title: "List Change Proposals",
      description:
        "List staged AI change proposals (`pending_approval`, `approved`, `rejected`, `applied`) for the token's workspace with pagination. Requires 'mcp:read'.",
      inputSchema: z.strictObject({
        status: z
          .enum(["all", ...PROPOSAL_STATUSES])
          .default("all")
          .describe("Filter proposals by review status"),
        ...PaginationInputShape,
      }),
      outputSchema: z.strictObject({
        ...PaginationMetaShape,
        items: z.array(ProposalOutputSchema).describe("Page of staged change proposals"),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    ({ status, limit, offset }) =>
      runMcpTool(async () => {
        assertMcpScope(authCtx, "mcp:read");
        const page = await listWorkspaceProposals(db, authCtx.workspaceId, {
          status,
          limit,
          offset,
        });
        const items = page.items.map(serializeProposal);
        return formatPaginatedMcpOutput(items, page.total, offset);
      })
  );

  server.registerTool(
    "tapflow_prepare_offer_draft",
    {
      title: "Prepare Offer Draft",
      description:
        "Create a new draft offer or update an existing draft offer strictly with status='draft'. Rejects live/published offers — use tapflow_propose_live_change to propose edits to published offers. Requires 'mcp:draft'.",
      inputSchema: z.strictObject({
        targetId: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Existing draft offer ID to update; omit to create a new draft offer"),
        slug: z
          .string()
          .trim()
          .min(1)
          .max(80)
          .optional()
          .describe("Optional URL slug when creating a new draft offer"),
        title: z.string().trim().min(1).max(120).describe("Offer title"),
        description: z.string().trim().max(1000).default("").describe("Offer description copy"),
        kind: z
          .enum(["digital", "booking_1on1", "webinar", "course", "community", "link"])
          .default("digital")
          .describe("Offer fulfillment kind"),
        priceMinor: z
          .number()
          .int()
          .min(0)
          .max(100_000_000)
          .describe("Offer price in minor units (paise or cents)"),
        compareAtMinor: z
          .number()
          .int()
          .min(0)
          .max(100_000_000)
          .nullable()
          .optional()
          .describe("Optional compare-at price in minor units"),
        currency: z
          .enum(["INR", "USD"])
          .optional()
          .describe("Currency code ('INR' or 'USD'); defaults to workspace currency"),
        taxRateBps: z
          .number()
          .int()
          .min(0)
          .max(10_000)
          .default(0)
          .describe("Tax rate in basis points (e.g., 1800 = 18%)"),
      }),
      outputSchema: z.strictObject({
        offer: z.strictObject({
          id: z.string().describe("Draft offer ID"),
          workspaceId: z.string().describe("Workspace ID"),
          slug: z.string().describe("Offer URL slug"),
          kind: z.string().describe("Offer kind"),
          title: z.string().describe("Offer title"),
          description: z.string().describe("Offer description"),
          priceMinor: z.number().int().describe("Price in minor units"),
          compareAtMinor: z.number().int().nullable().describe("Compare-at price if set"),
          currency: z.string().describe("Currency code"),
          taxRateBps: z.number().int().describe("Tax rate in bps"),
          pwywMinMinor: z.number().int().nullable().describe("Minimum PWYW price if set"),
          geoPppUsdMinor: z.number().int().nullable().describe("PPP USD price if set"),
          status: z.string().describe("Always 'draft'"),
          sortOrder: z.number().int().describe("Display sort order"),
          createdAt: z.string().describe("ISO-8601 creation timestamp"),
        }),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    (args) =>
      runMcpTool(async () => {
        assertMcpScope(authCtx, "mcp:draft");
        const offer = await upsertDraftOfferFromAi(db, authCtx.workspaceId, args);
        return formatJsonResult({
          offer: {
            ...offer,
            createdAt: offer.createdAt.toISOString(),
          },
        });
      })
  );

  server.registerTool(
    "tapflow_upsert_draft_flow",
    {
      title: "Upsert Draft Automation Flow",
      description:
        "Create a draft AutoDM flow or update an existing flow's draftStepsJson and triggerRulesJson without altering liveStepsJson or live publish status. Requires 'mcp:draft'.",
      inputSchema: z.strictObject({
        flowId: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Existing automation flow ID to update; omit to create a new draft flow"),
        name: z.string().trim().min(1).max(100).describe("Flow display name"),
        channelScope: z
          .enum(["whatsapp", "instagram", "messenger", "telegram", "omnichannel"])
          .default("omnichannel")
          .describe("Target messaging channel scope"),
        keywords: z
          .array(z.string().trim().min(1).max(60))
          .min(1)
          .max(25)
          .describe("Trigger keywords for matching inbound comments/DMs"),
        fuzzyHinglish: z
          .boolean()
          .default(true)
          .describe("Enable fuzzy Hinglish/typo matching on keywords"),
        excludeKeywords: z
          .array(z.string().trim().min(1).max(60))
          .max(25)
          .optional()
          .describe("Optional keywords that suppress triggering"),
        steps: z
          .array(McpStepInputSchema)
          .min(1)
          .max(10)
          .describe("Ordered draft automation steps saved strictly to draftStepsJson"),
      }),
      outputSchema: z.strictObject({
        flow: z.strictObject({
          id: z.string().describe("Automation flow ID"),
          workspaceId: z.string().describe("Workspace ID"),
          name: z.string().describe("Flow display name"),
          channelScope: z.string().describe("Channel scope"),
          triggerRulesJson: z
            .strictObject({
              keywords: z.array(z.string()),
              fuzzyHinglish: z.boolean(),
              excludeKeywords: z.array(z.string()).optional(),
            })
            .describe("Saved trigger rules"),
          draftStepsJson: z
            .array(z.record(z.string(), z.unknown()))
            .describe("Updated draft step sequence"),
          hasLiveSteps: z.boolean().describe("True when liveStepsJson is currently populated"),
          status: z.string().describe("Preserved flow status (draft/live/paused)"),
          updatedAt: z.string().describe("ISO-8601 update timestamp"),
        }),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    (args) =>
      runMcpTool(async () => {
        assertMcpScope(authCtx, "mcp:draft");
        const flow = await upsertDraftFlowFromAi(db, authCtx.workspaceId, args);
        return formatJsonResult({
          flow: {
            ...flow,
            updatedAt: flow.updatedAt.toISOString(),
          },
        });
      })
  );

  server.registerTool(
    "tapflow_propose_live_change",
    {
      title: "Propose Live Change",
      description:
        "Stage a pending_approval change proposal diff (beforeJson vs afterJson) for product copy, pricing, storefront theme, or flow publishing, and optionally dispatch a Telegram Ops approval card. Requires 'mcp:propose'.",
      inputSchema: z.strictObject({
        targetEntity: z
          .enum(PROPOSAL_TARGET_ENTITIES)
          .describe("Target entity type ('product_copy', 'product_price', 'storefront_theme', or 'automation_flow_publish')"),
        targetId: z
          .string()
          .trim()
          .min(1)
          .describe("Target product ID, flow ID, or workspaceId for storefront_theme"),
        beforeJson: z
          .record(z.string(), z.unknown())
          .describe("Current baseline values for every changed field (TOCTOU optimistic guard)"),
        afterJson: z
          .record(z.string(), z.unknown())
          .describe("Proposed replacement field values matching entity schema"),
        riskLevel: z
          .enum(PROPOSAL_RISK_LEVELS)
          .describe("Risk classification ('low_risk_copy', 'live_catalog', 'live_flow_publish', or 'billing_sensitive')"),
        notifyTelegram: z
          .boolean()
          .default(true)
          .describe("Best-effort dispatch of a Telegram Ops inline approval alert if connected"),
      }),
      outputSchema: z.strictObject({
        proposal: ProposalOutputSchema,
        telegramAlert: z
          .strictObject({
            sent: z.boolean().describe("True if at least one Telegram operator message succeeded"),
            skipped: z.boolean().describe("True if Telegram notification was skipped or disabled"),
            reason: z.string().optional().describe("Reason when skipped or transport failed"),
          })
          .describe("Best-effort Telegram Ops alert delivery status"),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    (args) =>
      runMcpTool(async () => {
        assertMcpScope(authCtx, "mcp:propose");
        const proposal = await stageChangeProposal(db, {
          workspaceId: authCtx.workspaceId,
          actorType: "remote_mcp",
          targetEntity: args.targetEntity,
          targetId: args.targetId,
          beforeJson: args.beforeJson,
          afterJson: args.afterJson,
          riskLevel: args.riskLevel,
        });

        let telegramAlert: { sent: boolean; skipped: boolean; reason?: string } = {
          sent: false,
          skipped: true,
          reason: "disabled",
        };

        if (args.notifyTelegram !== false) {
          try {
            const alertRes = await dispatchTelegramProposalAlert(db, {
              proposalId: proposal.id,
              transport: options?.onProposalDispatch,
              enableLiveTransport: process.env.TAPFLOW_LIVE_CHANNEL_SEND === "true",
            });
            telegramAlert = {
              sent: alertRes.sent,
              skipped: alertRes.skipped,
              ...(alertRes.reason ? { reason: alertRes.reason } : {}),
            };
          } catch {
            telegramAlert = {
              sent: false,
              skipped: true,
              reason: "telegram_dispatch_failed",
            };
          }
        }

        return formatJsonResult({
          proposal: serializeProposal(proposal),
          telegramAlert,
        });
      })
  );

  server.registerTool(
    "tapflow_approve_low_risk_proposal",
    {
      title: "Approve Low-Risk Proposal",
      description:
        "Remotely approve and apply ONLY a 'low_risk_copy' staged proposal. Enforces Dual Safe Gate: requires 'agency:approvals:write' scope, an Owner-minted token with allowLowRiskApprove=true, and live Owner role. Live catalog, flow publish, and billing proposals strictly require human approval in /dashboard/ai or Telegram Ops.",
      inputSchema: z.strictObject({
        proposalId: z
          .string()
          .trim()
          .min(1)
          .describe("ID of the staged pending_approval low_risk_copy proposal"),
      }),
      outputSchema: z.strictObject({
        proposal: ProposalOutputSchema,
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    ({ proposalId }) =>
      runMcpTool(async () => {
        assertMcpScope(authCtx, "agency:approvals:write");
        const applied = await approveAndApplyProposal(db, {
          workspaceId: authCtx.workspaceId,
          proposalId,
          actor: { kind: "remote_mcp", auth: authCtx },
        });
        return formatJsonResult({
          proposal: serializeProposal(applied),
        });
      })
  );

  return server;
}

function withNoStore(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Returns a sanitized 500 JSON-RPC error response with Cache-Control: no-store
 * so internal DB or transport failures never leak details.
 */
export function internalMcpErrorResponse(): Response {
  return withNoStore(
    Response.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal MCP server error",
        },
        id: null,
      },
      { status: 500 }
    )
  );
}

function checkMcpOrigin(req: Request): Response | null {
  const originHeader = req.headers.get("origin");
  if (originHeader === null) {
    return null;
  }

  const expectedOrigin = new URL(loadEnvConfig().appUrl).origin;
  const trimmed = originHeader.trim();
  let parsedOrigin: string | null = null;
  try {
    parsedOrigin = trimmed ? new URL(trimmed).origin : null;
  } catch {
    parsedOrigin = null;
  }

  if (!parsedOrigin || parsedOrigin !== expectedOrigin) {
    return withNoStore(
      Response.json(
        {
          jsonrpc: "2.0",
          error: { code: -32000, message: "Forbidden: invalid Origin header" },
          id: null,
        },
        { status: 403 }
      )
    );
  }

  return null;
}

function unauthorizedBearerResponse(): Response {
  return withNoStore(
    Response.json(
      {
        jsonrpc: "2.0",
        error: { code: -32001, message: "Unauthorized: valid MCP Bearer token required" },
        id: null,
      },
      {
        status: 401,
        headers: {
          "WWW-Authenticate": "Bearer",
        },
      }
    )
  );
}

async function consumeMcpRateLimit(db: TapFlowDb, tokenId: string): Promise<boolean> {
  const nowMs = Date.now();
  const windowCutoffMs = nowMs - MCP_RATE_LIMIT_WINDOW_MS;
  const key = `mcp:${tokenId}`;
  const id = `rl_${crypto.createHash("sha256").update(key, "utf8").digest("hex").slice(0, 24)}`;

  const [row] = await db
    .insert(rateLimit)
    .values({
      id,
      key,
      count: 1,
      lastRequest: nowMs,
    })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`CASE WHEN ${rateLimit.lastRequest} < ${windowCutoffMs} THEN 1 ELSE ${rateLimit.count} + 1 END`,
        lastRequest: sql`CASE WHEN ${rateLimit.lastRequest} < ${windowCutoffMs} THEN ${nowMs} ELSE ${rateLimit.lastRequest} END`,
      },
    })
    .returning();

  return (row?.count ?? 0) <= MCP_RATE_LIMIT_MAX;
}

/**
 * Handles stateless Streamable HTTP MCP v2 requests (`GET`, `POST`, `DELETE`) with:
 * - Browser Origin guard (`403` on mismatched or opaque `null` origins; CLI/no-Origin allowed)
 * - Strict `Authorization: Bearer tf_mcp_...` verification (cookie-immune -> `401` + `WWW-Authenticate: Bearer`)
 * - Atomic DB rate limiting in `ba_rate_limit` (`mcp:<tokenId>`, 60 req / 60s -> `429` + `Retry-After: 60`)
 * - Fresh per-request `McpServer` factory inside `createMcpHandler` (`responseMode: "json"`, `legacy: "stateless"`)
 * - Mandatory `Cache-Control: no-store` on every response
 */
export async function handleMcpHttpRequest(
  db: TapFlowDb,
  req: Request,
  options?: { onProposalDispatch?: OutboundTransportSink }
): Promise<Response> {
  try {
    const originRejection = checkMcpOrigin(req);
    if (originRejection) {
      return originRejection;
    }

    const authHeader = req.headers.get("authorization") ?? "";
    const match = BEARER_HEADER_RE.exec(authHeader.trim());
    const rawToken = match?.[1];
    if (!rawToken) {
      return unauthorizedBearerResponse();
    }

    const authCtx = await verifyMcpBearerToken(db, rawToken);
    if (!authCtx) {
      return unauthorizedBearerResponse();
    }

    const withinLimit = await consumeMcpRateLimit(db, authCtx.tokenId);
    if (!withinLimit) {
      return withNoStore(
        Response.json(
          {
            jsonrpc: "2.0",
            error: {
              code: -32029,
              message: "Rate limit exceeded. Retry after 60 seconds.",
            },
            id: null,
          },
          {
            status: 429,
            headers: {
              "Retry-After": "60",
            },
          }
        )
      );
    }

    const handler = createMcpHandler(
      () => createTapFlowMcpServer(db, authCtx, options),
      {
        responseMode: "json",
        legacy: "stateless",
        logger: {
          warn: (msg) => {
            if (typeof msg === "string" && msg.startsWith("responseMode: 'json'")) {
              return;
            }
            console.warn(msg);
          },
        },
      }
    );

    const response = await handler.fetch(req, {
      authInfo: {
        token: rawToken,
        clientId: authCtx.tokenId,
        scopes: authCtx.scopes,
        extra: {
          workspaceId: authCtx.workspaceId,
        },
      },
    });

    return withNoStore(response);
  } catch {
    return internalMcpErrorResponse();
  }
}
