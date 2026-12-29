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

test.describe("TapFlow Schedule & Paid Communities End-to-End", () => {
  test("Schedule IG Reel + Month/List/Grid views -> Launch Paid Telegram Community -> Checkout VIP Pass -> Mobile 390x844", async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const suffix = Date.now().toString().slice(-6);
    const handle = `sccom${suffix}`;
    await page.goto(`/signup?handle=${handle}`);
    await page.getByLabel("Full name").fill("SC Creator");
    await page.getByLabel("Email address").fill(`sc${suffix}@example.com`);
    await page.getByLabel("Password", { exact: true }).fill("StrongPassword123!");
    await page.getByRole("button", { name: /Create Account & Launch Store/i }).click();
    await page.waitForURL("**/dashboard/storefront");

    // 1. Test Post Scheduler
    await page.goto("/dashboard/schedule");
    await assertPageHealth(page);

    await page.getByRole("button", { name: "Schedule Post" }).first().click();
    await page.getByLabel(/Post caption/i).fill("Comment VIP to unlock my private group!");
    await page.getByLabel(/Hashtags/i).fill("#tapflow #growth");
    await page.getByRole("button", { name: "Schedule Post" }).last().click();

    await expect(page.getByText(/Scheduled Instagram reel cleanly/i)).toBeVisible();

    // Verify Week, List, and IG Grid views switch cleanly
    await page.getByRole("button", { name: "Week", exact: true }).click();
    await page.getByRole("button", { name: "List", exact: true }).click();
    await expect(page.getByText("Comment VIP to unlock my private group!")).toBeVisible();
    await page.getByRole("button", { name: "IG Grid", exact: true }).click();
    await expect(page.getByText(/1 Instagram posts planned or live/i)).toBeVisible();

    // 2. Test Paid Telegram Community + VIP Pass Checkout
    await page.goto("/dashboard/communities");
    await assertPageHealth(page);

    await page.getByLabel(/Community \/ Storefront Offer Title/i).fill("VIP Crypto Telegram");
    await page.getByLabel(/Telegram @channel or Group ID/i).fill("@vip_crypto_club");
    await page.getByLabel(/Private Invite Link/i).fill("https://t.me/+SecretJoinClub");
    await page.getByRole("button", { name: /Publish Community Pass/i }).click();
    await expect(page.getByText(/Saved "VIP Crypto Telegram" and published it/i)).toBeVisible();

    // Enable Sandbox Test Rail for clean E2E checkout
    await page.goto("/dashboard/payments");
    await page.getByRole("button", { name: "Enable Sandbox Rail" }).click();
    await expect(page.getByText("Sandbox test rail enabled.")).toBeVisible();

    // Checkout on storefront -> Order Fulfillment shows VIP Pass
    await page.goto(`/@${handle}`);
    await assertPageHealth(page);
    await expect(page.getByText("VIP Crypto Telegram")).toBeVisible();

    await page.getByRole("button", { name: /Open quick checkout: VIP Crypto Telegram/i }).click();
    await page.getByLabel("Email for instant access").fill(`member${suffix}@example.com`);
    await page.getByRole("button", { name: /^Continue \(/i }).click();

    await page.waitForURL("**/orders/**");
    await assertPageHealth(page);
    await expect(page.getByText(/telegram VIP Pass/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /Join Telegram Group/i })).toHaveAttribute(
      "href",
      "https://t.me/+SecretJoinClub"
    );

    // Mobile 390x844 check
    await page.setViewportSize({ width: 390, height: 844 });
    await assertPageHealth(page);
    await page.goto("/dashboard/schedule");
    await assertPageHealth(page);
    await page.goto("/dashboard/communities");
    await assertPageHealth(page);

    expect(errors).toEqual([]);
  });
});
