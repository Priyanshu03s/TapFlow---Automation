import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { McpPortalExplorer } from "@/components/marketing/McpPortalExplorer";
import { REMOTE_MCP_TOOLS, WEBMCP_TOOLS } from "@/modules/mcp/catalog";

// Next.js uses jsx: "preserve"; Vitest node transform defaults to React.createElement.
globalThis.React = React;

describe("McpPortalExplorer overflow & layout hardening", () => {
  it("renders min-w-0 max-w-full on tool metadata <dd> cells (targetEntities, parametersSummary)", () => {
    const html = renderToStaticMarkup(
      React.createElement(McpPortalExplorer, { baseUrl: "https://tapflow.bio" })
    );

    const ddMatches = [...html.matchAll(/<dd\b[^>]*class="([^"]*)"[^>]*>([\s\S]*?)<\/dd>/g)];
    expect(ddMatches.length).toBeGreaterThanOrEqual(
      REMOTE_MCP_TOOLS.length * 3 + WEBMCP_TOOLS.length * 3
    );

    for (const [, classAttr] of ddMatches) {
      expect(classAttr).toContain("min-w-0");
      expect(classAttr).toContain("max-w-full");
    }
  });
});
