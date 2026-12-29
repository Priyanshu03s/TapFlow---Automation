import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { CommunitiesStudio } from "@/components/dashboard/CommunitiesStudio";
import { getInitializedDb } from "@/db";
import { listCommunityMembers, listWorkspaceCommunities } from "@/modules/communities/service";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardCommunitiesPage() {
  const { user, state } = await requireDashboardStudioContext();

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const db = await getInitializedDb();
  const [initialCommunities, initialMembers] = await Promise.all([
    listWorkspaceCommunities(db, user.id, state.activeWorkspace.id),
    listCommunityMembers(db, user.id, state.activeWorkspace.id),
  ]);

  return (
    <CommunitiesStudio
      key={state.activeWorkspace.id}
      workspaceId={state.activeWorkspace.id}
      workspaceHandle={state.activeWorkspace.handle}
      currencyDefault={state.activeWorkspace.currencyDefault === "USD" ? "USD" : "INR"}
      initialCommunities={initialCommunities}
      initialMembers={initialMembers}
      role={state.activeRole}
    />
  );
}
