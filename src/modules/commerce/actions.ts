"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { nanoid } from "nanoid";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z, ZodError } from "zod";
import { getInitializedDb, type TapFlowDb } from "@/db";
import {
  bookings,
  entitlements,
  ledgerSplits,
  orders,
  paymentRails,
  workspaces,
} from "@/db/schema";
import { getAuth } from "@/lib/auth";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { PAYMENT_RAIL_TYPES, settleOrderAsPaid } from "@/modules/commerce/checkout";
import type { PaymentRailType } from "@/modules/payments/types";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";

export type CommerceActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/;
const GSTIN_REGEX = /^[0-9A-Z]{15}$/;
const STATE_CODE_REGEX = /^[A-Z]{2}$/;
const BYO_GATEWAY_RAILS = new Set<PaymentRailType>([
  "razorpay_byo",
  "cashfree_byo",
  "stripe_byo",
]);

const DEFAULT_RAIL_LABELS: Record<PaymentRailType, string> = {
  upi_direct: "Direct UPI (0% Fee)",
  sandbox_test: "Sandbox Instant Test",
  razorpay_byo: "Razorpay BYO",
  cashfree_byo: "Cashfree BYO",
  stripe_byo: "Stripe BYO",
};

const SavePaymentRailSchema = z.object({
  railType: z.enum(PAYMENT_RAIL_TYPES),
  label: z.string().trim().max(80).optional(),
  isDefault: z.boolean().default(false),
  isLive: z.boolean().default(true),
  upiId: z.string().trim().max(100).optional(),
  upiName: z.string().trim().max(80).optional(),
  keyId: z.string().trim().max(120).optional(),
  secret: z.string().trim().max(500).optional(),
  webhookSecret: z.string().trim().max(500).optional(),
});

const SaveTaxProfileSchema = z.object({
  legalName: z.string().trim().max(120).optional(),
  gstin: z.string().trim().max(20).optional(),
  stateCode: z.string().trim().max(4).optional(),
});

export type SavePaymentRailInput = z.input<typeof SavePaymentRailSchema>;
export type SaveTaxProfileInput = z.input<typeof SaveTaxProfileSchema>;

export interface MaskedPaymentRailResult {
  id: string;
  railType: PaymentRailType;
  label: string;
  publicConfigJson: {
    upiId?: string;
    upiName?: string;
    keyId?: string;
  };
  hasSecret: boolean;
  isDefault: boolean;
  isLive: boolean;
}

interface AuthorizedCommerceContext {
  db: TapFlowDb;
  userId: string;
}

async function runCommerceAction<T>(
  handler: (ctx: AuthorizedCommerceContext) => Promise<T>
): Promise<CommerceActionResult<T>> {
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

async function fetchWorkspaceHandle(db: TapFlowDb, workspaceId: string): Promise<string | null> {
  const [ws] = await db
    .select({ handle: workspaces.handle })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  return ws?.handle ?? null;
}

function validateUpiAddress(rawUpiId: string): string {
  const clean = rawUpiId.trim();
  if (!UPI_VPA_REGEX.test(clean) || clean.includes("..")) {
    throw new UserFacingError("Invalid UPI ID format (expected handle@bank)");
  }
  const [handle, psp] = clean.split("@");
  if (
    !handle ||
    !psp ||
    handle.startsWith(".") ||
    handle.endsWith(".") ||
    psp.startsWith(".") ||
    psp.endsWith(".")
  ) {
    throw new UserFacingError("Invalid UPI ID format (expected handle@bank)");
  }
  return clean;
}

function parseExistingGatewaySecrets(
  existingSecret: string | null,
  encryptionKey: string
): Record<string, string> {
  if (!existingSecret) return {};
  try {
    const decrypted = decryptSecret(existingSecret, encryptionKey).trim();
    if (!decrypted) return {};
    const parsed = JSON.parse(decrypted) as unknown;
    if (typeof parsed === "string" && parsed.trim()) {
      return { secretKey: parsed.trim() };
    }
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const existingObj: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof value === "string" && value.trim()) {
          existingObj[key] = value.trim();
        }
      }
      return existingObj;
    }
  } catch {
    // Ignore unparseable legacy ciphertext and overwrite cleanly with new secrets.
  }
  return {};
}

function buildRailPayload(
  input: z.infer<typeof SavePaymentRailSchema>,
  existingSecret: string | null
): {
  publicConfigJson: { upiId?: string; upiName?: string; keyId?: string };
  encryptedSecrets: string | null;
  hasSecret: boolean;
} {
  if (input.railType === "upi_direct") {
    const cleanUpiId = input.upiId?.trim() ?? "";
    if (input.isLive && !cleanUpiId) {
      throw new UserFacingError("UPI ID is required when Direct UPI is enabled");
    }
    const validatedUpiId = cleanUpiId ? validateUpiAddress(cleanUpiId) : undefined;
    const cleanUpiName = input.upiName?.trim() || undefined;
    return {
      publicConfigJson: {
        ...(validatedUpiId ? { upiId: validatedUpiId } : {}),
        ...(cleanUpiName ? { upiName: cleanUpiName } : {}),
      },
      encryptedSecrets: null,
      hasSecret: false,
    };
  }

  if (input.railType === "sandbox_test") {
    return {
      publicConfigJson: {},
      encryptedSecrets: null,
      hasSecret: false,
    };
  }

  const cleanKeyId = input.keyId?.trim() ?? "";
  if (input.isLive && !cleanKeyId) {
    throw new UserFacingError("Public Key ID is required for BYO gateway configuration");
  }

  const cleanSecret = input.secret?.trim() ?? "";
  const cleanWebhookSecret = input.webhookSecret?.trim() ?? "";
  let nextEncryptedSecrets = existingSecret;

  if (cleanSecret || cleanWebhookSecret) {
    const encryptionKey = loadEnvConfig().encryptionKey;
    const existingObj = parseExistingGatewaySecrets(existingSecret, encryptionKey);
    if (cleanSecret) {
      delete existingObj.secret;
    }
    const secretPayload = JSON.stringify({
      ...existingObj,
      ...(cleanSecret ? { secretKey: cleanSecret } : {}),
      ...(cleanWebhookSecret ? { webhookSecret: cleanWebhookSecret } : {}),
    });
    nextEncryptedSecrets = encryptSecret(secretPayload, encryptionKey);
  } else if (input.isLive && !existingSecret) {
    throw new UserFacingError(
      "API Secret or Webhook Secret is required when activating a BYO gateway"
    );
  }

  return {
    publicConfigJson: cleanKeyId ? { keyId: cleanKeyId } : {},
    encryptedSecrets: nextEncryptedSecrets,
    hasSecret: Boolean(nextEncryptedSecrets),
  };
}

/**
 * Configures or updates a workspace payment rail (`upi_direct`, `sandbox_test`, or BYO gateway).
 * Requires `agency_admin` or `owner`, encrypts secrets via AES-256-GCM, and returns only masked status.
 */
export async function savePaymentRailAction(
  workspaceId: string,
  rawInput: SavePaymentRailInput
): Promise<CommerceActionResult<MaskedPaymentRailResult>> {
  return runCommerceAction(async ({ db, userId }) => {
    const cleanWorkspaceId = workspaceId.trim();
    if (!cleanWorkspaceId) {
      throw new UserFacingError("Workspace ID is required");
    }

    await requireWorkspaceRole(db, userId, cleanWorkspaceId, "agency_admin");
    const input = SavePaymentRailSchema.parse(rawInput);

    const [existing] = await db
      .select({
        id: paymentRails.id,
        encryptedSecrets: paymentRails.encryptedSecrets,
      })
      .from(paymentRails)
      .where(
        and(
          eq(paymentRails.workspaceId, cleanWorkspaceId),
          eq(paymentRails.railType, input.railType)
        )
      )
      .limit(1);

    const { publicConfigJson, encryptedSecrets, hasSecret } = buildRailPayload(
      input,
      existing?.encryptedSecrets ?? null
    );

    if (input.isDefault) {
      await db
        .update(paymentRails)
        .set({ isDefault: false })
        .where(eq(paymentRails.workspaceId, cleanWorkspaceId));
    }

    const label = input.label?.trim() || DEFAULT_RAIL_LABELS[input.railType];
    let savedId = existing?.id;

    if (savedId) {
      await db
        .update(paymentRails)
        .set({
          label,
          publicConfigJson,
          encryptedSecrets,
          isDefault: input.isDefault,
          isLive: input.isLive,
        })
        .where(
          and(eq(paymentRails.id, savedId), eq(paymentRails.workspaceId, cleanWorkspaceId))
        );
    } else {
      savedId = `pr_${nanoid(16)}`;
      await db.insert(paymentRails).values({
        id: savedId,
        workspaceId: cleanWorkspaceId,
        railType: input.railType,
        label,
        publicConfigJson,
        encryptedSecrets,
        isDefault: input.isDefault,
        isLive: input.isLive,
      });
    }

    const handle = await fetchWorkspaceHandle(db, cleanWorkspaceId);
    revalidatePath("/dashboard", "layout");
    revalidatePath("/dashboard/payments");
    revalidatePath("/dashboard/storefront");
    if (handle) {
      revalidatePath(`/@${handle}`);
    }

    return {
      id: savedId,
      railType: input.railType,
      label,
      publicConfigJson,
      hasSecret: BYO_GATEWAY_RAILS.has(input.railType) ? hasSecret : false,
      isDefault: input.isDefault,
      isLive: input.isLive,
    };
  });
}

/**
 * Saves the workspace supplier tax/GST profile (`legalName`, `gstin`, `stateCode`).
 * Requires `agency_admin` or `owner` and enforces 15-char GSTIN & 2-letter uppercase state code formats.
 */
export async function saveWorkspaceTaxProfileAction(
  workspaceId: string,
  rawInput: SaveTaxProfileInput
): Promise<
  CommerceActionResult<{
    workspaceId: string;
    taxProfileJson: { legalName?: string; gstin?: string; stateCode?: string };
  }>
> {
  return runCommerceAction(async ({ db, userId }) => {
    const cleanWorkspaceId = workspaceId.trim();
    if (!cleanWorkspaceId) {
      throw new UserFacingError("Workspace ID is required");
    }

    await requireWorkspaceRole(db, userId, cleanWorkspaceId, "agency_admin");
    const input = SaveTaxProfileSchema.parse(rawInput);

    const legalName = input.legalName?.trim() || undefined;
    const rawGstin = input.gstin?.trim().toUpperCase() ?? "";
    const rawStateCode = input.stateCode?.trim().toUpperCase() ?? "";

    if (rawGstin && !GSTIN_REGEX.test(rawGstin)) {
      throw new UserFacingError("GSTIN must be a valid 15-character alphanumeric code");
    }
    if (rawStateCode && !STATE_CODE_REGEX.test(rawStateCode)) {
      throw new UserFacingError("State code must be a 2-letter uppercase Indian state code");
    }

    const taxProfileJson: { legalName?: string; gstin?: string; stateCode?: string } = {
      ...(legalName ? { legalName } : {}),
      ...(rawGstin ? { gstin: rawGstin } : {}),
      ...(rawStateCode ? { stateCode: rawStateCode } : {}),
    };

    const [updated] = await db
      .update(workspaces)
      .set({ taxProfileJson, updatedAt: new Date() })
      .where(eq(workspaces.id, cleanWorkspaceId))
      .returning();

    if (!updated) {
      throw new UserFacingError("Workspace not found");
    }

    revalidatePath("/dashboard", "layout");
    revalidatePath("/dashboard/payments");
    revalidatePath("/dashboard/orders");

    return {
      workspaceId: updated.id,
      taxProfileJson,
    };
  });
}

/**
 * Verifies workspace ownership and `editor` RBAC before manually approving and settling a Direct UPI order.
 */
export async function approveUpiOrderAction(workspaceId: string, orderId: string) {
  return runCommerceAction(async ({ db, userId }) => {
    const cleanWorkspaceId = workspaceId.trim();
    const cleanOrderId = orderId.trim();
    if (!cleanWorkspaceId || !cleanOrderId) {
      throw new UserFacingError("Workspace ID and Order ID are required");
    }

    await requireWorkspaceRole(db, userId, cleanWorkspaceId, "editor");

    const [order] = await db
      .select({
        id: orders.id,
        workspaceId: orders.workspaceId,
        railType: orders.railType,
        utrReference: orders.utrReference,
        status: orders.status,
      })
      .from(orders)
      .where(and(eq(orders.id, cleanOrderId), eq(orders.workspaceId, cleanWorkspaceId)))
      .limit(1);

    if (!order) {
      throw new UserFacingError("Order not found in workspace");
    }
    if (order.railType !== "upi_direct") {
      throw new UserFacingError("Manual approval is only supported for Direct UPI orders");
    }

    const settled = await settleOrderAsPaid(db, {
      orderId: order.id,
      gatewayRef: order.utrReference ?? "MANUAL-UTR",
    });

    const handle = await fetchWorkspaceHandle(db, cleanWorkspaceId);
    revalidatePath("/dashboard", "layout");
    revalidatePath("/dashboard/orders");
    revalidatePath("/dashboard/analytics");
    revalidatePath(`/orders/${order.id}`);
    if (handle) {
      revalidatePath(`/@${handle}`);
    }

    return {
      alreadyPaid: settled.alreadyPaid,
      order: settled.order,
      invoiceNumber: settled.invoiceNumber,
      splits: settled.splits,
    };
  });
}

/**
 * Atomically transitions a `paid` order to `refunded`, revokes active entitlements,
 * cancels active bookings, and reverses ledger splits. Requires `agency_admin` or `owner`.
 */
export async function refundOrderAction(workspaceId: string, orderId: string) {
  return runCommerceAction(async ({ db, userId }) => {
    const cleanWorkspaceId = workspaceId.trim();
    const cleanOrderId = orderId.trim();
    if (!cleanWorkspaceId || !cleanOrderId) {
      throw new UserFacingError("Workspace ID and Order ID are required");
    }

    await requireWorkspaceRole(db, userId, cleanWorkspaceId, "agency_admin");

    const [refundedOrder] = await db
      .update(orders)
      .set({ status: "refunded" })
      .where(
        and(
          eq(orders.id, cleanOrderId),
          eq(orders.workspaceId, cleanWorkspaceId),
          eq(orders.status, "paid")
        )
      )
      .returning();

    if (!refundedOrder) {
      const [existing] = await db
        .select({ id: orders.id, status: orders.status })
        .from(orders)
        .where(and(eq(orders.id, cleanOrderId), eq(orders.workspaceId, cleanWorkspaceId)))
        .limit(1);

      if (!existing) {
        throw new UserFacingError("Order not found in workspace");
      }
      if (existing.status === "refunded") {
        throw new UserFacingError("Order has already been refunded");
      }
      throw new UserFacingError("Only paid orders can be refunded");
    }

    const now = new Date();
    await Promise.all([
      db
        .update(entitlements)
        .set({ revokedAt: now })
        .where(
          and(
            eq(entitlements.orderId, refundedOrder.id),
            eq(entitlements.workspaceId, cleanWorkspaceId),
            isNull(entitlements.revokedAt)
          )
        ),
      db
        .update(bookings)
        .set({ status: "cancelled" })
        .where(
          and(
            eq(bookings.orderId, refundedOrder.id),
            eq(bookings.workspaceId, cleanWorkspaceId),
            inArray(bookings.status, ["confirmed", "pending_payment"])
          )
        ),
      db
        .update(ledgerSplits)
        .set({ settlementStatus: "reversed" })
        .where(
          and(
            eq(ledgerSplits.orderId, refundedOrder.id),
            eq(ledgerSplits.workspaceId, cleanWorkspaceId)
          )
        ),
    ]);

    const handle = await fetchWorkspaceHandle(db, cleanWorkspaceId);
    revalidatePath("/dashboard", "layout");
    revalidatePath("/dashboard/orders");
    revalidatePath("/dashboard/analytics");
    revalidatePath(`/orders/${refundedOrder.id}`);
    if (handle) {
      revalidatePath(`/@${handle}`);
    }

    return { order: refundedOrder };
  });
}
