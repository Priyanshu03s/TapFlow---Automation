import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { applyCoreSqlConstraints, createDb } from "@/db";
import { user } from "@/db/auth-schema";
import {
  analyticsEvents,
  attributionTouches,
  automationFlows,
  automationRuns,
  channelConnections,
  dmJobs,
  entitlements,
  leads,
  orders,
  paymentRails,
  products,
} from "@/db/schema";
import { loadEnvConfig } from "@/lib/env";
import { clearDevChannelOutbox, getDevChannelOutbox } from "@/modules/channels/adapters";
import { encryptChannelSecrets, hashChannelWebhookSecret } from "@/modules/channels/vault";
import { createCheckoutOrder, settleOrderAsPaid, submitUpiProof } from "@/modules/commerce/checkout";
import { verifySecretOfferToken } from "@/modules/commerce/pricing-tax";
import { verifyAttributionToken } from "@/modules/attribution";
import { clearDevEmailOutbox, createEmailSender, getDevEmailOutbox } from "@/modules/email";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import {
  executeInboundAutomation,
  processDueDmJobs,
  type AutoDmStep,
} from "@/modules/automations/engine";
import {
  buildTelegramOpsCallbackData,
  dispatchTelegramUpiAlert,
  handleTelegramOpsCallback,
} from "@/modules/automations/telegram-ops";

describe("Milestone 3 Task 3: Idempotent AutoDM Engine, Shadow Simulator, dm_jobs Runner & Telegram Ops Bot", () => {
  let db: Awaited<ReturnType<typeof createDb>>;
  let wsId: string;
  let otherWsId: string;
  let productId: string;
  let otherProductId: string;
  const env = loadEnvConfig();

  beforeEach(async () => {
    clearDevChannelOutbox();
    clearDevEmailOutbox();
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);

    await db.insert(user).values([
      { id: "u_creator", name: "Rohan", email: "rohan@example.com", emailVerified: true },
      { id: "u_other", name: "Meera", email: "meera@example.com", emailVerified: true },
    ]);

    const ws = await createWorkspaceForUser(db, {
      userId: "u_creator",
      handle: "rohanfit",
      displayName: "Rohan Fitness",
    });
    wsId = ws.id;

    const otherWs = await createWorkspaceForUser(db, {
      userId: "u_other",
      handle: "meeracooks",
      displayName: "Meera Kitchen",
    });
    otherWsId = otherWs.id;

    productId = "prod_fatloss_guide";
    otherProductId = "prod_other_ws";

    await db.insert(products).values([
      {
        id: productId,
        workspaceId: wsId,
        slug: "fat-loss-guide",
        kind: "digital",
        title: "Desi Fat Loss Guide",
        description: "8-week Indian macro & workout blueprint",
        priceMinor: 99900,
        currency: "INR",
        taxRateBps: 0,
        status: "published",
      },
      {
        id: otherProductId,
        workspaceId: otherWsId,
        slug: "secret-recipes",
        kind: "digital",
        title: "Meera Recipes",
        description: "Other workspace product",
        priceMinor: 49900,
        currency: "INR",
        taxRateBps: 0,
        status: "published",
      },
    ]);

    await db.insert(paymentRails).values({
      id: "rail_upi_rohan",
      workspaceId: wsId,
      railType: "upi_direct",
      label: "Rohan UPI",
      publicConfigJson: { upiId: "rohan@okaxis", upiName: "Rohan Fitness" },
      isDefault: true,
      isLive: true,
    });
  }, 30_000);

  afterEach(() => {
    clearDevChannelOutbox();
    clearDevEmailOutbox();
  });

  it("isolates draftStepsJson vs liveStepsJson and runs Shadow Dry-Run side-by-side without live mutations or outbox dispatch", async () => {
    const flowId = "flow_shadow_1";
    const draftSteps: AutoDmStep[] = [
      {
        type: "attach_product_offer",
        productId,
        secretDiscountBps: 2000,
        secretExpiryMinutes: 60,
      },
      {
        type: "send_reply",
        text: "Draft VIP offer for {{contact}}: {{product_link}}",
      },
      { type: "capture_lead" },
      { type: "delay_followup", delayMinutes: 30, text: "Reminder: grab your guide!" },
    ];
    const liveSteps: AutoDmStep[] = [
      {
        type: "send_reply",
        text: "Live standard reply for {{contact}}: check our guide!",
      },
    ];

    await db.insert(automationFlows).values({
      id: flowId,
      workspaceId: wsId,
      name: "Fat Loss DM Flow",
      channelScope: "instagram",
      triggerType: "dm_keyword",
      triggerRulesJson: {
        keywords: ["guide", "price"],
        fuzzyHinglish: true,
        excludeKeywords: ["refund"],
      },
      draftStepsJson: draftSteps,
      liveStepsJson: liveSteps,
      status: "live",
    });

    const nowEpoch = 1_760_000_000;
    const simResult = await executeInboundAutomation(db, {
      workspaceId: wsId,
      mode: "dry_run_shadow",
      flowId,
      nowEpoch,
      event: {
        channel: "instagram",
        externalMessageId: "ig_msg_sim_source",
        contactRef: "ig_user_99",
        text: "bhai gaid bhejo my email is fan@example.com",
        triggerKind: "dm_message",
        timestampEpoch: nowEpoch - 10,
      },
    });

    expect(simResult.mode).toBe("dry_run_shadow");
    if (simResult.mode !== "dry_run_shadow") throw new Error("Expected dry_run_shadow result");

    expect(simResult.matchResult.matched).toBe(true);
    expect(simResult.matchResult.matchType).toBe("hinglish_fuzzy");
    expect(simResult.diffChanged).toBe(true);
    expect(simResult.draftPreview?.replyText).toContain("Draft VIP offer for ig_user_99");
    expect(simResult.draftPreview?.replyText).toContain("sim_secret_preview");
    expect(simResult.draftPreview?.replyText).not.toMatch(/dm1\./);
    expect(simResult.draftPreview?.wouldAttachProductId).toBe(productId);
    expect(simResult.draftPreview?.wouldMintSecretDiscountBps).toBe(2000);
    expect(simResult.draftPreview?.wouldCaptureLead).toEqual({ email: "fan@example.com" });
    expect(simResult.draftPreview?.wouldScheduleFollowups).toHaveLength(1);
    expect(simResult.livePreview?.replyText).toBe("Live standard reply for ig_user_99: check our guide!");
    expect(simResult.livePreview?.replyText).not.toMatch(/dm1\./);
    expect(simResult.livePreview?.wouldAttachProductId).toBeNull();

    // Zero external outbox dispatches, zero leads, zero dm_jobs, zero attribution_touches
    expect(getDevChannelOutbox()).toHaveLength(0);
    expect(await db.select().from(leads)).toHaveLength(0);
    expect(await db.select().from(dmJobs)).toHaveLength(0);
    expect(await db.select().from(attributionTouches)).toHaveLength(0);

    // Simulation row recorded in automation_runs with isSimulation=true and sim_* id (never leaking dm1.* tokens)
    const runs = await db.select().from(automationRuns);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.isSimulation).toBe(true);
    expect(runs[0]?.externalMessageId).toMatch(/^sim_/);
    expect(JSON.stringify(runs[0]?.stepLogJson)).not.toMatch(/dm1\./);

    // Live execution MUST use liveStepsJson, NEVER draftStepsJson
    const liveResult = await executeInboundAutomation(db, {
      workspaceId: wsId,
      mode: "live",
      nowEpoch,
      event: {
        channel: "instagram",
        externalMessageId: "ig_msg_real_1",
        contactRef: "ig_user_99",
        text: "bhai gaid bhejo my email is fan@example.com",
        triggerKind: "dm_message",
        timestampEpoch: nowEpoch - 5,
      },
    });

    expect(liveResult.mode).toBe("live");
    const outbox = getDevChannelOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.text).toBe("Live standard reply for ig_user_99: check our guide!");
    expect(outbox[0]?.text).not.toContain("Draft VIP offer");
    expect(await db.select().from(leads)).toHaveLength(0);
    expect(await db.select().from(dmJobs)).toHaveLength(0);
  });

  it("deduplicates identical webhook replays on (workspaceId, channel, externalMessageId) atomically", async () => {
    await db.insert(automationFlows).values({
      id: "flow_dedupe",
      workspaceId: wsId,
      name: "WhatsApp Guide",
      channelScope: "whatsapp",
      triggerType: "dm_keyword",
      triggerRulesJson: { keywords: ["guide"], fuzzyHinglish: true },
      draftStepsJson: [{ type: "send_reply", text: "Here is your guide!" }],
      liveStepsJson: [{ type: "send_reply", text: "Here is your guide!" }],
      status: "live",
    });

    const nowEpoch = 1_760_000_000;
    const inboundEvent = {
      channel: "whatsapp" as const,
      externalMessageId: "wamid.HBgMOTE5ODc2NTQzMjEwFQIAERgS",
      contactRef: "919876543210",
      text: "guide please",
      triggerKind: "dm_message" as const,
      timestampEpoch: nowEpoch - 30,
    };

    const first = await executeInboundAutomation(db, {
      workspaceId: wsId,
      mode: "live",
      nowEpoch,
      event: inboundEvent,
    });

    expect(first.mode).toBe("live");
    if (first.mode !== "live") throw new Error("Expected live mode");
    expect(first.deduplicated).toBe(false);
    expect(first.skipped).toBe(false);
    expect(getDevChannelOutbox()).toHaveLength(1);

    // Replay with identical (workspaceId, channel, externalMessageId)
    const second = await executeInboundAutomation(db, {
      workspaceId: wsId,
      mode: "live",
      nowEpoch: nowEpoch + 5,
      event: inboundEvent,
    });

    expect(second.mode).toBe("live");
    if (second.mode !== "live") throw new Error("Expected live mode");
    expect(second.deduplicated).toBe(true);
    expect(second.skipped).toBe(true);

    // Still only 1 outbound reply delivered!
    expect(getDevChannelOutbox()).toHaveLength(1);
    const runs = await db
      .select()
      .from(automationRuns)
      .where(eq(automationRuns.externalMessageId, inboundEvent.externalMessageId));
    expect(runs).toHaveLength(1);
  });

  it("enforces Meta 24h customer-service window on dm_message while allowing comment_trigger", async () => {
    await db.insert(automationFlows).values({
      id: "flow_meta_window",
      workspaceId: wsId,
      name: "Instagram Window Flow",
      channelScope: "instagram",
      triggerType: "dm_keyword",
      triggerRulesJson: { keywords: ["link"], fuzzyHinglish: true },
      draftStepsJson: [{ type: "send_reply", text: "Sent link!" }],
      liveStepsJson: [{ type: "send_reply", text: "Sent link!" }],
      status: "live",
    });

    const nowEpoch = 1_760_100_000;
    const staleEpoch = nowEpoch - (24 * 3600 + 60); // 24h + 1m ago

    const expiredDm = await executeInboundAutomation(db, {
      workspaceId: wsId,
      mode: "live",
      nowEpoch,
      event: {
        channel: "instagram",
        externalMessageId: "ig_dm_stale_1",
        contactRef: "ig_user_stale",
        text: "link please",
        triggerKind: "dm_message",
        timestampEpoch: staleEpoch,
      },
    });

    expect(expiredDm.mode).toBe("live");
    if (expiredDm.mode !== "live") throw new Error("Expected live");
    expect(expiredDm.skipped).toBe(true);
    expect(expiredDm.status).toBe("window_expired");
    expect(getDevChannelOutbox()).toHaveLength(0);

    const [runRow] = await db
      .select()
      .from(automationRuns)
      .where(eq(automationRuns.externalMessageId, "ig_dm_stale_1"));
    expect(runRow?.status).toBe("window_expired");

    // comment_trigger is allowed even when timestampEpoch > 24h old
    const commentAllowed = await executeInboundAutomation(db, {
      workspaceId: wsId,
      mode: "live",
      nowEpoch,
      event: {
        channel: "instagram",
        externalMessageId: "ig_comment_1",
        contactRef: "ig_commenter_1",
        text: "link bhejo",
        triggerKind: "comment_trigger",
        timestampEpoch: staleEpoch,
        postId: "post_123",
      },
    });

    expect(commentAllowed.mode).toBe("live");
    if (commentAllowed.mode !== "live") throw new Error("Expected live");
    expect(commentAllowed.skipped).toBe(false);
    expect(getDevChannelOutbox()).toHaveLength(1);
    expect(getDevChannelOutbox()[0]?.text).toBe("Sent link!");
  });

  it("matches Hinglish triggers, injects dm_secret + tf_attr URLs into reply, captures lead, and queues delayed_dm", async () => {
    const steps: AutoDmStep[] = [
      {
        type: "attach_product_offer",
        productId,
        secretDiscountBps: 1500, // 15% off 99900 -> 84915
        secretExpiryMinutes: 45,
      },
      {
        type: "send_reply",
        text: "Namaste {{contact}}! Grab {{offer_title}} here: {{product_link}}",
      },
      { type: "capture_lead" },
      {
        type: "delay_followup",
        delayMinutes: 20,
        text: "Quick reminder on {{offer_title}}: {{secret_link}}",
      },
    ];

    await db.insert(automationFlows).values({
      id: "flow_hinglish_full",
      workspaceId: wsId,
      name: "Hinglish Offer + Lead",
      channelScope: "omnichannel",
      triggerType: "dm_keyword",
      triggerRulesJson: {
        keywords: ["guide", "price"],
        fuzzyHinglish: true,
        excludeKeywords: ["mat bhejo", "scam"],
      },
      draftStepsJson: steps,
      liveStepsJson: steps,
      status: "live",
    });

    const nowEpoch = Math.floor(Date.now() / 1000);

    // Stop-word suppresses execution cleanly
    const stopped = await executeInboundAutomation(db, {
      workspaceId: wsId,
      mode: "live",
      nowEpoch,
      event: {
        channel: "whatsapp",
        externalMessageId: "wa_stop_1",
        contactRef: "919900112233",
        text: "scam guide mat bhejo",
        triggerKind: "dm_message",
        timestampEpoch: nowEpoch - 10,
      },
    });
    expect(stopped.mode).toBe("live");
    if (stopped.mode !== "live") throw new Error("Expected live");
    expect(stopped.skipped).toBe(true);
    expect(getDevChannelOutbox()).toHaveLength(0);

    // Hinglish typo + contact lead triggers live flow
    const live = await executeInboundAutomation(db, {
      workspaceId: wsId,
      mode: "live",
      nowEpoch,
      event: {
        channel: "whatsapp",
        externalMessageId: "wa_hinglish_1",
        contactRef: "919900112233",
        text: "sir gaid kitne ka h? email aarav@fit.in phone +91 9876543210",
        triggerKind: "dm_message",
        timestampEpoch: nowEpoch - 10,
      },
    });

    expect(live.mode).toBe("live");
    if (live.mode !== "live") throw new Error("Expected live");
    expect(live.skipped).toBe(false);

    const outbox = getDevChannelOutbox();
    expect(outbox).toHaveLength(1);
    const replyText = outbox[0]?.text ?? "";
    expect(replyText).toContain("Namaste 919900112233!");
    expect(replyText).toContain("Desi Fat Loss Guide");
    expect(replyText).toContain("tf_attr=");
    expect(replyText).toContain("dm_secret=");
    expect(replyText).toContain("Unlock link:");

    // Verify signed tokens in reply URL
    const unlockMatch = /Unlock link:\s*(https?:\/\/\S+)/.exec(replyText);
    expect(unlockMatch?.[1]).toBeTruthy();
    const parsedUrl = new URL(unlockMatch![1]!);
    const tfAttr = parsedUrl.searchParams.get("tf_attr") ?? "";
    const dmSecret = parsedUrl.searchParams.get("dm_secret") ?? "";

    const verifiedAttr = verifyAttributionToken(tfAttr, env.authSecret);
    expect(verifiedAttr).not.toBeNull();
    const verifiedSecret = verifySecretOfferToken(dmSecret, env.authSecret);
    expect(verifiedSecret).toMatchObject({
      productId,
      offerMinor: 84915,
      currency: "INR",
    });

    // Lead captured and linked to attribution touch
    const leadRows = await db.select().from(leads).where(eq(leads.workspaceId, wsId));
    expect(leadRows).toHaveLength(1);
    expect(leadRows[0]?.email).toBe("aarav@fit.in");
    expect(leadRows[0]?.phone).toBe("+919876543210");
    expect(leadRows[0]?.sourceChannel).toBe("whatsapp");
    expect(leadRows[0]?.attributionId).toBe(verifiedAttr?.touchId);

    // Delayed DM job queued
    const jobRows = await db.select().from(dmJobs).where(eq(dmJobs.workspaceId, wsId));
    expect(jobRows).toHaveLength(1);
    expect(jobRows[0]?.jobType).toBe("delayed_dm");
    expect(jobRows[0]?.status).toBe("queued");
    expect(jobRows[0]?.idempotencyKey).toBe(
      `delayed_dm/${wsId}/flow_hinglish_full/wa_hinglish_1`
    );
  });

  it("processDueDmJobs cancels paid abandoned-cart orders and delivers queued abandoned_cart & delayed_dm jobs idempotently once", async () => {
    const emailSender = createEmailSender({ apiKey: "", fromEmail: "TapFlow <test@tapflow.local>" });

    // Create 2 pending checkout orders (each creates a queued abandoned_cart job)
    const unpaidCheckout = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId,
      buyerEmail: "unpaid.buyer@example.com",
      railType: "upi_direct",
    });
    const paidCheckout = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId,
      buyerEmail: "paid.buyer@example.com",
      railType: "upi_direct",
    });

    // Manually mark the paidCheckout order as paid in DB without touching dm_jobs directly
    // (simulating race or pre-existing job) OR test via settleOrderAsPaid + re-queued job
    await db
      .update(orders)
      .set({ status: "paid" })
      .where(eq(orders.id, paidCheckout.order.id));

    const now = new Date();
    const pastRunAt = new Date(now.getTime() - 60_000);
    const futureRunAt = new Date(now.getTime() + 600_000);

    // Make both abandoned_cart jobs due now
    await db.update(dmJobs).set({ runAt: pastRunAt });

    // Also add 1 due delayed_dm (within 24h window), 1 expired delayed_dm (>24h), and 1 future delayed_dm
    const nowEpoch = Math.floor(now.getTime() / 1000);
    await db.insert(dmJobs).values([
      {
        id: "dmj_delayed_valid",
        workspaceId: wsId,
        jobType: "delayed_dm",
        payloadJson: {
          channel: "instagram",
          contactRef: "ig_lead_1",
          triggerKind: "dm_message",
          inboundTimestampEpoch: nowEpoch - 3600,
          text: "Follow up message!",
          externalAccountId: "ig_acc_1",
        },
        runAt: pastRunAt,
        status: "queued",
        idempotencyKey: `delayed_dm/${wsId}/flow1/msg_valid`,
      },
      {
        id: "dmj_delayed_expired",
        workspaceId: wsId,
        jobType: "delayed_dm",
        payloadJson: {
          channel: "instagram",
          contactRef: "ig_lead_2",
          triggerKind: "dm_message",
          inboundTimestampEpoch: nowEpoch - 90_000, // > 24h
          text: "Should not be sent!",
          externalAccountId: "ig_acc_1",
        },
        runAt: pastRunAt,
        status: "queued",
        idempotencyKey: `delayed_dm/${wsId}/flow1/msg_expired`,
      },
      {
        id: "dmj_delayed_future",
        workspaceId: wsId,
        jobType: "delayed_dm",
        payloadJson: {
          channel: "instagram",
          contactRef: "ig_lead_3",
          triggerKind: "dm_message",
          inboundTimestampEpoch: nowEpoch - 60,
          text: "Not due yet!",
          externalAccountId: "ig_acc_1",
        },
        runAt: futureRunAt,
        status: "queued",
        idempotencyKey: `delayed_dm/${wsId}/flow1/msg_future`,
      },
    ]);

    const firstPass = await processDueDmJobs(db, {
      now,
      workspaceId: wsId,
      emailSender,
    });

    expect(firstPass.processed).toBe(4);
    expect(firstPass.done).toBe(2); // 1 unpaid abandoned_cart + 1 valid delayed_dm
    expect(firstPass.cancelled).toBe(1); // 1 paid abandoned_cart
    expect(firstPass.failed).toBe(1); // 1 expired delayed_dm

    // Verify emails: ONLY unpaid buyer got abandoned cart email
    const emailOutbox = getDevEmailOutbox();
    expect(emailOutbox).toHaveLength(1);
    expect(emailOutbox[0]?.to).toBe("unpaid.buyer@example.com");

    // Verify DM outbox: ONLY valid delayed_dm sent
    const dmOutbox = getDevChannelOutbox();
    expect(dmOutbox).toHaveLength(1);
    expect(dmOutbox[0]?.recipient).toBe("ig_lead_1");
    expect(dmOutbox[0]?.text).toBe("Follow up message!");

    // Verify DB statuses
    const [paidJob] = await db
      .select()
      .from(dmJobs)
      .where(eq(dmJobs.idempotencyKey, `abandoned_cart/${paidCheckout.order.id}`));
    expect(paidJob?.status).toBe("cancelled");

    const [unpaidJob] = await db
      .select()
      .from(dmJobs)
      .where(eq(dmJobs.idempotencyKey, `abandoned_cart/${unpaidCheckout.order.id}`));
    expect(unpaidJob?.status).toBe("done");

    const [futureJob] = await db.select().from(dmJobs).where(eq(dmJobs.id, "dmj_delayed_future"));
    expect(futureJob?.status).toBe("queued");

    // Second pass is strictly idempotent (0 processed)
    const secondPass = await processDueDmJobs(db, { now, workspaceId: wsId, emailSender });
    expect(secondPass.processed).toBe(0);
    expect(getDevEmailOutbox()).toHaveLength(1);
    expect(getDevChannelOutbox()).toHaveLength(1);
  });

  it("Telegram Ops Bot API 10.5: escapes HTML, enforces <=64B callback_data, rejects unauthorized/replays, and settles UPI order to paid + TF-YYYY-0001", async () => {
    const operatorChatId = 881122334;
    const rogueUserId = 999000111;

    await db.insert(channelConnections).values({
      id: "cc_tg_rohan",
      workspaceId: wsId,
      channel: "telegram",
      externalAccountId: "rohan_ops_bot",
      encryptedToken: encryptChannelSecrets(
        {
          accessToken: "123456:TEST_BOT_TOKEN_NEVER_LEAK",
          botSecretToken: "tg_wh_secret_123",
          operatorChatIds: [operatorChatId],
        },
        env.encryptionKey
      ),
      webhookSecretHash: hashChannelWebhookSecret("tg_wh_secret_123"),
      status: "connected",
    });

    // Update product title with HTML chars to prove escaping
    await db
      .update(products)
      .set({ title: "Fat Loss <Pro> & Macros" })
      .where(eq(products.id, productId));

    const checkout = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId,
      buyerEmail: "buyer+tg@example.com",
      railType: "upi_direct",
    });

    await submitUpiProof(db, {
      orderId: checkout.order.id,
      utrReference: "UTR412345678901",
      buyerEmail: "buyer+tg@example.com",
    });

    const alertResult = await dispatchTelegramUpiAlert(db, {
      orderId: checkout.order.id,
      ttlSeconds: 3600,
    });

    expect(alertResult.sent).toBe(true);
    expect(alertResult.recipientCount).toBe(1);

    const outbox = getDevChannelOutbox();
    expect(outbox).toHaveLength(1);
    const tgMsg = outbox[0]!;
    expect(tgMsg.kind).toBe("telegram_message");
    expect(tgMsg.recipient).toBe(String(operatorChatId));
    expect(tgMsg.text).toContain("Fat Loss &lt;Pro&gt; &amp; Macros");
    expect(tgMsg.text).toContain("UTR412345678901");
    expect(tgMsg.text).not.toContain("TEST_BOT_TOKEN_NEVER_LEAK");

    const replyMarkup = tgMsg.payload.reply_markup as {
      inline_keyboard: Array<
        Array<{ text: string; callback_data?: string; style?: string }>
      >;
    };
    const row = replyMarkup.inline_keyboard[0]!;
    expect(row).toHaveLength(2);
    expect(row[0]?.text).toBe("Approve & Unlock");
    expect(row[0]?.style).toBe("success");
    expect(row[1]?.text).toBe("Reject");
    expect(row[1]?.style).toBe("danger");

    const approveCb = row[0]!.callback_data!;
    const rejectCb = row[1]!.callback_data!;
    expect(Buffer.byteLength(approveCb, "utf8")).toBeLessThanOrEqual(64);
    expect(Buffer.byteLength(rejectCb, "utf8")).toBeLessThanOrEqual(64);

    // Tampered signature rejected
    const tamperedCb = approveCb.slice(0, -2) + (approveCb.endsWith("aa") ? "bb" : "aa");
    await expect(
      handleTelegramOpsCallback(db, {
        workspaceId: wsId,
        fromUserId: operatorChatId,
        callbackData: tamperedCb,
        callbackQueryId: "cbq_tampered",
      })
    ).rejects.toThrow();

    // Unauthorized fromUserId rejected (Forbidden)
    await expect(
      handleTelegramOpsCallback(db, {
        workspaceId: wsId,
        fromUserId: rogueUserId,
        callbackData: approveCb,
        callbackQueryId: "cbq_rogue",
      })
    ).rejects.toThrow(/Forbidden/i);

    // Order is still awaiting_proof
    const [stillPending] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, checkout.order.id));
    expect(stillPending?.status).toBe("awaiting_proof");

    // Authorized operator approves & settles order
    const approved = await handleTelegramOpsCallback(db, {
      workspaceId: wsId,
      fromUserId: operatorChatId,
      callbackData: approveCb,
      callbackQueryId: "cbq_approve_1",
    });

    expect(approved.ok).toBe(true);
    expect(approved.action).toBe("approve_upi");
    if (approved.action !== "approve_upi") throw new Error("Expected approve_upi");
    const year = new Date().getUTCFullYear();
    expect(approved.invoiceNumber).toBe(`TF-${year}-0001`);

    const [paidOrder] = await db.select().from(orders).where(eq(orders.id, checkout.order.id));
    expect(paidOrder?.status).toBe("paid");
    expect(paidOrder?.invoiceNumber).toBe(`TF-${year}-0001`);

    const ents = await db
      .select()
      .from(entitlements)
      .where(eq(entitlements.orderId, checkout.order.id));
    expect(ents).toHaveLength(1);

    // Answer callback query was dispatched
    const cbAnswers = getDevChannelOutbox().filter(
      (r) => r.kind === "telegram_callback_answer" && r.recipient === "cbq_approve_1"
    );
    expect(cbAnswers).toHaveLength(1);

    // Replay of identical approve callbackData rejected!
    await expect(
      handleTelegramOpsCallback(db, {
        workspaceId: wsId,
        fromUserId: operatorChatId,
        callbackData: approveCb,
        callbackQueryId: "cbq_replay",
      })
    ).rejects.toThrow();

    // Clicking Reject on an already-paid order also rejected!
    await expect(
      handleTelegramOpsCallback(db, {
        workspaceId: wsId,
        fromUserId: operatorChatId,
        callbackData: rejectCb,
        callbackQueryId: "cbq_late_reject",
      })
    ).rejects.toThrow();

    // Verify Reject flow on a fresh awaiting_proof order resets status to pending and clears utrReference
    const checkout2 = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId,
      buyerEmail: "buyer2@example.com",
      railType: "upi_direct",
    });
    await submitUpiProof(db, {
      orderId: checkout2.order.id,
      utrReference: "UTR998877665544",
      buyerEmail: "buyer2@example.com",
    });
    const rejectCb2 = buildTelegramOpsCallbackData(
      {
        action: "reject_upi",
        orderId: checkout2.order.id,
        expiresAtEpoch: Math.floor(Date.now() / 1000) + 3600,
      },
      env.authSecret
    );
    expect(Buffer.byteLength(rejectCb2, "utf8")).toBeLessThanOrEqual(64);

    const rejected = await handleTelegramOpsCallback(db, {
      workspaceId: wsId,
      fromUserId: operatorChatId,
      callbackData: rejectCb2,
      callbackQueryId: "cbq_reject_2",
    });
    expect(rejected.ok).toBe(true);
    expect(rejected.action).toBe("reject_upi");

    const [resetOrder] = await db.select().from(orders).where(eq(orders.id, checkout2.order.id));
    expect(resetOrder?.status).toBe("pending");
    expect(resetOrder?.utrReference).toBeNull();

    // Verify rejection logged in analytics_events
    const rejectEventId = `tgop_${crypto
      .createHash("sha256")
      .update(rejectCb2, "utf8")
      .digest("hex")
      .slice(0, 24)}`;
    const [rejectEvt] = await db
      .select()
      .from(analyticsEvents)
      .where(eq(analyticsEvents.id, rejectEventId));
    expect(rejectEvt?.eventName).toBe("telegram_ops_upi_rejected");

    // Suppress unused import warning if settleOrderAsPaid not directly invoked in test
    expect(typeof settleOrderAsPaid).toBe("function");
  });
});
