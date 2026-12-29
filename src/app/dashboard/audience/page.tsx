import { AudienceStudio } from "@/components/dashboard/AudienceStudio";
import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { getInitializedDb } from "@/db";
import { loadEnvConfig } from "@/lib/env";
import { getAudienceStudioState } from "@/modules/audience/service";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardAudiencePage() {
  const { user, state } = await requireDashboardStudioContext();

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const db = await getInitializedDb();
  const env = loadEnvConfig();
  const audienceState = await getAudienceStudioState(db, user.id, state.activeWorkspace.id);

  return (
    <AudienceStudio
      key={state.activeWorkspace.id}
      initialState={audienceState}
      role={state.activeRole}
      appUrl={env.appUrl}
    />
  );
}
