import { DashboardShellHeader } from "@/components/dashboard/DashboardShellHeader";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const { user, state } = await requireDashboardStudioContext();

  return (
    <div className="flex min-h-dvh flex-col bg-surface-subtle text-foreground">
      <a
        href="#dashboard-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to studio content
      </a>

      <DashboardShellHeader
        userName={user.name}
        workspaces={state.workspaces}
        activeWorkspaceId={state.activeWorkspace?.id ?? null}
        activeHandle={state.activeWorkspace?.handle ?? null}
        activeRole={state.activeRole}
      />

      <main
        id="dashboard-content"
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8"
      >
        {children}
      </main>
    </div>
  );
}
