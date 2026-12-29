import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { TapLinksStudio } from "@/components/dashboard/TapLinksStudio";
import { getInitializedDb } from "@/db";
import { listWorkspaceShortLinks } from "@/modules/links/service";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardLinksPage() {
  const { user, state } = await requireDashboardStudioContext();

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const db = await getInitializedDb();
  const initialLinks = await listWorkspaceShortLinks(db, user.id, state.activeWorkspace.id);

  return (
    <TapLinksStudio
      key={state.activeWorkspace.id}
      workspaceId={state.activeWorkspace.id}
      workspaceHandle={state.activeWorkspace.handle}
      initialLinks={initialLinks}
      role={state.activeRole}
    />
  );
}
