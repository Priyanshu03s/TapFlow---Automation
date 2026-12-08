import type { MetadataRoute } from "next";
import { getPublicBaseUrl } from "@/modules/mcp/catalog";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getPublicBaseUrl();
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/pricing", "/compare", "/mcp", "/llms.txt"],
      disallow: ["/dashboard", "/api", "/signin", "/signup", "/orders"],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
