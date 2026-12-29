import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { applyCoreSqlConstraints, createDb } from "@/db";
import { user } from "@/db/auth-schema";
import { leads } from "@/db/schema";
import {
  cloneLeadMagnetTemplateByCode,
  getPublicLeadMagnetByHandleAndSlug,
  listCampaignEntries,
  pickGiveawayWinner,
  sanitizeDeliveryUrl,
  submitLeadMagnetEntry,
  toggleLeadMagnetStorefrontListing,
  upsertLeadMagnet,
} from "@/modules/lead-magnets/service";
import { getPublicStorefrontByHandle } from "@/modules/storefront/queries";
import { createStarterWorkspace } from "@/modules/storefront/service";

async function setupDb() {
  const db = await createDb({ driver: "pglite", memory: true });
  await applyCoreSqlConstraints(db);
  await db.insert(user).values({
    id: "usr_lm_1",
    name: "Lead Creator",
    email: "lead-creator@example.com",
    emailVerified: true,
  });
  const ws = await createStarterWorkspace(db, "usr_lm_1", {
    handle: "leadcreator",
    displayName: "Lead Creator",
  });
  return { db, workspaceId: ws.workspace.id };
}

describe("Lead Magnets & Giveaways Pro module", () => {
  it("sanitizes delivery URLs and blocks unsafe schemes", () => {
    expect(sanitizeDeliveryUrl("notion.so/pack")).toBe("https://notion.so/pack");
    expect(sanitizeDeliveryUrl("")).toBeNull();
    expect(() => sanitizeDeliveryUrl("javascript:alert(1)")).toThrow();
    expect(() => sanitizeDeliveryUrl("data:text/html,<script>")).toThrow();
  });

  it("supports custom questions, custom post-submission card, storefront block, and duplicate blocking", async () => {
    const { db, workspaceId } = await setupDb();

    const campaign = await upsertLeadMagnet(db, "usr_lm_1", workspaceId, {
      campaignType: "lead_magnet",
      title: "7-Day Macro Guide",
      slug: "macro-guide",
      description: "Free Notion + PDF nutrition pack",
      rewardLabel: "Download Macro PDF",
      deliveryUrl: "https://example.com/macro-guide.pdf",
      coverImageUrl: "preset:sunset_silk",
      customFieldsJson: [
        {
          id: "q_goal",
          label: "Primary Fitness Goal",
          type: "single_select",
          required: true,
          options: ["Fat Loss", "Muscle Gain"],
        },
      ],
      buttonText: "Send My PDF",
      buttonColorHex: "#001389",
      buttonTextColorHex: "#FFFFFF",
      successTitle: "Unlocked! Here is your PDF",
      customThankYouMessage: "Enjoy your 7-Day Macro Guide!",
      successButtonText: "Open PDF Now",
      themeStyle: "midnight_dark",
      showOnStorefront: true,
      automationHookChannel: "whatsapp",
      requirePhone: true,
    });

    expect(campaign.slug).toBe("macro-guide");
    expect(campaign.customFieldsJson.length).toBe(1);
    expect(campaign.buttonColorHex).toBe("#001389");
    expect(campaign.showOnStorefront).toBe(true);

    // Public storefront includes Lead Magnet freebie block
    const storefront = await getPublicStorefrontByHandle(db, "leadcreator");
    expect(storefront?.leadMagnets.length).toBe(1);
    expect(storefront?.leadMagnets[0]?.buttonText).toBe("Send My PDF");

    // Toggle off storefront works
    const toggledOff = await toggleLeadMagnetStorefrontListing(
      db,
      "usr_lm_1",
      workspaceId,
      campaign.id,
      false
    );
    expect(toggledOff.showOnStorefront).toBe(false);

    // Missing required custom question rejected
    await expect(
      submitLeadMagnetEntry(db, {
        campaignId: campaign.id,
        name: "Aarav Sharma",
        email: "aarav@example.com",
        phone: "+919876543210",
      })
    ).rejects.toThrow(/Primary Fitness Goal/i);

    const entryRes = await submitLeadMagnetEntry(db, {
      campaignId: campaign.id,
      name: "Aarav Sharma",
      email: "Aarav@Example.com",
      phone: "+919876543210",
      responses: { q_goal: "Fat Loss" },
    });

    expect(entryRes.deliveryUrl).toBe("https://example.com/macro-guide.pdf");
    expect(entryRes.successTitle).toBe("Unlocked! Here is your PDF");
    expect(entryRes.successButtonText).toBe("Open PDF Now");
    expect(entryRes.customThankYouMessage).toBe("Enjoy your 7-Day Macro Guide!");
    expect(entryRes.entriesCount).toBe(1);

    const wsLeads = await db.select().from(leads).where(eq(leads.workspaceId, workspaceId));
    expect(wsLeads.length).toBe(1);
    expect(wsLeads[0]?.email).toBe("aarav@example.com");

    // Duplicate email blocked
    await expect(
      submitLeadMagnetEntry(db, {
        campaignId: campaign.id,
        name: "Aarav Again",
        email: "aarav@example.com",
        phone: "+919876543210",
        responses: { q_goal: "Fat Loss" },
      })
    ).rejects.toThrow(/already registered/i);
  });

  it("supports template sharing/cloning and viral giveaway referral bonus entries", async () => {
    const { db, workspaceId } = await setupDb();

    const giveaway = await upsertLeadMagnet(db, "usr_lm_1", workspaceId, {
      campaignType: "giveaway",
      title: "Creator Desk Giveaway",
      slug: "desk-giveaway",
      description: "Win a mechanical keyboard & mic",
      rewardLabel: "Creator Desk Kit",
      templateEnabled: true,
      requirePhone: false,
    });

    expect(giveaway.templateCode).toMatch(/^TF-[A-Z0-9]{6}$/);

    // Second workspace clones the template by code
    await db.insert(user).values({
      id: "usr_lm_2",
      name: "Second Creator",
      email: "second@example.com",
      emailVerified: true,
    });
    const ws2 = await createStarterWorkspace(db, "usr_lm_2", {
      handle: "secondcreator",
      displayName: "Second Creator",
    });

    const cloned = await cloneLeadMagnetTemplateByCode(
      db,
      "usr_lm_2",
      ws2.workspace.id,
      giveaway.templateCode!
    );
    expect(cloned.title).toBe("Creator Desk Giveaway (Copy)");
    expect(cloned.status).toBe("draft");

    // First entrant registers and gets a referral code
    const first = await submitLeadMagnetEntry(db, {
      campaignId: giveaway.id,
      name: "Riya Verma",
      email: "riya@example.com",
      socialHandle: "riyaverma",
    });
    expect(first.referralCode).toMatch(/^LM-/);

    // Second entrant registers via Riya's referral link -> Riya earns +2 bonusEntries
    await submitLeadMagnetEntry(db, {
      campaignId: giveaway.id,
      name: "Kabir Singh",
      email: "kabir@example.com",
      refCode: first.referralCode,
    });

    const entries = await listCampaignEntries(db, "usr_lm_1", workspaceId, giveaway.id);
    const riyaEntry = entries.find((e) => e.email === "riya@example.com");
    expect(riyaEntry?.bonusEntries).toBe(2);

    const drawn = await pickGiveawayWinner(db, "usr_lm_1", workspaceId, giveaway.id);
    expect(drawn.campaign.status).toBe("ended");
    expect(["Riya Verma", "Kabir Singh"]).toContain(drawn.winner.name);

    const publicView = await getPublicLeadMagnetByHandleAndSlug(
      db,
      "leadcreator",
      "desk-giveaway"
    );
    expect(publicView?.campaign.winnerSummary?.name).toBe(drawn.winner.name);
    expect(JSON.stringify(publicView)).not.toContain("riya@example.com");
    expect(JSON.stringify(publicView)).not.toContain("kabir@example.com");
  });
});
