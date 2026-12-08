import { AiControlPlane } from "@/components/dashboard/AiControlPlane";
import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { getInitializedDb } from "@/db";
import { getDashboardAiControlState } from "@/modules/mcp/dashboard-queries";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardAiPage() {
  const { user, state } = await requireDashboardStudioContext();

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const db = await getInitializedDb();
  const aiState = await getDashboardAiControlState(db, user.id, state.activeWorkspace.id);

  return (
    <AiControlPlane
      key={state.activeWorkspace.id}
      initialState={aiState}
      role={state.activeRole}
    />
  );
}
