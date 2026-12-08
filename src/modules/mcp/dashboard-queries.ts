import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { TapFlowDb } from "@/db";
import { automationFlows, automationRuns, products } from "@/db/schema";
import type { AutoDmStep } from "@/modules/automations/engine";
import { requireWorkspaceRole, type WorkspaceRole } from "@/modules/workspaces/rbac";
import { listWorkspaceProposals } from "./proposals";
import { getWorkspaceSummaryForMcp, type McpWorkspaceSummaryDto } from "./queries";
import { listMcpTokens } from "./tokens";
import type { ChangeProposalDto, MaskedMcpTokenDto } from "./types";

export interface DashboardAiLiveProductDto {
  id: string;
  slug: string;
  kind: string;
  title: string;
  description: string;
  priceMinor: number;
  compareAtMinor: number | null;
  currency: string;
  taxRateBps: number;
  status: string;
  sortOrder: number;
}

export interface DashboardAiFlowDto {
  id: string;
  name: string;
  channelScope: string;
  triggerRulesJson: {
    keywords: string[];
    fuzzyHinglish: boolean;
    excludeKeywords?: string[];
  };
  draftStepsJson: AutoDmStep[];
  liveStepsJson: AutoDmStep[] | null;
  status: string;
  hasDraftDiff: boolean;
  updatedAt: Date;
}

export interface DashboardAiSummaryWithRoleDto extends McpWorkspaceSummaryDto {
  actorRole: WorkspaceRole;
}

export interface DashboardAiControlStateDto {
  tokens: MaskedMcpTokenDto[];
  proposals: ChangeProposalDto[];
  summary: DashboardAiSummaryWithRoleDto;
  liveProducts: DashboardAiLiveProductDto[];
  flows: DashboardAiFlowDto[];
  recentRunsCount: number;
}

/**
 * Loads non-secret MCP token metadata, staged change proposals, workspace summary,
 * live products, AutoDM flows, and run counts for `/dashboard/ai` (`analyst`+ RBAC).
 * Strictly excludes `tokenHash`, plaintext tokens, and channel/payment secrets.
 */
export async function getDashboardAiControlState(
  db: TapFlowDb,
  userId: string,
  workspaceId: string
): Promise<DashboardAiControlStateDto> {
  const membership = await requireWorkspaceRole(db, userId, workspaceId, "analyst");

  const [tokens, proposalsPage, summary, liveProducts, flowRows, runCountRows] = await Promise.all([
    listMcpTokens(db, userId, workspaceId),
    listWorkspaceProposals(db, workspaceId, { status: "all", limit: 50, offset: 0 }),
    getWorkspaceSummaryForMcp(db, workspaceId),
    db
      .select({
        id: products.id,
        slug: products.slug,
        kind: products.kind,
        title: products.title,
        description: products.description,
        priceMinor: products.priceMinor,
        compareAtMinor: products.compareAtMinor,
        currency: products.currency,
        taxRateBps: products.taxRateBps,
        status: products.status,
        sortOrder: products.sortOrder,
      })
      .from(products)
      .where(and(eq(products.workspaceId, workspaceId), eq(products.status, "published")))
      .orderBy(asc(products.sortOrder), asc(products.createdAt), asc(products.id)),
    db
      .select({
        id: automationFlows.id,
        name: automationFlows.name,
        channelScope: automationFlows.channelScope,
        triggerRulesJson: automationFlows.triggerRulesJson,
        draftStepsJson: automationFlows.draftStepsJson,
        liveStepsJson: automationFlows.liveStepsJson,
        status: automationFlows.status,
        updatedAt: automationFlows.updatedAt,
      })
      .from(automationFlows)
      .where(eq(automationFlows.workspaceId, workspaceId))
      .orderBy(desc(automationFlows.updatedAt)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(automationRuns)
      .where(eq(automationRuns.workspaceId, workspaceId)),
  ]);

  const flows: DashboardAiFlowDto[] = flowRows.map((row) => {
    const draftSteps = Array.isArray(row.draftStepsJson)
      ? (row.draftStepsJson as AutoDmStep[])
      : [];
    const liveSteps = Array.isArray(row.liveStepsJson)
      ? (row.liveStepsJson as AutoDmStep[])
      : null;

    const hasDraftDiff =
      liveSteps === null || JSON.stringify(draftSteps) !== JSON.stringify(liveSteps);

    return {
      id: row.id,
      name: row.name,
      channelScope: row.channelScope,
      triggerRulesJson: row.triggerRulesJson,
      draftStepsJson: draftSteps,
      liveStepsJson: liveSteps,
      status: row.status,
      hasDraftDiff,
      updatedAt: row.updatedAt,
    };
  });

  return {
    tokens,
    proposals: proposalsPage.items,
    summary: {
      ...summary,
      actorRole: membership.role,
    },
    liveProducts,
    flows,
    recentRunsCount: Number(runCountRows[0]?.count ?? 0),
  };
}
