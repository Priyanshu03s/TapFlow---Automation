import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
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

async function assertValidJsonLd(page: Page): Promise<Array<Record<string, unknown>>> {
  const rawBlocks = await page
    .locator('script[type="application/ld+json"]')
    .allInnerTexts();
  expect(rawBlocks.length).toBeGreaterThanOrEqual(1);

  return rawBlocks.map((raw) => {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    expect(parsed["@context"]).toBe("https://schema.org");
    return parsed;
  });
}

test.describe("TapFlow Milestone 4 End-to-End", () => {
  test("public /mcp & discovery endpoints -> creator signup & once-only token -> live StreamableHTTP MCP Dual Safe Gate -> human approval & storefront JSON-LD -> automations dry-run -> mobile 390x844", async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Public /mcp & Discovery Endpoints + JSON-LD + Security Headers
    await page.goto("/mcp");
    await assertPageHealth(page);

    const searchInput = page.getByLabel("Search tools by name, description, or entity");
    await searchInput.fill("propose");

    const clearSearchButton = page.getByRole("button", { name: "Clear tool search" });
    await expect(clearSearchButton).toBeVisible();
    await expect(clearSearchButton).toHaveClass(/min-h-\[44px\]/);
    await expect(clearSearchButton).toHaveClass(/min-w-\[44px\]/);
    const clearBox = await clearSearchButton.boundingBox();
    expect(clearBox).not.toBeNull();
    expect(clearBox!.height).toBeGreaterThanOrEqual(44);
    expect(clearBox!.width).toBeGreaterThanOrEqual(44);

    await expect(page.getByText("tapflow_propose_live_change", { exact: true })).toBeVisible();
    await expect(page.getByText(/Showing 1 of 10 Remote MCP tools/i)).toBeVisible();

    await clearSearchButton.click();
    await expect(searchInput).toHaveValue("");
    await expect(page.getByText(/Showing 10 of 10 Remote MCP tools/i)).toBeVisible();

    await page.getByRole("button", { name: "agency:*", exact: true }).click();
    await expect(
      page.getByText("tapflow_approve_low_risk_proposal", { exact: true })
    ).toBeVisible();
    await expect(page.getByText("tapflow_list_workspaces", { exact: true })).toBeVisible();
    await expect(page.getByText("tapflow_get_analytics_report", { exact: true })).toBeVisible();
    await expect(page.getByText(/Showing 3 of 10 Remote MCP tools/i)).toBeVisible();

    await page.getByRole("button", { name: "All", exact: true }).click();

    for (const tabLabel of ["Claude Desktop", "Cursor", "VS Code"] as const) {
      await page.getByRole("tab", { name: tabLabel, exact: true }).click();
      const tabPanel = page.getByRole("tabpanel");
      await expect(tabPanel).toContainText("/api/mcp");
      await expect(tabPanel).toContainText("<YOUR_TF_MCP_TOKEN>");
    }

    const discoveryExpectations: ReadonlyArray<{
      path: string;
      snippets: readonly string[];
    }> = [
      { path: "/mcp.md", snippets: ["Dual Safe Gate", "/api/mcp"] },
      { path: "/pricing.md", snippets: ["0%"] },
      { path: "/compare.md", snippets: ["0%"] },
      { path: "/llms.txt", snippets: ["0%", "Dual Safe Gate"] },
      { path: "/sitemap.xml", snippets: ["/mcp", "/pricing", "/llms.txt"] },
      { path: "/robots.txt", snippets: ["Disallow: /dashboard"] },
    ];

    for (const item of discoveryExpectations) {
      const res = await page.request.get(item.path);
      expect(res.status()).toBe(200);
      const body = await res.text();
      for (const snippet of item.snippets) {
        expect(body).toContain(snippet);
      }
    }

    const mcpHeadersRes = await page.request.get("/mcp");
    expect(mcpHeadersRes.status()).toBe(200);
    expect(mcpHeadersRes.headers()["x-frame-options"]).toBe("DENY");
    expect(mcpHeadersRes.headers()["x-dns-prefetch-control"]).toBe("off");
    expect(mcpHeadersRes.headers()["content-security-policy"]).toContain("object-src 'none'");

    const unauthApiMcpRes = await page.request.post("/api/mcp", {
      headers: { "content-type": "application/json" },
      data: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(unauthApiMcpRes.status()).toBe(401);
    expect(unauthApiMcpRes.headers()["cache-control"]).toContain("no-store");
    expect(unauthApiMcpRes.headers()["www-authenticate"]).toContain("Bearer");
    expect(unauthApiMcpRes.headers()["x-frame-options"]).toBe("DENY");
    expect(unauthApiMcpRes.headers()["x-dns-prefetch-control"]).toBe("off");
    expect(unauthApiMcpRes.headers()["content-security-policy"]).toContain("object-src 'none'");

    // Verify /dashboard/:path* applies no-store on exact /dashboard as well as subroutes
    const exactDashboardRes = await page.request.get("/dashboard", { maxRedirects: 0 });
    expect(exactDashboardRes.headers()["cache-control"]).toContain("no-store");

    for (const route of ["/", "/pricing", "/mcp"] as const) {
      await page.goto(route);
      await assertPageHealth(page);
      const schemas = await assertValidJsonLd(page);
      expect(schemas.length).toBeGreaterThanOrEqual(1);
    }

    // 2. Creator Signup -> Starter Store -> /dashboard/ai Once-Only Token & WebMCP UI
    await page.goto("/signup?handle=m4creator");
    await assertPageHealth(page);
    await page.getByLabel("Full name").fill("M4 Creator");
    await page.getByLabel("Email address").fill("m4creator@example.com");
    await page.getByLabel("Password", { exact: true }).fill("StrongPassword123!");
    await page.getByRole("button", { name: /Create Account & Launch Store/i }).click();
    await page.waitForURL("**/dashboard/storefront");
    await assertPageHealth(page);

    await page.getByLabel("Creator niche").selectOption("fitness");
    await page.getByRole("button", { name: "Generate Starter Store" }).click();
    await expect(
      page.getByRole("heading", { level: 3, name: "7-Day High-Protein Meal Guide" })
    ).toBeVisible();

    await page
      .getByRole("navigation", { name: "Dashboard" })
      .getByRole("link", { name: "AI & MCP" })
      .click();
    await page.waitForURL("**/dashboard/ai");
    await assertPageHealth(page);

    await expect(page.getByTestId("webmcp-support-status")).toBeVisible();

    // Confirm authenticated exact /dashboard also emits Cache-Control: no-store
    const authDashboardRes = await page.request.get("/dashboard", { maxRedirects: 0 });
    expect(authDashboardRes.status()).toBe(200);
    expect(authDashboardRes.headers()["cache-control"]).toContain("no-store");

    await page.getByLabel("Token label").fill("E2E Agent Token");
    await page.locator("label", { hasText: "mcp:read" }).locator('input[type="checkbox"]').check();
    await page.locator("label", { hasText: "mcp:draft" }).locator('input[type="checkbox"]').uncheck();
    await page.locator("label", { hasText: "mcp:propose" }).locator('input[type="checkbox"]').check();
    await page
      .locator("label", { hasText: "agency:approvals:write" })
      .locator('input[type="checkbox"]')
      .check();
    await expect(page.locator('input[name="allowLowRiskApprove"]')).not.toBeChecked();

    await page.getByRole("button", { name: "Mint Token" }).click();

    const mintedBox = page.getByTestId("minted-token-secret");
    await expect(mintedBox).toBeVisible();
    const rawMintedToken = (await mintedBox.locator("code").innerText()).trim();
    expect(rawMintedToken).toMatch(/^tf_mcp_/);

    await page.reload();
    await assertPageHealth(page);
    await expect(page.getByTestId("minted-token-secret")).toHaveCount(0);
    await expect(page.getByText("E2E Agent Token")).toBeVisible();
    expect(await page.locator("body").innerText()).not.toContain(rawMintedToken);

    // Cookie-authenticated browser context without Bearer header MUST still return 401
    const cookieOnlyApiMcpRes = await page.request.post("/api/mcp", {
      headers: { "content-type": "application/json" },
      data: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    });
    expect(cookieOnlyApiMcpRes.status()).toBe(401);
    expect(cookieOnlyApiMcpRes.headers()["cache-control"]).toContain("no-store");
    expect(cookieOnlyApiMcpRes.headers()["www-authenticate"]).toContain("Bearer");

    // 3. Live @modelcontextprotocol/client StreamableHTTPClientTransport over HTTP
    const mcpEndpoint = new URL("/api/mcp", new URL(page.url()).origin);
    const mcpClient = new Client({ name: "tapflow-e2e-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(mcpEndpoint, {
      requestInit: {
        headers: {
          Authorization: `Bearer ${rawMintedToken}`,
        },
      },
    });

    await mcpClient.connect(transport);
    try {
      const listedTools = await mcpClient.listTools();
      const toolNames = listedTools.tools.map((tool) => tool.name);
      expect(toolNames).toEqual(
        expect.arrayContaining([
          "tapflow_propose_live_change",
          "tapflow_approve_low_risk_proposal",
          "tapflow_list_offers",
        ])
      );

      const summaryRes = await mcpClient.callTool({
        name: "tapflow_get_workspace_summary",
        arguments: {},
      });
      expect(summaryRes.isError).toBeFalsy();
      const summaryData = summaryRes.structuredContent as {
        id: string;
        displayName: string;
      };
      expect(summaryData.id).toBeTruthy();
      expect(summaryData.displayName).toBe("M4 Creator");

      const proposeRes = await mcpClient.callTool({
        name: "tapflow_propose_live_change",
        arguments: {
          targetEntity: "storefront_theme",
          targetId: summaryData.id,
          beforeJson: { displayName: "M4 Creator" },
          afterJson: { displayName: "M4 AI Updated Studio" },
          riskLevel: "low_risk_copy",
          notifyTelegram: false,
        },
      });
      expect(proposeRes.isError).toBeFalsy();
      const proposeData = proposeRes.structuredContent as {
        proposal: { id: string; status: string };
      };
      expect(proposeData.proposal.id).toMatch(/^prop_/);
      expect(proposeData.proposal.status).toBe("pending_approval");

      // Dual Safe Gate: token does NOT have allowLowRiskApprove enabled -> MUST reject
      const blockedApproveRes = await mcpClient.callTool({
        name: "tapflow_approve_low_risk_proposal",
        arguments: {
          proposalId: proposeData.proposal.id,
        },
      });
      expect(blockedApproveRes.isError).toBe(true);
    } finally {
      await mcpClient.close();
    }

    // Live storefront must still render original "M4 Creator" untouched before human approval
    await page.goto("/@m4creator");
    await assertPageHealth(page);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("M4 Creator");
    expect(await page.locator("main").innerText()).not.toContain("M4 AI Updated Studio");

    // 4. Human Dashboard Approval & Live Storefront Verification + Automations + Mobile 390x844
    await page.goto("/dashboard/ai");
    await assertPageHealth(page);

    const proposalRow = page.locator("tr", { hasText: "M4 AI Updated Studio" });
    await expect(proposalRow).toBeVisible();
    await proposalRow.getByRole("button", { name: "Approve & Apply" }).click();
    await expect(page.getByText(/Approved & applied proposal/i)).toBeVisible();
    await expect(proposalRow).toContainText("applied");

    await page.goto("/@m4creator");
    await assertPageHealth(page);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("M4 AI Updated Studio");

    const storefrontJsonLd = await assertValidJsonLd(page);
    const graphNodes = storefrontJsonLd.flatMap((schema) =>
      Array.isArray(schema["@graph"])
        ? (schema["@graph"] as Array<Record<string, unknown>>)
        : [schema]
    );
    const profileNode = graphNodes.find((node) => node["@type"] === "ProfilePage");
    expect(profileNode).toBeDefined();
    expect(JSON.stringify(profileNode)).toContain("M4 AI Updated Studio");

    const productNodes = graphNodes.filter((node) => node["@type"] === "Product");
    expect(productNodes.length).toBeGreaterThanOrEqual(1);
    for (const productNode of productNodes) {
      expect(typeof productNode.image).toBe("string");
      expect(String(productNode.image)).toContain("/@m4creator/opengraph-image");
    }

    await page.goto("/dashboard/automations");
    await assertPageHealth(page);
    await expect(
      page.locator('form[toolname="tapflow_shadow_simulate_autodm"][toolautosubmit]')
    ).toHaveCount(1);
    const simInboundInput = page.locator("#sim-inbound-text[toolparamdescription]");
    await expect(simInboundInput).toBeVisible();
    await simInboundInput.fill("bhai meal guide link bhej do");
    await page.getByRole("button", { name: "Run Shadow Dry-Run" }).click();
    await expect(page.getByTestId("shadow-simulator-output")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    for (const mobileRoute of ["/mcp", "/dashboard/ai", "/@m4creator"] as const) {
      await page.goto(mobileRoute);
      await assertPageHealth(page);
    }

    expect(errors).toEqual([]);
  });
});
