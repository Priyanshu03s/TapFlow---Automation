import { expect, test, type Page } from "@playwright/test";

function attachErrorCollector(page: Page, bucket: string[]) {
  page.on("pageerror", (err) => {
    bucket.push(`pageerror: ${err.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      bucket.push(`console.error: ${msg.text()}`);
    }
  });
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

test.describe("TapFlow Milestone 2 End-to-End", () => {
  test("creator setup -> buyer UTM UPI + bump + GST checkout -> creator approve & splits -> buyer invoice, share-to-unlock & review -> analytics -> mobile 390x844", async ({
    browser,
    page,
  }) => {
    const errors: string[] = [];
    attachErrorCollector(page, errors);

    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Creator signs up with handle m2creator
    await page.goto("/signup?handle=m2creator");
    await assertPageHealth(page);

    await page.getByLabel("Full name").fill("M2 Creator");
    await page.getByLabel("Email address").fill("m2creator@example.com");
    await page.getByLabel("Password", { exact: true }).fill("StrongPassword123!");
    await page.getByRole("button", { name: /Create Account & Launch Store/i }).click();
    await page.waitForURL("**/dashboard/storefront");
    await assertPageHealth(page);

    // Configure Direct UPI + GSTIN (KA) in /dashboard/payments
    await page
      .getByRole("navigation", { name: "Dashboard" })
      .getByRole("link", { name: "Payments" })
      .click();
    await page.waitForURL("**/dashboard/payments");
    await assertPageHealth(page);

    await page.getByLabel("UPI ID (VPA)").fill("m2creator@okaxis");
    await page.getByLabel("Payee Display Name").fill("M2 Creator Studio");
    await page.getByRole("button", { name: "Save Direct UPI" }).click();
    await expect(page.getByText("Direct UPI settings saved.")).toBeVisible();

    await page.getByLabel("Legal Business Name").fill("M2 Creator Studio LLP");
    await page.getByLabel("GSTIN (15-char, optional)").fill("29ABCDE1234F1Z5");
    await page.getByLabel("Supplier State Code (2-letter)").fill("KA");
    await page.getByRole("button", { name: "Save Tax Profile" }).click();
    await expect(page.getByText("Business GST & tax profile saved.")).toBeVisible();

    // Generate starter store & add a bumped + GST + co-creator split + share-bonus offer
    await page
      .getByRole("navigation", { name: "Dashboard" })
      .getByRole("link", { name: "Storefront Studio" })
      .click();
    await page.waitForURL("**/dashboard/storefront");
    await assertPageHealth(page);

    await page.getByLabel("Creator niche").selectOption("fitness");
    await page.getByRole("button", { name: "Generate Starter Store" }).click();
    await expect(
      page.getByRole("heading", { level: 3, name: "7-Day High-Protein Meal Guide" })
    ).toBeVisible();

    await page.getByRole("button", { name: "Add Offer" }).click();
    await page.getByLabel("Offer title").fill("Complete Macro Mastery");
    await page.getByLabel("Offer type").selectOption("digital");
    await page.getByLabel("Price (INR)").fill("1000");
    await page.getByLabel("Visibility").selectOption("published");
    await page
      .getByLabel("Short description")
      .fill("Full macro playbook with GST invoice and bonus tracker.");

    await page.getByText("Checkout Options (GST, Order Bump & Co-Creator Split)").click();
    await page.getByLabel("GST rate").selectOption("1800");
    await page
      .getByLabel("Order bump offer")
      .selectOption({ label: "7-Day High-Protein Meal Guide (₹499)" });
    await page.getByLabel("Bump discount (%)").fill("50");
    await page.getByLabel("Co-creator / affiliate name").fill("Coach Maya");
    await page.getByLabel("Split role").selectOption("co_creator");
    await page.getByLabel("Split share (%)").fill("20");
    await page.getByLabel("Share-to-unlock bonus title").fill("Bonus Macro Cheat Sheet");
    await page
      .getByLabel("Bonus / access URL")
      .fill("https://example.com/bonus-cheat-sheet");
    await page.getByLabel("Share unlock visits").fill("1");

    await page.getByRole("button", { name: "Save Offer" }).click();
    await expect(
      page.getByRole("heading", { level: 3, name: "Complete Macro Mastery" })
    ).toBeVisible();

    // 2. Buyer visits /@m2creator?utm_source=whatsapp&kw=MACRO in isolated context
    const buyerContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const buyerPage = await buyerContext.newPage();
    attachErrorCollector(buyerPage, errors);

    const attrTouchPromise = buyerPage.waitForResponse(
      (res) => res.url().includes("/api/attribution/touch") && res.status() === 201
    );
    await buyerPage.goto("/@m2creator?utm_source=whatsapp&kw=MACRO");
    await attrTouchPromise;
    await assertPageHealth(buyerPage);

    await buyerPage
      .getByRole("button", { name: "Open quick checkout: Complete Macro Mastery" })
      .click();

    const dialog = buyerPage.locator("dialog[open]");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /Direct UPI/i }).click();
    await dialog.getByLabel(/Add 7-Day High-Protein Meal Guide/i).check();
    await dialog.getByLabel("Email for instant access").fill("buyer.m2@example.com");

    await dialog.getByText("GST Invoice Details (optional)").click();
    await dialog.getByLabel("State Code (2-letter)").fill("KA");

    const checkoutPromise = buyerPage.waitForResponse(
      (res) => res.url().endsWith("/api/checkout") && res.status() === 201
    );
    await dialog.getByRole("button", { name: /Continue \(₹1,249\.50\)/i }).click();
    await checkoutPromise;

    await expect(dialog.getByAltText("UPI Payment QR Code")).toBeVisible();

    const upiProofPromise = buyerPage.waitForResponse(
      (res) => res.url().endsWith("/api/checkout/upi-proof") && res.status() === 200
    );
    await dialog
      .getByLabel("Enter 12-digit UTR Reference after paying")
      .fill("431987654321");
    await dialog.getByRole("button", { name: "Submit UTR Reference" }).click();
    await upiProofPromise;

    await expect(
      dialog.getByText("UTR Proof Recorded — Awaiting Creator Verification")
    ).toBeVisible();

    const orderHref = await dialog
      .getByRole("link", { name: /View Order & GST Invoice/i })
      .getAttribute("href");
    expect(orderHref).toMatch(/^\/orders\/ord_.*\?access=/);

    // 3. Creator opens /dashboard/orders, clicks Approve & Deliver -> verifies paid, invoice & splits
    await page
      .getByRole("navigation", { name: "Dashboard" })
      .getByRole("link", { name: "Orders & Splits" })
      .click();
    await page.waitForURL("**/dashboard/orders");
    await assertPageHealth(page);

    await expect(page.getByText("buyer.m2@example.com")).toBeVisible();
    await expect(page.getByText(/UTR 431987654321/)).toBeVisible();

    await page.getByRole("button", { name: "Approve & Deliver" }).click();

    await expect(page.getByText("paid", { exact: true })).toBeVisible();
    await expect(page.getByText(/TF-\d{4}-0001/).first()).toBeVisible();
    await expect(page.getByText(/Coach Maya \(co_creator · 20%\)/)).toBeVisible();
    await expect(page.getByText(/M2 Creator \(owner · 80%\)/)).toBeVisible();
    await expect(page.getByText("₹211.78")).toBeVisible();
    await expect(page.getByText("₹847.12")).toBeVisible();

    // 4. Buyer opens saved /orders/[orderId]?access=... -> GST Invoice (CGST+SGST), Share-to-Unlock, Verified Review
    await buyerPage.goto(orderHref!);
    await assertPageHealth(buyerPage);

    await expect(buyerPage.getByText("Paid & Fulfilled")).toBeVisible();
    await expect(buyerPage.getByText("Tax Invoice", { exact: true })).toBeVisible();
    await expect(buyerPage.getByText(/TF-\d{4}-0001/).first()).toBeVisible();
    await expect(buyerPage.getByText("CGST", { exact: true })).toBeVisible();
    await expect(buyerPage.getByText("SGST", { exact: true })).toBeVisible();

    await expect(
      buyerPage.getByRole("heading", { name: /Share to Unlock: Bonus Macro Cheat Sheet/i })
    ).toBeVisible();
    const shareUrl = await buyerPage.getByLabel("Your referral share link").inputValue();
    expect(shareUrl).toContain("/@m2creator?ref=sh_");
    await buyerPage.getByRole("button", { name: "Copy Share Link" }).click();
    await expect(buyerPage.getByRole("button", { name: "Copied Link" })).toBeVisible();

    // Visit share link as a friend in a clean context to unlock bonus
    const friendContext = await browser.newContext();
    const friendPage = await friendContext.newPage();
    attachErrorCollector(friendPage, errors);
    await friendPage.goto(new URL(shareUrl).pathname + new URL(shareUrl).search);
    await friendContext.close();

    await buyerPage.reload();
    await expect(buyerPage.getByText("1 / 1 visits")).toBeVisible();
    await expect(buyerPage.getByRole("link", { name: /Open Unlocked Bonus/i })).toBeVisible();

    // Submit 5-star Verified Buyer Review
    await buyerPage.getByRole("button", { name: "Rate 5 out of 5 stars" }).click();
    await buyerPage
      .getByLabel("Your review")
      .fill("Super practical macro guide and fast UPI delivery!");
    await buyerPage.getByRole("button", { name: "Publish Verified Review" }).click();
    await expect(
      buyerPage.getByText("Published as b***@example.com on @m2creator")
    ).toBeVisible();

    // Verify Proof Wall on /@m2creator
    await buyerPage.goto("/@m2creator");
    await assertPageHealth(buyerPage);
    await expect(
      buyerPage.getByRole("heading", { name: "Verified Buyer Reviews" })
    ).toBeVisible();
    await expect(buyerPage.getByText("b***@example.com")).toBeVisible();
    await expect(
      buyerPage.getByText(/Super practical macro guide and fast UPI delivery!/)
    ).toBeVisible();

    // 5. Creator opens /dashboard/analytics -> verifies settled revenue, paid count 1, whatsapp attribution
    await page
      .getByRole("navigation", { name: "Dashboard" })
      .getByRole("link", { name: "Analytics" })
      .click();
    await page.waitForURL("**/dashboard/analytics");
    await assertPageHealth(page);

    await expect(page.getByText("₹1,249.50").first()).toBeVisible();
    await expect(page.getByText("whatsapp", { exact: true })).toBeVisible();
    await expect(page.getByText("MACRO", { exact: true })).toBeVisible();

    await page.getByRole("link", { name: "7d" }).click();
    await page.waitForURL("**/dashboard/analytics?days=7");
    await assertPageHealth(page);
    await expect(page.getByText("₹1,249.50").first()).toBeVisible();

    // 6. Mobile 390x844 zero-overflow checks across /dashboard/payments, /dashboard/orders, /dashboard/analytics, and /orders/[orderId]
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ["/dashboard/payments", "/dashboard/orders", "/dashboard/analytics"]) {
      await page.goto(route);
      await assertPageHealth(page);
    }

    await buyerPage.setViewportSize({ width: 390, height: 844 });
    await buyerPage.goto(orderHref!);
    await assertPageHealth(buyerPage);

    await buyerContext.close();
    expect(errors).toEqual([]);
  });
});
