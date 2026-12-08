import { describe, it, expect } from "vitest";
import crypto from "node:crypto";
import {
  encryptSecret,
  decryptSecret,
  signHmacToken,
  verifyHmacToken,
  verifyHmacBase64,
} from "@/lib/crypto";
import { buildUpiDeepLink, renderUpiQrSvg } from "@/modules/payments/upi-qr";
import { getPaymentRailAdapter } from "@/modules/payments/adapters";

describe("AES-256-GCM secrets & HMAC verification", () => {
  const key = "tapflow_test_master_key_at_least_32_bytes";

  it("round-trips encrypted gateway secrets with unique random IVs and rejects tampering or wrong keys", () => {
    const secretPayload = JSON.stringify({ keySecret: "rzp_live_123" });
    const cipher1 = encryptSecret(secretPayload, key);
    const cipher2 = encryptSecret(secretPayload, key);

    expect(cipher1).not.toContain("rzp_live_123");
    expect(cipher1).not.toBe(cipher2);
    expect(JSON.parse(decryptSecret(cipher1, key))).toEqual({ keySecret: "rzp_live_123" });
    expect(JSON.parse(decryptSecret(cipher2, key))).toEqual({ keySecret: "rzp_live_123" });

    const tampered = cipher1.slice(0, -2) + (cipher1.endsWith("AA") ? "BB" : "AA");
    expect(() => decryptSecret(tampered, key)).toThrow();
    expect(() => decryptSecret(cipher1, "wrong_master_key_32_bytes_minimum")).toThrow();
    expect(() => encryptSecret("secret", "short")).toThrow();
    expect(() => encryptSecret("secret", " ".repeat(32))).toThrow();
    expect(() => decryptSecret(cipher1, " ".repeat(32))).toThrow();
  });

  it("verifies constant-time HMAC-SHA256 hex tokens across casing and rejects tampered/wrong-length/whitespace secrets", () => {
    const payload = JSON.stringify({ event: "payment.captured", orderId: "ord_123" });
    const secret = "whsec_test_999";
    const expected = signHmacToken(payload, secret);

    expect(verifyHmacToken(payload, expected, secret)).toBe(true);
    expect(verifyHmacToken(payload, expected.toUpperCase(), secret)).toBe(true);

    const flippedLastChar = expected.slice(0, -1) + (expected.endsWith("0") ? "1" : "0");
    expect(verifyHmacToken(payload, flippedLastChar, secret)).toBe(false);
    expect(verifyHmacToken(payload, "deadbeef", secret)).toBe(false);
    expect(verifyHmacToken(payload, "z".repeat(64), secret)).toBe(false);
    expect(verifyHmacToken(payload, expected, "")).toBe(false);

    const whitespaceSecret = "   \t  ";
    expect(() => signHmacToken(payload, whitespaceSecret)).toThrow();
    const wsHexSig = crypto.createHmac("sha256", whitespaceSecret).update(payload).digest("hex");
    const wsBase64Sig = crypto.createHmac("sha256", whitespaceSecret).update(payload).digest("base64");
    expect(verifyHmacToken(payload, wsHexSig, whitespaceSecret)).toBe(false);
    expect(verifyHmacBase64(payload, wsBase64Sig, whitespaceSecret)).toBe(false);
  });
});

describe("UPI deep link & synchronous QR SVG generator", () => {
  it("builds valid amount-locked UPI deep links and XML-safe scannable QR SVG", () => {
    const uri = buildUpiDeepLink({
      upiId: "ananya@okhdfc",
      payeeName: "Ananya Studio",
      amountMinor: 149900,
      orderRef: "TF-ORD001",
    });

    expect(uri.startsWith("upi://pay?")).toBe(true);
    expect(uri).toContain("pa=ananya%40okhdfc");
    expect(uri).toContain("pn=Ananya%20Studio");
    expect(uri).toContain("am=1499.00");
    expect(uri).toContain("cu=INR");
    expect(uri).toContain("tn=TF-ORD001");

    const svg = renderUpiQrSvg(uri);
    expect(svg).toContain("<svg");
    expect(svg).toContain("<rect");
    expect(svg).toContain("#000000");
    expect(svg).toContain("#FFFFFF");
    expect(svg).toContain("</svg>");
  });

  it("rejects invalid UPI deep link and QR inputs", () => {
    expect(() =>
      buildUpiDeepLink({
        upiId: "invalid-vpa-without-at",
        payeeName: "Ananya",
        amountMinor: 10000,
        orderRef: "ORD-1",
      })
    ).toThrow();

    expect(() =>
      buildUpiDeepLink({
        upiId: "ananya@okhdfc",
        payeeName: "Ananya",
        amountMinor: 0,
        orderRef: "ORD-1",
      })
    ).toThrow();

    expect(() =>
      buildUpiDeepLink({
        upiId: "ananya@okhdfc",
        payeeName: "Ananya",
        amountMinor: 100.5,
        orderRef: "ORD-1",
      })
    ).toThrow();

    expect(() =>
      buildUpiDeepLink({
        upiId: "ananya@okhdfc",
        payeeName: "   ",
        amountMinor: 10000,
        orderRef: "ORD-1",
      })
    ).toThrow();

    expect(() =>
      buildUpiDeepLink({
        upiId: "ananya@okhdfc",
        payeeName: "Ananya",
        amountMinor: 10000,
        orderRef: "ORD-1",
        currency: "USD",
      })
    ).toThrow();

    expect(() => renderUpiQrSvg("")).toThrow();
    expect(() => renderUpiQrSvg("https://evil.example/pay")).toThrow();
  });
});

describe("Payment rail adapters", () => {
  it("supports upi_direct checkout session creation and rejects external webhooks", () => {
    const adapter = getPaymentRailAdapter("upi_direct");
    const session = adapter.createCheckout({
      orderId: "ord_upi_1",
      workspaceId: "ws_1",
      productTitle: "Strength Plan",
      amountMinor: 149900,
      currency: "INR",
      buyerEmail: "buyer@example.com",
      publicConfig: { upiId: "ananya@okhdfc", upiName: "Ananya Studio" },
    });

    expect(session.railType).toBe("upi_direct");
    expect(session.mode).toBe("upi_qr");
    expect(session.upiUri).toContain("pa=ananya%40okhdfc");
    expect(session.upiQrSvg).toContain("<svg");
    expect(
      adapter.verifyWebhookSignature({
        rawBody: JSON.stringify({ orderId: "ord_upi_1" }),
        headers: {},
        secret: "any",
      })
    ).toBe(false);
    expect(adapter.parseWebhookEvent("{}").eventType).toBe("ignored");
  });

  it("verifies Razorpay signatures case-insensitively across Headers and Record and parses events", () => {
    const adapter = getPaymentRailAdapter("razorpay_byo");
    const secret = "rzp_whsec_test_123";
    const rawBody = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_rzp_99",
            amount: 149900,
            currency: "INR",
            notes: { orderId: "ord_rzp_1" },
          },
        },
      },
    });
    const sig = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

    expect(
      adapter.verifyWebhookSignature({
        rawBody,
        headers: { "X-Razorpay-Signature": sig },
        secret,
      })
    ).toBe(true);
    expect(
      adapter.verifyWebhookSignature({
        rawBody,
        headers: new Headers({ "x-razorpay-signature": sig }),
        secret,
      })
    ).toBe(true);
    expect(
      adapter.verifyWebhookSignature({
        rawBody,
        headers: { "x-razorpay-signature": "0".repeat(64) },
        secret,
      })
    ).toBe(false);

    const parsed = adapter.parseWebhookEvent(rawBody);
    expect(parsed).toEqual({
      railType: "razorpay_byo",
      eventType: "payment.paid",
      orderId: "ord_rzp_1",
      gatewayRef: "pay_rzp_99",
      amountMinor: 149900,
      currency: "INR",
    });

    const checkout = adapter.createCheckout({
      orderId: "ord_rzp_1",
      workspaceId: "ws_1",
      productTitle: "Strength Plan",
      amountMinor: 149900,
      currency: "INR",
      buyerEmail: "buyer@example.com",
      publicConfig: { keyId: "rzp_live_key_1" },
      appUrl: "http://localhost:3000",
    });
    expect(checkout.mode).toBe("gateway_redirect");
    expect(checkout.keyId).toBe("rzp_live_key_1");
  });

  it("verifies Stripe t=...,v1=... signatures (including multiple v1 values) and parses events", () => {
    const adapter = getPaymentRailAdapter("stripe_byo");
    const secret = "whsec_stripe_123";
    const rawBody = JSON.stringify({
      id: "evt_stripe_1",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_1",
          payment_intent: "pi_test_1",
          amount_total: 1900,
          currency: "usd",
          client_reference_id: "ord_stripe_1",
        },
      },
    });
    const ts = "1700000000";
    const v1 = crypto.createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
    const header = `t=${ts},v1=deadbeef,v1=${v1}`;

    expect(
      adapter.verifyWebhookSignature({
        rawBody,
        headers: { "Stripe-Signature": header },
        secret,
      })
    ).toBe(true);
    expect(
      adapter.verifyWebhookSignature({
        rawBody,
        headers: new Headers({ "stripe-signature": header }),
        secret,
      })
    ).toBe(true);
    expect(
      adapter.verifyWebhookSignature({
        rawBody: rawBody + " ",
        headers: { "stripe-signature": header },
        secret,
      })
    ).toBe(false);

    expect(adapter.parseWebhookEvent(rawBody)).toEqual({
      railType: "stripe_byo",
      eventType: "payment.paid",
      orderId: "ord_stripe_1",
      gatewayRef: "pi_test_1",
      amountMinor: 1900,
      currency: "USD",
    });
  });

  it("verifies Cashfree x-webhook-signature + x-webhook-timestamp in constant time and parses events", () => {
    const adapter = getPaymentRailAdapter("cashfree_byo");
    const secret = "cf_secret_key_123";
    const timestamp = "1700000000000";
    const rawBody = JSON.stringify({
      type: "PAYMENT_SUCCESS_WEBHOOK",
      data: {
        order: { order_id: "ord_cf_1", order_amount: 1499.0, order_currency: "INR" },
        payment: { cf_payment_id: "cf_pay_77", payment_status: "SUCCESS", payment_amount: 1499.0 },
      },
    });
    const sig = crypto
      .createHmac("sha256", secret)
      .update(`${timestamp}${rawBody}`)
      .digest("base64");

    expect(
      adapter.verifyWebhookSignature({
        rawBody,
        headers: {
          "X-Webhook-Signature": sig,
          "X-Webhook-Timestamp": timestamp,
        },
        secret,
      })
    ).toBe(true);
    expect(
      adapter.verifyWebhookSignature({
        rawBody,
        headers: new Headers({ "x-webhook-signature": sig }),
        secret,
      })
    ).toBe(false);
    expect(
      adapter.verifyWebhookSignature({
        rawBody,
        headers: {
          "x-webhook-signature": "invalidbase64==",
          "x-webhook-timestamp": timestamp,
        },
        secret,
      })
    ).toBe(false);

    expect(adapter.parseWebhookEvent(rawBody)).toEqual({
      railType: "cashfree_byo",
      eventType: "payment.paid",
      orderId: "ord_cf_1",
      gatewayRef: "cf_pay_77",
      amountMinor: 149900,
      currency: "INR",
    });

    const whitespaceTs = "   ";
    const wsTsSig = crypto
      .createHmac("sha256", secret)
      .update(`${whitespaceTs}${rawBody}`)
      .digest("base64");
    expect(
      adapter.verifyWebhookSignature({
        rawBody,
        headers: {
          "x-webhook-signature": wsTsSig,
          "x-webhook-timestamp": whitespaceTs,
        },
        secret,
      })
    ).toBe(false);
  });

  it("rejects fractional minor-unit amounts without silent rounding across webhook parsers", () => {
    expect(
      getPaymentRailAdapter("razorpay_byo").parseWebhookEvent(
        JSON.stringify({ event: "payment.captured", orderId: "ord_1", amountMinor: 1499.75 })
      ).amountMinor
    ).toBeNull();

    expect(
      getPaymentRailAdapter("stripe_byo").parseWebhookEvent(
        JSON.stringify({
          type: "checkout.session.completed",
          data: { object: { client_reference_id: "ord_2", amount_total: 1900.25 } },
        })
      ).amountMinor
    ).toBeNull();

    expect(
      getPaymentRailAdapter("cashfree_byo").parseWebhookEvent(
        JSON.stringify({ type: "PAYMENT_SUCCESS_WEBHOOK", orderId: "ord_3", amountMinor: 499.9 })
      ).amountMinor
    ).toBeNull();

    expect(
      getPaymentRailAdapter("sandbox_test").parseWebhookEvent(
        JSON.stringify({ event: "payment.paid", orderId: "ord_4", amountMinor: 499.5 })
      ).amountMinor
    ).toBeNull();
  });

  it("supports sandbox_test instant checkout, HMAC signature verification, and event parsing", () => {
    const adapter = getPaymentRailAdapter("sandbox_test");
    const checkout = adapter.createCheckout({
      orderId: "ord_sbx_1",
      workspaceId: "ws_1",
      productTitle: "Test Offer",
      amountMinor: 49900,
      currency: "INR",
      buyerEmail: "buyer@example.com",
      appUrl: "http://localhost:3000",
    });
    expect(checkout.mode).toBe("sandbox_instant");
    expect(checkout.checkoutUrl).toBe("http://localhost:3000/orders/ord_sbx_1");

    const secret = "sbx_secret_123";
    const rawBody = JSON.stringify({
      event: "payment.paid",
      orderId: "ord_sbx_1",
      gatewayRef: "SBX-1",
      amountMinor: 49900,
      currency: "INR",
    });
    const sig = signHmacToken(rawBody, secret);

    expect(
      adapter.verifyWebhookSignature({
        rawBody,
        headers: { "X-TapFlow-Signature": sig },
        secret,
      })
    ).toBe(true);
    expect(
      adapter.verifyWebhookSignature({
        rawBody,
        headers: {},
        secret,
      })
    ).toBe(false);

    expect(adapter.parseWebhookEvent(rawBody)).toEqual({
      railType: "sandbox_test",
      eventType: "payment.paid",
      orderId: "ord_sbx_1",
      gatewayRef: "SBX-1",
      amountMinor: 49900,
      currency: "INR",
    });
  });
});
