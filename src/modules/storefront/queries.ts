import { and, asc, eq, sql } from "drizzle-orm";
import type { TapFlowDb } from "@/db";
import { products, workspaces } from "@/db/schema";
import { isReservedHandle, normalizeHandle } from "@/modules/workspaces/reserved-handles";
import type { StoreLayoutMode, StorePresetId } from "./themes";

export interface PublicStorefrontWorkspace {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  themeConfigJson: {
    preset: StorePresetId;
    layout: StoreLayoutMode;
    hideBrandBadge?: boolean;
  };
  currencyDefault: string;
  planTier: string;
}

export interface PublicStorefrontProduct {
  id: string;
  slug: string;
  kind: string;
  title: string;
  description: string;
  priceMinor: number;
  compareAtMinor: number | null;
  currency: string;
  sortOrder: number;
}

export interface PublicStorefrontDto {
  workspace: PublicStorefrontWorkspace;
  products: PublicStorefrontProduct[];
}

/**
 * Queries a public storefront by handle using strict non-secret column projections.
 * Never queries or serializes payment rails, channel connections, owner IDs, or tax profiles.
 */
export async function getPublicStorefrontByHandle(
  db: TapFlowDb,
  rawHandle: string
): Promise<PublicStorefrontDto | null> {
  const handle = normalizeHandle(rawHandle);
  if (isReservedHandle(handle)) return null;

  const [ws] = await db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
      bio: workspaces.bio,
      avatarUrl: workspaces.avatarUrl,
      themeConfigJson: workspaces.themeConfigJson,
      currencyDefault: workspaces.currencyDefault,
      planTier: workspaces.planTier,
    })
    .from(workspaces)
    .where(sql`lower(${workspaces.handle}) = ${handle}`)
    .limit(1);

  if (!ws) return null;

  const publishedProducts = await db
    .select({
      id: products.id,
      slug: products.slug,
      kind: products.kind,
      title: products.title,
      description: products.description,
      priceMinor: products.priceMinor,
      compareAtMinor: products.compareAtMinor,
      currency: products.currency,
      sortOrder: products.sortOrder,
    })
    .from(products)
    .where(and(eq(products.workspaceId, ws.id), eq(products.status, "published")))
    .orderBy(asc(products.sortOrder), asc(products.createdAt), asc(products.id))
    .limit(50);

  return { workspace: ws, products: publishedProducts };
}
