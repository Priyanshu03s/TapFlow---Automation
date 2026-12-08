import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { StorefrontBuilder } from "@/components/dashboard/StorefrontBuilder";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardStorefrontPage() {
  const { user, state } = await requireDashboardStudioContext();

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  return (
    <StorefrontBuilder
      key={state.activeWorkspace.id}
      initialWorkspace={state.activeWorkspace}
      initialProducts={state.products}
      role={state.activeRole}
    />
  );
}
