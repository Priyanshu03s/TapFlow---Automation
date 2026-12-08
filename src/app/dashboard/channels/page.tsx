import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { ChannelsSettingsForm } from "@/components/dashboard/ChannelsSettingsForm";
import { getInitializedDb } from "@/db";
import { getDashboardChannelsState } from "@/modules/automations/dashboard-queries";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardChannelsPage() {
  const { user, state } = await requireDashboardStudioContext();

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const db = await getInitializedDb();
  const connections = await getDashboardChannelsState(
    db,
    user.id,
    state.activeWorkspace.id
  );

  return (
    <ChannelsSettingsForm
      key={state.activeWorkspace.id}
      workspaceId={state.activeWorkspace.id}
      workspaceHandle={state.activeWorkspace.handle}
      initialConnections={connections}
      role={state.activeRole}
    />
  );
}
