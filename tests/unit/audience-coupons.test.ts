import { describe, expect, it } from "vitest";
import { applyCoreSqlConstraints, createDb } from "@/db";
import { user } from "@/db/auth-schema";
import { leads, paymentRails } from "@/db/schema";
import {
  getAudienceStudioState,
  sendAudienceBroadcast,
  toggleCouponStatus,
  upsertCoupon,
} from "@/modules/audience/service";
import { createCheckoutOrder, settleOrderAsPaid } from "@/modules/commerce/checkout";
import { getAuthorizedOrderDetails } from "@/modules/commerce/order-queries";
import { grantCommunityMembership, upsertCommunity } from "@/modules/communities/service";
import { clearDevEmailOutbox, getDevEmailOutbox } from "@/modules/email";
import { submitLeadMagnetEntry, upsertLeadMagnet } from "@/modules/lead-magnets/service";
import { createStarterWorkspace, upsertProduct } from "@/modules/storefront/service";

async function setupWorkspace() {
  const db = await createDb({ driver: "pglite", memory: true });
  await applyCoreSqlConstraints(db);
  await db.insert(user).values({
    id: "usr_aud_1",
    name: "Audience Creator",
    email: "aud-creator@example.com",
    emailVerified: true,
  });
  const ws = await createStarterWorkspace(db, "usr_aud_1", {
    handle: "audcreator",
    displayName: "Audience Pro",
  });
  const workspaceId = ws.workspace.id;

  await db.insert(paymentRails).values([
    {
      id: "rail_aud_sandbox",
      workspaceId,
      railType: "sandbox_test",
      label: "Sandbox",
      publicConfigJson: {},
      isDefault: true,
      isLive: true,
    },
    {
      id: "rail_aud_upi",
      workspaceId,
      railType: "upi_direct",
      label: "Direct UPI",
      publicConfigJson: { upiId: "creator@okaxis", upiName: "Audience Pro" },
      isDefault: false,
      isLive: true,
    },
  ]);

  const { product } = await upsertProduct(db, "usr_aud_1", workspaceId, {
    title: "Creator Playbook",
    kind: "digital",
    priceMinor: 50_000, // ₹500
    description: "Complete monetization playbook",
    fulfillmentJson: { targetUrl: "https://example.com/playbook.pdf" },
    status: "published",
  });

  const { product: otherProduct } = await upsertProduct(db, "usr_aud_1", workspaceId, {
    title: "Quick Audit Call",
    kind: "digital",
    priceMinor: 30_000,
    description: "Audit templates",
    fulfillmentJson: { targetUrl: "https://example.com/audit.pdf" },
    status: "published",
  });

  return { db, workspaceId, product, otherProduct };
}

describe("Audience CRM, Promo Codes & Broadcasts module", () => {
  it("deduplicates contacts across 5 sources and targets segments accurately", async () => {
    const { db, workspaceId, product } = await setupWorkspace();

    const magnet = await upsertLeadMagnet(db, "usr_aud_1", workspaceId, {
      campaignType: "lead_magnet",
      title: "Free Hook Swipe File",
      slug: "hook-swipe",
      rewardLabel: "Download Swipe File",
      deliveryUrl: "https://example.com/swipe.pdf",
    });

    await submitLeadMagnetEntry(db, {
      campaignId: magnet.id,
      name: "Ananya Sharma",
      email: "ananya@example.com",
      phone: "+919800001111",
    });

    await submitLeadMagnetEntry(db, {
      campaignId: magnet.id,
      name: "Rohan Verma",
      email: "rohan@example.com",
    });

    const community = await upsertCommunity(db, "usr_aud_1", workspaceId, {
      platform: "telegram",
      name: "Alpha Founders",
      handleOrGuildId: "@alpha_founders",
      inviteUrl: "https://t.me/+AlphaInvite",
      plansJson: [
        {
          id: "plan_1",
          label: "Monthly VIP",
          intervalUnit: "months",
          intervalCount: 1,
          priceMinor: 49_900,
          currency: "INR",
          active: true,
        },
      ],
    });

    await grantCommunityMembership(db, "usr_aud_1", workspaceId, {
      communityId: community.id,
      planId: "plan_1",
      memberName: "Ananya Sharma",
      memberEmail: "ananya@example.com",
      platformHandle: "@ananya_tg",
    });

    await db.insert(leads).values({
      id: "lead_phone_1",
      workspaceId,
      phone: "+919900002222",
      sourceChannel: "whatsapp",
    });

    // Give Rohan 2 paid orders -> Repeat Buyer (LTV = ₹1000)
    for (let i = 0; i < 2; i += 1) {
      const init = await createCheckoutOrder(db, {
        workspaceId,
        productId: product.id,
        buyerEmail: "ROHAN@example.com",
        railType: "sandbox_test",
      });
      await settleOrderAsPaid(db, {
        orderId: init.order.id,
        gatewayRef: `sbx_${i}`,
      });
    }

    const state = await getAudienceStudioState(db, "usr_aud_1", workspaceId);
    expect(state.summary.totalContacts).toBe(3);
    expect(state.summary.payingBuyers).toBe(1);
    expect(state.summary.repeatBuyers).toBe(1);
    expect(state.summary.leadOnlyCount).toBe(2);
    expect(state.summary.communityMembers).toBe(1);
    expect(state.summary.totalLtvMinor).toBe(100_000);

    const ananya = state.contacts.find((c) => c.email === "ananya@example.com");
    expect(ananya).toBeDefined();
    expect(ananya?.sources).toContain("lead_magnet");
    expect(ananya?.sources).toContain("community");
    expect(ananya?.segments).toContain("leads_only");
    expect(ananya?.segments).toContain("community_members");

    // Promo coupon + Email Broadcast strictly to leads_only (excludes buyer Rohan)
    await upsertCoupon(db, "usr_aud_1", workspaceId, {
      code: "LAUNCH20",
      discountType: "percent",
      discountValue: 20,
      appliesToProductId: product.id,
    });

    clearDevEmailOutbox();
    const broadcastRes = await sendAudienceBroadcast(db, "usr_aud_1", workspaceId, {
      segment: "leads_only",
      channel: "email",
      subject: "Special 20% VIP Discount",
      bodyText: "Grab your Creator Playbook with 20% off today.",
      attachedCouponCode: "LAUNCH20",
    });

    expect(broadcastRes.broadcast.recipientCount).toBe(1); // Ananya has email; phone-only lead skipped for email
    expect(broadcastRes.broadcast.deliveredCount).toBe(1);
    const outbox = getDevEmailOutbox();
    expect(outbox.length).toBe(1);
    expect(outbox[0]?.to).toBe("ananya@example.com");
    expect(outbox[0]?.text).toContain("LAUNCH20");

    const waRes = await sendAudienceBroadcast(db, "usr_aud_1", workspaceId, {
      segment: "all",
      channel: "whatsapp_copy",
      subject: "Flash Sale",
      bodyText: "Reply YES for link.",
      attachedCouponCode: "LAUNCH20",
    });
    expect(waRes.broadcast.recipientCount).toBe(3);
    expect(waRes.broadcast.deliveredCount).toBe(2); // Ananya + phone lead have phone numbers
    expect(waRes.shareCopyText).toContain("LAUNCH20");
  });

  it("enforces promo code rules server-side and auto-unlocks 100% free UPI checkouts", async () => {
    const { db, workspaceId, product, otherProduct } = await setupWorkspace();

    const save20 = await upsertCoupon(db, "usr_aud_1", workspaceId, {
      code: "save20",
      discountType: "percent",
      discountValue: 20,
      maxRedemptions: 1,
      appliesToProductId: product.id,
    });
    expect(save20.code).toBe("SAVE20");

    // Wrong product rejects
    await expect(
      createCheckoutOrder(db, {
        workspaceId,
        productId: otherProduct.id,
        buyerEmail: "buyer@example.com",
        railType: "sandbox_test",
        couponCode: "SAVE20",
      })
    ).rejects.toThrow(/does not apply/i);

    // Valid checkout applies 20% discount (50,000 -> 40,000) and settles
    const discounted = await createCheckoutOrder(db, {
      workspaceId,
      productId: product.id,
      buyerEmail: "buyer@example.com",
      railType: "sandbox_test",
      couponCode: "save20",
    });
    expect(discounted.order.grossMinor).toBe(40_000);
    expect(discounted.order.discountMinor).toBe(10_000);
    expect(discounted.order.couponCode).toBe("SAVE20");

    await settleOrderAsPaid(db, { orderId: discounted.order.id, gatewayRef: "sbx_disc" });

    const details = await getAuthorizedOrderDetails(db, {
      orderId: discounted.order.id,
      viewerUserId: "usr_aud_1",
    });
    expect(details?.order.couponCode).toBe("SAVE20");
    expect(details?.order.discountMinor).toBe(10_000);

    // Max redemption of 1 reached -> next use rejects
    await expect(
      createCheckoutOrder(db, {
        workspaceId,
        productId: product.id,
        buyerEmail: "second@example.com",
        railType: "sandbox_test",
        couponCode: "SAVE20",
      })
    ).rejects.toThrow(/usage limit/i);

    // Paused coupon rejects
    const paused = await upsertCoupon(db, "usr_aud_1", workspaceId, {
      code: "PAUSEME",
      discountType: "fixed_minor",
      discountValue: 10_000,
    });
    await toggleCouponStatus(db, "usr_aud_1", workspaceId, paused.id, "paused");
    await expect(
      createCheckoutOrder(db, {
        workspaceId,
        productId: product.id,
        buyerEmail: "third@example.com",
        railType: "sandbox_test",
        couponCode: "PAUSEME",
      })
    ).rejects.toThrow(/paused/i);

    // 100% Free Unlock on upi_direct auto-settles without negative/zero UPI QR crash
    await upsertCoupon(db, "usr_aud_1", workspaceId, {
      code: "FREE100",
      discountType: "percent",
      discountValue: 100,
    });
    const freeCheckout = await createCheckoutOrder(db, {
      workspaceId,
      productId: product.id,
      buyerEmail: "vip@example.com",
      railType: "upi_direct",
      couponCode: "FREE100",
    });
    expect(freeCheckout.autoSettled).toBe(true);
    expect(freeCheckout.order.status).toBe("paid");
    expect(freeCheckout.order.grossMinor).toBe(0);
    expect(freeCheckout.order.discountMinor).toBe(50_000);
  });
});
