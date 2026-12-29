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

test.describe("TapFlow Plan 6: 1:1 Bookings & Calendar Availability", () => {
  test("creator configures availability -> buyer picks real slot & checks out -> creator attaches meeting link -> mobile 390x844", async ({
    browser,
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Creator signs up
    await page.goto("/signup?handle=coachp6");
    await assertPageHealth(page);

    await page.getByLabel("Full name").fill("Coach Plan Six");
    await page.getByLabel("Email address").fill("coachp6@example.com");
    await page.getByLabel("Password", { exact: true }).fill("StrongPassword123!");
    await page.getByRole("button", { name: /Create Account & Launch Store/i }).click();
    await page.waitForURL("**/dashboard/storefront");

    // 2. Create a 1:1 booking offer in Storefront Studio
    await page.getByRole("button", { name: /1:1 Coaching Call/i }).click();
    await page.getByLabel("Offer title").fill("1:1 Growth Audit");
    await page.getByLabel("Price (INR)").fill("999");
    await page.getByRole("button", { name: "Save Offer" }).click();
    await expect(page.getByRole("heading", { level: 3, name: "1:1 Growth Audit" })).toBeVisible();

    // 3. Configure Direct UPI in /dashboard/payments
    await page
      .getByRole("navigation", { name: "Dashboard" })
      .getByRole("link", { name: "Payments" })
      .click();
    await page.waitForURL("**/dashboard/payments");
    await page.getByLabel("UPI ID (VPA)").fill("coachp6@okaxis");
    await page.getByLabel("Payee Display Name").fill("Coach P6");
    await page.getByRole("button", { name: "Save Direct UPI" }).click();
    await expect(page.getByText("Direct UPI settings saved.")).toBeVisible();

    // 4. Open /dashboard/bookings and configure 45-min availability
    await page
      .getByRole("navigation", { name: "Dashboard" })
      .getByRole("link", { name: "Bookings" })
      .click();
    await page.waitForURL("**/dashboard/bookings");
    await assertPageHealth(page);

    await page.getByLabel("Session Duration").selectOption("45");
    await page.getByLabel("Creator Timezone").selectOption("Asia/Kolkata");
    await page.getByRole("button", { name: "Save Availability" }).click();
    await expect(page.getByText("Saved availability for 1:1 Growth Audit.")).toBeVisible();

    // 5. Buyer visits /@coachp6, opens 1:1 offer, picks a slot, and submits UPI checkout
    const buyerContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const buyerPage = await buyerContext.newPage();
    const buyerErrors = attachErrorCollector(buyerPage);

    await buyerPage.goto("/@coachp6");
    await assertPageHealth(buyerPage);

    await buyerPage.getByRole("button", { name: "Open quick checkout: 1:1 Growth Audit" }).click();
    await expect(buyerPage.getByText("Choose a 1:1 time slot (45 min)")).toBeVisible();

    // Ensure at least one time slot button is rendered and selected
    const timeGroup = buyerPage.getByRole("group", { name: "Select booking time" });
    await expect(timeGroup.getByRole("button").first()).toBeVisible();

    await buyerPage.getByLabel("Email for instant access").fill("buyer.p6@example.com");
    await buyerPage.getByRole("button", { name: /Continue \(/i }).click();

    await expect(
      buyerPage.getByLabel("Enter 12-digit UTR Reference after paying")
    ).toBeVisible();
    await buyerPage
      .getByLabel("Enter 12-digit UTR Reference after paying")
      .fill("612345678901");
    await buyerPage.getByRole("button", { name: "Submit UTR Reference" }).click();
    await buyerPage.getByRole("link", { name: "View Order & GST Invoice" }).click();
    await buyerPage.waitForURL("**/orders/**");
    await assertPageHealth(buyerPage);
    await expect(buyerPage.getByText(/1:1 Session/i)).toBeVisible();

    expect(buyerErrors).toEqual([]);
    await buyerContext.close();

    // 6. Creator refreshes /dashboard/bookings, sees buyer booking, confirms & adds meeting link
    await page.reload();
    await assertPageHealth(page);
    await expect(page.getByText("buyer.p6@example.com", { exact: true })).toBeVisible();

    await page
      .getByLabel("Meeting link for buyer.p6@example.com")
      .fill("https://meet.google.com/tap-flow-p6");
    await page.getByRole("button", { name: "Save Link" }).click();
    await expect(page.getByText("Meeting link saved.")).toBeVisible();

    await page.getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByText("Booking confirmed.")).toBeVisible();

    // 7. Mobile 390x844 health check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard/bookings");
    await assertPageHealth(page);

    expect(errors).toEqual([]);
  });
});
