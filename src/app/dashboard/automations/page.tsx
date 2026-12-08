import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { AutomationsStudio } from "@/components/dashboard/AutomationsStudio";
import { getInitializedDb } from "@/db";
import { getDashboardAutomationsState } from "@/modules/automations/dashboard-queries";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardAutomationsPage() {
  const { user, state } = await requireDashboardStudioContext();

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const db = await getInitializedDb();
  const initialState = await getDashboardAutomationsState(
    db,
    user.id,
    state.activeWorkspace.id
  );

  return (
    <AutomationsStudio
      key={state.activeWorkspace.id}
      workspaceId={state.activeWorkspace.id}
      workspaceHandle={state.activeWorkspace.handle}
      initialState={initialState}
      role={state.activeRole}
    />
  );
}
