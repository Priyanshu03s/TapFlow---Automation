import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

function attachErrorCollector(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return errors;
}

async function assertPageHealth(page: Page) {
  await expect(page.locator("main")).toHaveCount(1);
  const metrics = await page.evaluate(() => ({
    h1Count: document.querySelectorAll("h1").length,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(metrics.h1Count).toBe(1);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
}

test.describe("TapFlow Milestone 3 End-to-End", () => {
  test("creator channels vault -> draft vs live AutoDM -> Shadow Dry-Run Simulator -> signed Hinglish webhook & lead capture -> mobile 390x844", async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Sign up & generate starter offers
    await page.goto("/signup?handle=m3creator");
    await page.getByLabel("Full name").fill("M3 Creator");
    await page.getByLabel("Email address").fill("m3creator@example.com");
    await page.getByLabel("Password", { exact: true }).fill("StrongPassword123!");
    await page.getByRole("button", { name: /Create Account & Launch Store/i }).click();
    await page.waitForURL("**/dashboard/storefront");
    await assertPageHealth(page);

    await page.getByLabel("Creator niche").selectOption("fitness");
    await page.getByRole("button", { name: "Generate Starter Store" }).click();
    await expect(
      page.getByRole("heading", { level: 3, name: "7-Day High-Protein Meal Guide" })
    ).toBeVisible();

    // 2. Configure WhatsApp & Telegram Ops in /dashboard/channels
    await page.getByRole("link", { name: "Channels" }).click();
    await page.waitForURL("**/dashboard/channels");
    await assertPageHealth(page);

    const waWebhookUrlText = await page
      .locator("text=/\\/api\\/webhooks\\/channels\\/whatsapp\\//")
      .first()
      .innerText();
    const workspaceId = waWebhookUrlText.trim().split("/").pop() ?? "";
    expect(workspaceId).toBeTruthy();

    await page.locator("#ch-acct-whatsapp").fill("wa_phone_m3");
    await page.locator("#ch-token-whatsapp").fill("EAAB_LIVE_SECRET_M3");
    await page.locator("#ch-appsecret-whatsapp").fill("wa_app_secret_m3");
    await page.locator("#ch-verify-whatsapp").fill("wa_verify_m3");
    await page.getByRole("button", { name: /Save WhatsApp Cloud API/i }).click();
    await expect(page.getByText(/WhatsApp Cloud API saved in AES-256-GCM vault/i)).toBeVisible();

    await page.locator("#ch-acct-telegram").fill("tapflow_ops_bot");
    await page.locator("#ch-token-telegram").fill("999111:TG_SECRET_M3");
    await page.locator("#ch-tg-secret").fill("tg_wh_secret_m3");
    await page.locator("#ch-tg-operators").fill("777001");
    await page.getByRole("button", { name: /Save Telegram Bot & Creator Ops/i }).click();
    await expect(
      page.getByText(/Telegram Bot & Creator Ops saved in AES-256-GCM vault/i)
    ).toBeVisible();

    // Verify no plaintext secrets exist in rendered DOM text
    const channelsText = await page.locator("main").innerText();
    expect(channelsText).toContain("Saved (AES-256-GCM)");
    expect(channelsText).not.toContain("EAAB_LIVE_SECRET_M3");
    expect(channelsText).not.toContain("999111:TG_SECRET_M3");

    // 3. Build flow, publish V1, edit Draft V2, and verify Shadow Dry-Run diff
    await page.getByRole("link", { name: "Automations" }).click();
    await page.waitForURL("**/dashboard/automations");
    await assertPageHealth(page);

    await page.getByRole("button", { name: "New Flow" }).click();
    await page.getByLabel("Flow name").fill("Macro VIP AutoDM");
    await page.getByLabel(/Trigger keywords/i).fill("macro, meal, guide");
    await page.getByLabel(/Primary reply template/i).fill("Grab Live V1 guide: {{secret_link}}");
    await page.getByLabel("Published offer").selectOption({ index: 1 });
    await page.getByLabel("DM secret off %").fill("25");
    await page.getByRole("button", { name: "Save Draft" }).click();
    await expect(page.getByText(/Saved draft flow "Macro VIP AutoDM"/i)).toBeVisible();

    await page.getByRole("button", { name: "Publish Flow" }).click();
    await expect(page.getByText(/Published "Macro VIP AutoDM" to live channels/i)).toBeVisible();

    await page.getByLabel(/Primary reply template/i).fill("Grab Draft V2 guide: {{secret_link}}");
    await page.getByRole("button", { name: "Save Draft" }).click();
    await expect(page.getByText(/Live version remains unchanged/i)).toBeVisible();

    await page.getByLabel("Inbound follower message").fill("bhai macro guide link bhej do");
    await page.getByRole("button", { name: "Run Shadow Dry-Run" }).click();

    const simOutput = page.getByTestId("shadow-simulator-output");
    await expect(simOutput).toBeVisible();
    await expect(simOutput).toContainText("Draft Differs From Live");
    await expect(simOutput).toContainText("Grab Draft V2 guide");
    await expect(simOutput).toContainText("Grab Live V1 guide");
    await expect(simOutput).toContainText("sim_secret_preview");

    // 4. Fire real signed WhatsApp webhook (Hinglish + Indian phone) and confirm live run + lead
    const nowSec = Math.floor(Date.now() / 1000);
    const waPayload = JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    id: "wamid.E2E_LIVE_1",
                    from: "919888777666",
                    timestamp: String(nowSec - 5),
                    text: { body: "bhai macro guide bhej do +919876543210" },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    const sig =
      "sha256=" +
      crypto.createHmac("sha256", "wa_app_secret_m3").update(waPayload).digest("hex");
    const whRes = await page.request.post(`/api/webhooks/channels/whatsapp/${workspaceId}`, {
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": sig,
      },
      data: waPayload,
    });
    expect(whRes.status()).toBe(200);

    await page.reload();
    await assertPageHealth(page);
    await expect(page.getByText("1 leads captured")).toBeVisible();
    await expect(page.getByText("Live Webhook")).toBeVisible();

    // 5. Mobile 390x844 visual & overflow verification across new routes
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard/channels");
    await assertPageHealth(page);
    await page.goto("/dashboard/automations");
    await assertPageHealth(page);

    expect(errors).toEqual([]);
  });
});
