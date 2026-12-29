import { describe, expect, it } from "vitest";
import { applyCoreSqlConstraints, createDb } from "@/db";
import { user } from "@/db/auth-schema";
import { automationFlows, paymentRails } from "@/db/schema";
import {
  createCheckoutOrder,
  settleOrderAsPaid,
} from "@/modules/commerce/checkout";
import { getAuthorizedOrderDetails } from "@/modules/commerce/order-queries";
import {
  grantCommunityMembership,
  listCommunityMembers,
  sanitizeCommunityInviteUrl,
  updateCommunityMembershipStatus,
  upsertCommunity,
} from "@/modules/communities/service";
import { upsertLeadMagnet } from "@/modules/lead-magnets/service";
import {
  deleteScheduledPost,
  listWorkspaceScheduledPosts,
  moveScheduledPostDate,
  publishScheduledPostNow,
  sanitizePostMediaUrl,
  upsertScheduledPost,
} from "@/modules/schedule/service";
import { getPublicStorefrontByHandle } from "@/modules/storefront/queries";
import { createStarterWorkspace } from "@/modules/storefront/service";

async function setupDb() {
  const db = await createDb({ driver: "pglite", memory: true });
  await applyCoreSqlConstraints(db);
  await db.insert(user).values({
    id: "usr_sc_1",
    name: "Schedule Creator",
    email: "sc-creator@example.com",
    emailVerified: true,
  });
  const ws = await createStarterWorkspace(db, "usr_sc_1", {
    handle: "schedulepro",
    displayName: "Schedule Pro",
  });
  return { db, workspaceId: ws.workspace.id };
}

describe("Post Scheduler (Schedule) module", () => {
  it("sanitizes media URLs and enforces schedule constraints", () => {
    expect(sanitizePostMediaUrl("https://cdn.example.com/reel.png")).toBe(
      "https://cdn.example.com/reel.png"
    );
    expect(() => sanitizePostMediaUrl("javascript:alert(1)")).toThrow();
    expect(() => sanitizePostMediaUrl("data:image/svg+xml;base64,PHN2Zz4=")).toThrow();
  });

  it("drafts, schedules, links AutoDM + Lead Magnet, reschedules date, publishes, and deletes", async () => {
    const { db, workspaceId } = await setupDb();

    await db.insert(automationFlows).values({
      id: "flow_sc_1",
      workspaceId,
      name: "Reel Comment Freebie",
      channelScope: "instagram",
      triggerType: "keyword",
      triggerRulesJson: { keywords: ["guide"], fuzzyHinglish: true },
      draftStepsJson: [{ type: "send_reply", text: "Sent!" }],
      status: "live",
    });

    const lm = await upsertLeadMagnet(db, "usr_sc_1", workspaceId, {
      campaignType: "lead_magnet",
      title: "Creator Checklist",
      slug: "checklist",
      rewardLabel: "Get Checklist",
      deliveryUrl: "https://example.com/checklist.pdf",
    });

    const draft = await upsertScheduledPost(db, "usr_sc_1", workspaceId, {
      platform: "instagram",
      postFormat: "reel",
      caption: "Comment GUIDE for my checklist!",
      hashtags: "#creator #tapflow",
      linkedFlowId: "flow_sc_1",
      linkedLeadMagnetId: lm.id,
      status: "draft",
    });
    expect(draft.status).toBe("draft");
    expect(draft.linkedFlowId).toBe("flow_sc_1");
    expect(draft.linkedLeadMagnetId).toBe(lm.id);

    const moved = await moveScheduledPostDate(db, "usr_sc_1", workspaceId, draft.id, "2026-12-20");
    expect(moved.status).toBe("scheduled");
    expect(moved.scheduledFor?.toISOString()).toContain("2026-12-20");

    const published = await publishScheduledPostNow(db, "usr_sc_1", workspaceId, draft.id);
    expect(published.status).toBe("published");
    expect(published.publishedAt).not.toBeNull();

    await deleteScheduledPost(db, "usr_sc_1", workspaceId, draft.id);
    const remaining = await listWorkspaceScheduledPosts(db, "usr_sc_1", workspaceId);
    expect(remaining.length).toBe(0);
  });
});

describe("Paid Telegram & Discord Communities module", () => {
  it("validates HTTPS invite URLs strictly", () => {
    expect(sanitizeCommunityInviteUrl("t.me/+SecretInviteHash")).toBe(
      "https://t.me/+SecretInviteHash"
    );
    expect(() => sanitizeCommunityInviteUrl("javascript:alert(1)")).toThrow();
    expect(() => sanitizeCommunityInviteUrl("http://insecure.example.com")).toThrow();
  });

  it("publishes community on storefront, provisions VIP pass on paid checkout, and manages members", async () => {
    const { db, workspaceId } = await setupDb();

    await db.insert(paymentRails).values({
      id: "rail_sc_sandbox",
      workspaceId,
      railType: "sandbox_test",
      label: "Sandbox",
      publicConfigJson: {},
      isDefault: true,
      isLive: true,
    });

    const community = await upsertCommunity(db, "usr_sc_1", workspaceId, {
      platform: "telegram",
      name: "VIP Signals Circle",
      description: "Private Telegram mentorship + weekly AMAs",
      handleOrGuildId: "@vip_signals_club",
      inviteUrl: "https://t.me/+VipSecretJoin123",
      plansJson: [
        {
          id: "plan_monthly",
          label: "Monthly VIP",
          intervalUnit: "months",
          intervalCount: 1,
          priceMinor: 49900,
          currency: "INR",
          active: true,
        },
      ],
      status: "active",
    });

    expect(community.productId).toBeTruthy();

    // Appears automatically on public storefront
    const storefront = await getPublicStorefrontByHandle(db, "schedulepro");
    expect(storefront?.products.some((p) => p.id === community.productId && p.kind === "community")).toBe(
      true
    );

    // Buyer checks out & settles -> auto-provisions Community VIP Pass
    const session = await createCheckoutOrder(db, {
      workspaceId,
      productId: community.productId!,
      buyerEmail: "buyer@example.com",
      railType: "sandbox_test",
    });

    await settleOrderAsPaid(db, { orderId: session.order.id });

    const details = await getAuthorizedOrderDetails(db, {
      orderId: session.order.id,
      viewerUserId: "usr_sc_1",
    });
    expect(details?.communityPass?.communityName).toBe("VIP Signals Circle");
    expect(details?.communityPass?.platform).toBe("telegram");
    expect(details?.communityPass?.inviteUrl).toBe("https://t.me/+VipSecretJoin123");
    expect(details?.communityPass?.inviteToken).toMatch(/^PASS-/);
    expect(details?.communityPass?.expiresAt).not.toBeNull();

    // Manual grant & revoke
    const manual = await grantCommunityMembership(db, "usr_sc_1", workspaceId, {
      communityId: community.id,
      memberName: "Riya Verma",
      memberEmail: "riya@example.com",
      platformHandle: "@riyaverma",
    });
    expect(manual.status).toBe("active");

    await updateCommunityMembershipStatus(db, "usr_sc_1", workspaceId, manual.id, "revoked");
    const roster = await listCommunityMembers(db, "usr_sc_1", workspaceId, community.id);
    expect(roster.length).toBe(2);
    expect(roster.find((m) => m.id === manual.id)?.status).toBe("revoked");
  });
});
