import fs from "node:fs";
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

test.describe("TapFlow Milestone 1 End-to-End", () => {
  test("desktop 1440x900: claim handle -> signup -> generate starter store -> downloads -> live /@handle", async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto("/");
    await assertPageHealth(page);

    await page.goto("/pricing");
    await assertPageHealth(page);

    await page.goto("/compare");
    await assertPageHealth(page);

    // 1. Claim handle from HeroSandbox -> /signup?handle=e2ecreator
    await page.goto("/");
    await page.getByLabel("Claim your TapFlow handle").fill("e2ecreator");
    await page.getByRole("button", { name: /Claim & Start Free/i }).click();
    await page.waitForURL("**/signup?handle=e2ecreator");
    await assertPageHealth(page);

    await expect(page.getByLabel("Storefront handle")).toHaveValue("e2ecreator");
    await expect(page.getByLabel("Full name")).toHaveAttribute("autocomplete", "name");
    await expect(page.getByLabel("Email address")).toHaveAttribute("autocomplete", "email");
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
      "autocomplete",
      "new-password"
    );

    // 2. Sign up -> creates user + starter workspace -> /dashboard/storefront
    await page.getByLabel("Full name").fill("E2E Creator");
    await page.getByLabel("Email address").fill("e2ecreator@example.com");
    await page.getByLabel("Password", { exact: true }).fill("StrongPassword123!");
    await page.getByRole("button", { name: /Create Account & Launch Store/i }).click();
    await page.waitForURL("**/dashboard/storefront");
    await assertPageHealth(page);

    await expect(page.getByTestId("active-workspace-role")).toHaveText("owner");

    // 3. Prompt-to-Store: Generate Starter Store
    await page.getByLabel("Creator niche").selectOption("fitness");
    await page.getByRole("button", { name: "Generate Starter Store" }).click();

    await expect(
      page.getByRole("heading", { level: 3, name: "7-Day High-Protein Meal Guide" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 3, name: "8-Week Strength Progression Plan" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 3, name: "30-Min Training & Diet Audit" })
    ).toBeVisible();
    await expect(
      page
        .locator("aside[aria-label='Live storefront mobile preview']")
        .getByRole("heading", { level: 2, name: "7-Day High-Protein Meal Guide" })
    ).toBeVisible();

    // Toggle layout to Bento Pro and verify state updates cleanly
    await page.getByRole("button", { name: "Bento Pro" }).click();
    await expect(page.getByRole("button", { name: "Bento Pro" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    // 4. Story Offer SVG download
    const svgDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download Story Offer SVG" }).first().click();
    const svgDownload = await svgDownloadPromise;
    expect(svgDownload.suggestedFilename()).toMatch(/^tapflow-e2ecreator-.*-story\.svg$/);
    const svgPath = await svgDownload.path();
    expect(svgPath).toBeTruthy();
    const svgContent = fs.readFileSync(svgPath!, "utf-8");
    expect(svgContent).toContain("<svg");
    expect(svgContent).toContain("@e2ecreator");

    // 5. Export Workspace JSON download
    const jsonDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export Workspace JSON" }).click();
    const jsonDownload = await jsonDownloadPromise;
    expect(jsonDownload.suggestedFilename()).toBe("tapflow-e2ecreator-export.json");
    const jsonPath = await jsonDownload.path();
    expect(jsonPath).toBeTruthy();
    const exportedJson = JSON.parse(fs.readFileSync(jsonPath!, "utf-8"));
    expect(exportedJson.workspace.handle).toBe("e2ecreator");
    expect(exportedJson.products).toHaveLength(3);

    // 6. Visit live storefront /@e2ecreator
    await page.getByRole("link", { name: /View Live Storefront/i }).click();
    await page.waitForURL("**/@e2ecreator");
    await assertPageHealth(page);

    await expect(page.getByRole("heading", { name: "E2E Creator" })).toBeVisible();
    await expect(page.getByText("@e2ecreator", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "7-Day High-Protein Meal Guide" })
    ).toBeVisible();

    // Quick checkout modal open & close
    await page.getByRole("button", { name: /7-Day High-Protein Meal Guide/i }).click();
    await expect(page.getByRole("button", { name: "Close quick checkout preview" })).toBeVisible();
    await page.getByRole("button", { name: "Close quick checkout preview" }).click();

    // 7. Overview + Sign Out + Sign In verification
    await page.goto("/dashboard");
    await assertPageHealth(page);
    await expect(page.getByText("Published Offers", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: /Sign out/i }).click();
    await page.waitForURL("**/signin");
    await assertPageHealth(page);
    await expect(page.getByLabel("Email address")).toHaveAttribute("autocomplete", "email");
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
      "autocomplete",
      "current-password"
    );

    await page.getByLabel("Email address").fill("e2ecreator@example.com");
    await page.getByLabel("Password", { exact: true }).fill("StrongPassword123!");
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL("**/dashboard/storefront");
    await expect(
      page.getByRole("heading", { level: 3, name: "7-Day High-Protein Meal Guide" })
    ).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("mobile 390x844: auth guard, responsive forms, studio edit/preview tabs & live storefront", async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 390, height: 844 });

    // Unauthenticated access redirects to /signin
    await page.goto("/dashboard/storefront");
    await page.waitForURL("**/signin");
    await assertPageHealth(page);

    await page.goto("/");
    await assertPageHealth(page);

    await page.goto("/pricing");
    await assertPageHealth(page);

    await page.goto("/signup?handle=mobilecheck");
    await assertPageHealth(page);
    await expect(page.getByLabel("Storefront handle")).toHaveValue("mobilecheck");

    // Sign in and verify mobile Builder Controls / Live Preview tabs
    await page.goto("/signin");
    await page.getByLabel("Email address").fill("e2ecreator@example.com");
    await page.getByLabel("Password", { exact: true }).fill("StrongPassword123!");
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL("**/dashboard/storefront");
    await assertPageHealth(page);

    const previewTab = page.getByRole("tab", { name: "Live Preview" });
    await expect(previewTab).toBeVisible();
    await previewTab.click();
    await expect(previewTab).toHaveAttribute("aria-selected", "true");
    await expect(
      page
        .locator("aside[aria-label='Live storefront mobile preview']")
        .getByRole("heading", { level: 2, name: "E2E Creator" })
    ).toBeVisible();
    await assertPageHealth(page);

    await page.goto("/@e2ecreator");
    await assertPageHealth(page);
    await expect(page.getByRole("heading", { name: "E2E Creator" })).toBeVisible();

    expect(errors).toEqual([]);
  });
});
