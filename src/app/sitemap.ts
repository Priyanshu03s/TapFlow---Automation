import { and, desc, eq } from "drizzle-orm";
import type { MetadataRoute } from "next";
import { getInitializedDb } from "@/db";
import { products, workspaces } from "@/db/schema";
import { getPublicBaseUrl } from "@/modules/mcp/catalog";
import { isReservedHandle } from "@/modules/workspaces/reserved-handles";

export const dynamic = "force-dynamic";

const STATIC_PUBLIC_ROUTES: ReadonlyArray<{
  path: string;
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;
  priority: number;
}> = [
  { path: "/", changeFrequency: "weekly", priority: 1.0 },
  { path: "/pricing", changeFrequency: "weekly", priority: 0.9 },
  { path: "/compare", changeFrequency: "weekly", priority: 0.85 },
  { path: "/mcp", changeFrequency: "weekly", priority: 0.9 },
  { path: "/mcp.md", changeFrequency: "weekly", priority: 0.7 },
  { path: "/pricing.md", changeFrequency: "weekly", priority: 0.7 },
  { path: "/compare.md", changeFrequency: "weekly", priority: 0.7 },
  { path: "/llms.txt", changeFrequency: "daily", priority: 0.8 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getPublicBaseUrl();
  const staticEntries: MetadataRoute.Sitemap = STATIC_PUBLIC_ROUTES.map((route) => ({
    url: route.path === "/" ? `${baseUrl}/` : `${baseUrl}${route.path}`,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  try {
    const db = await getInitializedDb();
    const publishedCreators = await db
      .select({
        handle: workspaces.handle,
        updatedAt: workspaces.updatedAt,
      })
      .from(workspaces)
      .innerJoin(
        products,
        and(eq(products.workspaceId, workspaces.id), eq(products.status, "published"))
      )
      .groupBy(workspaces.id, workspaces.handle, workspaces.updatedAt)
      .orderBy(desc(workspaces.updatedAt))
      .limit(500);

    const creatorEntries: MetadataRoute.Sitemap = publishedCreators
      .filter((row) => !isReservedHandle(row.handle))
      .map((row) => ({
        url: `${baseUrl}/@${row.handle}`,
        lastModified: row.updatedAt,
        changeFrequency: "daily",
        priority: 0.8,
      }));

    return [...staticEntries, ...creatorEntries];
  } catch {
    return staticEntries;
  }
}
