import { verifyHmacBase64, verifyHmacToken } from "@/lib/crypto";
import { UserFacingError } from "@/lib/errors";
import { buildUpiDeepLink, renderUpiQrSvg } from "./upi-qr";
import type {
  CheckoutSessionResult,
  CreateCheckoutInput,
  HeaderSource,
  ParsedWebhookEvent,
  PaymentRailAdapter,
  PaymentRailType,
} from "./types";

/**
 * Resolves a request header case-insensitively across Web `Headers` and plain header objects.
 */
export function getNormalizedHeader(headers: HeaderSource, name: string): string | undefined {
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name) ?? undefined;
  }

  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== target) continue;
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value[0];
  }
  return undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function asInteger(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function majorUnitsToMinor(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(value * 100);
  }
  if (typeof value === "string" && /^\d+(\.\d{1,2})?$/.test(value.trim())) {
    return Math.round(Number(value.trim()) * 100);
  }
  return null;
}

function parseWebhookJson(rawBody: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(rawBody);
    const record = asRecord(parsed);
    if (!record) {
      throw new Error("Webhook JSON payload must be an object");
    }
    return record;
  } catch (error) {
    if (error instanceof Error && error.message.includes("object")) {
      throw error;
    }
    throw new Error("Invalid webhook JSON payload");
  }
}

function mapEventType(
  rawEvent: string | null,
  paidEvents: readonly string[],
  failedEvents: readonly string[],
  refundedEvents: readonly string[]
): ParsedWebhookEvent["eventType"] {
  if (!rawEvent) return "ignored";
  if (paidEvents.includes(rawEvent)) return "payment.paid";
  if (failedEvents.includes(rawEvent)) return "payment.failed";
  if (refundedEvents.includes(rawEvent)) return "payment.refunded";
  return "ignored";
}

function createGatewayRedirectCheckout(
  railType: Exclude<PaymentRailType, "upi_direct" | "sandbox_test">,
  prefix: string,
  input: CreateCheckoutInput
): CheckoutSessionResult {
  const baseUrl = input.appUrl?.replace(/\/+$/, "");
  return {
    railType,
    mode: "gateway_redirect",
    externalSessionId: `${prefix}_${input.orderId}`,
    keyId: input.publicConfig?.keyId,
    checkoutUrl: baseUrl ? `${baseUrl}/orders/${input.orderId}?rail=${railType}` : undefined,
  };
}

const upiDirectAdapter: PaymentRailAdapter = {
  railType: "upi_direct",
  createCheckout(input) {
    const upiId = input.publicConfig?.upiId;
    if (!upiId) {
      throw new UserFacingError("Creator UPI ID is not configured for Direct UPI checkout");
    }
    const upiUri = buildUpiDeepLink({
      upiId,
      payeeName: input.publicConfig?.upiName?.trim() || "TapFlow Creator",
      amountMinor: input.amountMinor,
      orderRef: input.orderId,
      currency: input.currency,
    });
    return {
      railType: "upi_direct",
      mode: "upi_qr",
      externalSessionId: input.orderId,
      upiUri,
      upiQrSvg: renderUpiQrSvg(upiUri),
    };
  },
  verifyWebhookSignature() {
    // Direct UPI settles via buyer UTR submission and authenticated creator verification, not external webhooks.
    return false;
  },
  parseWebhookEvent() {
    return {
      railType: "upi_direct",
      eventType: "ignored",
      orderId: null,
      gatewayRef: null,
      amountMinor: null,
      currency: null,
    };
  },
};

const razorpayByoAdapter: PaymentRailAdapter = {
  railType: "razorpay_byo",
  createCheckout(input) {
    return createGatewayRedirectCheckout("razorpay_byo", "rzp", input);
  },
  verifyWebhookSignature({ rawBody, headers, secret }) {
    const sig = getNormalizedHeader(headers, "x-razorpay-signature");
    return sig ? verifyHmacToken(rawBody, sig, secret) : false;
  },
  parseWebhookEvent(rawBody) {
    const body = parseWebhookJson(rawBody);
    const event = asString(body.event);
    const payload = asRecord(body.payload);
    const paymentEntity = asRecord(asRecord(payload?.payment)?.entity);
    const orderEntity = asRecord(asRecord(payload?.order)?.entity);
    const notes = asRecord(paymentEntity?.notes) ?? asRecord(orderEntity?.notes);

    return {
      railType: "razorpay_byo",
      eventType: mapEventType(
        event,
        ["payment.captured", "order.paid"],
        ["payment.failed"],
        ["refund.processed", "refund.created"]
      ),
      orderId:
        asString(notes?.orderId) ??
        asString(orderEntity?.receipt) ??
        asString(body.orderId),
      gatewayRef: asString(paymentEntity?.id) ?? asString(body.paymentId),
      amountMinor: asInteger(paymentEntity?.amount) ?? asInteger(body.amountMinor),
      currency: (asString(paymentEntity?.currency) ?? asString(body.currency))?.toUpperCase() ?? null,
    };
  },
};

const cashfreeByoAdapter: PaymentRailAdapter = {
  railType: "cashfree_byo",
  createCheckout(input) {
    return createGatewayRedirectCheckout("cashfree_byo", "cf", input);
  },
  verifyWebhookSignature({ rawBody, headers, secret }) {
    const signature = getNormalizedHeader(headers, "x-webhook-signature");
    const timestamp = getNormalizedHeader(headers, "x-webhook-timestamp");
    const cleanTimestamp = timestamp?.trim();
    if (!signature || !cleanTimestamp) {
      return false;
    }
    return verifyHmacBase64(`${cleanTimestamp}${rawBody}`, signature, secret);
  },
  parseWebhookEvent(rawBody) {
    const body = parseWebhookJson(rawBody);
    const event = asString(body.type) ?? asString(body.event);
    const data = asRecord(body.data);
    const orderObj = asRecord(data?.order);
    const paymentObj = asRecord(data?.payment);

    const majorAmount =
      majorUnitsToMinor(orderObj?.order_amount) ??
      majorUnitsToMinor(paymentObj?.payment_amount);

    return {
      railType: "cashfree_byo",
      eventType: mapEventType(
        event,
        ["PAYMENT_SUCCESS_WEBHOOK"],
        ["PAYMENT_FAILED_WEBHOOK", "PAYMENT_USER_DROPPED_WEBHOOK"],
        ["REFUND_STATUS_WEBHOOK"]
      ),
      orderId: asString(orderObj?.order_id) ?? asString(body.orderId),
      gatewayRef: asString(paymentObj?.cf_payment_id) ?? asString(body.paymentId),
      amountMinor: asInteger(body.amountMinor) ?? majorAmount,
      currency:
        (asString(orderObj?.order_currency) ?? asString(body.currency))?.toUpperCase() ?? null,
    };
  },
};

const stripeByoAdapter: PaymentRailAdapter = {
  railType: "stripe_byo",
  createCheckout(input) {
    return createGatewayRedirectCheckout("stripe_byo", "cs_byo", input);
  },
  verifyWebhookSignature({ rawBody, headers, secret }) {
    const sigHeader = getNormalizedHeader(headers, "stripe-signature");
    if (!sigHeader || !secret?.trim()) {
      return false;
    }

    let timestamp = "";
    const v1Signatures: string[] = [];
    for (const part of sigHeader.split(",")) {
      const eqIdx = part.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = part.slice(0, eqIdx).trim();
      const val = part.slice(eqIdx + 1).trim();
      if (key === "t" && /^\d+$/.test(val)) {
        timestamp = val;
      } else if (key === "v1" && val) {
        v1Signatures.push(val);
      }
    }

    if (!timestamp || v1Signatures.length === 0) {
      return false;
    }

    const signedPayload = `${timestamp}.${rawBody}`;
    return v1Signatures.some((sig) => verifyHmacToken(signedPayload, sig, secret));
  },
  parseWebhookEvent(rawBody) {
    const body = parseWebhookJson(rawBody);
    const event = asString(body.type) ?? asString(body.event);
    const obj = asRecord(asRecord(body.data)?.object);
    const metadata = asRecord(obj?.metadata);

    return {
      railType: "stripe_byo",
      eventType: mapEventType(
        event,
        ["checkout.session.completed", "payment_intent.succeeded"],
        ["payment_intent.payment_failed", "checkout.session.expired"],
        ["charge.refunded"]
      ),
      orderId:
        asString(obj?.client_reference_id) ??
        asString(metadata?.orderId) ??
        asString(body.orderId),
      gatewayRef:
        asString(obj?.payment_intent) ??
        asString(obj?.id) ??
        asString(body.paymentIntentId),
      amountMinor:
        asInteger(obj?.amount_total) ??
        asInteger(obj?.amount) ??
        asInteger(body.amountMinor),
      currency: (asString(obj?.currency) ?? asString(body.currency))?.toUpperCase() ?? null,
    };
  },
};

const sandboxTestAdapter: PaymentRailAdapter = {
  railType: "sandbox_test",
  createCheckout(input) {
    const baseUrl = input.appUrl?.replace(/\/+$/, "");
    return {
      railType: "sandbox_test",
      mode: "sandbox_instant",
      externalSessionId: `sbx_${input.orderId}`,
      checkoutUrl: baseUrl ? `${baseUrl}/orders/${input.orderId}` : undefined,
    };
  },
  verifyWebhookSignature({ rawBody, headers, secret }) {
    const sig = getNormalizedHeader(headers, "x-tapflow-signature");
    return sig ? verifyHmacToken(rawBody, sig, secret) : false;
  },
  parseWebhookEvent(rawBody) {
    const body = parseWebhookJson(rawBody);
    const event = asString(body.event) ?? asString(body.type);
    return {
      railType: "sandbox_test",
      eventType: mapEventType(
        event,
        ["payment.paid"],
        ["payment.failed"],
        ["payment.refunded"]
      ),
      orderId: asString(body.orderId),
      gatewayRef: asString(body.gatewayRef),
      amountMinor: asInteger(body.amountMinor),
      currency: asString(body.currency)?.toUpperCase() ?? null,
    };
  },
};

const ADAPTER_REGISTRY: Record<PaymentRailType, PaymentRailAdapter> = {
  upi_direct: upiDirectAdapter,
  razorpay_byo: razorpayByoAdapter,
  cashfree_byo: cashfreeByoAdapter,
  stripe_byo: stripeByoAdapter,
  sandbox_test: sandboxTestAdapter,
};

/**
 * Returns the concrete payment rail adapter for checkout session initialization and webhook verification.
 */
export function getPaymentRailAdapter(railType: PaymentRailType): PaymentRailAdapter {
  if (!Object.hasOwn(ADAPTER_REGISTRY, railType)) {
    throw new UserFacingError(`Unsupported payment rail: ${String(railType)}`);
  }
  return ADAPTER_REGISTRY[railType];
}
