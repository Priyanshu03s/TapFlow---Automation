"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BarChart3,
  Bot,
  Calendar,
  CalendarClock,
  Cpu,
  Gift,
  LayoutGrid,
  Link2,
  LogOut,
  MessageSquare,
  Receipt,
  Store,
  Users,
  UsersRound,
  Wallet,
} from "lucide-react";
import { useState, useTransition } from "react";
import { authClient } from "@/lib/auth-client";
import { BrandLogo } from "@/components/brand/BrandLogo";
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

const DASHBOARD_NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutGrid },
  { href: "/dashboard/storefront", label: "Storefront Studio", icon: Store },
  { href: "/dashboard/automations", label: "Automations", icon: Bot },
  { href: "/dashboard/schedule", label: "Schedule", icon: CalendarClock },
  { href: "/dashboard/links", label: "TapLinks", icon: Link2 },
  { href: "/dashboard/lead-magnets", label: "Lead Magnets", icon: Gift },
  { href: "/dashboard/audience", label: "Audience & Promos", icon: Users },
  { href: "/dashboard/communities", label: "Communities", icon: UsersRound },
  { href: "/dashboard/channels", label: "Channels", icon: MessageSquare },
  { href: "/dashboard/orders", label: "Orders & Splits", icon: Receipt },
  { href: "/dashboard/bookings", label: "Bookings", icon: Calendar },
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/dashboard/payments", label: "Payments", icon: Wallet },
  { href: "/dashboard/ai", label: "AI & MCP", icon: Cpu },
] as const;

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
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
          <Link
            href="/dashboard"
            className="inline-flex min-h-[40px] shrink-0 items-center rounded-full pr-2 text-foreground transition-opacity hover:opacity-85"
          >
            <BrandLogo size="md" variant="badge" />
          </Link>

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {workspaces.length > 0 ? (
              <div className="flex min-w-0 items-center gap-2 rounded-full border border-border bg-surface-subtle px-2.5 py-0.5">
                <label htmlFor="workspace-switcher" className="sr-only">
                  Active workspace
                </label>
                <select
                  id="workspace-switcher"
                  name="workspaceId"
                  value={activeWorkspaceId ?? ""}
                  disabled={isPending}
                  onChange={(e) => handleWorkspaceChange(e.target.value)}
                  className="min-h-[36px] max-w-[180px] truncate rounded-lg bg-transparent px-1.5 font-mono text-xs font-medium text-foreground focus:outline-none sm:max-w-[240px]"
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
                    className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${badgeStyle}`}
                  >
                    {activeRole}
                  </span>
                ) : null}
              </div>
            ) : null}

            {activeHandle ? (
              <Link
                href={`/@${activeHandle}`}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle"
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
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{isSigningOut ? "Signing out..." : "Sign Out"}</span>
            </button>
          </div>
        </div>

        <nav
          aria-label="Dashboard"
          className="-mx-1 flex items-center gap-1 overflow-x-auto border-t border-border/60 px-1 py-1.5"
        >
          {DASHBOARD_NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const isCurrent = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={isCurrent ? "page" : undefined}
                className={
                  isCurrent
                    ? "inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface-subtle px-3.5 text-xs font-semibold text-foreground"
                    : "inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground"
                }
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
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
