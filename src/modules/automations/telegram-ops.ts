import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { TapFlowDb } from "@/db";
import {
  analyticsEvents,
  changeProposals,
  channelConnections,
  orders,
  products,
  workspaces,
} from "@/db/schema";
import { signHmacToken } from "@/lib/crypto";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { formatMinorCurrency } from "@/lib/pricing";
import {
  dispatchTelegramCallbackAnswer,
  dispatchTelegramMessage,
  escapeTelegramHtml,
} from "@/modules/channels/adapters";
import type { OutboundSendResult, OutboundTransportSink } from "@/modules/channels/types";
import { decryptChannelSecrets } from "@/modules/channels/vault";
import { settleOrderAsPaid, type SettledOrderResult } from "@/modules/commerce/checkout";
import { approveAndApplyProposal, rejectProposal } from "@/modules/mcp/proposals";
import type { ChangeProposalDto } from "@/modules/mcp/types";

const CALLBACK_PREFIX = "op1";
const PROPOSAL_CALLBACK_PREFIX = "p1";
const MAX_CALLBACK_DATA_BYTES = 64;
const DEFAULT_OPS_TTL_SECONDS = 86_400;
const HMAC_TRUNCATED_HEX_LEN = 16;
const HEX16_REGEX = /^[0-9a-f]{16}$/i;

export type TelegramOpsAction = "approve_upi" | "reject_upi";
export type TelegramProposalAction = "approve_proposal" | "reject_proposal";

export interface BuildTelegramOpsCallbackDataInput {
  action: TelegramOpsAction;
  orderId: string;
  expiresAtEpoch: number;
}

export interface ParsedTelegramOpsCallbackData {
  action: TelegramOpsAction;
  orderId: string;
  expiresAtEpoch: number;
}

export interface BuildTelegramProposalCallbackDataInput {
  action: TelegramProposalAction;
  proposalId: string;
  expiresAtEpoch: number;
}

export interface ParsedTelegramProposalCallbackData {
  action: TelegramProposalAction;
  proposalId: string;
  expiresAtEpoch: number;
}

export interface DispatchTelegramUpiAlertInput {
  orderId: string;
  transport?: OutboundTransportSink;
  enableLiveTransport?: boolean;
  ttlSeconds?: number;
  nowEpoch?: number;
}

export interface DispatchTelegramUpiAlertResult {
  sent: boolean;
  skipped: boolean;
  reason?: string;
  recipientCount: number;
  results: OutboundSendResult[];
  callbackData?: {
    approve: string;
    reject: string;
  };
}

export interface DispatchTelegramProposalAlertInput {
  proposalId: string;
  transport?: OutboundTransportSink;
  enableLiveTransport?: boolean;
  ttlSeconds?: number;
  nowEpoch?: number;
}

export type DispatchTelegramProposalAlertResult = DispatchTelegramUpiAlertResult;

export interface HandleTelegramOpsCallbackInput {
  workspaceId: string;
  fromUserId?: number;
  callbackData: string;
  callbackQueryId?: string;
  transport?: OutboundTransportSink;
  enableLiveTransport?: boolean;
  nowEpoch?: number;
}

export type HandleTelegramOpsCallbackResult =
  | {
      ok: true;
      action: "approve_upi";
      orderId: string;
      status: string;
      invoiceNumber: string;
      settled: SettledOrderResult;
    }
  | {
      ok: true;
      action: "reject_upi";
      orderId: string;
      status: string;
    }
  | {
      ok: true;
      action: "approve_proposal";
      proposalId: string;
      status: string;
      proposal: ChangeProposalDto;
    }
  | {
      ok: true;
      action: "reject_proposal";
      proposalId: string;
      status: string;
      proposal: ChangeProposalDto;
    };

function timingSafeHex16Equal(expectedHex16: string, actualHex16: string): boolean {
  if (!HEX16_REGEX.test(expectedHex16) || !HEX16_REGEX.test(actualHex16)) {
    return false;
  }
  const expectedBuf = Buffer.from(expectedHex16.toLowerCase(), "hex");
  const actualBuf = Buffer.from(actualHex16.toLowerCase(), "hex");
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function buildCompactSignedCallback(
  prefix: string,
  actionCode: "a" | "r",
  targetId: string,
  expiresAtEpoch: number,
  secret: string,
  targetLabel: string
): string {
  const cleanId = typeof targetId === "string" ? targetId.trim() : "";
  if (!cleanId || /[:\s]/.test(cleanId)) {
    throw new UserFacingError(`Invalid ${targetLabel} for Telegram callback data`);
  }
  if (!Number.isSafeInteger(expiresAtEpoch) || expiresAtEpoch <= 0) {
    throw new UserFacingError("expiresAtEpoch must be a positive integer");
  }

  const expBase36 = expiresAtEpoch.toString(36);
  const unsignedPrefix = `${prefix}:${actionCode}:${cleanId}:${expBase36}`;
  const hmac16 = signHmacToken(unsignedPrefix, secret).slice(0, HMAC_TRUNCATED_HEX_LEN);
  const token = `${unsignedPrefix}:${hmac16}`;

  const byteLen = Buffer.byteLength(token, "utf8");
  if (byteLen > MAX_CALLBACK_DATA_BYTES) {
    throw new UserFacingError(
      `Telegram callback_data exceeds ${MAX_CALLBACK_DATA_BYTES} UTF-8 bytes (${byteLen})`
    );
  }
  return token;
}

function verifyCompactSignedCallback(
  expectedPrefix: string,
  callbackData: string,
  secret: string,
  nowEpoch: number
): { actionCode: "a" | "r"; targetId: string; expiresAtEpoch: number } | null {
  if (typeof callbackData !== "string" || !secret || !secret.trim()) {
    return null;
  }
  const trimmed = callbackData.trim();
  if (!trimmed || Buffer.byteLength(trimmed, "utf8") > MAX_CALLBACK_DATA_BYTES) {
    return null;
  }

  const parts = trimmed.split(":");
  if (parts.length !== 5) {
    return null;
  }

  const [prefix, actionCode, targetId, expBase36, actualHmac16] = parts;
  if (
    prefix !== expectedPrefix ||
    (actionCode !== "a" && actionCode !== "r") ||
    !targetId ||
    !expBase36 ||
    !actualHmac16
  ) {
    return null;
  }

  const unsignedPrefix = `${prefix}:${actionCode}:${targetId}:${expBase36}`;
  const expectedHmac16 = signHmacToken(unsignedPrefix, secret).slice(0, HMAC_TRUNCATED_HEX_LEN);
  if (!timingSafeHex16Equal(expectedHmac16, actualHmac16)) {
    return null;
  }

  if (!/^[0-9a-z]+$/i.test(expBase36)) {
    return null;
  }
  const expiresAtEpoch = Number.parseInt(expBase36, 36);
  if (!Number.isSafeInteger(expiresAtEpoch) || expiresAtEpoch <= nowEpoch) {
    return null;
  }

  return { actionCode, targetId, expiresAtEpoch };
}

/**
 * Builds an HMAC-signed, compact Telegram `callback_data` token strictly `<= 64` UTF-8 bytes
 * in the format `op1:<a|r>:<orderId>:<expBase36>:<hmac16>`.
 */
export function buildTelegramOpsCallbackData(
  input: BuildTelegramOpsCallbackDataInput,
  secret: string
): string {
  return buildCompactSignedCallback(
    CALLBACK_PREFIX,
    input.action === "approve_upi" ? "a" : "r",
    input.orderId,
    input.expiresAtEpoch,
    secret,
    "orderId"
  );
}

/**
 * Parses and constant-time verifies a Telegram UPI operator callback token and enforces expiration.
 */
export function verifyTelegramOpsCallbackData(
  callbackData: string,
  secret: string,
  nowEpoch: number = Math.floor(Date.now() / 1000)
): ParsedTelegramOpsCallbackData | null {
  const verified = verifyCompactSignedCallback(CALLBACK_PREFIX, callbackData, secret, nowEpoch);
  if (!verified) {
    return null;
  }
  return {
    action: verified.actionCode === "a" ? "approve_upi" : "reject_upi",
    orderId: verified.targetId,
    expiresAtEpoch: verified.expiresAtEpoch,
  };
}

/**
 * Builds an HMAC-signed, compact Telegram `callback_data` token strictly `<= 64` UTF-8 bytes
 * in the format `p1:<a|r>:<proposalId>:<expBase36>:<hmac16>`.
 */
export function buildTelegramProposalCallbackData(
  input: BuildTelegramProposalCallbackDataInput,
  secret: string
): string {
  return buildCompactSignedCallback(
    PROPOSAL_CALLBACK_PREFIX,
    input.action === "approve_proposal" ? "a" : "r",
    input.proposalId,
    input.expiresAtEpoch,
    secret,
    "proposalId"
  );
}

/**
 * Parses and constant-time verifies a Telegram change-proposal callback token (`p1:...`) and enforces expiration.
 */
export function verifyTelegramProposalCallbackData(
  callbackData: string,
  secret: string,
  nowEpoch: number = Math.floor(Date.now() / 1000)
): ParsedTelegramProposalCallbackData | null {
  const verified = verifyCompactSignedCallback(
    PROPOSAL_CALLBACK_PREFIX,
    callbackData,
    secret,
    nowEpoch
  );
  if (!verified) {
    return null;
  }
  return {
    action: verified.actionCode === "a" ? "approve_proposal" : "reject_proposal",
    proposalId: verified.targetId,
    expiresAtEpoch: verified.expiresAtEpoch,
  };
}

function summarizeJsonPreview(value: Record<string, unknown>, maxLen = 280): string {
  const raw = JSON.stringify(value);
  return raw.length > maxLen ? `${raw.slice(0, maxLen - 3)}...` : raw;
}

async function loadConnectedTelegramConn(db: TapFlowDb, workspaceId: string) {
  const [tgConn] = await db
    .select({
      id: channelConnections.id,
      encryptedToken: channelConnections.encryptedToken,
    })
    .from(channelConnections)
    .where(
      and(
        eq(channelConnections.workspaceId, workspaceId),
        eq(channelConnections.channel, "telegram"),
        eq(channelConnections.status, "connected")
      )
    )
    .limit(1);
  return tgConn ?? null;
}

/**
 * Dispatches an HTML-escaped Bot API 10.5 UPI verification alert with `[Approve & Unlock]` (`success`)
 * and `[Reject]` (`danger`) inline buttons to all configured numeric operator chat IDs.
 */
export async function dispatchTelegramUpiAlert(
  db: TapFlowDb,
  input: DispatchTelegramUpiAlertInput
): Promise<DispatchTelegramUpiAlertResult> {
  const orderId = typeof input.orderId === "string" ? input.orderId.trim() : "";
  if (!orderId) {
    throw new UserFacingError("Order ID is required");
  }

  const [order] = await db
    .select({
      id: orders.id,
      workspaceId: orders.workspaceId,
      productId: orders.productId,
      buyerEmail: orders.buyerEmail,
      grossMinor: orders.grossMinor,
      currency: orders.currency,
      status: orders.status,
      utrReference: orders.utrReference,
    })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!order) {
    throw new UserFacingError("Order not found");
  }

  const [[workspace], [product], [tgConn]] = await Promise.all([
    db
      .select({ id: workspaces.id, displayName: workspaces.displayName })
      .from(workspaces)
      .where(eq(workspaces.id, order.workspaceId))
      .limit(1),
    db
      .select({ id: products.id, title: products.title })
      .from(products)
      .where(and(eq(products.id, order.productId), eq(products.workspaceId, order.workspaceId)))
      .limit(1),
    db
      .select({
        id: channelConnections.id,
        encryptedToken: channelConnections.encryptedToken,
      })
      .from(channelConnections)
      .where(
        and(
          eq(channelConnections.workspaceId, order.workspaceId),
          eq(channelConnections.channel, "telegram"),
          eq(channelConnections.status, "connected")
        )
      )
      .limit(1),
  ]);

  if (!tgConn) {
    return {
      sent: false,
      skipped: true,
      reason: "telegram_not_connected",
      recipientCount: 0,
      results: [],
    };
  }

  const env = loadEnvConfig();
  const secrets = decryptChannelSecrets(tgConn.encryptedToken, env.encryptionKey);
  const operatorChatIds = secrets.operatorChatIds ?? [];
  if (operatorChatIds.length === 0) {
    return {
      sent: false,
      skipped: true,
      reason: "no_operator_chat_ids",
      recipientCount: 0,
      results: [],
    };
  }

  const nowEpoch = input.nowEpoch ?? Math.floor(Date.now() / 1000);
  const ttlSeconds =
    input.ttlSeconds && input.ttlSeconds > 0 ? Math.floor(input.ttlSeconds) : DEFAULT_OPS_TTL_SECONDS;
  const expiresAtEpoch = nowEpoch + ttlSeconds;

  const approveCb = buildTelegramOpsCallbackData(
    { action: "approve_upi", orderId: order.id, expiresAtEpoch },
    env.authSecret
  );
  const rejectCb = buildTelegramOpsCallbackData(
    { action: "reject_upi", orderId: order.id, expiresAtEpoch },
    env.authSecret
  );

  const safeWorkspace = escapeTelegramHtml(workspace?.displayName ?? "TapFlow Store");
  const safeProduct = escapeTelegramHtml(product?.title ?? "Digital Offer");
  const safeBuyer = escapeTelegramHtml(order.buyerEmail);
  const safeUtr = escapeTelegramHtml(order.utrReference ?? "Not submitted");
  const safeAmount = escapeTelegramHtml(formatMinorCurrency(order.grossMinor, order.currency));
  const safeOrderId = escapeTelegramHtml(order.id);

  const messageText = [
    `<b>UPI Verification Required</b> · ${safeWorkspace}`,
    `Offer: <b>${safeProduct}</b>`,
    `Amount: <b>${safeAmount}</b>`,
    `Buyer: <code>${safeBuyer}</code>`,
    `UTR: <code>${safeUtr}</code>`,
    `Order: <code>${safeOrderId}</code>`,
  ].join("\n");

  const botToken = input.enableLiveTransport ? secrets.accessToken : undefined;
  const results: OutboundSendResult[] = [];

  for (const chatId of operatorChatIds) {
    const res = await dispatchTelegramMessage(
      {
        chatId,
        text: messageText,
        parseMode: "HTML",
        inlineKeyboard: [
          [
            { text: "Approve & Unlock", callbackData: approveCb, style: "success" },
            { text: "Reject", callbackData: rejectCb, style: "danger" },
          ],
        ],
        ...(botToken ? { botToken } : {}),
      },
      {
        sink: input.transport,
        enableLiveTransport: input.enableLiveTransport,
      }
    );
    results.push(res);
  }

  return {
    sent: results.some((r) => r.ok),
    skipped: false,
    recipientCount: operatorChatIds.length,
    results,
    callbackData: {
      approve: approveCb,
      reject: rejectCb,
    },
  };
}

/**
 * Dispatches an HTML-escaped Bot API 10.5 AI change-proposal approval card (`[Approve Change]` / `[Reject Change]`)
 * with `p1:<a|r>:<proposalId>:<expBase36>:<hmac16>` callbacks to all configured numeric operator chat IDs.
 */
export async function dispatchTelegramProposalAlert(
  db: TapFlowDb,
  input: DispatchTelegramProposalAlertInput
): Promise<DispatchTelegramProposalAlertResult> {
  const proposalId = typeof input.proposalId === "string" ? input.proposalId.trim() : "";
  if (!proposalId) {
    throw new UserFacingError("Proposal ID is required");
  }

  const [proposal] = await db
    .select({
      id: changeProposals.id,
      workspaceId: changeProposals.workspaceId,
      actorType: changeProposals.actorType,
      targetEntity: changeProposals.targetEntity,
      targetId: changeProposals.targetId,
      beforeJson: changeProposals.beforeJson,
      afterJson: changeProposals.afterJson,
      riskLevel: changeProposals.riskLevel,
      status: changeProposals.status,
    })
    .from(changeProposals)
    .where(eq(changeProposals.id, proposalId))
    .limit(1);

  if (!proposal) {
    throw new UserFacingError("Change proposal not found");
  }

  const [[workspace], tgConn] = await Promise.all([
    db
      .select({ id: workspaces.id, displayName: workspaces.displayName })
      .from(workspaces)
      .where(eq(workspaces.id, proposal.workspaceId))
      .limit(1),
    loadConnectedTelegramConn(db, proposal.workspaceId),
  ]);

  if (!tgConn) {
    return {
      sent: false,
      skipped: true,
      reason: "telegram_not_connected",
      recipientCount: 0,
      results: [],
    };
  }

  const env = loadEnvConfig();
  const secrets = decryptChannelSecrets(tgConn.encryptedToken, env.encryptionKey);
  const operatorChatIds = secrets.operatorChatIds ?? [];
  if (operatorChatIds.length === 0) {
    return {
      sent: false,
      skipped: true,
      reason: "no_operator_chat_ids",
      recipientCount: 0,
      results: [],
    };
  }

  const nowEpoch = input.nowEpoch ?? Math.floor(Date.now() / 1000);
  const ttlSeconds =
    input.ttlSeconds && input.ttlSeconds > 0 ? Math.floor(input.ttlSeconds) : DEFAULT_OPS_TTL_SECONDS;
  const expiresAtEpoch = nowEpoch + ttlSeconds;

  const approveCb = buildTelegramProposalCallbackData(
    { action: "approve_proposal", proposalId: proposal.id, expiresAtEpoch },
    env.authSecret
  );
  const rejectCb = buildTelegramProposalCallbackData(
    { action: "reject_proposal", proposalId: proposal.id, expiresAtEpoch },
    env.authSecret
  );

  const safeWorkspace = escapeTelegramHtml(workspace?.displayName ?? "TapFlow Store");
  const safeEntity = escapeTelegramHtml(proposal.targetEntity);
  const safeTargetId = escapeTelegramHtml(proposal.targetId);
  const safeRisk = escapeTelegramHtml(proposal.riskLevel);
  const safeActor = escapeTelegramHtml(proposal.actorType);
  const safeProposalId = escapeTelegramHtml(proposal.id);
  const safeBefore = escapeTelegramHtml(summarizeJsonPreview(proposal.beforeJson));
  const safeAfter = escapeTelegramHtml(summarizeJsonPreview(proposal.afterJson));

  const messageText = [
    `<b>AI Change Approval Required</b> · ${safeWorkspace}`,
    `Entity: <b>${safeEntity}</b> (<code>${safeTargetId}</code>)`,
    `Risk: <code>${safeRisk}</code> · Source: <code>${safeActor}</code>`,
    `Before: <code>${safeBefore}</code>`,
    `After: <code>${safeAfter}</code>`,
    `Proposal: <code>${safeProposalId}</code>`,
  ].join("\n");

  const botToken = input.enableLiveTransport ? secrets.accessToken : undefined;
  const results: OutboundSendResult[] = [];

  for (const chatId of operatorChatIds) {
    const res = await dispatchTelegramMessage(
      {
        chatId,
        text: messageText,
        parseMode: "HTML",
        inlineKeyboard: [
          [
            { text: "Approve Change", callbackData: approveCb, style: "success" },
            { text: "Reject Change", callbackData: rejectCb, style: "danger" },
          ],
        ],
        ...(botToken ? { botToken } : {}),
      },
      {
        sink: input.transport,
        enableLiveTransport: input.enableLiveTransport,
      }
    );
    results.push(res);
  }

  return {
    sent: results.some((r) => r.ok),
    skipped: false,
    recipientCount: operatorChatIds.length,
    results,
    callbackData: {
      approve: approveCb,
      reject: rejectCb,
    },
  };
}

/**
 * Handles a Telegram operator inline-button callback for both UPI payments (`op1:`)
 * and staged AI change proposals (`p1:`):
 * verifies HMAC signature & expiry in constant time, answers the callback query FIRST,
 * authorizes numeric `fromUserId` against encrypted `operatorChatIds`, enforces single-use replay
 * protection, verifies live entity state, and atomically executes the approved action.
 */
export async function handleTelegramOpsCallback(
  db: TapFlowDb,
  input: HandleTelegramOpsCallbackInput
): Promise<HandleTelegramOpsCallbackResult> {
  const workspaceId = typeof input.workspaceId === "string" ? input.workspaceId.trim() : "";
  if (!workspaceId) {
    throw new UserFacingError("Workspace ID is required");
  }

  const env = loadEnvConfig();
  const nowEpoch = input.nowEpoch ?? Math.floor(Date.now() / 1000);
  const parsedUpi = verifyTelegramOpsCallbackData(input.callbackData, env.authSecret, nowEpoch);
  const parsedProposal = parsedUpi
    ? null
    : verifyTelegramProposalCallbackData(input.callbackData, env.authSecret, nowEpoch);
  const parsedAction = parsedUpi?.action ?? parsedProposal?.action ?? null;

  const tgConn = await loadConnectedTelegramConn(db, workspaceId);

  const secrets = tgConn ? decryptChannelSecrets(tgConn.encryptedToken, env.encryptionKey) : null;
  const botToken = input.enableLiveTransport ? secrets?.accessToken : undefined;
  const operatorChatIds = secrets?.operatorChatIds ?? [];
  const isAuthorizedOperator =
    typeof input.fromUserId === "number" &&
    Number.isSafeInteger(input.fromUserId) &&
    input.fromUserId > 0 &&
    operatorChatIds.includes(input.fromUserId);

  // Answer Telegram callback query FIRST before performing DB mutations.
  if (input.callbackQueryId?.trim()) {
    const ackText = !parsedAction
      ? "Invalid or expired action"
      : !isAuthorizedOperator
        ? "Forbidden: operator access required"
        : parsedAction === "approve_upi"
          ? "Approving UPI payment..."
          : parsedAction === "reject_upi"
            ? "Rejecting UPI proof..."
            : parsedAction === "approve_proposal"
              ? "Approving staged change..."
              : "Rejecting staged change...";

    await dispatchTelegramCallbackAnswer(
      {
        callbackQueryId: input.callbackQueryId.trim(),
        text: ackText,
        showAlert: !parsedAction || !isAuthorizedOperator,
        ...(botToken ? { botToken } : {}),
      },
      {
        sink: input.transport,
        enableLiveTransport: input.enableLiveTransport,
      }
    );
  }

  if (!parsedAction) {
    throw new UserFacingError("Invalid or expired Telegram operator callback");
  }

  if (!tgConn || !isAuthorizedOperator) {
    throw new UserFacingError("Forbidden: unauthorized Telegram operator");
  }

  if (parsedProposal) {
    const [proposal] = await db
      .select({
        id: changeProposals.id,
        workspaceId: changeProposals.workspaceId,
        targetEntity: changeProposals.targetEntity,
        targetId: changeProposals.targetId,
        status: changeProposals.status,
      })
      .from(changeProposals)
      .where(
        and(
          eq(changeProposals.id, parsedProposal.proposalId),
          eq(changeProposals.workspaceId, workspaceId)
        )
      )
      .limit(1);

    if (!proposal) {
      throw new UserFacingError("Change proposal not found");
    }
    if (proposal.status !== "pending_approval") {
      throw new UserFacingError(`Proposal cannot be modified from status "${proposal.status}"`);
    }

    const replayEventId = `tgprop_${crypto
      .createHash("sha256")
      .update(input.callbackData.trim(), "utf8")
      .digest("hex")
      .slice(0, 24)}`;

    const [claimedReplay] = await db
      .insert(analyticsEvents)
      .values({
        id: replayEventId,
        workspaceId,
        eventName:
          parsedProposal.action === "approve_proposal"
            ? "telegram_ops_proposal_approved"
            : "telegram_ops_proposal_rejected",
        metaJson: {
          action: parsedProposal.action,
          proposalId: proposal.id,
          targetEntity: proposal.targetEntity,
          targetId: proposal.targetId,
          operatorUserId: input.fromUserId,
        },
      })
      .onConflictDoNothing()
      .returning();

    if (!claimedReplay) {
      throw new UserFacingError("Telegram operator action has already been processed");
    }

    if (parsedProposal.action === "approve_proposal") {
      const applied = await approveAndApplyProposal(db, {
        workspaceId,
        proposalId: proposal.id,
        actor: { kind: "telegram_ops", operatorUserId: input.fromUserId! },
      });
      return {
        ok: true,
        action: "approve_proposal",
        proposalId: applied.id,
        status: applied.status,
        proposal: applied,
      };
    }

    const rejected = await rejectProposal(db, {
      workspaceId,
      proposalId: proposal.id,
      actorOperatorId: input.fromUserId!,
    });
    return {
      ok: true,
      action: "reject_proposal",
      proposalId: rejected.id,
      status: rejected.status,
      proposal: rejected,
    };
  }

  const parsed = parsedUpi!;
  const [order] = await db
    .select({
      id: orders.id,
      workspaceId: orders.workspaceId,
      productId: orders.productId,
      status: orders.status,
      utrReference: orders.utrReference,
    })
    .from(orders)
    .where(and(eq(orders.id, parsed.orderId), eq(orders.workspaceId, workspaceId)))
    .limit(1);

  if (!order) {
    throw new UserFacingError("Order not found");
  }

  if (order.status !== "pending" && order.status !== "awaiting_proof") {
    throw new UserFacingError(`Order cannot be modified from status "${order.status}"`);
  }

  const replayEventId = `tgop_${crypto
    .createHash("sha256")
    .update(input.callbackData.trim(), "utf8")
    .digest("hex")
    .slice(0, 24)}`;

  const [claimedReplay] = await db
    .insert(analyticsEvents)
    .values({
      id: replayEventId,
      workspaceId,
      eventName:
        parsed.action === "approve_upi"
          ? "telegram_ops_upi_approved"
          : "telegram_ops_upi_rejected",
      productId: order.productId,
      orderId: order.id,
      metaJson: {
        action: parsed.action,
        operatorUserId: input.fromUserId,
        previousStatus: order.status,
        previousUtr: order.utrReference,
      },
    })
    .onConflictDoNothing()
    .returning();

  if (!claimedReplay) {
    throw new UserFacingError("Telegram operator action has already been processed");
  }

  if (parsed.action === "approve_upi") {
    const settled = await settleOrderAsPaid(db, {
      orderId: order.id,
      gatewayRef: order.utrReference ?? "TG-OPS-APPROVED",
    });

    return {
      ok: true,
      action: "approve_upi",
      orderId: order.id,
      status: settled.order.status,
      invoiceNumber: settled.invoiceNumber,
      settled,
    };
  }

  const [rejectedOrder] = await db
    .update(orders)
    .set({
      status: "pending",
      utrReference: null,
    })
    .where(
      and(
        eq(orders.id, order.id),
        eq(orders.workspaceId, workspaceId),
        inArray(orders.status, ["pending", "awaiting_proof"])
      )
    )
    .returning();

  if (!rejectedOrder) {
    throw new UserFacingError("Order could not be rejected in its current state");
  }

  return {
    ok: true,
    action: "reject_upi",
    orderId: rejectedOrder.id,
    status: rejectedOrder.status,
  };
}
