import { and, desc, eq } from "drizzle-orm";
import type { TapFlowDb } from "@/db";
import {
  automationFlows,
  automationRuns,
  channelConnections,
  dmJobs,
  leads,
  products,
} from "@/db/schema";
import { loadEnvConfig } from "@/lib/env";
import type { AutoDmStep } from "@/modules/automations/engine";
import type { MaskedChannelConnectionDto } from "@/modules/channels/types";
import { decryptChannelSecrets, maskChannelConnection } from "@/modules/channels/vault";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";

const MAX_RECENT_ITEMS = 30;

export interface DashboardFlowDto {
  id: string;
  workspaceId: string;
  name: string;
  channelScope: string;
  triggerRulesJson: {
    keywords: string[];
    fuzzyHinglish: boolean;
    excludeKeywords?: string[];
    triggerSource?: "post_reel_comment" | "story_reply" | "dm_message" | "bot_command";
    postScope?: "any_post" | "specific_post";
    postUrlOrId?: string;
    publicCommentReply?: string;
  };
  draftStepsJson: AutoDmStep[];
  liveStepsJson: AutoDmStep[] | null;
  status: string;
  hasDraftDiff: boolean;
  updatedAt: Date;
}

export interface DashboardRunDto {
  id: string;
  flowId: string;
  channel: string;
  externalMessageId: string;
  contactRef: string;
  status: string;
  isSimulation: boolean;
  stepLogJson: Array<Record<string, unknown>>;
  createdAt: Date;
}

export interface DashboardDmJobDto {
  id: string;
  jobType: string;
  status: string;
  runAt: Date;
  createdAt: Date;
}

export interface DashboardLeadDto {
  id: string;
  email: string | null;
  phone: string | null;
  sourceChannel: string;
  createdAt: Date;
}

export interface DashboardOfferOptionDto {
  id: string;
  title: string;
  slug: string;
  priceMinor: number;
  currency: string;
}

export interface DashboardAutomationsStateDto {
  flows: DashboardFlowDto[];
  recentRuns: DashboardRunDto[];
  dmJobs: DashboardDmJobDto[];
  leads: DashboardLeadDto[];
  publishedProducts: DashboardOfferOptionDto[];
  connections: MaskedChannelConnectionDto[];
}

/**
 * Reads masked channel connection statuses for a workspace after enforcing `analyst`+ RBAC.
 * Strictly strips plaintext tokens and ciphertext from UI DTOs.
 */
export async function getDashboardChannelsState(
  db: TapFlowDb,
  userId: string,
  workspaceId: string
): Promise<MaskedChannelConnectionDto[]> {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");

  const rows = await db
    .select({
      id: channelConnections.id,
      workspaceId: channelConnections.workspaceId,
      channel: channelConnections.channel,
      externalAccountId: channelConnections.externalAccountId,
      encryptedToken: channelConnections.encryptedToken,
      webhookSecretHash: channelConnections.webhookSecretHash,
      status: channelConnections.status,
      createdAt: channelConnections.createdAt,
    })
    .from(channelConnections)
    .where(eq(channelConnections.workspaceId, workspaceId));

  const env = loadEnvConfig();
  return rows.map((row) => {
    try {
      const decrypted = decryptChannelSecrets(row.encryptedToken, env.encryptionKey);
      return maskChannelConnection(row, decrypted);
    } catch {
      return maskChannelConnection(row, {});
    }
  });
}

/**
 * Reads AutoDM flows (with `hasDraftDiff`), recent execution logs, `dm_jobs`, leads,
 * and published product choices for `/dashboard/automations` (`analyst`+ RBAC).
 */
export async function getDashboardAutomationsState(
  db: TapFlowDb,
  userId: string,
  workspaceId: string
): Promise<DashboardAutomationsStateDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");

  const [flowRows, runRows, jobRows, leadRows, productRows, connections] = await Promise.all([
    db
      .select({
        id: automationFlows.id,
        workspaceId: automationFlows.workspaceId,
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
      .select({
        id: automationRuns.id,
        flowId: automationRuns.flowId,
        channel: automationRuns.channel,
        externalMessageId: automationRuns.externalMessageId,
        contactRef: automationRuns.contactRef,
        status: automationRuns.status,
        isSimulation: automationRuns.isSimulation,
        stepLogJson: automationRuns.stepLogJson,
        createdAt: automationRuns.createdAt,
      })
      .from(automationRuns)
      .where(eq(automationRuns.workspaceId, workspaceId))
      .orderBy(desc(automationRuns.createdAt))
      .limit(MAX_RECENT_ITEMS),
    db
      .select({
        id: dmJobs.id,
        jobType: dmJobs.jobType,
        status: dmJobs.status,
        runAt: dmJobs.runAt,
        createdAt: dmJobs.createdAt,
      })
      .from(dmJobs)
      .where(eq(dmJobs.workspaceId, workspaceId))
      .orderBy(desc(dmJobs.createdAt))
      .limit(MAX_RECENT_ITEMS),
    db
      .select({
        id: leads.id,
        email: leads.email,
        phone: leads.phone,
        sourceChannel: leads.sourceChannel,
        createdAt: leads.createdAt,
      })
      .from(leads)
      .where(eq(leads.workspaceId, workspaceId))
      .orderBy(desc(leads.createdAt))
      .limit(20),
    db
      .select({
        id: products.id,
        title: products.title,
        slug: products.slug,
        priceMinor: products.priceMinor,
        currency: products.currency,
      })
      .from(products)
      .where(and(eq(products.workspaceId, workspaceId), eq(products.status, "published"))),
    getDashboardChannelsState(db, userId, workspaceId),
  ]);

  const flows: DashboardFlowDto[] = flowRows.map((row) => {
    const draftSteps = Array.isArray(row.draftStepsJson)
      ? (row.draftStepsJson as AutoDmStep[])
      : [];
    const liveSteps = Array.isArray(row.liveStepsJson)
      ? (row.liveStepsJson as AutoDmStep[])
      : null;

    const hasDraftDiff =
      liveSteps === null || JSON.stringify(draftSteps) !== JSON.stringify(liveSteps);

    return {
      ...row,
      draftStepsJson: draftSteps,
      liveStepsJson: liveSteps,
      hasDraftDiff,
    };
  });

  return {
    flows,
    recentRuns: runRows,
    dmJobs: jobRows,
    leads: leadRows,
    publishedProducts: productRows,
    connections,
  };
}
