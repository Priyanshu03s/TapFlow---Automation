import { getPublicBaseUrl, renderMcpMarkdown } from "@/modules/mcp/catalog";

export function GET(): Response {
  const baseUrl = getPublicBaseUrl();
  return new Response(renderMcpMarkdown(baseUrl), {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
