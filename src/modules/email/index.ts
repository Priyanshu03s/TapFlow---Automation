import crypto from "node:crypto";
import { Resend } from "resend";
import { escapeBrandXml, renderEmailBrandHeaderHtml, TAPFLOW_COLORS } from "@/lib/brand-identity";
import { loadEnvConfig } from "@/lib/env";

const MAX_DEV_OUTBOX_RECORDS = 200;
const moduleDevOutbox: SentEmailRecord[] = [];

interface DevSinkIdempotencyEntry {
  payloadHash: string;
  result: Extract<EmailSendResult, { ok: true }>;
}

const devSentBySink = new WeakMap<SentEmailRecord[], Map<string, DevSinkIdempotencyEntry>>();

function getSinkIdempotencyMap(sink: SentEmailRecord[]): Map<string, DevSinkIdempotencyEntry> {
  let map = devSentBySink.get(sink);
  if (!map) {
    map = new Map();
    devSentBySink.set(sink, map);
  }
  return map;
}

export interface SentEmailRecord {
  id: string;
  mode: "dev_sink";
  idempotencyKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  createdAtIso: string;
}

export type EmailSendResult =
  | {
      ok: true;
      mode: "dev_sink" | "resend";
      id: string;
      idempotencyKey: string;
    }
  | {
      ok: false;
      mode: "dev_sink" | "resend";
      error: string;
      idempotencyKey: string;
    };

export interface OrderReceiptEmailInput {
  orderId: string;
  toEmail: string;
  offerTitle: string;
  amountFormatted: string;
  accessUrl: string;
  invoiceNumber?: string;
}

export interface AbandonedCartEmailInput {
  orderId: string;
  toEmail: string;
  offerTitle: string;
  checkoutUrl: string;
}

export interface BroadcastEmailInput {
  broadcastId: string;
  creatorName: string;
  toEmail: string;
  subject: string;
  bodyText: string;
  couponCode?: string | null;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
}

export interface EmailAdapterOptions {
  apiKey?: string;
  fromEmail?: string;
  devSink?: SentEmailRecord[];
}

export interface EmailAdapter {
  sendOrderReceipt(input: OrderReceiptEmailInput): Promise<EmailSendResult>;
  sendAbandonedCartReminder(input: AbandonedCartEmailInput): Promise<EmailSendResult>;
  sendBroadcastEmail(input: BroadcastEmailInput): Promise<EmailSendResult>;
}

interface EmailTemplateContent {
  subtitle: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
}

function sanitizeHeaderText(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function sanitizeEmailHref(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed) || (trimmed.startsWith("/") && !trimmed.startsWith("//"))) {
    return trimmed;
  }
  return "#";
}

function renderBrandedEmailHtml(content: EmailTemplateContent): string {
  const header = renderEmailBrandHeaderHtml({ subtitle: content.subtitle });
  const safeHeading = escapeBrandXml(content.heading);
  const cleanCtaLabel = content.ctaLabel?.trim();
  const hasCtaUrl = typeof content.ctaUrl === "string" && content.ctaUrl.trim().length > 0;
  const safeCtaHref = hasCtaUrl ? sanitizeEmailHref(content.ctaUrl!) : "#";
  const ctaBlock =
    cleanCtaLabel && hasCtaUrl
      ? `<div style="margin-top:20px;">
          <a href="${escapeBrandXml(safeCtaHref)}" style="display:inline-block;padding:12px 20px;background:${TAPFLOW_COLORS.cobaltPrimary};color:${TAPFLOW_COLORS.white};text-decoration:none;border-radius:10px;font-weight:600;font-size:14px;">${escapeBrandXml(cleanCtaLabel)}</a>
        </div>`
      : "";

  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:${TAPFLOW_COLORS.iceSurface};font-family:Plus Jakarta Sans,system-ui,-apple-system,Segoe UI,sans-serif;color:${TAPFLOW_COLORS.inkDark};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:${TAPFLOW_COLORS.white};border-radius:16px;border:1px solid ${TAPFLOW_COLORS.iceMuted};overflow:hidden;">
    <tr>
      <td>${header}</td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:${TAPFLOW_COLORS.inkDark};">${safeHeading}</h1>
        ${content.bodyHtml}
        ${ctaBlock}
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Returns a snapshot of captured emails recorded in the local in-memory dev outbox.
 */
export function getDevEmailOutbox(): readonly SentEmailRecord[] {
  return moduleDevOutbox.slice();
}

/**
 * Clears all captured records from the module-level dev email outbox.
 */
export function clearDevEmailOutbox(): void {
  moduleDevOutbox.length = 0;
  devSentBySink.delete(moduleDevOutbox);
}

function buildOrderIdempotencyKey(
  prefix: "order-receipt" | "abandoned-cart",
  rawOrderId: string
):
  | { ok: true; cleanOrderId: string; idempotencyKey: string }
  | { ok: false; error: string; idempotencyKey: string } {
  if (/[\r\n]/.test(rawOrderId)) {
    return {
      ok: false,
      error: "Invalid orderId: CR/LF control characters are not allowed",
      idempotencyKey: `${prefix}/`,
    };
  }
  const cleanOrderId = rawOrderId.trim();
  if (!cleanOrderId) {
    return {
      ok: false,
      error: "Order ID and recipient email are required",
      idempotencyKey: `${prefix}/`,
    };
  }
  return {
    ok: true,
    cleanOrderId,
    idempotencyKey: `${prefix}/${cleanOrderId}`,
  };
}

/**
 * Creates a transactional email sender backed by Resend (`{ data, error }` + `idempotencyKey`)
 * or a zero-cost in-memory dev sink when `RESEND_API_KEY` is blank.
 */
export function createEmailSender(options?: EmailAdapterOptions): EmailAdapter {
  const needsEnv = options?.apiKey === undefined || !options?.fromEmail?.trim();
  const env = needsEnv ? loadEnvConfig() : null;
  const apiKey = options?.apiKey !== undefined ? options.apiKey.trim() : (env!.resendApiKey?.trim() ?? "");
  const fromEmail = sanitizeHeaderText(options?.fromEmail?.trim() || env!.resendFromEmail);
  const sink = options?.devSink ?? moduleDevOutbox;
  const mode: "resend" | "dev_sink" = apiKey ? "resend" : "dev_sink";
  let resendClient: Resend | null = null;

  async function dispatchEmail(params: {
    orderId: string;
    idempotencyKey: string;
    toEmail: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<EmailSendResult> {
    if (/[\r\n]/.test(params.toEmail)) {
      return {
        ok: false,
        mode,
        error: "Invalid recipient email: CR/LF control characters are not allowed",
        idempotencyKey: params.idempotencyKey,
      };
    }

    const cleanOrderId = params.orderId.trim();
    const cleanTo = sanitizeHeaderText(params.toEmail);
    const cleanSubject = sanitizeHeaderText(params.subject);

    if (!cleanOrderId || !cleanTo || !params.idempotencyKey.trim()) {
      return {
        ok: false,
        mode,
        error: "Order ID and recipient email are required",
        idempotencyKey: params.idempotencyKey,
      };
    }

    if (!apiKey) {
      const sinkMap = getSinkIdempotencyMap(sink);
      const payloadHash = crypto
        .createHash("sha256")
        .update(JSON.stringify([fromEmail, cleanTo, cleanSubject, params.html]))
        .digest("hex");
      const existing = sinkMap.get(params.idempotencyKey);
      if (existing) {
        if (existing.payloadHash === payloadHash) {
          return existing.result;
        }
        return {
          ok: false,
          mode: "dev_sink",
          idempotencyKey: params.idempotencyKey,
          error: "Idempotency key already used with a different email payload",
        };
      }

      const id = `dev_email_${crypto.randomUUID()}`;
      if (sink === moduleDevOutbox && sink.length >= MAX_DEV_OUTBOX_RECORDS) {
        const evicted = sink.shift();
        if (evicted) {
          sinkMap.delete(evicted.idempotencyKey);
        }
      }
      sink.push({
        id,
        mode: "dev_sink",
        idempotencyKey: params.idempotencyKey,
        from: fromEmail,
        to: cleanTo,
        subject: cleanSubject,
        html: params.html,
        text: params.text,
        createdAtIso: new Date().toISOString(),
      });

      const result: Extract<EmailSendResult, { ok: true }> = {
        ok: true,
        mode: "dev_sink",
        id,
        idempotencyKey: params.idempotencyKey,
      };
      sinkMap.set(params.idempotencyKey, { payloadHash, result });
      return result;
    }

    try {
      resendClient ??= new Resend(apiKey);
      const { data, error } = await resendClient.emails.send(
        {
          from: fromEmail,
          to: [cleanTo],
          subject: cleanSubject,
          html: params.html,
          text: params.text,
        },
        { idempotencyKey: params.idempotencyKey }
      );

      if (error) {
        return {
          ok: false,
          mode: "resend",
          error: error.message || "Resend email delivery failed",
          idempotencyKey: params.idempotencyKey,
        };
      }

      if (!data?.id) {
        return {
          ok: false,
          mode: "resend",
          error: "Resend did not return an email id",
          idempotencyKey: params.idempotencyKey,
        };
      }

      return {
        ok: true,
        mode: "resend",
        id: data.id,
        idempotencyKey: params.idempotencyKey,
      };
    } catch (err) {
      return {
        ok: false,
        mode: "resend",
        error: err instanceof Error ? err.message : "Failed to send email via Resend",
        idempotencyKey: params.idempotencyKey,
      };
    }
  }

  return {
    async sendOrderReceipt(input) {
      const keyCheck = buildOrderIdempotencyKey("order-receipt", input.orderId);
      if (!keyCheck.ok) {
        return {
          ok: false,
          mode,
          error: keyCheck.error,
          idempotencyKey: keyCheck.idempotencyKey,
        };
      }

      const { cleanOrderId, idempotencyKey } = keyCheck;
      const cleanInvoice = input.invoiceNumber?.trim();
      const safeTitle = escapeBrandXml(input.offerTitle);
      const safeAmount = escapeBrandXml(input.amountFormatted);
      const safeOrderId = escapeBrandXml(cleanOrderId);
      const safeAccessUrl = escapeBrandXml(sanitizeEmailHref(input.accessUrl));
      const invoiceRow = cleanInvoice
        ? `<p style="margin:6px 0;font-size:14px;color:${TAPFLOW_COLORS.slateInk};">Invoice: <strong>${escapeBrandXml(cleanInvoice)}</strong></p>`
        : "";

      const html = renderBrandedEmailHtml({
        subtitle: cleanInvoice
          ? `Direct Creator Receipt · Invoice ${cleanInvoice}`
          : "Direct Creator Receipt · 0% Platform Fee",
        heading: `Order confirmed: ${input.offerTitle}`,
        bodyHtml: `<p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:${TAPFLOW_COLORS.slateInk};">Thank you for purchasing <strong>${safeTitle}</strong>.</p>
        <p style="margin:6px 0;font-size:14px;color:${TAPFLOW_COLORS.slateInk};">Amount paid: <strong>${safeAmount}</strong></p>
        <p style="margin:6px 0;font-size:14px;color:${TAPFLOW_COLORS.slateInk};">Order ID: <strong>${safeOrderId}</strong></p>
        ${invoiceRow}
        <p style="margin:12px 0 0;font-size:12px;color:${TAPFLOW_COLORS.slateMuted};word-break:break-all;">Access link: ${safeAccessUrl}</p>`,
        ctaLabel: "Open Your Purchase",
        ctaUrl: input.accessUrl,
      });

      const textLines = [
        `Order confirmed: ${input.offerTitle}`,
        `Amount paid: ${input.amountFormatted}`,
        `Order ID: ${cleanOrderId}`,
        ...(cleanInvoice ? [`Invoice: ${cleanInvoice}`] : []),
        `Access your purchase: ${input.accessUrl}`,
      ];

      return dispatchEmail({
        orderId: cleanOrderId,
        idempotencyKey,
        toEmail: input.toEmail,
        subject: `Receipt for ${input.offerTitle} (${input.amountFormatted})`,
        html,
        text: textLines.join("\n"),
      });
    },

    async sendAbandonedCartReminder(input) {
      const keyCheck = buildOrderIdempotencyKey("abandoned-cart", input.orderId);
      if (!keyCheck.ok) {
        return {
          ok: false,
          mode,
          error: keyCheck.error,
          idempotencyKey: keyCheck.idempotencyKey,
        };
      }

      const { cleanOrderId, idempotencyKey } = keyCheck;
      const safeTitle = escapeBrandXml(input.offerTitle);
      const safeOrderId = escapeBrandXml(cleanOrderId);
      const safeCheckoutUrl = escapeBrandXml(sanitizeEmailHref(input.checkoutUrl));

      const html = renderBrandedEmailHtml({
        subtitle: "Complete Your Order",
        heading: `Still thinking about ${input.offerTitle}?`,
        bodyHtml: `<p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:${TAPFLOW_COLORS.slateInk};">Your checkout for <strong>${safeTitle}</strong> (Order <strong>${safeOrderId}</strong>) is waiting for you.</p>
        <p style="margin:12px 0 0;font-size:12px;color:${TAPFLOW_COLORS.slateMuted};word-break:break-all;">Resume checkout: ${safeCheckoutUrl}</p>`,
        ctaLabel: "Complete Checkout",
        ctaUrl: input.checkoutUrl,
      });

      const text = [
        `Complete your checkout for ${input.offerTitle}`,
        `Order ID: ${cleanOrderId}`,
        `Resume here: ${input.checkoutUrl}`,
      ].join("\n");

      return dispatchEmail({
        orderId: cleanOrderId,
        idempotencyKey,
        toEmail: input.toEmail,
        subject: `Finish your checkout for ${input.offerTitle}`,
        html,
        text,
      });
    },

    async sendBroadcastEmail(input) {
      const cleanBroadcastId = input.broadcastId.trim();
      const recipientHash = crypto
        .createHash("sha256")
        .update(input.toEmail.trim().toLowerCase())
        .digest("hex")
        .slice(0, 16);
      const idempotencyKey = `broadcast/${cleanBroadcastId}/${recipientHash}`;
      const paragraphs = input.bodyText
        .trim()
        .split(/\r?\n{2,}/)
        .filter((p) => p.trim().length > 0)
        .map(
          (p) =>
            `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:${TAPFLOW_COLORS.slateInk};">${escapeBrandXml(p).replace(/\r?\n/g, "<br />")}</p>`
        )
        .join("");

      const couponBadge = input.couponCode?.trim()
        ? `<div style="margin:14px 0;padding:12px 14px;border-radius:10px;border:1px dashed ${TAPFLOW_COLORS.cobaltPrimary};background:${TAPFLOW_COLORS.iceSurface};font-size:13px;color:${TAPFLOW_COLORS.inkDark};">Use promo code at checkout: <strong style="font-family:monospace;letter-spacing:0.06em;">${escapeBrandXml(input.couponCode.trim().toUpperCase())}</strong></div>`
        : "";

      const html = renderBrandedEmailHtml({
        subtitle: `${input.creatorName.trim() || "TapFlow Creator"} · Direct Update`,
        heading: input.subject,
        bodyHtml: `${paragraphs}${couponBadge}`,
        ctaLabel: input.ctaLabel?.trim() || "Open Storefront",
        ctaUrl: input.ctaUrl?.trim() || undefined,
      });

      const textLines = [
        input.subject,
        "",
        input.bodyText.trim(),
        ...(input.couponCode?.trim()
          ? ["", `Promo code: ${input.couponCode.trim().toUpperCase()}`]
          : []),
        ...(input.ctaUrl?.trim() ? [`Open link: ${input.ctaUrl.trim()}`] : []),
      ];

      return dispatchEmail({
        orderId: cleanBroadcastId,
        idempotencyKey,
        toEmail: input.toEmail,
        subject: input.subject,
        html,
        text: textLines.join("\n"),
      });
    },
  };
}
