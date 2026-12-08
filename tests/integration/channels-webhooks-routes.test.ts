import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as dbModule from "@/db";
import { applyCoreSqlConstraints, createDb } from "@/db";
import { session, user } from "@/db/auth-schema";
import {
  automationFlows,
  automationRuns,
  channelConnections,
  dmJobs,
  orders,
  paymentRails,
  products,
  workspaceMembers,
} from "@/db/schema";
import * as authModule from "@/lib/auth";
import { loadEnvConfig } from "@/lib/env";
import {
  clearDevChannelOutbox,
  getDevChannelOutbox,
} from "@/modules/channels/adapters";
import { decryptChannelSecrets } from "@/modules/channels/vault";
import { createCheckoutOrder, submitUpiProof } from "@/modules/commerce/checkout";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import {
  processWorkspaceDueJobsAction,
  publishAutomationFlowAction,
  runShadowSimulatorAction,
  saveAutomationFlowDraftAction,
  saveChannelConnectionAction,
  sendTelegramUpiAlertAction,
} from "@/modules/automations/actions";
import {
  getDashboardAutomationsState,
  getDashboardChannelsState,
} from "@/modules/automations/dashboard-queries";
import { dispatchTelegramUpiAlert } from "@/modules/automations/telegram-ops";
import { GET as getWebhook, POST as postWebhook } from "@/app/api/webhooks/channels/[channel]/[workspaceId]/route";
import { POST as postCronDmJobs } from "@/app/api/cron/dm-jobs/route";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db")>();
  return {
    ...actual,
    getInitializedDb: vi.fn(actual.getInitializedDb),
  };
});

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    getAuth: vi.fn(actual.getAuth),
  };
});

function mockAuthUser(userId: string, name: string) {
  vi.mocked(authModule.getAuth).mockResolvedValue({
    api: {
      getSession: vi.fn().mockResolvedValue({
        user: { id: userId, name },
        session: { id: `sess_${userId}` },
      }),
    },
  } as unknown as Awaited<ReturnType<typeof authModule.getAuth>>);
}

describe("Milestone 3 Task 4: Webhook Routes, Cron Runner & AutoDM Server Actions", () => {
  let db: Awaited<ReturnType<typeof createDb>>;
  let wsId: string;
  let otherWsId: string;
  let productId: string;

  beforeEach(async () => {
    clearDevChannelOutbox();
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    vi.mocked(dbModule.getInitializedDb).mockResolvedValue(db);

    await db.insert(user).values([
      { id: "u_owner", name: "Ananya", email: "ananya@example.com", emailVerified: true },
      { id: "u_editor", name: "Riya Editor", email: "riya@example.com", emailVerified: true },
      { id: "u_analyst", name: "Kabir Analyst", email: "kabir@example.com", emailVerified: true },
      { id: "u_stranger", name: "Stranger", email: "stranger@example.com", emailVerified: true },
    ]);

    await db.insert(session).values([
      {
        id: "sess_u_owner",
        token: "tok_owner",
        userId: "u_owner",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
      {
        id: "sess_u_editor",
        token: "tok_editor",
        userId: "u_editor",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    ]);

    const ws = await createWorkspaceForUser(db, {
      userId: "u_owner",
      handle: "ananya",
      displayName: "Ananya Studio",
    });
    wsId = ws.id;

    const otherWs = await createWorkspaceForUser(db, {
      userId: "u_stranger",
      handle: "othercreator",
      displayName: "Other Studio",
    });
    otherWsId = otherWs.id;

    await db.insert(workspaceMembers).values([
      {
        id: "wm_editor",
        workspaceId: wsId,
        userId: "u_editor",
        role: "editor",
        invitedBy: "u_owner",
      },
      {
        id: "wm_analyst",
        workspaceId: wsId,
        userId: "u_analyst",
        role: "analyst",
        invitedBy: "u_owner",
      },
    ]);

    productId = "prod_macro";
    await db.insert(products).values([
      {
        id: productId,
        workspaceId: wsId,
        slug: "macro-guide",
        kind: "digital",
        title: "7-Day High-Protein Meal Guide",
        priceMinor: 100_000,
        currency: "INR",
        status: "published",
      },
      {
        id: "prod_other_ws",
        workspaceId: otherWsId,
        slug: "foreign-guide",
        kind: "digital",
        title: "Foreign Guide",
        priceMinor: 50_000,
        currency: "INR",
        status: "published",
      },
    ]);

    await db.insert(paymentRails).values({
      id: "pr_upi_1",
      workspaceId: wsId,
      railType: "upi_direct",
      label: "Direct UPI",
      publicConfigJson: { upiId: "ananya@okhdfc", upiName: "Ananya Studio" },
      isDefault: true,
      isLive: true,
    });
  }, 20_000);

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("enforces RBAC on automations actions, supports partial secret rotation without leaking raw secrets, and isolates draftStepsJson vs liveStepsJson", async () => {
    // Unauthenticated rejected
    vi.mocked(authModule.getAuth).mockResolvedValue({
      api: { getSession: vi.fn().mockResolvedValue(null) },
    } as unknown as Awaited<ReturnType<typeof authModule.getAuth>>);
    const unauth = await saveChannelConnectionAction(wsId, {
      channel: "whatsapp",
      externalAccountId: "wa_phone_1",
      accessToken: "EAAB_TOKEN_1",
      appSecret: "app_sec_1",
      verifyToken: "verify_tok_1",
      status: "connected",
    });
    expect(unauth.ok).toBe(false);

    // Editor blocked from channel credentials vault (`agency_admin` required)
    mockAuthUser("u_editor", "Riya Editor");
    const editorChan = await saveChannelConnectionAction(wsId, {
      channel: "whatsapp",
      externalAccountId: "wa_phone_1",
      accessToken: "EAAB_TOKEN_1",
      appSecret: "app_sec_1",
      verifyToken: "verify_tok_1",
      status: "connected",
    });
    expect(editorChan.ok).toBe(false);
    if (!editorChan.ok) {
      expect(editorChan.error).toMatch(/forbidden|role/i);
    }

    // Owner saves WhatsApp credentials and rotates ONLY accessToken later without wiping appSecret/verifyToken
    mockAuthUser("u_owner", "Ananya");
    const saved = await saveChannelConnectionAction(wsId, {
      channel: "whatsapp",
      externalAccountId: "wa_phone_1",
      accessToken: "EAAB_TOKEN_1",
      appSecret: "app_sec_1",
      verifyToken: "verify_tok_1",
      status: "connected",
    });
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      expect(saved.data.hasAccessToken).toBe(true);
      expect(saved.data.hasWebhookSecret).toBe(true);
      expect(JSON.stringify(saved.data)).not.toContain("EAAB_TOKEN_1");
      expect(JSON.stringify(saved.data)).not.toContain("app_sec_1");
    }

    const rotated = await saveChannelConnectionAction(wsId, {
      channel: "whatsapp",
      externalAccountId: "wa_phone_1",
      accessToken: "EAAB_TOKEN_2",
      appSecret: "",
      verifyToken: "",
      status: "connected",
    });
    expect(rotated.ok).toBe(true);

    const [row] = await db
      .select()
      .from(channelConnections)
      .where(eq(channelConnections.workspaceId, wsId));
    const env = loadEnvConfig();
    const decrypted = decryptChannelSecrets(row!.encryptedToken, env.encryptionKey);
    expect(decrypted.accessToken).toBe("EAAB_TOKEN_2");
    expect(decrypted.appSecret).toBe("app_sec_1");
    expect(decrypted.verifyToken).toBe("verify_tok_1");

    // Dashboard query masks secrets and rejects strangers
    const maskedList = await getDashboardChannelsState(db, "u_owner", wsId);
    expect(maskedList).toHaveLength(1);
    expect(JSON.stringify(maskedList)).not.toContain("EAAB_TOKEN_2");
    await expect(getDashboardChannelsState(db, "u_stranger", wsId)).rejects.toThrow(/forbidden/i);

    // Editor saves draft flow -> rejects cross-workspace productId -> publishes -> updates draft without overwriting liveStepsJson
    mockAuthUser("u_editor", "Riya Editor");
    const crossWs = await saveAutomationFlowDraftAction(wsId, {
      name: "Macro Guide Flow",
      channelScope: "omnichannel",
      keywords: ["macro"],
      fuzzyHinglish: true,
      steps: [
        { type: "attach_product_offer", productId: "prod_other_ws", secretDiscountBps: 2000 },
        { type: "send_reply", text: "Grab it: {{secret_link}}" },
      ],
    });
    expect(crossWs.ok).toBe(false);

    const createdFlow = await saveAutomationFlowDraftAction(wsId, {
      name: "Macro Guide Flow",
      channelScope: "omnichannel",
      keywords: ["macro", "guide"],
      fuzzyHinglish: true,
      excludeKeywords: ["spam"],
      steps: [
        { type: "attach_product_offer", productId, secretDiscountBps: 2000, secretExpiryMinutes: 30 },
        { type: "send_reply", text: "Live V1 guide {{secret_link}}" },
      ],
    });
    expect(createdFlow.ok).toBe(true);
    if (!createdFlow.ok) return;

    const published = await publishAutomationFlowAction(wsId, createdFlow.data.id, "live");
    expect(published.ok).toBe(true);

    // Edit draft to V2: liveStepsJson MUST stay V1 until republished
    const editedV2 = await saveAutomationFlowDraftAction(wsId, {
      id: createdFlow.data.id,
      name: "Macro Guide Flow",
      channelScope: "omnichannel",
      keywords: ["macro", "guide"],
      fuzzyHinglish: true,
      steps: [
        { type: "attach_product_offer", productId, secretDiscountBps: 3000, secretExpiryMinutes: 30 },
        { type: "send_reply", text: "Draft V2 guide {{secret_link}}" },
      ],
    });
    expect(editedV2.ok).toBe(true);

    const [flowInDb] = await db
      .select()
      .from(automationFlows)
      .where(eq(automationFlows.id, createdFlow.data.id));
    expect(JSON.stringify(flowInDb?.liveStepsJson)).toContain("Live V1 guide");
    expect(JSON.stringify(flowInDb?.draftStepsJson)).toContain("Draft V2 guide");

    // Analyst CAN run Shadow Simulator (`analyst` role) and inspect `getDashboardAutomationsState`, but CANNOT publish
    mockAuthUser("u_analyst", "Kabir Analyst");
    const deniedPublish = await publishAutomationFlowAction(wsId, createdFlow.data.id, "paused");
    expect(deniedPublish.ok).toBe(false);

    const sim = await runShadowSimulatorAction(wsId, {
      flowId: createdFlow.data.id,
      channel: "whatsapp",
      inboundText: "bhai macro guide bhej do",
    });
    expect(sim.ok).toBe(true);
    if (sim.ok) {
      expect(sim.data.diffChanged).toBe(true);
      expect(sim.data.draftPreview?.replyText).toContain("Draft V2 guide");
      expect(sim.data.livePreview?.replyText).toContain("Live V1 guide");
      expect(sim.data.draftPreview?.replyText).toContain("sim_secret_preview");
    }

    const studioState = await getDashboardAutomationsState(db, "u_analyst", wsId);
    expect(studioState.flows[0]?.hasDraftDiff).toBe(true);
    expect(studioState.recentRuns.some((r) => r.isSimulation)).toBe(true);
  });

  it("handles Meta GET webhook challenge, X-Hub-Signature-256 verification/dedupe, Telegram Ops callback settlement, and cron dm-jobs runner", async () => {
    mockAuthUser("u_owner", "Ananya");
    await saveChannelConnectionAction(wsId, {
      channel: "whatsapp",
      externalAccountId: "wa_phone_main",
      accessToken: "EAAB_WA_LIVE",
      appSecret: "wa_app_secret_99",
      verifyToken: "wa_verify_token_99",
      status: "connected",
    });
    await saveChannelConnectionAction(wsId, {
      channel: "telegram",
      externalAccountId: "tg_bot_main",
      accessToken: "999111:TG_BOT_SECRET_TOKEN",
      botSecretToken: "tg_webhook_secret_77",
      operatorChatIds: [777001],
      status: "connected",
    });

    const flowRes = await saveAutomationFlowDraftAction(wsId, {
      name: "Webhook Test Flow",
      channelScope: "whatsapp",
      keywords: ["meal"],
      fuzzyHinglish: true,
      steps: [{ type: "send_reply", text: "Here is your link to Meal Guide!" }],
    });
    if (!flowRes.ok) throw new Error(flowRes.error);
    await publishAutomationFlowAction(wsId, flowRes.data.id, "live");

    // 1. Meta GET verification challenge (403 wrong token, 200 valid challenge, 405 on telegram)
    const badChallengeRes = await getWebhook(
      new Request("http://localhost:3000/api/webhooks/channels/whatsapp/x?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=CHAL_1"),
      { params: Promise.resolve({ channel: "whatsapp", workspaceId: wsId }) }
    );
    expect(badChallengeRes.status).toBe(403);

    const goodChallengeRes = await getWebhook(
      new Request("http://localhost:3000/api/webhooks/channels/whatsapp/x?hub.mode=subscribe&hub.verify_token=wa_verify_token_99&hub.challenge=CHAL_1"),
      { params: Promise.resolve({ channel: "whatsapp", workspaceId: wsId }) }
    );
    expect(goodChallengeRes.status).toBe(200);
    expect(await goodChallengeRes.text()).toBe("CHAL_1");

    const tgGetRes = await getWebhook(
      new Request("http://localhost:3000/api/webhooks/channels/telegram/x?hub.mode=subscribe&hub.verify_token=x&hub.challenge=y"),
      { params: Promise.resolve({ channel: "telegram", workspaceId: wsId }) }
    );
    expect(tgGetRes.status).toBe(405);

    // 2. Meta POST WhatsApp signature verify (401 invalid, 200 valid + replay dedupe)
    const nowSec = Math.floor(Date.now() / 1000);
    const waPayload = JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    id: "wamid.HTTP_1",
                    from: "919999888877",
                    timestamp: String(nowSec - 10),
                    text: { body: "bhai meal bhej do" },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    const badWaPost = await postWebhook(
      new Request(`http://localhost:3000/api/webhooks/channels/whatsapp/${wsId}`, {
        method: "POST",
        headers: { "x-hub-signature-256": "sha256=" + "0".repeat(64) },
        body: waPayload,
      }),
      { params: Promise.resolve({ channel: "whatsapp", workspaceId: wsId }) }
    );
    expect(badWaPost.status).toBe(401);

    const validWaSig =
      "sha256=" + crypto.createHmac("sha256", "wa_app_secret_99").update(waPayload).digest("hex");
    const okWaPost = await postWebhook(
      new Request(`http://localhost:3000/api/webhooks/channels/whatsapp/${wsId}`, {
        method: "POST",
        headers: { "x-hub-signature-256": validWaSig },
        body: waPayload,
      }),
      { params: Promise.resolve({ channel: "whatsapp", workspaceId: wsId }) }
    );
    expect(okWaPost.status).toBe(200);
    expect(getDevChannelOutbox()).toHaveLength(1);

    // Replay same webhook -> deduplicated, still 1 outbox message
    const replayWaPost = await postWebhook(
      new Request(`http://localhost:3000/api/webhooks/channels/whatsapp/${wsId}`, {
        method: "POST",
        headers: { "x-hub-signature-256": validWaSig },
        body: waPayload,
      }),
      { params: Promise.resolve({ channel: "whatsapp", workspaceId: wsId }) }
    );
    expect(replayWaPost.status).toBe(200);
    const replayBody = (await replayWaPost.json()) as { results: Array<{ deduplicated?: boolean }> };
    expect(replayBody.results[0]?.deduplicated).toBe(true);
    expect(getDevChannelOutbox()).toHaveLength(1);

    const runs = await db.select().from(automationRuns).where(eq(automationRuns.workspaceId, wsId));
    expect(runs).toHaveLength(1);

    // 3. Telegram Ops webhook inline approval settles UPI order
    const init = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId,
      buyerEmail: "buyer@example.com",
      railType: "upi_direct",
    });
    await submitUpiProof(db, { orderId: init.order.id, utrReference: "431987654321" });
    const alert = await dispatchTelegramUpiAlert(db, { orderId: init.order.id });
    expect(alert.sent).toBe(true);

    // Also verify creator server action helper sends alert cleanly
    const actionAlert = await sendTelegramUpiAlertAction(wsId, init.order.id);
    expect(actionAlert.ok).toBe(true);

    const tgCallbackBody = JSON.stringify({
      update_id: 901,
      callback_query: {
        id: "cbq_http_1",
        from: { id: 777001 },
        data: alert.callbackData!.approve,
      },
    });
    const badTgPost = await postWebhook(
      new Request(`http://localhost:3000/api/webhooks/channels/telegram/${wsId}`, {
        method: "POST",
        headers: { "x-telegram-bot-api-secret-token": "wrong_secret" },
        body: tgCallbackBody,
      }),
      { params: Promise.resolve({ channel: "telegram", workspaceId: wsId }) }
    );
    expect(badTgPost.status).toBe(401);

    const okTgPost = await postWebhook(
      new Request(`http://localhost:3000/api/webhooks/channels/telegram/${wsId}`, {
        method: "POST",
        headers: { "x-telegram-bot-api-secret-token": "tg_webhook_secret_77" },
        body: tgCallbackBody,
      }),
      { params: Promise.resolve({ channel: "telegram", workspaceId: wsId }) }
    );
    expect(okTgPost.status).toBe(200);

    const [settledOrder] = await db.select().from(orders).where(eq(orders.id, init.order.id));
    expect(settledOrder?.status).toBe("paid");
    expect(settledOrder?.invoiceNumber).toMatch(/^TF-\d{4}-0001$/);

    // 4. Cron dm-jobs route rejects invalid bearer secret (401) and processes due jobs on valid auth
    await db.insert(dmJobs).values({
      id: "job_due_http",
      workspaceId: wsId,
      jobType: "delayed_dm",
      payloadJson: {
        channel: "whatsapp",
        contactRef: "919999888877",
        text: "Checking in on your meal guide!",
        inboundTimestampEpoch: Math.floor(Date.now() / 1000) - 60,
      },
      runAt: new Date(Date.now() - 5_000),
      status: "queued",
      idempotencyKey: "delayed_dm/test_due_1",
    });

    const unauthCron = await postCronDmJobs(
      new Request("http://localhost:3000/api/cron/dm-jobs", {
        method: "POST",
        headers: { authorization: "Bearer wrong_token" },
        body: JSON.stringify({ workspaceId: wsId }),
      })
    );
    expect(unauthCron.status).toBe(401);

    const env = loadEnvConfig();
    const okCron = await postCronDmJobs(
      new Request("http://localhost:3000/api/cron/dm-jobs", {
        method: "POST",
        headers: { authorization: `Bearer ${env.authSecret}` },
        body: JSON.stringify({ workspaceId: wsId }),
      })
    );
    expect(okCron.status).toBe(200);
    const cronResult = (await okCron.json()) as { processed: number; done: number };
    expect(cronResult.done).toBe(1);

    // processWorkspaceDueJobsAction also executes cleanly for editor+
    const actionJobs = await processWorkspaceDueJobsAction(wsId);
    expect(actionJobs.ok).toBe(true);
  });
});
