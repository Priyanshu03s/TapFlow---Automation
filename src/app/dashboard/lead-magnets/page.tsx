import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { LeadMagnetsStudio } from "@/components/dashboard/LeadMagnetsStudio";
import { getInitializedDb } from "@/db";
import { listWorkspaceLeadMagnets } from "@/modules/lead-magnets/service";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardLeadMagnetsPage() {
  const { user, state } = await requireDashboardStudioContext();

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const db = await getInitializedDb();
  const initialCampaigns = await listWorkspaceLeadMagnets(
    db,
    user.id,
    state.activeWorkspace.id
  );

  return (
    <LeadMagnetsStudio
      key={state.activeWorkspace.id}
      workspaceId={state.activeWorkspace.id}
      workspaceHandle={state.activeWorkspace.handle}
      initialCampaigns={initialCampaigns}
      role={state.activeRole}
    />
  );
}
