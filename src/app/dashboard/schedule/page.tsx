import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { ScheduleStudio } from "@/components/dashboard/ScheduleStudio";
import { getInitializedDb } from "@/db";
import { getDashboardAutomationsState } from "@/modules/automations/dashboard-queries";
import { listWorkspaceLeadMagnets } from "@/modules/lead-magnets/service";
import { listWorkspaceScheduledPosts } from "@/modules/schedule/service";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardSchedulePage() {
  const { user, state } = await requireDashboardStudioContext();

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const db = await getInitializedDb();
  const [initialPosts, automationsState, leadMagnets] = await Promise.all([
    listWorkspaceScheduledPosts(db, user.id, state.activeWorkspace.id),
    getDashboardAutomationsState(db, user.id, state.activeWorkspace.id),
    listWorkspaceLeadMagnets(db, user.id, state.activeWorkspace.id),
  ]);

  return (
    <ScheduleStudio
      key={state.activeWorkspace.id}
      workspaceId={state.activeWorkspace.id}
      workspaceHandle={state.activeWorkspace.handle}
      initialPosts={initialPosts}
      flows={automationsState.flows.map((f) => ({
        id: f.id,
        name: f.name,
        channelScope: f.channelScope,
      }))}
      leadMagnets={leadMagnets.map((lm) => ({
        id: lm.id,
        title: lm.title,
        slug: lm.slug,
      }))}
      connectedChannels={automationsState.connections
        .filter((c) => c.status === "connected")
        .map((c) => c.channel)}
      role={state.activeRole}
    />
  );
}
