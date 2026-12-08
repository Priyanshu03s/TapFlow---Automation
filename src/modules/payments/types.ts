export type PaymentRailType =
  | "upi_direct"
  | "razorpay_byo"
  | "cashfree_byo"
  | "stripe_byo"
  | "sandbox_test";

export type HeaderSource = Headers | Record<string, string | string[] | undefined>;

export interface CreateCheckoutInput {
  orderId: string;
  workspaceId: string;
  productTitle: string;
  amountMinor: number;
  currency: string;
  buyerEmail: string;
  publicConfig?: {
    upiId?: string;
    upiName?: string;
    keyId?: string;
  };
  appUrl?: string;
}

export interface CheckoutSessionResult {
  railType: PaymentRailType;
  mode: "upi_qr" | "gateway_redirect" | "sandbox_instant";
  externalSessionId: string;
  upiUri?: string;
  upiQrSvg?: string;
  checkoutUrl?: string;
  keyId?: string;
}

export interface VerifyWebhookSignatureInput {
  rawBody: string;
  headers: HeaderSource;
  secret: string;
}

export interface ParsedWebhookEvent {
  railType: PaymentRailType;
  eventType: "payment.paid" | "payment.failed" | "payment.refunded" | "ignored";
  orderId: string | null;
  gatewayRef: string | null;
  amountMinor: number | null;
  currency: string | null;
}

export interface PaymentRailAdapter {
  readonly railType: PaymentRailType;
  createCheckout(input: CreateCheckoutInput): CheckoutSessionResult;
  verifyWebhookSignature(input: VerifyWebhookSignatureInput): boolean;
  parseWebhookEvent(rawBody: string): ParsedWebhookEvent;
}
