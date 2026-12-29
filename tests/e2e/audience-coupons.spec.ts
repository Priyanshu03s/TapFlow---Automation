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

test.describe("TapFlow Audience CRM, Promo Codes & Broadcasts End-to-End", () => {
  test("Create SAVE25 promo code -> Apply at Storefront Checkout -> Verify Audience CRM + Send Broadcast -> Mobile 390x844", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const suffix = Date.now().toString().slice(-6);
    const handle = `audflow${suffix}`;
    await page.goto(`/signup?handle=${handle}`);
    await page.getByLabel("Full name").fill("Audience Owner");
    await page.getByLabel("Email address").fill(`aud${suffix}@example.com`);
    await page.getByLabel("Password", { exact: true }).fill("StrongPassword123!");
    await page.getByRole("button", { name: /Create Account & Launch Store/i }).click();
    await page.waitForURL("**/dashboard/storefront");
    await page.getByRole("button", { name: "Generate Starter Store" }).click();
    await expect(
      page.getByRole("heading", { level: 3, name: "7-Day High-Protein Meal Guide" })
    ).toBeVisible();

    // 1. Enable Sandbox Payment Rail
    await page.goto("/dashboard/payments");
    await page.getByRole("button", { name: "Enable Sandbox Rail" }).click();
    await expect(page.getByText("Sandbox test rail enabled.")).toBeVisible();

    // 2. Open Audience CRM & create SAVE25 promo code
    await page.goto("/dashboard/audience");
    await assertPageHealth(page);

    await page.getByRole("button", { name: /Promo Codes/i }).click();
    await page.getByLabel(/Promo Code \*/i).fill("SAVE25");
    await page.getByLabel(/Discount Percentage/i).fill("25");
    await page.getByRole("button", { name: /Save Promo Code/i }).click();
    await expect(page.getByText(/Created promo code "SAVE25"/i)).toBeVisible();

    // 3. Visit public Storefront and apply SAVE25 at checkout
    await page.goto(`/@${handle}`);
    await assertPageHealth(page);

    await page
      .getByRole("button", { name: /Open quick checkout: 7-Day High-Protein Meal Guide/i })
      .click();
    await page.getByLabel(/Promo \/ Discount Code/i).fill("SAVE25");
    await page.getByRole("button", { name: "Apply Code" }).click();
    await expect(page.getByText(/Applied SAVE25: saving/i)).toBeVisible();

    const buyerEmail = `buyer${suffix}@example.com`;
    await page.getByLabel("Email for instant access").fill(buyerEmail);
    await page.getByRole("button", { name: /^Continue \(/i }).click();

    await page.waitForURL("**/orders/**");
    await assertPageHealth(page);
    await expect(page.getByText(/Promo SAVE25/i)).toBeVisible();

    // 4. Verify contact appeared in Audience CRM & send segmented Email Broadcast
    await page.goto("/dashboard/audience");
    await assertPageHealth(page);
    await expect(page.getByText(buyerEmail)).toBeVisible();

    await page.getByRole("button", { name: /Paying Buyers/i }).click();
    await page.getByRole("button", { name: /Message Segment/i }).click();

    await page.getByLabel(/Subject Line/i).fill("Bonus Workshop Invite");
    await page
      .getByLabel(/Message \*/i)
      .fill("Thanks for picking up our starter pack. Here is a bonus discount code!");
    await page.getByLabel(/Attach Promo Code/i).selectOption("SAVE25");
    await page.getByRole("button", { name: /Send Email Broadcast \(1\)/i }).click();

    await expect(
      page.getByText(/Broadcast "Bonus Workshop Invite" delivered to 1\/1 subscribers/i)
    ).toBeVisible();
    await expect(page.getByText(/1\/1 sent/i)).toBeVisible();

    // 5. Verify mobile viewport responsiveness
    await page.setViewportSize({ width: 390, height: 844 });
    await assertPageHealth(page);

    expect(errors).toEqual([]);
  });
});
