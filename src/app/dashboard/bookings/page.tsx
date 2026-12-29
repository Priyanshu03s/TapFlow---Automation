import { BookingsManager } from "@/components/dashboard/BookingsManager";
import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { getInitializedDb } from "@/db";
import { getBookingDashboardState } from "@/modules/bookings/service";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardBookingsPage() {
  const { user, state } = await requireDashboardStudioContext();

  if (!state.activeWorkspace || !state.activeRole) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const db = await getInitializedDb();
  const bookingState = await getBookingDashboardState(db, {
    workspaceId: state.activeWorkspace.id,
    userId: user.id,
  });

  return (
    <BookingsManager
      key={state.activeWorkspace.id}
      initialState={bookingState}
      role={state.activeRole}
    />
  );
}
