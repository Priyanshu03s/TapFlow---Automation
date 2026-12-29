"use server";

import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { nanoid } from "nanoid";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z, ZodError } from "zod";
import { getInitializedDb, type TapFlowDb } from "@/db";
import {
  automationFlows,
  channelConnections,
  orders,
  products,
} from "@/db/schema";
import { getAuth } from "@/lib/auth";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import {
  executeInboundAutomation,
  processDueDmJobs,
  type AutoDmStep,
  type ExecuteInboundAutomationResult,
  type ProcessDueDmJobsResult,
} from "@/modules/automations/engine";
import { dispatchTelegramUpiAlert } from "@/modules/automations/telegram-ops";
import type { MaskedChannelConnectionDto } from "@/modules/channels/types";
import {
  decryptChannelSecrets,
  hashChannelWebhookSecret,
  maskChannelConnection,
  mergeChannelSecrets,
} from "@/modules/channels/vault";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";

export type AutomationActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

const CHANNEL_KIND_VALUES = ["whatsapp", "instagram", "messenger", "telegram"] as const;
const CHANNEL_SCOPES = [
  "whatsapp",
  "instagram",
  "messenger",
  "telegram",
  "omnichannel",
] as const;

const SaveChannelConnectionSchema = z.object({
  channel: z.enum(CHANNEL_KIND_VALUES),
  externalAccountId: z.string().trim().min(1, "Account or bot ID is required").max(120),
  status: z.enum(["connected", "paused"]).default("connected"),
  accessToken: z.string().trim().max(2000).optional(),
  appSecret: z.string().trim().max(500).optional(),
  verifyToken: z.string().trim().max(500).optional(),
  botSecretToken: z.string().trim().max(500).optional(),
  operatorChatIds: z.array(z.number().int().positive()).max(20).optional(),
});

const StepSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("send_reply"),
    text: z.string().trim().min(1, "Reply message cannot be empty").max(2000),
  }),
  z.object({
    type: z.literal("attach_product_offer"),
    productId: z.string().trim().min(1, "Select a storefront offer"),
    secretDiscountBps: z.number().int().min(0).max(9500).optional(),
    secretExpiryMinutes: z.number().int().min(5).max(10_080).optional(),
  }),
  z.object({
    type: z.literal("capture_lead"),
  }),
  z.object({
    type: z.literal("delay_followup"),
    delayMinutes: z.number().int().min(1).max(43_200),
    text: z.string().trim().min(1, "Follow-up message cannot be empty").max(2000),
  }),
]);

const TRIGGER_SOURCES = [
  "post_reel_comment",
  "story_reply",
  "dm_message",
  "bot_command",
] as const;

const SaveFlowDraftSchema = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1, "Flow name is required").max(100),
  channelScope: z.enum(CHANNEL_SCOPES).default("omnichannel"),
  keywords: z
    .array(z.string().trim().min(1).max(60))
    .min(1, "Enter at least one trigger keyword")
    .max(25),
  fuzzyHinglish: z.boolean().default(true),
  excludeKeywords: z.array(z.string().trim().min(1).max(60)).max(25).optional(),
  triggerSource: z.enum(TRIGGER_SOURCES).optional(),
  postScope: z.enum(["any_post", "specific_post"]).optional(),
  postUrlOrId: z.string().trim().max(300).optional(),
  publicCommentReply: z.string().trim().max(300).optional(),
  steps: z.array(StepSchema).min(1, "Add at least one automation step").max(10),
});

const RunSimulatorSchema = z.object({
  flowId: z.string().trim().min(1).optional(),
  channel: z.enum(CHANNEL_KIND_VALUES).default("whatsapp"),
  inboundText: z.string().trim().min(1, "Enter a sample message to simulate").max(1000),
  contactRef: z.string().trim().max(80).optional(),
  triggerKind: z.enum(["dm_message", "comment_trigger"]).default("dm_message"),
});

export type SaveChannelConnectionInput = z.input<typeof SaveChannelConnectionSchema>;
export type SaveAutomationFlowDraftInput = z.input<typeof SaveFlowDraftSchema>;
export type RunShadowSimulatorInput = z.input<typeof RunSimulatorSchema>;

export interface SavedFlowSummaryDto {
  id: string;
  workspaceId: string;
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
  updatedAt: Date;
}

interface AuthorizedContext {
  db: TapFlowDb;
  userId: string;
}

async function runAutomationAction<T>(
  handler: (ctx: AuthorizedContext) => Promise<T>
): Promise<AutomationActionResult<T>> {
  try {
    const auth = await getAuth();
    const sessionData = await auth.api.getSession({
      headers: await headers(),
      query: { disableCookieCache: true },
    });
    if (!sessionData?.user || !sessionData.session) {
      return { ok: false, error: "Unauthorized: please sign in to continue" };
    }

    const db = await getInitializedDb();
    const data = await handler({ db, userId: sessionData.user.id });
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ZodError) {
      return { ok: false, error: error.issues[0]?.message ?? "Invalid input" };
    }
    if (error instanceof UserFacingError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

function revalidateAutomationPaths() {
  revalidatePath("/dashboard/channels");
  revalidatePath("/dashboard/automations");
  revalidatePath("/dashboard");
}

function normalizeTriggerKeywords(rawList: string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of rawList) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }
  return cleaned;
}

async function assertWorkspaceOffersExist(
  db: TapFlowDb,
  workspaceId: string,
  steps: AutoDmStep[]
): Promise<void> {
  const referencedIds = Array.from(
    new Set(
      steps
        .filter((s): s is Extract<AutoDmStep, { type: "attach_product_offer" }> =>
          s.type === "attach_product_offer"
        )
        .map((s) => s.productId)
    )
  );
  if (referencedIds.length === 0) return;

  const found = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.workspaceId, workspaceId), inArray(products.id, referencedIds)));

  if (found.length !== referencedIds.length) {
    throw new UserFacingError("Attached offer was not found in this workspace");
  }
}

/**
 * Saves or partially rotates encrypted channel credentials for an `agency_admin`+ member.
 * Strictly masks secrets in responses (`hasAccessToken`, `hasWebhookSecret` only).
 */
export async function saveChannelConnectionAction(
  workspaceId: string,
  rawInput: SaveChannelConnectionInput
): Promise<AutomationActionResult<MaskedChannelConnectionDto>> {
  return runAutomationAction(async ({ db, userId }) => {
    await requireWorkspaceRole(db, userId, workspaceId, "agency_admin");
    const input = SaveChannelConnectionSchema.parse(rawInput);

    const [existing] = await db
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
      .where(
        and(
          eq(channelConnections.workspaceId, workspaceId),
          eq(channelConnections.channel, input.channel)
        )
      )
      .limit(1);

    const env = loadEnvConfig();
    const nextCipher = mergeChannelSecrets(
      existing?.encryptedToken,
      {
        accessToken: input.accessToken,
        appSecret: input.appSecret,
        verifyToken: input.verifyToken,
        botSecretToken: input.botSecretToken,
        operatorChatIds: input.operatorChatIds,
      },
      env.encryptionKey
    );

    const explicitWebhookSecret =
      input.botSecretToken?.trim() ||
      input.verifyToken?.trim() ||
      input.appSecret?.trim() ||
      "";
    const nextWebhookHash = explicitWebhookSecret
      ? hashChannelWebhookSecret(explicitWebhookSecret)
      : existing?.webhookSecretHash ||
        crypto.createHash("sha256").update(`unconfigured:${nanoid(16)}`).digest("hex");

    const decryptedSummary = decryptChannelSecrets(nextCipher, env.encryptionKey);

    if (existing) {
      await db
        .update(channelConnections)
        .set({
          externalAccountId: input.externalAccountId,
          encryptedToken: nextCipher,
          webhookSecretHash: nextWebhookHash,
          status: input.status,
        })
        .where(eq(channelConnections.id, existing.id));

      revalidateAutomationPaths();
      return maskChannelConnection(
        {
          id: existing.id,
          workspaceId,
          channel: input.channel,
          externalAccountId: input.externalAccountId,
          encryptedToken: nextCipher,
          webhookSecretHash: nextWebhookHash,
          status: input.status,
          createdAt: existing.createdAt,
        },
        decryptedSummary
      );
    }

    const newId = `ch_${nanoid(16)}`;
    const createdAt = new Date();
    await db.insert(channelConnections).values({
      id: newId,
      workspaceId,
      channel: input.channel,
      externalAccountId: input.externalAccountId,
      encryptedToken: nextCipher,
      webhookSecretHash: nextWebhookHash,
      status: input.status,
      createdAt,
    });

    revalidateAutomationPaths();
    return maskChannelConnection(
      {
        id: newId,
        workspaceId,
        channel: input.channel,
        externalAccountId: input.externalAccountId,
        encryptedToken: nextCipher,
        webhookSecretHash: nextWebhookHash,
        status: input.status,
        createdAt,
      },
      decryptedSummary
    );
  });
}

/**
 * Creates or updates an AutoDM flow's draft configuration (`draftStepsJson` + `triggerRulesJson`)
 * without altering existing `liveStepsJson` or live publish state (`editor`+ RBAC).
 */
export async function saveAutomationFlowDraftAction(
  workspaceId: string,
  rawInput: SaveAutomationFlowDraftInput
): Promise<AutomationActionResult<SavedFlowSummaryDto>> {
  return runAutomationAction(async ({ db, userId }) => {
    await requireWorkspaceRole(db, userId, workspaceId, "editor");
    const input = SaveFlowDraftSchema.parse(rawInput);

    const keywords = normalizeTriggerKeywords(input.keywords);
    if (keywords.length === 0) {
      throw new UserFacingError("Enter at least one valid trigger keyword");
    }
    const excludeKeywords = input.excludeKeywords
      ? normalizeTriggerKeywords(input.excludeKeywords)
      : undefined;

    await assertWorkspaceOffersExist(db, workspaceId, input.steps);

    const triggerRules = {
      keywords,
      fuzzyHinglish: input.fuzzyHinglish,
      ...(excludeKeywords && excludeKeywords.length > 0 ? { excludeKeywords } : {}),
      ...(input.triggerSource ? { triggerSource: input.triggerSource } : {}),
      ...(input.postScope ? { postScope: input.postScope } : {}),
      ...(input.postUrlOrId?.trim() ? { postUrlOrId: input.postUrlOrId.trim() } : {}),
      ...(input.publicCommentReply?.trim()
        ? { publicCommentReply: input.publicCommentReply.trim() }
        : {}),
    };

    const now = new Date();

    if (input.id) {
      const [existing] = await db
        .select({
          id: automationFlows.id,
          liveStepsJson: automationFlows.liveStepsJson,
          status: automationFlows.status,
        })
        .from(automationFlows)
        .where(
          and(eq(automationFlows.id, input.id), eq(automationFlows.workspaceId, workspaceId))
        )
        .limit(1);

      if (!existing) {
        throw new UserFacingError("Automation flow not found");
      }

      await db
        .update(automationFlows)
        .set({
          name: input.name,
          channelScope: input.channelScope,
          triggerRulesJson: triggerRules,
          draftStepsJson: input.steps,
          updatedAt: now,
        })
        .where(eq(automationFlows.id, existing.id));

      revalidateAutomationPaths();
      return {
        id: existing.id,
        workspaceId,
        name: input.name,
        channelScope: input.channelScope,
        triggerRulesJson: triggerRules,
        draftStepsJson: input.steps,
        liveStepsJson: (existing.liveStepsJson as AutoDmStep[] | null) ?? null,
        status: existing.status,
        updatedAt: now,
      };
    }

    const newFlowId = `af_${nanoid(16)}`;
    await db.insert(automationFlows).values({
      id: newFlowId,
      workspaceId,
      name: input.name,
      channelScope: input.channelScope,
      triggerType: "dm_keyword",
      triggerRulesJson: triggerRules,
      draftStepsJson: input.steps,
      liveStepsJson: null,
      status: "draft",
      updatedAt: now,
    });

    revalidateAutomationPaths();
    return {
      id: newFlowId,
      workspaceId,
      name: input.name,
      channelScope: input.channelScope,
      triggerRulesJson: triggerRules,
      draftStepsJson: input.steps,
      liveStepsJson: null,
      status: "draft",
      updatedAt: now,
    };
  });
}

/**
 * Publishes `draftStepsJson -> liveStepsJson` (or pauses live flow) for an `editor`+ member.
 */
export async function publishAutomationFlowAction(
  workspaceId: string,
  flowId: string,
  nextStatus: "live" | "paused" = "live"
): Promise<AutomationActionResult<SavedFlowSummaryDto>> {
  return runAutomationAction(async ({ db, userId }) => {
    await requireWorkspaceRole(db, userId, workspaceId, "editor");
    if (nextStatus !== "live" && nextStatus !== "paused") {
      throw new UserFacingError("Invalid flow status");
    }

    const [existing] = await db
      .select({
        id: automationFlows.id,
        name: automationFlows.name,
        channelScope: automationFlows.channelScope,
        triggerRulesJson: automationFlows.triggerRulesJson,
        draftStepsJson: automationFlows.draftStepsJson,
        liveStepsJson: automationFlows.liveStepsJson,
      })
      .from(automationFlows)
      .where(and(eq(automationFlows.id, flowId), eq(automationFlows.workspaceId, workspaceId)))
      .limit(1);

    if (!existing) {
      throw new UserFacingError("Automation flow not found");
    }

    const draftSteps = Array.isArray(existing.draftStepsJson)
      ? (existing.draftStepsJson as AutoDmStep[])
      : [];
    if (nextStatus === "live" && draftSteps.length === 0) {
      throw new UserFacingError("Add at least one step before publishing live");
    }

    const nextLiveSteps =
      nextStatus === "live" ? draftSteps : (existing.liveStepsJson as AutoDmStep[] | null);
    const updatedAt = new Date();

    await db
      .update(automationFlows)
      .set({
        liveStepsJson: nextLiveSteps,
        status: nextStatus,
        updatedAt,
      })
      .where(eq(automationFlows.id, existing.id));

    revalidateAutomationPaths();
    return {
      id: existing.id,
      workspaceId,
      name: existing.name,
      channelScope: existing.channelScope,
      triggerRulesJson: existing.triggerRulesJson,
      draftStepsJson: draftSteps,
      liveStepsJson: nextLiveSteps,
      status: nextStatus,
      updatedAt,
    };
  });
}

/**
 * Executes a non-destructive Shadow Dry-Run comparing `draftStepsJson` vs `liveStepsJson` side by side (`analyst`+).
 */
export async function runShadowSimulatorAction(
  workspaceId: string,
  rawInput: RunShadowSimulatorInput
): Promise<
  AutomationActionResult<Extract<ExecuteInboundAutomationResult, { mode: "dry_run_shadow" }>>
> {
  return runAutomationAction(async ({ db, userId }) => {
    await requireWorkspaceRole(db, userId, workspaceId, "analyst");
    const input = RunSimulatorSchema.parse(rawInput);

    const result = await executeInboundAutomation(db, {
      workspaceId,
      flowId: input.flowId,
      mode: "dry_run_shadow",
      event: {
        channel: input.channel,
        externalMessageId: `sim_msg_${nanoid(12)}`,
        contactRef: input.contactRef?.trim() || "preview_follower",
        text: input.inboundText,
        triggerKind: input.triggerKind,
        timestampEpoch: Math.floor(Date.now() / 1000),
      },
    });

    if (result.mode !== "dry_run_shadow") {
      throw new UserFacingError("Unexpected simulation mode response");
    }

    revalidatePath("/dashboard/automations");
    return result;
  });
}

/**
 * Processes due `dm_jobs` queued for a workspace (`editor`+).
 */
export async function processWorkspaceDueJobsAction(
  workspaceId: string
): Promise<AutomationActionResult<ProcessDueDmJobsResult>> {
  return runAutomationAction(async ({ db, userId }) => {
    await requireWorkspaceRole(db, userId, workspaceId, "editor");
    const result = await processDueDmJobs(db, {
      workspaceId,
      limit: 25,
      enableLiveTransport: process.env.TAPFLOW_LIVE_CHANNEL_SEND === "true",
    });
    revalidatePath("/dashboard/automations");
    return result;
  });
}

/**
 * Dispatches an operator UPI verification alert via connected Telegram Ops bot (`editor`+).
 */
export async function sendTelegramUpiAlertAction(
  workspaceId: string,
  orderId: string
): Promise<
  AutomationActionResult<{
    sent: boolean;
    skipped: boolean;
    reason?: string;
    recipientCount: number;
  }>
> {
  return runAutomationAction(async ({ db, userId }) => {
    await requireWorkspaceRole(db, userId, workspaceId, "editor");

    const [orderRow] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.workspaceId, workspaceId)))
      .limit(1);

    if (!orderRow) {
      throw new UserFacingError("Order not found in this workspace");
    }

    const res = await dispatchTelegramUpiAlert(db, {
      orderId,
      enableLiveTransport: process.env.TAPFLOW_LIVE_CHANNEL_SEND === "true",
    });

    return {
      sent: res.sent,
      skipped: res.skipped,
      reason: res.reason,
      recipientCount: res.recipientCount,
    };
  });
}
