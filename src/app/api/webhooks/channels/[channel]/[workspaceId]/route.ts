import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getInitializedDb } from "@/db";
import { channelConnections } from "@/db/schema";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { executeInboundAutomation } from "@/modules/automations/engine";
import { handleTelegramOpsCallback } from "@/modules/automations/telegram-ops";
import {
  parseInboundChannelEvents,
  verifyChannelWebhookSignature,
  verifyMetaWebhookChallenge,
} from "@/modules/channels/adapters";
import { CHANNEL_KINDS, type ChannelKind } from "@/modules/channels/types";
import { decryptChannelSecrets } from "@/modules/channels/vault";

const META_CHANNELS = new Set<ChannelKind>(["whatsapp", "instagram", "messenger"]);

function parseChannelKind(rawChannel: string): ChannelKind | null {
  const normalized = rawChannel.trim().toLowerCase();
  return CHANNEL_KINDS.includes(normalized as ChannelKind)
    ? (normalized as ChannelKind)
    : null;
}

async function loadConnectedChannelSecrets(workspaceId: string, channel: ChannelKind) {
  const db = await getInitializedDb();
  const [conn] = await db
    .select({
      id: channelConnections.id,
      encryptedToken: channelConnections.encryptedToken,
      status: channelConnections.status,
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

  if (!conn) {
    return null;
  }

  const env = loadEnvConfig();
  return {
    db,
    secrets: decryptChannelSecrets(conn.encryptedToken, env.encryptionKey),
  };
}

export async function GET(
  req: Request,
  context: { params: Promise<{ channel: string; workspaceId: string }> }
) {
  try {
    const { channel: rawChannel, workspaceId } = await context.params;
    const channel = parseChannelKind(rawChannel);
    if (!channel) {
      return NextResponse.json({ ok: false, error: "Unsupported channel" }, { status: 400 });
    }
    if (!META_CHANNELS.has(channel)) {
      return NextResponse.json(
        { ok: false, error: "Webhook GET verification only applies to Meta channels" },
        { status: 405 }
      );
    }

    const loaded = await loadConnectedChannelSecrets(workspaceId, channel);
    if (!loaded) {
      return NextResponse.json(
        { ok: false, error: "Connected channel not found" },
        { status: 404 }
      );
    }

    const url = new URL(req.url);
    const result = verifyMetaWebhookChallenge({
      mode: url.searchParams.get("hub.mode") ?? "",
      verifyToken: url.searchParams.get("hub.verify_token") ?? "",
      challenge: url.searchParams.get("hub.challenge") ?? "",
      expectedVerifyToken: loaded.secrets.verifyToken ?? "",
    });

    if (!result.ok || result.challenge === undefined) {
      return NextResponse.json(
        { ok: false, error: "Webhook verification failed" },
        { status: 403 }
      );
    }

    return new NextResponse(result.challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Unable to verify channel webhook" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ channel: string; workspaceId: string }> }
) {
  try {
    const { channel: rawChannel, workspaceId } = await context.params;
    const channel = parseChannelKind(rawChannel);
    if (!channel) {
      return NextResponse.json({ ok: false, error: "Unsupported channel" }, { status: 400 });
    }

    const loaded = await loadConnectedChannelSecrets(workspaceId, channel);
    if (!loaded) {
      return NextResponse.json(
        { ok: false, error: "Connected channel not found" },
        { status: 404 }
      );
    }

    const rawBody = await req.text();
    const signatureOk = verifyChannelWebhookSignature({
      channel,
      rawBody,
      headers: req.headers,
      secrets: loaded.secrets,
    });
    if (!signatureOk) {
      return NextResponse.json(
        { ok: false, error: "Invalid webhook signature" },
        { status: 401 }
      );
    }

    let events;
    try {
      events = parseInboundChannelEvents({ channel, rawBody });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Malformed webhook payload";
      return NextResponse.json({ ok: false, error: msg }, { status: 400 });
    }

    const enableLiveTransport =
      process.env.TAPFLOW_LIVE_CHANNEL_SEND === "true" &&
      Boolean(loaded.secrets.accessToken?.trim());

    const results: Array<Record<string, unknown>> = [];
    for (const event of events) {
      if (event.channel === "telegram" && event.triggerKind === "telegram_callback") {
        try {
          const cbRes = await handleTelegramOpsCallback(loaded.db, {
            workspaceId,
            fromUserId: event.telegramFromUserId,
            callbackData: event.callbackData ?? "",
            callbackQueryId: event.telegramCallbackQueryId,
            enableLiveTransport,
          });
          results.push({
            kind: "telegram_callback",
            ok: cbRes.ok,
            action: cbRes.action,
            ...("orderId" in cbRes ? { orderId: cbRes.orderId } : {}),
            ...("proposalId" in cbRes ? { proposalId: cbRes.proposalId } : {}),
            status: cbRes.status,
          });
        } catch (err) {
          const reason = err instanceof UserFacingError ? err.message : "Callback rejected";
          results.push({
            kind: "telegram_callback",
            ok: false,
            error: reason,
          });
        }
        continue;
      }

      const autoRes = await executeInboundAutomation(loaded.db, {
        workspaceId,
        event,
        mode: "live",
        enableLiveTransport,
      });
      if (autoRes.mode === "live") {
        results.push({
          kind: "automation",
          deduplicated: autoRes.deduplicated,
          skipped: autoRes.skipped,
          reason: autoRes.reason,
          status: autoRes.status,
          runId: autoRes.runId ?? null,
        });
      }
    }

    return NextResponse.json({
      ok: true,
      processedEvents: events.length,
      results,
    });
  } catch (error) {
    if (error instanceof UserFacingError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { ok: false, error: "Webhook processing failed" },
      { status: 500 }
    );
  }
}
