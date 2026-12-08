import { and, desc, eq } from "drizzle-orm";
import { getInitializedDb } from "@/db";
import { products, workspaces } from "@/db/schema";
import { getPublicBaseUrl } from "@/modules/mcp/catalog";
import { isReservedHandle } from "@/modules/workspaces/reserved-handles";

export const dynamic = "force-dynamic";

function sanitizeInlineText(raw: string, maxLen = 160): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

export async function GET(): Promise<Response> {
  const baseUrl = getPublicBaseUrl();

  let creatorLines: string[] = [];
  try {
    const db = await getInitializedDb();
    const publishedCreators = await db
      .select({
        handle: workspaces.handle,
        displayName: workspaces.displayName,
        bio: workspaces.bio,
        updatedAt: workspaces.updatedAt,
      })
      .from(workspaces)
      .innerJoin(
        products,
        and(eq(products.workspaceId, workspaces.id), eq(products.status, "published"))
      )
      .groupBy(workspaces.id, workspaces.handle, workspaces.displayName, workspaces.bio, workspaces.updatedAt)
      .orderBy(desc(workspaces.updatedAt))
      .limit(25);

    creatorLines = publishedCreators
      .filter((row) => !isReservedHandle(row.handle))
      .slice(0, 25)
      .map((row) => {
        const name = sanitizeInlineText(row.displayName, 80) || `@${row.handle}`;
        const bio = sanitizeInlineText(row.bio, 160);
        const suffix = bio ? ` — ${bio}` : "";
        return `- [${name} (@${row.handle})](${baseUrl}/@${row.handle})${suffix}`;
      });
  } catch {
    creatorLines = [];
  }

  const creatorSection =
    creatorLines.length > 0
      ? creatorLines.join("\n")
      : "- No published creator storefronts indexed yet.";

  const body = `# TapFlow

> Creator storefronts, omnichannel AutoDM, and direct checkout at 0% TapFlow platform commission.

TapFlow helps creators, coaches, and agencies launch @handle storefronts, automate WhatsApp, Instagram, Telegram, and Messenger DMs (with dry-run shadow simulation and fuzzy Hinglish triggers), and accept Direct UPI or BYO gateways (Razorpay, Cashfree, Stripe) with 0% platform transaction fees. AI agents integrate safely via TapFlow's Dual Safe Gate on Remote MCP (\`${baseUrl}/api/mcp\`) and browser WebMCP.

## Core Documentation & Discovery

- [MCP & WebMCP Portal](${baseUrl}/mcp): Searchable catalog of 10 Remote MCP tools, 4 WebMCP browser tools, client snippets, and Dual Safe Gate docs.
- [MCP Markdown Spec](${baseUrl}/mcp.md): Full machine-readable specification for \`/api/mcp\`, Bearer token scopes, and WebMCP.
- [Pricing Markdown](${baseUrl}/pricing.md): Starter (₹0 / $0), Pro (₹559/mo annual or ₹699/mo monthly), and Agency (up to 15 storefronts) at 0% transaction fee.
- [Platform Comparison Markdown](${baseUrl}/compare.md): TapFlow vs SuperProfile, Stan Store, Topmate, Linktree, and ManyChat.
- [Pricing & Savings Calculator](${baseUrl}/pricing): Interactive INR & USD fee comparison calculator.
- [Feature Comparison Matrix](${baseUrl}/compare): Detailed web comparison matrix.

## Published Creator Storefronts

${creatorSection}
`;

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
