import Link from "next/link";
import { ArrowRight, ArrowUpRight, CheckCircle2, Layers, ShieldCheck } from "lucide-react";
import { CreateWorkspaceCard } from "@/components/dashboard/CreateWorkspaceCard";
import { requireDashboardStudioContext } from "@/modules/storefront/dashboard-context";

export const dynamic = "force-dynamic";

export default async function DashboardOverviewPage() {
  const { user, state } = await requireDashboardStudioContext();

  if (!state.activeWorkspace) {
    return <CreateWorkspaceCard defaultDisplayName={user.name} />;
  }

  const publishedCount = state.products.filter((p) => p.status === "published").length;
  const draftCount = state.products.filter((p) => p.status === "draft").length;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-border bg-background p-6 shadow-xs sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
              <span className="font-mono">@{state.activeWorkspace.handle}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{state.activeRole}</span>
            </div>

            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-foreground">
              {state.activeWorkspace.displayName}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {state.activeWorkspace.bio ||
                "Your TapFlow storefront is ready. Generate starter offers in one click or customize your theme preset."}
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/dashboard/storefront"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 hover:bg-primary-hover active:scale-[0.98]"
            >
              <span>Open Storefront Studio</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>

            <Link
              href="/dashboard/automations"
              className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-5 text-sm font-semibold text-foreground transition-colors hover:bg-surface-subtle"
            >
              <span>AutoDM Studio</span>
            </Link>

            <Link
              href={`/@${state.activeWorkspace.handle}`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-5 text-sm font-semibold text-foreground transition-colors hover:bg-surface-subtle"
            >
              <span>View Live Store</span>
              <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <dl className="mt-8 grid gap-4 border-t border-border pt-6 sm:grid-cols-3">
          <div className="rounded-2xl border border-border bg-surface-subtle p-4">
            <dt className="text-xs font-medium text-muted-foreground">Published Offers</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {publishedCount}
            </dd>
          </div>
          <div className="rounded-2xl border border-border bg-surface-subtle p-4">
            <dt className="text-xs font-medium text-muted-foreground">Draft Offers</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {draftCount}
            </dd>
          </div>
          <div className="rounded-2xl border border-border bg-surface-subtle p-4">
            <dt className="text-xs font-medium text-muted-foreground">Platform Fee</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-verified-ink">
              0%
            </dd>
          </div>
        </dl>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-3xl border border-border bg-background p-6 shadow-xs">
          <h2 className="text-lg font-semibold text-foreground">Launch Checklist</h2>
          <ul className="mt-4 space-y-3 text-sm">
            <li className="flex items-center gap-2.5 text-foreground">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-verified" aria-hidden="true" />
              <span>Claimed public storefront handle @{state.activeWorkspace.handle}</span>
            </li>
            <li className="flex items-center gap-2.5 text-foreground">
              <CheckCircle2
                className={
                  publishedCount > 0
                    ? "h-4 w-4 shrink-0 text-verified"
                    : "h-4 w-4 shrink-0 text-muted-foreground"
                }
                aria-hidden="true"
              />
              <span>
                {publishedCount > 0
                  ? `${publishedCount} published offer${publishedCount === 1 ? "" : "s"} live on storefront`
                  : "Generate 3 starter offers with Prompt-to-Store"}
              </span>
            </li>
            <li className="flex items-center gap-2.5 text-foreground">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-verified" aria-hidden="true" />
              <span>Zero lock-in JSON export &amp; 1080x1920 Story SVG cards active</span>
            </li>
          </ul>
        </div>

        <div className="rounded-3xl border border-border bg-background p-6 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-foreground">Accessible Workspaces</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-subtle px-2.5 py-1 font-mono text-xs text-muted-foreground">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{state.workspaces.length}</span>
            </span>
          </div>
          <ul className="mt-4 space-y-2.5">
            {state.workspaces.map((ws) => (
              <li
                key={ws.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-subtle px-4 py-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-foreground">{ws.displayName}</p>
                  <p className="truncate font-mono text-xs text-muted-foreground">@{ws.handle}</p>
                </div>
                <span className="shrink-0 rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-xs font-medium text-foreground">
                  {ws.role}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
