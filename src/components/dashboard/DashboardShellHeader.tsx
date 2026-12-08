"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowUpRight, LayoutGrid, LogOut, Store } from "lucide-react";
import { useState, useTransition } from "react";
import { authClient } from "@/lib/auth-client";
import { switchActiveWorkspaceAction } from "@/modules/storefront/actions";
import type { AccessibleWorkspaceSummary } from "@/modules/storefront/service";

interface DashboardShellHeaderProps {
  userName: string;
  workspaces: AccessibleWorkspaceSummary[];
  activeWorkspaceId: string | null;
  activeHandle: string | null;
  activeRole: string | null;
}

const ROLE_BADGE_STYLES: Record<string, string> = {
  owner: "bg-primary/10 text-primary border-primary/25",
  agency_admin: "bg-verified-surface text-verified-ink border-verified/30",
  editor: "bg-surface-subtle text-foreground border-border",
  analyst: "bg-surface-warm text-foreground border-border",
};

export function DashboardShellHeader({
  userName,
  workspaces,
  activeWorkspaceId,
  activeHandle,
  activeRole,
}: DashboardShellHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  function handleWorkspaceChange(nextWorkspaceId: string) {
    if (!nextWorkspaceId || nextWorkspaceId === activeWorkspaceId) return;
    setSwitchError(null);
    startTransition(async () => {
      const res = await switchActiveWorkspaceAction(nextWorkspaceId);
      if (!res.ok) {
        setSwitchError(res.error);
        return;
      }
      router.refresh();
    });
  }

  async function handleSignOut() {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await authClient.signOut();
      router.push("/signin");
      router.refresh();
    } finally {
      setIsSigningOut(false);
    }
  }

  const badgeStyle =
    (activeRole && ROLE_BADGE_STYLES[activeRole]) ||
    "bg-surface-subtle text-foreground border-border";

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <Link
            href="/dashboard"
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full pr-2 text-foreground transition-opacity hover:opacity-85"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M3 4.5H13M8 4.5V12.5M10.5 9.5L13 12.5M13 12.5H10"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="text-[16px] font-semibold tracking-tight">TapFlow</span>
          </Link>

          <nav aria-label="Dashboard" className="flex flex-wrap items-center gap-1.5">
            <Link
              href="/dashboard"
              aria-current={pathname === "/dashboard" ? "page" : undefined}
              className={
                pathname === "/dashboard"
                  ? "inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3.5 text-xs font-semibold text-foreground"
                  : "inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground"
              }
            >
              <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Overview</span>
            </Link>

            <Link
              href="/dashboard/storefront"
              aria-current={pathname === "/dashboard/storefront" ? "page" : undefined}
              className={
                pathname === "/dashboard/storefront"
                  ? "inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3.5 text-xs font-semibold text-foreground"
                  : "inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground"
              }
            >
              <Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Storefront Studio</span>
            </Link>
          </nav>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {workspaces.length > 0 ? (
            <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface-subtle px-2.5 py-1">
              <label htmlFor="workspace-switcher" className="sr-only">
                Active workspace
              </label>
              <select
                id="workspace-switcher"
                name="workspaceId"
                value={activeWorkspaceId ?? ""}
                disabled={isPending}
                onChange={(e) => handleWorkspaceChange(e.target.value)}
                className="min-h-[44px] max-w-[200px] truncate rounded-lg bg-transparent px-1.5 font-mono text-xs font-medium text-foreground focus:outline-none sm:max-w-[240px]"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    @{ws.handle} — {ws.displayName}
                  </option>
                ))}
              </select>

              {activeRole ? (
                <span
                  data-testid="active-workspace-role"
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${badgeStyle}`}
                >
                  {activeRole}
                </span>
              ) : null}
            </div>
          ) : null}

          {activeHandle ? (
            <Link
              href={`/@${activeHandle}`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle"
            >
              <span className="font-mono">/@{activeHandle}</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
          ) : null}

          <button
            type="button"
            onClick={handleSignOut}
            disabled={isSigningOut}
            aria-label={`Sign out ${userName}`}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{isSigningOut ? "Signing out..." : "Sign Out"}</span>
          </button>
        </div>
      </div>

      {switchError ? (
        <div
          role="alert"
          className="border-t border-red-200 bg-red-50 px-4 py-2 text-center text-xs font-medium text-red-800"
        >
          {switchError}
        </div>
      ) : null}
    </header>
  );
}
