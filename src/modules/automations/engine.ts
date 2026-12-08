import { and, asc, desc, eq, inArray, lte, or } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import {
  automationFlows,
  automationRuns,
  channelConnections,
  dmJobs,
  leads,
  orders,
  products,
  workspaces,
} from "@/db/schema";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { recordAttributionTouch } from "@/modules/attribution";
import {
  buildAutoDmReplyText,
  extractContactLead,
  matchFlowWithClassifier,
  type ExtractedLead,
  type InboundClassifier,
  type MatchResult,
} from "@/modules/automations/matcher";
import {
  dispatchChannelReply,
  isWithinMetaCustomerWindow,
} from "@/modules/channels/adapters";
import type {
  ChannelKind,
  InboundChannelEvent,
  InboundTriggerKind,
  OutboundSendResult,
  OutboundTransportSink,
} from "@/modules/channels/types";
import { decryptChannelSecrets } from "@/modules/channels/vault";
import { createSecretOfferToken, type SupportedCurrency } from "@/modules/commerce/pricing-tax";
import { createEmailSender } from "@/modules/email";

const BPS_SCALE = 10_000;
const DEFAULT_SECRET_EXPIRY_MINUTES = 60;
const DEFAULT_JOB_BATCH_LIMIT = 25;
const MAX_JOB_BATCH_LIMIT = 100;
const META_CHANNELS = new Set<ChannelKind>(["whatsapp", "instagram", "messenger"]);

const SendReplyStepSchema = z.object({
  type: z.literal("send_reply"),
  text: z.string(),
});

const AttachProductOfferStepSchema = z.object({
  type: z.literal("attach_product_offer"),
  productId: z.string().trim().min(1),
  secretDiscountBps: z.number().int().min(0).max(BPS_SCALE).optional(),
  secretExpiryMinutes: z.number().int().min(1).max(10_080).optional(),
});

const CaptureLeadStepSchema = z.object({
  type: z.literal("capture_lead"),
});

const DelayFollowupStepSchema = z.object({
  type: z.literal("delay_followup"),
  delayMinutes: z.number().int().min(1).max(43_200),
  text: z.string(),
});

const AutoDmStepSchema = z.discriminatedUnion("type", [
  SendReplyStepSchema,
  AttachProductOfferStepSchema,
  CaptureLeadStepSchema,
  DelayFollowupStepSchema,
]);

export type AutoDmStep = z.infer<typeof AutoDmStepSchema>;

export interface ExecuteInboundAutomationInput {
  workspaceId: string;
  event: InboundChannelEvent;
  mode: "live" | "dry_run_shadow";
  flowId?: string;
  transport?: OutboundTransportSink;
  enableLiveTransport?: boolean;
  nowEpoch?: number;
  classifier?: InboundClassifier;
}

export interface ShadowStepPreview {
  steps: AutoDmStep[];
  replyText: string | null;
  wouldAttachProductId: string | null;
  wouldMintSecretDiscountBps: number | null;
  wouldCaptureLead: ExtractedLead | null;
  wouldScheduleFollowups: Array<{ delayMinutes: number; text: string }>;
  windowAllowed: boolean;
}

export type ExecuteInboundAutomationResult =
  | {
      mode: "dry_run_shadow";
      flowId: string | null;
      runId: string | null;
      draftPreview: ShadowStepPreview | null;
      livePreview: ShadowStepPreview | null;
      diffChanged: boolean;
      matchResult: MatchResult;
    }
  | {
      mode: "live";
      deduplicated: boolean;
      skipped: boolean;
      reason?: "no_match" | "stop_word" | "window_expired" | "duplicate_event";
      flowId?: string;
      runId?: string;
      status?: string;
      replyText?: string | null;
      sendResult?: OutboundSendResult;
      matchResult: MatchResult;
    };

export interface ProcessDueDmJobsOptions {
  now?: Date;
  workspaceId?: string;
  limit?: number;
  emailSender?: ReturnType<typeof createEmailSender>;
  transport?: OutboundTransportSink;
  enableLiveTransport?: boolean;
}

export interface ProcessedDmJobOutcome {
  id: string;
  jobType: string;
  status: "done" | "cancelled" | "failed" | "window_expired";
  reason?: string;
}

export interface ProcessDueDmJobsResult {
  processed: number;
  done: number;
  cancelled: number;
  failed: number;
  jobs: ProcessedDmJobOutcome[];
}

interface OfferAttachmentContext {
  productId: string;
  offerTitle: string;
  productLink: string;
  secretOfferUrl: string | null;
  attributionTouchId: string | null;
  secretDiscountBps: number | null;
}

function noMatchResult(): MatchResult {
  return {
    matched: false,
    matchType: "none",
    matchedKeyword: null,
    blockedByStopWord: null,
    confidence: 0,
  };
}

function isMetaWindowRestricted(channel: ChannelKind, triggerKind: InboundTriggerKind): boolean {
  return META_CHANNELS.has(channel) && triggerKind !== "comment_trigger";
}

function parseAutoDmSteps(rawSteps: unknown): AutoDmStep[] {
  if (!Array.isArray(rawSteps)) return [];
  const parsed: AutoDmStep[] = [];
  for (const item of rawSteps) {
    const res = AutoDmStepSchema.safeParse(item);
    if (res.success) {
      parsed.push(res.data);
    }
  }
  return parsed;
}

function matchTypePriority(matchType: MatchResult["matchType"]): number {
  switch (matchType) {
    case "exact":
      return 3;
    case "hinglish_fuzzy":
      return 2;
    case "classifier":
      return 1;
    default:
      return 0;
  }
}

function buildStorefrontOfferUrls(params: {
  appUrl: string;
  workspaceHandle: string;
  productSlug: string;
  tfAttrToken?: string | null;
  secretToken?: string | null;
}): { productLink: string; secretOfferUrl: string | null } {
  const base = new URL(`/@${params.workspaceHandle}`, params.appUrl);
  base.searchParams.set("product", params.productSlug);
  if (params.tfAttrToken) {
    base.searchParams.set("tf_attr", params.tfAttrToken);
  }
  const productLink = base.toString();

  if (!params.secretToken) {
    return { productLink, secretOfferUrl: null };
  }

  const secretUrl = new URL(productLink);
  secretUrl.searchParams.set("dm_secret", params.secretToken);
  return { productLink, secretOfferUrl: secretUrl.toString() };
}

function mintProductSecretToken(params: {
  product: { id: string; priceMinor: number; currency: string };
  discountBps: number;
  expiryMinutes?: number;
  nowEpoch: number;
  authSecret: string;
}): string | null {
  if (params.discountBps <= 0) return null;
  const offerMinor =
    params.product.priceMinor -
    Math.floor((params.product.priceMinor * params.discountBps) / BPS_SCALE);
  const currency: SupportedCurrency = params.product.currency === "USD" ? "USD" : "INR";
  const expiryMinutes = params.expiryMinutes ?? DEFAULT_SECRET_EXPIRY_MINUTES;
  return createSecretOfferToken(
    {
      productId: params.product.id,
      offerMinor,
      currency,
      expiresAtEpoch: params.nowEpoch + expiryMinutes * 60,
    },
    params.authSecret
  );
}

function compileFollowupReplyText(
  template: string,
  contactRef: string,
  attachContext: OfferAttachmentContext | null
): string {
  return buildAutoDmReplyText({
    template,
    contactRef,
    productLink: attachContext?.productLink ?? null,
    secretOfferUrl:
      attachContext?.secretOfferUrl && template.includes("{{secret_link}}")
        ? attachContext.secretOfferUrl
        : null,
    offerTitle: attachContext?.offerTitle ?? null,
  });
}

function redactDmSecretString(value: string): string {
  return value
    .replace(/([?&]dm_secret=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/\bdm1\.[A-Za-z0-9_-]+\.[0-9a-fA-F]{64}\b/g, "dm1.[REDACTED]");
}

function redactStepLogValue(value: unknown): unknown {
  if (typeof value === "string") {
    return redactDmSecretString(value);
  }
  if (Array.isArray(value)) {
    return value.map(redactStepLogValue);
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactStepLogValue(v);
    }
    return out;
  }
  return value;
}

function redactStepLogs(logs: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  return logs.map((entry) => redactStepLogValue(entry) as Record<string, unknown>);
}

async function loadPublishedWorkspaceProduct(
  db: TapFlowDb,
  workspaceId: string,
  productId: string
) {
  const [product] = await db
    .select({
      id: products.id,
      slug: products.slug,
      title: products.title,
      priceMinor: products.priceMinor,
      currency: products.currency,
      status: products.status,
    })
    .from(products)
    .where(
      and(
        eq(products.id, productId),
        eq(products.workspaceId, workspaceId),
        eq(products.status, "published")
      )
    )
    .limit(1);

  return product ?? null;
}

async function buildShadowPreview(params: {
  db: TapFlowDb;
  workspaceId: string;
  workspaceHandle: string;
  appUrl: string;
  event: InboundChannelEvent;
  steps: AutoDmStep[];
  matchResult: MatchResult;
  windowAllowed: boolean;
}): Promise<ShadowStepPreview> {
  const { steps, event } = params;
  let attachContext: OfferAttachmentContext | null = null;
  let wouldMintSecretDiscountBps: number | null = null;
  let wouldAttachProductId: string | null = null;

  for (const step of steps) {
    if (step.type !== "attach_product_offer") continue;
    const product = await loadPublishedWorkspaceProduct(
      params.db,
      params.workspaceId,
      step.productId
    );
    if (!product) continue;

    wouldAttachProductId = product.id;
    const discountBps = step.secretDiscountBps ?? 0;
    if (discountBps > 0) {
      wouldMintSecretDiscountBps = discountBps;
    }
    // Never mint a real checkout-redeemable `dm1.*` token during dry_run_shadow previews.
    const secretToken = discountBps > 0 ? "sim_secret_preview" : null;

    const { productLink, secretOfferUrl } = buildStorefrontOfferUrls({
      appUrl: params.appUrl,
      workspaceHandle: params.workspaceHandle,
      productSlug: product.slug,
      tfAttrToken: "sim_attr_preview",
      secretToken,
    });

    attachContext = {
      productId: product.id,
      offerTitle: product.title,
      productLink,
      secretOfferUrl,
      attributionTouchId: null,
      secretDiscountBps: discountBps > 0 ? discountBps : null,
    };
    break;
  }

  const replyTexts: string[] = [];
  let wouldCaptureLead: ExtractedLead | null = null;
  const wouldScheduleFollowups: Array<{ delayMinutes: number; text: string }> = [];

  for (const step of steps) {
    if (step.type === "send_reply") {
      replyTexts.push(
        buildAutoDmReplyText({
          template: step.text,
          contactRef: event.contactRef,
          productLink: attachContext?.productLink ?? null,
          secretOfferUrl: attachContext?.secretOfferUrl ?? null,
          offerTitle: attachContext?.offerTitle ?? null,
        })
      );
    } else if (step.type === "capture_lead") {
      const extracted = extractContactLead(event.text);
      if (extracted.email || extracted.phone) {
        wouldCaptureLead = extracted;
      }
    } else if (step.type === "delay_followup") {
      wouldScheduleFollowups.push({
        delayMinutes: step.delayMinutes,
        text: compileFollowupReplyText(step.text, event.contactRef, attachContext),
      });
    }
  }

  return {
    steps,
    replyText: replyTexts.length > 0 ? replyTexts.join("\n\n") : null,
    wouldAttachProductId,
    wouldMintSecretDiscountBps,
    wouldCaptureLead,
    wouldScheduleFollowups,
    windowAllowed: params.windowAllowed,
  };
}

function arePreviewsDifferent(
  draftPreview: ShadowStepPreview,
  livePreview: ShadowStepPreview
): boolean {
  return (
    draftPreview.replyText !== livePreview.replyText ||
    draftPreview.wouldAttachProductId !== livePreview.wouldAttachProductId ||
    draftPreview.wouldMintSecretDiscountBps !== livePreview.wouldMintSecretDiscountBps ||
    JSON.stringify(draftPreview.wouldCaptureLead) !== JSON.stringify(livePreview.wouldCaptureLead) ||
    JSON.stringify(draftPreview.wouldScheduleFollowups) !==
      JSON.stringify(livePreview.wouldScheduleFollowups) ||
    JSON.stringify(draftPreview.steps) !== JSON.stringify(livePreview.steps)
  );
}

async function selectCandidateFlows(
  db: TapFlowDb,
  params: {
    workspaceId: string;
    channel: ChannelKind;
    flowId?: string;
    liveOnly: boolean;
  }
) {
  const conditions = [
    eq(automationFlows.workspaceId, params.workspaceId),
    or(
      eq(automationFlows.channelScope, params.channel),
      eq(automationFlows.channelScope, "omnichannel")
    ),
  ];

  if (params.flowId) {
    conditions.push(eq(automationFlows.id, params.flowId));
  }
  if (params.liveOnly) {
    conditions.push(eq(automationFlows.status, "live"));
  }

  return db
    .select()
    .from(automationFlows)
    .where(and(...conditions))
    .orderBy(desc(automationFlows.updatedAt), asc(automationFlows.id));
}

async function findBestMatchingFlow(params: {
  flows: Array<typeof automationFlows.$inferSelect>;
  event: InboundChannelEvent;
  classifier?: InboundClassifier;
  requireLiveSteps: boolean;
}) {
  let best: {
    flow: typeof automationFlows.$inferSelect;
    matchResult: MatchResult;
  } | null = null;
  let stopWordResult: MatchResult | null = null;

  for (const flow of params.flows) {
    if (params.requireLiveSteps && parseAutoDmSteps(flow.liveStepsJson).length === 0) {
      continue;
    }

    const matchResult = await matchFlowWithClassifier({
      text: params.event.text,
      keywords: flow.triggerRulesJson.keywords ?? [],
      fuzzyHinglish: Boolean(flow.triggerRulesJson.fuzzyHinglish),
      excludeKeywords: flow.triggerRulesJson.excludeKeywords,
      classifier: params.classifier,
    });

    if (matchResult.matchType === "stop_word") {
      stopWordResult ??= matchResult;
      continue;
    }

    if (!matchResult.matched) {
      continue;
    }

    if (!best) {
      best = { flow, matchResult };
      continue;
    }

    const currRank = matchTypePriority(matchResult.matchType);
    const bestRank = matchTypePriority(best.matchResult.matchType);
    const currSpecific = flow.channelScope === params.event.channel ? 1 : 0;
    const bestSpecific = best.flow.channelScope === params.event.channel ? 1 : 0;

    if (
      currRank > bestRank ||
      (currRank === bestRank && currSpecific > bestSpecific) ||
      (currRank === bestRank &&
        currSpecific === bestSpecific &&
        matchResult.confidence > best.matchResult.confidence)
    ) {
      best = { flow, matchResult };
    }
  }

  return { best, stopWordResult };
}

async function resolveWorkspaceChannelConnection(
  db: TapFlowDb,
  workspaceId: string,
  channel: ChannelKind,
  enableLiveTransport: boolean | undefined,
  encryptionKey: string
): Promise<{ externalAccountId: string; accessToken?: string }> {
  const [conn] = await db
    .select({
      externalAccountId: channelConnections.externalAccountId,
      encryptedToken: channelConnections.encryptedToken,
    })
    .from(channelConnections)
    .where(
      and(
        eq(channelConnections.workspaceId, workspaceId),
        eq(channelConnections.channel, channel),
        eq(channelConnections.status, "connected")
      )
    )
    .limit(1);

  let accessToken: string | undefined;
  if (enableLiveTransport && conn?.encryptedToken) {
    const decrypted = decryptChannelSecrets(conn.encryptedToken, encryptionKey);
    accessToken = decrypted.accessToken;
  }

  return {
    externalAccountId: conn?.externalAccountId ?? `dev_${workspaceId}`,
    accessToken,
  };
}

/**
 * Executes an inbound channel webhook event through either the isolated `dry_run_shadow` simulator
 * (evaluating `draftStepsJson` vs `liveStepsJson` with zero external side effects) or `live` execution
 * (atomic deduplication, Meta 24h customer-window guard, attribution, secret offers, lead capture, and `dm_jobs`).
 */
export async function executeInboundAutomation(
  db: TapFlowDb,
  input: ExecuteInboundAutomationInput
): Promise<ExecuteInboundAutomationResult> {
  const workspaceId = input.workspaceId.trim();
  if (!workspaceId) {
    throw new UserFacingError("Workspace ID is required");
  }

  const [workspace] = await db
    .select({ id: workspaces.id, handle: workspaces.handle })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!workspace) {
    throw new UserFacingError("Workspace not found");
  }

  const env = loadEnvConfig();
  const nowEpoch = input.nowEpoch ?? Math.floor(Date.now() / 1000);
  const windowAllowed =
    !isMetaWindowRestricted(input.event.channel, input.event.triggerKind) ||
    isWithinMetaCustomerWindow(input.event.timestampEpoch, nowEpoch);

  if (input.mode === "dry_run_shadow") {
    let targetFlow: typeof automationFlows.$inferSelect | undefined;
    let matchResult = noMatchResult();

    if (input.flowId) {
      const [explicit] = await db
        .select()
        .from(automationFlows)
        .where(
          and(
            eq(automationFlows.id, input.flowId),
            eq(automationFlows.workspaceId, workspaceId)
          )
        )
        .limit(1);

      if (!explicit) {
        throw new UserFacingError("Automation flow not found");
      }
      targetFlow = explicit;
      matchResult = await matchFlowWithClassifier({
        text: input.event.text,
        keywords: explicit.triggerRulesJson.keywords ?? [],
        fuzzyHinglish: Boolean(explicit.triggerRulesJson.fuzzyHinglish),
        excludeKeywords: explicit.triggerRulesJson.excludeKeywords,
        classifier: input.classifier,
      });
    } else {
      const candidates = await selectCandidateFlows(db, {
        workspaceId,
        channel: input.event.channel,
        liveOnly: false,
      });
      const selection = await findBestMatchingFlow({
        flows: candidates,
        event: input.event,
        classifier: input.classifier,
        requireLiveSteps: false,
      });
      if (selection.best) {
        targetFlow = selection.best.flow;
        matchResult = selection.best.matchResult;
      } else if (selection.stopWordResult) {
        matchResult = selection.stopWordResult;
      }
    }

    if (!targetFlow) {
      return {
        mode: "dry_run_shadow",
        flowId: null,
        runId: null,
        draftPreview: null,
        livePreview: null,
        diffChanged: false,
        matchResult,
      };
    }

    const draftSteps = parseAutoDmSteps(targetFlow.draftStepsJson);
    const liveSteps = parseAutoDmSteps(targetFlow.liveStepsJson);

    const [draftPreview, livePreview] = await Promise.all([
      buildShadowPreview({
        db,
        workspaceId,
        workspaceHandle: workspace.handle,
        appUrl: env.appUrl,
        event: input.event,
        steps: draftSteps,
        matchResult,
        windowAllowed,
      }),
      buildShadowPreview({
        db,
        workspaceId,
        workspaceHandle: workspace.handle,
        appUrl: env.appUrl,
        event: input.event,
        steps: liveSteps,
        matchResult,
        windowAllowed,
      }),
    ]);

    const diffChanged = arePreviewsDifferent(draftPreview, livePreview);
    const runId = `run_${nanoid(16)}`;
    const simExternalMsgId = `sim_${nanoid(14)}`;
    const simStatus = !matchResult.matched
      ? matchResult.matchType === "stop_word"
        ? "stopped"
        : "no_match"
      : windowAllowed
        ? "simulated"
        : "window_expired";

    await db.insert(automationRuns).values({
      id: runId,
      flowId: targetFlow.id,
      workspaceId,
      channel: input.event.channel,
      externalMessageId: simExternalMsgId,
      contactRef: input.event.contactRef,
      status: simStatus,
      isSimulation: true,
      stepLogJson: redactStepLogs([
        {
          type: "shadow_simulation",
          matchResult,
          windowAllowed,
          diffChanged,
          draftReplyText: draftPreview.replyText,
          liveReplyText: livePreview.replyText,
        },
      ]),
    });

    return {
      mode: "dry_run_shadow",
      flowId: targetFlow.id,
      runId,
      draftPreview,
      livePreview,
      diffChanged,
      matchResult,
    };
  }

  // LIVE EXECUTION: Only evaluate status === "live" flows with non-empty liveStepsJson.
  const liveCandidates = await selectCandidateFlows(db, {
    workspaceId,
    channel: input.event.channel,
    flowId: input.flowId,
    liveOnly: true,
  });

  const { best, stopWordResult } = await findBestMatchingFlow({
    flows: liveCandidates,
    event: input.event,
    classifier: input.classifier,
    requireLiveSteps: true,
  });

  if (!best) {
    return {
      mode: "live",
      deduplicated: false,
      skipped: true,
      reason: stopWordResult ? "stop_word" : "no_match",
      matchResult: stopWordResult ?? noMatchResult(),
    };
  }

  const { flow: matchedFlow, matchResult } = best;

  // Atomically claim deduplication lock FIRST before any side effect or outbound dispatch.
  const runId = `run_${nanoid(16)}`;
  const [claimedRun] = await db
    .insert(automationRuns)
    .values({
      id: runId,
      flowId: matchedFlow.id,
      workspaceId,
      channel: input.event.channel,
      externalMessageId: input.event.externalMessageId,
      contactRef: input.event.contactRef,
      status: "processing",
      isSimulation: false,
      stepLogJson: [],
    })
    .onConflictDoNothing()
    .returning();

  if (!claimedRun) {
    return {
      mode: "live",
      deduplicated: true,
      skipped: true,
      reason: "duplicate_event",
      flowId: matchedFlow.id,
      matchResult,
    };
  }

  if (!windowAllowed) {
    await db
      .update(automationRuns)
      .set({
        status: "window_expired",
        stepLogJson: [
          {
            type: "window_check",
            allowed: false,
            channel: input.event.channel,
            triggerKind: input.event.triggerKind,
            timestampEpoch: input.event.timestampEpoch,
            nowEpoch,
          },
        ],
      })
      .where(eq(automationRuns.id, claimedRun.id));

    return {
      mode: "live",
      deduplicated: false,
      skipped: true,
      reason: "window_expired",
      flowId: matchedFlow.id,
      runId: claimedRun.id,
      status: "window_expired",
      matchResult,
    };
  }

  const steps = parseAutoDmSteps(matchedFlow.liveStepsJson);
  const stepLogs: Array<Record<string, unknown>> = [];
  let attachContext: OfferAttachmentContext | null = null;

  // Resolve product offer attachment first so send_reply/delay_followup can interpolate URLs regardless of step ordering.
  for (const step of steps) {
    if (step.type !== "attach_product_offer") continue;

    const product = await loadPublishedWorkspaceProduct(db, workspaceId, step.productId);
    if (!product) {
      stepLogs.push({
        type: "attach_product_offer",
        status: "skipped",
        reason: "product_unavailable",
        productId: step.productId,
      });
      continue;
    }

    const touch = await recordAttributionTouch(db, {
      workspaceId,
      sourceChannel: input.event.channel,
      postOrKeywordRef: matchResult.matchedKeyword,
    });

    const discountBps = step.secretDiscountBps ?? 0;
    const secretToken = mintProductSecretToken({
      product,
      discountBps,
      expiryMinutes: step.secretExpiryMinutes,
      nowEpoch,
      authSecret: env.authSecret,
    });

    const { productLink, secretOfferUrl } = buildStorefrontOfferUrls({
      appUrl: env.appUrl,
      workspaceHandle: workspace.handle,
      productSlug: product.slug,
      tfAttrToken: touch.signedToken,
      secretToken,
    });

    attachContext = {
      productId: product.id,
      offerTitle: product.title,
      productLink,
      secretOfferUrl,
      attributionTouchId: touch.touchId,
      secretDiscountBps: discountBps > 0 ? discountBps : null,
    };

    stepLogs.push({
      type: "attach_product_offer",
      status: "ok",
      productId: product.id,
      attributionTouchId: touch.touchId,
      secretDiscountBps: attachContext.secretDiscountBps,
    });
    break;
  }

  const connection = await resolveWorkspaceChannelConnection(
    db,
    workspaceId,
    input.event.channel,
    input.enableLiveTransport,
    env.encryptionKey
  );

  const replyTexts: string[] = [];
  let delayedFollowupCount = 0;

  for (const step of steps) {
    if (step.type === "send_reply") {
      const compiled = buildAutoDmReplyText({
        template: step.text,
        contactRef: input.event.contactRef,
        productLink: attachContext?.productLink ?? null,
        secretOfferUrl: attachContext?.secretOfferUrl ?? null,
        offerTitle: attachContext?.offerTitle ?? null,
      });
      if (compiled) {
        replyTexts.push(compiled);
      }
      stepLogs.push({ type: "send_reply", compiledLength: compiled.length });
    } else if (step.type === "capture_lead") {
      const extracted = extractContactLead(input.event.text);
      if (extracted.email || extracted.phone) {
        const leadId = `lead_${nanoid(16)}`;
        await db.insert(leads).values({
          id: leadId,
          workspaceId,
          email: extracted.email ?? null,
          phone: extracted.phone ?? null,
          sourceChannel: input.event.channel,
          attributionId: attachContext?.attributionTouchId ?? null,
        });
        stepLogs.push({
          type: "capture_lead",
          status: "inserted",
          leadId,
          hasEmail: Boolean(extracted.email),
          hasPhone: Boolean(extracted.phone),
        });
      } else {
        stepLogs.push({ type: "capture_lead", status: "no_contact_found" });
      }
    } else if (step.type === "delay_followup") {
      const compiledFollowup = compileFollowupReplyText(
        step.text,
        input.event.contactRef,
        attachContext
      );

      const baseIdempotencyKey = `delayed_dm/${workspaceId}/${matchedFlow.id}/${input.event.externalMessageId}`;
      const idempotencyKey =
        delayedFollowupCount === 0
          ? baseIdempotencyKey
          : `${baseIdempotencyKey}/${delayedFollowupCount}`;
      delayedFollowupCount += 1;

      const runAt = new Date((nowEpoch + step.delayMinutes * 60) * 1000);
      await db
        .insert(dmJobs)
        .values({
          id: `dmj_${nanoid(16)}`,
          workspaceId,
          jobType: "delayed_dm",
          payloadJson: {
            flowId: matchedFlow.id,
            channel: input.event.channel,
            contactRef: input.event.contactRef,
            externalMessageId: input.event.externalMessageId,
            triggerKind: input.event.triggerKind,
            inboundTimestampEpoch: input.event.timestampEpoch,
            text: compiledFollowup,
            externalAccountId: connection.externalAccountId,
          },
          runAt,
          status: "queued",
          idempotencyKey,
        })
        .onConflictDoNothing();

      stepLogs.push({
        type: "delay_followup",
        idempotencyKey,
        runAtIso: runAt.toISOString(),
      });
    }
  }

  const finalReplyText = replyTexts.length > 0 ? replyTexts.join("\n\n") : null;
  let sendResult: OutboundSendResult | undefined;
  let finalStatus = "completed";

  if (finalReplyText) {
    sendResult = await dispatchChannelReply(
      {
        channel: input.event.channel,
        externalAccountId: connection.externalAccountId,
        contactRef: input.event.contactRef,
        text: finalReplyText,
        ...(connection.accessToken ? { accessToken: connection.accessToken } : {}),
        replyToMessageId: input.event.externalMessageId,
      },
      {
        sink: input.transport,
        enableLiveTransport: input.enableLiveTransport,
      }
    );
    finalStatus = sendResult.ok ? "completed" : "failed";
  }

  await db
    .update(automationRuns)
    .set({
      status: finalStatus,
      stepLogJson: redactStepLogs(stepLogs),
    })
    .where(eq(automationRuns.id, claimedRun.id));

  return {
    mode: "live",
    deduplicated: false,
    skipped: false,
    flowId: matchedFlow.id,
    runId: claimedRun.id,
    status: finalStatus,
    replyText: finalReplyText,
    ...(sendResult ? { sendResult } : {}),
    matchResult,
  };
}

async function processAbandonedCartJob(
  db: TapFlowDb,
  job: typeof dmJobs.$inferSelect,
  emailSender: ReturnType<typeof createEmailSender>,
  appUrl: string
): Promise<ProcessedDmJobOutcome> {
  const payload = job.payloadJson as Record<string, unknown>;
  const orderId = typeof payload.orderId === "string" ? payload.orderId.trim() : "";
  if (!orderId) {
    await db.update(dmJobs).set({ status: "failed" }).where(eq(dmJobs.id, job.id));
    return { id: job.id, jobType: job.jobType, status: "failed", reason: "missing_order_id" };
  }

  const [order] = await db
    .select({
      id: orders.id,
      status: orders.status,
      buyerEmail: orders.buyerEmail,
      productId: orders.productId,
    })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.workspaceId, job.workspaceId)))
    .limit(1);

  if (!order || order.status === "paid" || order.status === "refunded") {
    await db.update(dmJobs).set({ status: "cancelled" }).where(eq(dmJobs.id, job.id));
    return {
      id: job.id,
      jobType: job.jobType,
      status: "cancelled",
      reason: order ? `order_${order.status}` : "order_not_found",
    };
  }

  const [workspace] = await db
    .select({ handle: workspaces.handle })
    .from(workspaces)
    .where(eq(workspaces.id, job.workspaceId))
    .limit(1);

  let offerTitle = typeof payload.offerTitle === "string" ? payload.offerTitle.trim() : "";
  if (!offerTitle) {
    const [prod] = await db
      .select({ title: products.title })
      .from(products)
      .where(eq(products.id, order.productId))
      .limit(1);
    offerTitle = prod?.title ?? "your selected offer";
  }

  const baseAppUrl = appUrl.replace(/\/+$/, "");
  const checkoutUrl = workspace?.handle
    ? `${baseAppUrl}/@${workspace.handle}`
    : `${baseAppUrl}/orders/${order.id}`;

  const emailRes = await emailSender.sendAbandonedCartReminder({
    orderId: order.id,
    toEmail: order.buyerEmail,
    offerTitle,
    checkoutUrl,
  });

  const nextStatus = emailRes.ok ? "done" : "failed";
  await db.update(dmJobs).set({ status: nextStatus }).where(eq(dmJobs.id, job.id));

  return {
    id: job.id,
    jobType: job.jobType,
    status: nextStatus,
    ...(emailRes.ok ? {} : { reason: emailRes.error }),
  };
}

async function processDelayedDmJob(
  db: TapFlowDb,
  job: typeof dmJobs.$inferSelect,
  options: {
    nowEpoch: number;
    encryptionKey: string;
    transport?: OutboundTransportSink;
    enableLiveTransport?: boolean;
  }
): Promise<ProcessedDmJobOutcome> {
  const payload = job.payloadJson as Record<string, unknown>;
  const channel = typeof payload.channel === "string" ? (payload.channel as ChannelKind) : null;
  const contactRef = typeof payload.contactRef === "string" ? payload.contactRef.trim() : "";
  const text = typeof payload.text === "string" ? payload.text : "";
  const triggerKind =
    typeof payload.triggerKind === "string"
      ? (payload.triggerKind as InboundTriggerKind)
      : "dm_message";
  const inboundTimestampEpoch =
    typeof payload.inboundTimestampEpoch === "number" ? payload.inboundTimestampEpoch : 0;

  if (!channel || !contactRef || !text.trim()) {
    await db.update(dmJobs).set({ status: "failed" }).where(eq(dmJobs.id, job.id));
    return { id: job.id, jobType: job.jobType, status: "failed", reason: "invalid_payload" };
  }

  if (
    isMetaWindowRestricted(channel, triggerKind) &&
    !isWithinMetaCustomerWindow(inboundTimestampEpoch, options.nowEpoch)
  ) {
    await db.update(dmJobs).set({ status: "window_expired" }).where(eq(dmJobs.id, job.id));
    return {
      id: job.id,
      jobType: job.jobType,
      status: "window_expired",
      reason: "meta_window_expired",
    };
  }

  const connection = await resolveWorkspaceChannelConnection(
    db,
    job.workspaceId,
    channel,
    options.enableLiveTransport,
    options.encryptionKey
  );

  const sendResult = await dispatchChannelReply(
    {
      channel,
      externalAccountId:
        typeof payload.externalAccountId === "string" && payload.externalAccountId.trim()
          ? payload.externalAccountId.trim()
          : connection.externalAccountId,
      contactRef,
      text,
      ...(connection.accessToken ? { accessToken: connection.accessToken } : {}),
    },
    {
      sink: options.transport,
      enableLiveTransport: options.enableLiveTransport,
    }
  );

  const nextStatus = sendResult.ok ? "done" : "failed";
  await db.update(dmJobs).set({ status: nextStatus }).where(eq(dmJobs.id, job.id));

  return {
    id: job.id,
    jobType: job.jobType,
    status: nextStatus,
    ...(sendResult.ok ? {} : { reason: sendResult.error }),
  };
}

/**
 * Atomically claims and processes due `dm_jobs` (`abandoned_cart` and `delayed_dm`),
 * cancelling abandoned-cart pings for already-paid orders and re-checking Meta's 24h window.
 */
export async function processDueDmJobs(
  db: TapFlowDb,
  options?: ProcessDueDmJobsOptions
): Promise<ProcessDueDmJobsResult> {
  const now = options?.now ?? new Date();
  const nowEpoch = Math.floor(now.getTime() / 1000);
  const limit = Math.max(1, Math.min(options?.limit ?? DEFAULT_JOB_BATCH_LIMIT, MAX_JOB_BATCH_LIMIT));

  const conditions = [eq(dmJobs.status, "queued"), lte(dmJobs.runAt, now)];
  if (options?.workspaceId?.trim()) {
    conditions.push(eq(dmJobs.workspaceId, options.workspaceId.trim()));
  }

  const dueRows = await db
    .select({ id: dmJobs.id })
    .from(dmJobs)
    .where(and(...conditions))
    .orderBy(asc(dmJobs.runAt))
    .limit(limit);

  if (dueRows.length === 0) {
    return { processed: 0, done: 0, cancelled: 0, failed: 0, jobs: [] };
  }

  const claimedJobs = await db
    .update(dmJobs)
    .set({ status: "processing" })
    .where(
      and(
        inArray(
          dmJobs.id,
          dueRows.map((row) => row.id)
        ),
        eq(dmJobs.status, "queued")
      )
    )
    .returning();

  if (claimedJobs.length === 0) {
    return { processed: 0, done: 0, cancelled: 0, failed: 0, jobs: [] };
  }

  const env = loadEnvConfig();
  const emailSender =
    options?.emailSender ??
    createEmailSender({
      apiKey: env.resendApiKey,
      fromEmail: env.resendFromEmail,
    });

  const outcomes: ProcessedDmJobOutcome[] = [];
  let done = 0;
  let cancelled = 0;
  let failed = 0;

  for (const job of claimedJobs) {
    let outcome: ProcessedDmJobOutcome;
    if (job.jobType === "abandoned_cart") {
      outcome = await processAbandonedCartJob(db, job, emailSender, env.appUrl);
    } else if (job.jobType === "delayed_dm") {
      outcome = await processDelayedDmJob(db, job, {
        nowEpoch,
        encryptionKey: env.encryptionKey,
        transport: options?.transport,
        enableLiveTransport: options?.enableLiveTransport,
      });
    } else {
      await db.update(dmJobs).set({ status: "failed" }).where(eq(dmJobs.id, job.id));
      outcome = { id: job.id, jobType: job.jobType, status: "failed", reason: "unknown_job_type" };
    }

    outcomes.push(outcome);
    if (outcome.status === "done") done += 1;
    else if (outcome.status === "cancelled") cancelled += 1;
    else failed += 1;
  }

  return {
    processed: outcomes.length,
    done,
    cancelled,
    failed,
    jobs: outcomes,
  };
}
