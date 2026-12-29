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

test.describe("TapFlow Automations OAuth Connect & Rich Triggers", () => {
  test("Create Automation -> Connect Instagram -> OAuth Consent -> Reel Comment Flow + Search & Mobile 390x844", async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const uniqueSuffix = Date.now().toString().slice(-6);
    await page.goto(`/signup?handle=igflow${uniqueSuffix}`);
    await page.getByLabel("Full name").fill("IG Flow Creator");
    await page.getByLabel("Email address").fill(`igflow${uniqueSuffix}@example.com`);
    await page.getByLabel("Password", { exact: true }).fill("StrongPassword123!");
    await page.getByRole("button", { name: /Create Account & Launch Store/i }).click();
    await page.waitForURL("**/dashboard/storefront");

    // Navigate to Automations Hub
    await page.goto("/dashboard/automations");
    await assertPageHealth(page);

    // SuperProfile KPI strip is visible
    await expect(page.getByText("DMs Sent", { exact: true })).toBeVisible();
    await expect(page.getByText("Leads Captured", { exact: true })).toBeVisible();
    await expect(page.getByText("Live Flows", { exact: true })).toBeVisible();

    // Open Create Automation modal & click Connect on Instagram
    await page.getByRole("button", { name: /Create Automation/i }).click();
    await expect(page.getByRole("heading", { name: "Create automations for" })).toBeVisible();
    await page.getByRole("link", { name: /Connect Instagram/i }).click();

    // Redirected to built-in OAuth Consent Screen
    await page.waitForURL("**/oauth/channels/instagram**");
    await expect(page.getByRole("heading", { name: /Connect Instagram to TapFlow/i })).toBeVisible();
    await page.getByLabel(/Instagram Account Handle or ID/i).fill("@ig_demo_creator");
    await page.getByRole("button", { name: /Allow & Connect Instagram/i }).click();

    // Redirected back with connected=1 banner on Instagram tab
    await page.waitForURL("**/dashboard/automations?channel=instagram&connected=1");
    await expect(
      page.getByText(/Instagram connected and encrypted in your vault/i)
    ).toBeVisible();

    // Configure Post/Reel Comment automation with Public Comment Auto-Reply
    await page.getByRole("button", { name: "New Flow" }).click();
    await page.getByLabel("Flow name").fill("Reel Macro Comment DM");
    await page.getByLabel("Trigger event").selectOption("post_reel_comment");
    await page.getByLabel("Post or Reel target").selectOption("specific_post");
    await page
      .getByLabel(/Post or Reel URL/i)
      .fill("https://www.instagram.com/reel/C9demo123/");
    await page
      .getByLabel(/Public comment auto-reply/i)
      .fill("Sent to your DM! Check your inbox.");
    await page.getByLabel(/Trigger keywords/i).fill("macro, bhej");
    await page
      .getByLabel(/Primary reply template/i)
      .fill("Hey! Grab your macro guide here: {{secret_link}}");

    await page.getByRole("button", { name: "Save Draft" }).click();
    await expect(page.getByText(/Saved draft flow "Reel Macro Comment DM"/i)).toBeVisible();

    // Search & Status filter works cleanly
    const searchInput = page.getByLabel(/Search automations by name or keyword/i);
    await searchInput.fill("macro");
    await expect(page.getByRole("button", { name: /Reel Macro Comment DM/i })).toBeVisible();
    await searchInput.fill("nonexistent_flow_xyz");
    await expect(
      page.getByText(/No automations match your current search or status filter/i)
    ).toBeVisible();
    await searchInput.fill("");

    // Mobile responsiveness check (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await assertPageHealth(page);

    expect(errors).toEqual([]);
  });
});
