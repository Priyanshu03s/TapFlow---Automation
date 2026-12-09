import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import {
  StorefrontBuilder,
  type StudioTabKey,
} from "@/components/dashboard/StorefrontBuilder";
import { getInitializedDb } from "@/db";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";
import { getWorkspaceHasActivePaymentRail } from "@/modules/storefront/settings-service";
import { getStorefrontStudioAnalytics } from "@/modules/storefront/studio-analytics";

export const dynamic = "force-dynamic";

interface DashboardStorefrontPageProps {
  searchParams?: Promise<{ tab?: string }>;
}

function parseStudioTab(rawTab?: string): StudioTabKey {
  if (rawTab === "appearance" || rawTab === "analytics" || rawTab === "settings") {
    return rawTab;
  }
  return "store";
}

export default async function DashboardStorefrontPage({
  searchParams,
}: DashboardStorefrontPageProps) {
  const [{ user, state }, resolvedParams] = await Promise.all([
    requireDashboardStudioContext(),
    searchParams ?? Promise.resolve<{ tab?: string }>({}),
  ]);

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const db = await getInitializedDb();
  const [hasActivePaymentRail, analytics7d, analytics30d] = await Promise.all([
    getWorkspaceHasActivePaymentRail(db, state.activeWorkspace.id),
    getStorefrontStudioAnalytics(db, user.id, state.activeWorkspace.id, 7),
    getStorefrontStudioAnalytics(db, user.id, state.activeWorkspace.id, 30),
  ]);

  const initialTab = parseStudioTab(resolvedParams.tab);

  return (
    <StorefrontBuilder
      key={state.activeWorkspace.id}
      initialWorkspace={state.activeWorkspace}
      initialProducts={state.products}
      role={state.activeRole}
      initialTab={initialTab}
      hasActivePaymentRail={hasActivePaymentRail}
      analytics7d={analytics7d}
      analytics30d={analytics30d}
    />
  );
}
