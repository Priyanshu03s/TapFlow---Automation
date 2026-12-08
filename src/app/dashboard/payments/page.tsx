import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { PaymentsSettingsForm } from "@/components/dashboard/PaymentsSettingsForm";
import { getInitializedDb } from "@/db";
import { getDashboardPaymentsState } from "@/modules/commerce/dashboard-queries";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardPaymentsPage() {
  const { user, state } = await requireDashboardStudioContext();

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const db = await getInitializedDb();
  const paymentsState = await getDashboardPaymentsState(db, user.id, state.activeWorkspace.id);

  return (
    <PaymentsSettingsForm
      key={state.activeWorkspace.id}
      initialState={paymentsState}
      role={state.activeRole}
    />
  );
}
