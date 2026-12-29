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

test.describe("TapFlow Storefront Studio v2 End-to-End", () => {
  test("4-tab Studio v2 beginner setup, Appearance, Settings SEO + 18+ gate, real Funnel Analytics & 390x844 mobile", async ({
    browser,
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Creator signs up -> lands on Storefront Studio v2
    await page.goto("/signup?handle=studiov2");
    await assertPageHealth(page);

    await page.getByLabel("Full name").fill("Studio V2 Creator");
    await page.getByLabel("Email address").fill("studiov2@example.com");
    await page.getByLabel("Password", { exact: true }).fill("StrongPassword123!");
    await page.getByRole("button", { name: /Create Account & Launch Store/i }).click();
    await page.waitForURL("**/dashboard/storefront");
    await assertPageHealth(page);

    // Guided beginner launch checklist starts at 0 of 3 ready
    await expect(page.getByText(/Launch Checklist · 0 of 3 ready/i)).toBeVisible();

    // Quick-Pick Offer Card -> creates offer -> then Edit updates offer
    await page.getByRole("button", { name: /1:1 Coaching Call/i }).click();
    await page.getByLabel("Offer title").fill("Portfolio Review Call");
    await page.getByLabel("Price (INR)").fill("1499");
    await page
      .getByLabel("Delivery / resource link (optional)")
      .fill("https://example.com/book-call");
    await page.getByRole("button", { name: "Save Offer" }).click();

    await expect(
      page.getByRole("heading", { level: 3, name: "Portfolio Review Call" })
    ).toBeVisible();
    await expect(page.getByText(/Launch Checklist · 1 of 3 ready/i)).toBeVisible();

    await page.getByRole("button", { name: "Edit" }).first().click();
    await page.getByLabel("Offer title").fill("45-Min Deep Dive Call");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(
      page.getByRole("heading", { level: 3, name: "45-Min Deep Dive Call" })
    ).toBeVisible();

    // Share & QR popover opens crisp SVG QR
    await page.getByRole("button", { name: /Share & QR/i }).click();
    await expect(
      page.getByRole("img", { name: "Scannable QR code for @studiov2" })
    ).toBeVisible();

    // 2. Appearance Tab -> preset, header banner, gradient, glass cards, pill filled CTA, editorial serif & preview switcher
    const studioNav = page.getByRole("navigation", { name: "Storefront studio sections" });
    await studioNav.getByRole("button", { name: "Appearance" }).click();
    await expect(page).toHaveURL(/tab=appearance/);

    await page.getByRole("button", { name: /Sandstone Warm/i }).first().click();

    const appearanceSections = page.getByRole("group", { name: "Appearance sections" });
    await appearanceSections.getByRole("button", { name: "Header" }).click();
    await page.getByRole("button", { name: /Cover Banner/i }).click();
    await expect(page.getByRole("button", { name: /Cover Banner/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await page.getByRole("button", { name: /Original Brand/i }).click();
    await expect(page.getByRole("button", { name: /Original Brand/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await appearanceSections.getByRole("button", { name: "Background" }).click();
    const bgModes = page.getByRole("group", { name: "Background surface modes" });
    await bgModes.getByRole("button", { name: "Gradient" }).click();
    await expect(page.getByLabel("Gradient start hex")).toBeVisible();
    await bgModes.getByRole("button", { name: "Pattern" }).click();
    await page.getByRole("button", { name: "Flat Mountains" }).click();
    await expect(page.getByRole("button", { name: "Flat Mountains" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await appearanceSections.getByRole("button", { name: "Cards & Type" }).click();
    await page.getByRole("button", { name: /Frosted Glass/i }).click();
    await expect(page.getByRole("button", { name: /Frosted Glass/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await page.getByRole("button", { name: /Filled CTA/i }).click();
    await expect(page.getByRole("button", { name: /Filled CTA/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await page.getByRole("button", { name: /Pill/i }).click();
    await expect(page.getByRole("button", { name: /Pill/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await page.getByRole("button", { name: /Editorial Serif/i }).click();
    await expect(page.getByRole("button", { name: /Editorial Serif/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await page.getByRole("button", { name: "Preview desktop layout" }).click();
    await expect(page.getByRole("button", { name: "Preview desktop layout" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await page.getByRole("button", { name: "Preview mobile layout" }).click();

    // 3. Settings Tab -> Social links, deferred GA4 validation, Custom SEO, 18+ notice
    await studioNav.getByRole("button", { name: "Settings" }).click();
    await expect(page).toHaveURL(/tab=settings/);

    await page.getByLabel("Instagram").fill("@studiov2creator");
    await page.getByLabel("YouTube").fill("https://youtube.com/@studiov2");
    await page.getByLabel("Custom page title (SEO Meta Title)").fill("Book Coaching with Studio V2");
    await page
      .getByLabel("Custom description (SEO Meta Description)")
      .fill("Book direct 1:1 reviews and creator guides with zero platform fees.");

    const gaInput = page.getByLabel("Google Analytics 4 ID");
    await gaInput.fill("javascript:alert(1)");
    await gaInput.blur();
    await expect(gaInput).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText(/Google Analytics ID must look like/i)).toBeVisible();

    await gaInput.fill("G-TAPFLOW99");
    await gaInput.blur();
    await expect(gaInput).not.toHaveAttribute("aria-invalid", "true");

    await page.locator("#sensitive-warning-toggle").check();
    await page.getByRole("button", { name: "Save Storefront Settings" }).click();
    await expect(page.getByText("Storefront SEO, social links, and settings saved.")).toBeVisible();

    // 4. Visitor visits live /@studiov2 -> verifies SEO meta, 18+ notice gate, social icons & telemetry
    const visitorContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const visitorPage = await visitorContext.newPage();
    const visitorErrors = attachErrorCollector(visitorPage);

    const viewBeaconPromise = visitorPage.waitForResponse(
      (res) => res.url().endsWith("/api/storefront/event") && res.status() === 201
    );
    await visitorPage.goto("/@studiov2?utm_source=instagram");
    await viewBeaconPromise;
    await assertPageHealth(visitorPage);

    await expect(visitorPage).toHaveTitle(/Book Coaching with Studio V2/);
    const metaDesc = await visitorPage.locator('meta[name="description"]').getAttribute("content");
    expect(metaDesc).toBe("Book direct 1:1 reviews and creator guides with zero platform fees.");

    // Sensitive content gate hides offers until accepted
    await expect(visitorPage.getByText("Creator content notice (18+)")).toBeVisible();
    await expect(
      visitorPage.getByRole("heading", { level: 2, name: "45-Min Deep Dive Call" })
    ).toHaveCount(0);

    await visitorPage.getByRole("button", { name: "I understand, view storefront" }).click();
    await expect(
      visitorPage.getByRole("heading", { level: 2, name: "45-Min Deep Dive Call" })
    ).toBeVisible();

    // Verified HTTPS social link icon present
    const igLink = visitorPage.getByRole("link", { name: "Visit creator Instagram" });
    await expect(igLink).toHaveAttribute("href", "https://instagram.com/studiov2creator");
    await expect(igLink).toHaveAttribute("rel", "noopener noreferrer");

    // Clicking offer logs offer_click telemetry
    const clickBeaconPromise = visitorPage.waitForResponse(
      (res) => res.url().endsWith("/api/storefront/event") && res.status() === 201
    );
    await visitorPage.getByRole("button", { name: "Open quick checkout: 45-Min Deep Dive Call" }).click();
    await clickBeaconPromise;
    await visitorPage.getByRole("button", { name: "Close quick checkout preview" }).click();
    expect(visitorErrors).toEqual([]);
    await visitorContext.close();

    // 5. Creator checks Store Analytics tab -> sees real recorded visit & tap
    await page.goto("/dashboard/storefront?tab=analytics");
    await assertPageHealth(page);
    await expect(page.getByText("Storefront Visits")).toBeVisible();
    await expect(
      page.locator('[id$="-editor-panel"]').getByText("45-Min Deep Dive Call")
    ).toBeVisible();
    await expect(page.getByText("instagram", { exact: true })).toBeVisible();

    // 6. Mobile 390x844 check across Storefront Studio tabs
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard/storefront");
    await assertPageHealth(page);
    await expect(page.getByRole("tab", { name: "Builder Controls" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Live Preview" })).toBeVisible();

    expect(errors).toEqual([]);
  });
});
