import { AnalyticsLedgerView } from "@/components/dashboard/AnalyticsLedgerView";
import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { getInitializedDb } from "@/db";
import { getDashboardAnalyticsState } from "@/modules/commerce/dashboard-queries";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

interface DashboardAnalyticsPageProps {
  searchParams: Promise<{ days?: string }>;
}

function parseWindowDays(rawDays?: string): 7 | 30 | 90 {
  if (rawDays === "7") return 7;
  if (rawDays === "90") return 90;
  return 30;
}

export default async function DashboardAnalyticsPage({
  searchParams,
}: DashboardAnalyticsPageProps) {
  const [{ user, state }, resolvedParams] = await Promise.all([
    requireDashboardStudioContext(),
    searchParams,
  ]);

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const activeDays = parseWindowDays(resolvedParams.days);
  const db = await getInitializedDb();
  const summary = await getDashboardAnalyticsState(
    db,
    user.id,
    state.activeWorkspace.id,
    activeDays
  );

  return (
    <AnalyticsLedgerView
      key={`${state.activeWorkspace.id}-${activeDays}`}
      workspaceHandle={state.activeWorkspace.handle}
      defaultCurrency={state.activeWorkspace.currencyDefault}
      activeDays={activeDays}
      summary={summary}
    />
  );
}
