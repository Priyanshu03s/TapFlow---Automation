import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { AutomationsStudio } from "@/components/dashboard/AutomationsStudio";
import type { AutomationChannelTab } from "@/components/dashboard/automations/ChannelAutomationOverview";
import { getInitializedDb } from "@/db";
import { getDashboardAutomationsState } from "@/modules/automations/dashboard-queries";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

interface DashboardAutomationsPageProps {
  searchParams?: Promise<{
    channel?: string;
    connected?: string;
    oauth_error?: string;
  }>;
}

function parseChannelTab(raw?: string): AutomationChannelTab {
  if (
    raw === "instagram" ||
    raw === "whatsapp" ||
    raw === "telegram" ||
    raw === "messenger"
  ) {
    return raw;
  }
  return "all";
}

export default async function DashboardAutomationsPage({
  searchParams,
}: DashboardAutomationsPageProps) {
  const [{ user, state }, resolvedParams] = await Promise.all([
    requireDashboardStudioContext(),
    searchParams ?? Promise.resolve<{ channel?: string; connected?: string; oauth_error?: string }>({}),
  ]);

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
      initialChannel={parseChannelTab(resolvedParams.channel)}
      justConnected={resolvedParams.connected === "1"}
      oauthError={resolvedParams.oauth_error}
    />
  );
}
