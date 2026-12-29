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

test.describe("TapFlow Lead Magnets & Giveaways End-to-End", () => {
  test("2-step builder with custom question -> Storefront freebie block -> public unlock & mobile 390x844", async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const suffix = Date.now().toString().slice(-6);
    const handle = `lmpro${suffix}`;
    await page.goto(`/signup?handle=${handle}`);
    await page.getByLabel("Full name").fill("LM Creator");
    await page.getByLabel("Email address").fill(`lm${suffix}@example.com`);
    await page.getByLabel("Password", { exact: true }).fill("StrongPassword123!");
    await page.getByRole("button", { name: /Create Account & Launch Store/i }).click();
    await page.waitForURL("**/dashboard/storefront");

    // Open Lead Magnets Hub
    await page.goto("/dashboard/lead-magnets");
    await assertPageHealth(page);

    await page.getByRole("button", { name: /New Lead Magnet/i }).click();
    await expect(page.getByRole("heading", { name: /Basic Information/i })).toBeVisible();

    await page.getByLabel(/Lead Magnet Title/i).fill("7-Day Macro Guide");
    await page.getByLabel("Description").fill("Complete nutrition tracker and recipe pack");
    await page.getByLabel(/Reward \/ Prize label/i).fill("Download Macro PDF");
    await page.getByLabel(/Download URL/i).fill("https://example.com/macro-guide.pdf");

    // Add a custom required question
    await page.getByLabel("New question label").fill("Primary Goal");
    await page.getByRole("checkbox", { name: "Required field" }).check();
    await page.getByRole("button", { name: "Add Question" }).click();
    await expect(page.getByRole("listitem").getByText("Primary Goal *")).toBeVisible();

    await page.getByRole("button", { name: /Save and Continue/i }).click();
    await expect(page.getByRole("heading", { name: /Advanced Settings/i })).toBeVisible();

    await page.getByLabel("Success title").fill("Unlocked! Enjoy your guide");
    await page.getByRole("checkbox", { name: /Share reusable Template Code/i }).check();
    await page.getByRole("button", { name: "Publish", exact: true }).click();

    await expect(page.getByText(/Published "7-Day Macro Guide"/i)).toBeVisible();

    // Check public storefront shows Free Resource card
    await page.goto(`/@${handle}`);
    await assertPageHealth(page);
    await expect(page.getByText("Free Resource", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "7-Day Macro Guide" })).toBeVisible();

    // Open public Lead Magnet page and submit entry
    await page.goto(`/g/@${handle}/7-day-macro-guide`);
    await assertPageHealth(page);
    await page.getByLabel("What's your name?").fill("Aarav Sharma");
    await page.getByLabel("Add your email").fill(`aarav${suffix}@example.com`);
    await page.getByLabel(/Primary Goal/i).fill("Lean Muscle");
    await page.getByRole("button", { name: /Download Macro PDF/i }).click();

    await expect(page.getByText("Unlocked! Enjoy your guide")).toBeVisible();
    await expect(page.getByRole("link", { name: /Open \/ Download Reward/i })).toHaveAttribute(
      "href",
      "https://example.com/macro-guide.pdf"
    );

    // Mobile 390x844 check
    await page.setViewportSize({ width: 390, height: 844 });
    await assertPageHealth(page);
    await page.goto("/dashboard/lead-magnets");
    await assertPageHealth(page);

    expect(errors).toEqual([]);
  });
});
