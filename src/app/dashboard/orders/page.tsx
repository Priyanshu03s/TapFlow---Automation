import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { OrdersManager } from "@/components/dashboard/OrdersManager";
import { getInitializedDb } from "@/db";
import { loadEnvConfig } from "@/lib/env";
import { getDashboardOrdersList } from "@/modules/commerce/dashboard-queries";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardOrdersPage() {
  const { user, state } = await requireDashboardStudioContext();

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const db = await getInitializedDb();
  const env = loadEnvConfig();
  const ordersList = await getDashboardOrdersList(db, user.id, state.activeWorkspace.id, 50);

  return (
    <OrdersManager
      key={state.activeWorkspace.id}
      workspaceId={state.activeWorkspace.id}
      workspaceHandle={state.activeWorkspace.handle}
      appUrl={env.appUrl}
      initialOrders={ordersList.orders}
      role={state.activeRole}
    />
  );
}
