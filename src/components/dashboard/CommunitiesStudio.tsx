"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  Lock,
  MessageCircle,
  Plus,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { FormEvent, useState } from "react";
import { formatMinorCurrency } from "@/lib/pricing";
import {
  grantCommunityMembershipAction,
  listCommunityMembersAction,
  updateCommunityMembershipStatusAction,
  upsertCommunityAction,
} from "@/modules/communities/actions";
import type {
  CommunityMembershipDto,
  CommunityMembershipStatus,
  CommunityPlanSpec,
  CommunityPlatform,
  DashboardCommunityDto,
  PlanIntervalUnit,
} from "@/modules/communities/service";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";

interface CommunitiesStudioProps {
  workspaceId: string;
  workspaceHandle: string;
  currencyDefault: "INR" | "USD";
  initialCommunities: DashboardCommunityDto[];
  initialMembers: CommunityMembershipDto[];
  role: WorkspaceRole;
}

export function CommunitiesStudio({
  workspaceId,
  workspaceHandle,
  currencyDefault,
  initialCommunities,
  initialMembers,
  role,
}: CommunitiesStudioProps) {
  const router = useRouter();
  const canEdit = role !== "analyst";

  const [communitiesList, setCommunitiesList] =
    useState<DashboardCommunityDto[]>(initialCommunities);
  const [members, setMembers] = useState<CommunityMembershipDto[]>(initialMembers);
  const [activeTab, setActiveTab] = useState<"communities" | "members">("communities");

  // Community form state
  const [showForm, setShowForm] = useState(initialCommunities.length === 0);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [platform, setPlatform] = useState<CommunityPlatform>("telegram");
  const [name, setName] = useState("");
  const [handleOrGuildId, setHandleOrGuildId] = useState("");
  const [inviteUrl, setInviteUrl] = useState("");
  const [description, setDescription] = useState("");
  const [planLabel, setPlanLabel] = useState("Monthly VIP Access");
  const [intervalUnit, setIntervalUnit] = useState<PlanIntervalUnit>("months");
  const [intervalCount, setIntervalCount] = useState("1");
  const [priceMajor, setPriceMajor] = useState(currencyDefault === "INR" ? "499" : "15");
  const [roleName, setRoleName] = useState("VIP Member");

  // Manual member grant state
  const [selectedCommunityId, setSelectedCommunityId] = useState<string>(
    initialCommunities[0]?.id ?? ""
  );
  const [memberName, setMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberPhone, setMemberPhone] = useState("");
  const [platformHandle, setPlatformHandle] = useState("");
  const [memberStatusFilter, setMemberStatusFilter] = useState<
    "all" | CommunityMembershipStatus
  >("all");
  const [memberSearch, setMemberSearch] = useState("");

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeCommunitiesCount = communitiesList.filter((c) => c.status === "active").length;
  const activeMembersCount = members.filter((m) => m.status === "active").length;

  const filteredMembers = members.filter((m) => {
    if (selectedCommunityId && m.communityId !== selectedCommunityId) return false;
    if (memberStatusFilter !== "all" && m.status !== memberStatusFilter) return false;
    if (memberSearch.trim()) {
      const q = memberSearch.trim().toLowerCase();
      return (
        m.memberName.toLowerCase().includes(q) ||
        m.memberEmail.toLowerCase().includes(q) ||
        (m.platformHandle ?? "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  function startNewCommunity() {
    setEditingId(undefined);
    setPlatform("telegram");
    setName("");
    setHandleOrGuildId("");
    setInviteUrl("");
    setDescription("");
    setPlanLabel("Monthly VIP Access");
    setIntervalUnit("months");
    setIntervalCount("1");
    setPriceMajor(currencyDefault === "INR" ? "499" : "15");
    setRoleName("VIP Member");
    setShowForm(true);
    setActiveTab("communities");
  }

  function startEditCommunity(c: DashboardCommunityDto) {
    const firstPlan = c.plansJson[0];
    setEditingId(c.id);
    setPlatform(c.platform);
    setName(c.name);
    setHandleOrGuildId(c.handleOrGuildId);
    setInviteUrl(c.inviteUrl);
    setDescription(c.description);
    setPlanLabel(firstPlan?.label ?? "VIP Access");
    setIntervalUnit(firstPlan?.intervalUnit ?? "months");
    setIntervalCount(String(firstPlan?.intervalCount ?? 1));
    setPriceMajor(String(Math.round((firstPlan?.priceMinor ?? 49900) / 100)));
    setRoleName(firstPlan?.roleName ?? "VIP Member");
    setShowForm(true);
    setActiveTab("communities");
  }

  async function handleSaveCommunity(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canEdit || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction("save-comm");

    try {
      const priceNum = Number(priceMajor);
      const priceMinor = Number.isFinite(priceNum) ? Math.max(0, Math.round(priceNum * 100)) : 0;
      const countNum = Number(intervalCount);
      const safeCount =
        intervalUnit === "lifetime"
          ? 1
          : Number.isFinite(countNum)
            ? Math.max(1, Math.min(365, Math.round(countNum)))
            : 1;

      const plan: CommunityPlanSpec = {
        id: "plan_main",
        label: planLabel.trim() || "VIP Membership",
        intervalUnit,
        intervalCount: safeCount,
        priceMinor,
        currency: currencyDefault,
        roleName: platform === "discord" ? roleName.trim() || "VIP Member" : undefined,
        active: true,
      };

      const res = await upsertCommunityAction(workspaceId, {
        ...(editingId ? { id: editingId } : {}),
        platform,
        name: name.trim(),
        description: description.trim(),
        handleOrGuildId: handleOrGuildId.trim(),
        inviteUrl: inviteUrl.trim(),
        plansJson: [plan],
        status: "active",
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      const saved = res.data;
      setCommunitiesList((prev) => {
        const exists = prev.some((item) => item.id === saved.id);
        return exists
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...prev];
      });
      setSelectedCommunityId(saved.id);
      setShowForm(false);
      setStatusMsg(
        `Saved "${saved.name}" and published it on /@${workspaceHandle} at 0% TapFlow fee!`
      );
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGrantMember(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canEdit || !selectedCommunityId || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction("grant-member");

    try {
      const res = await grantCommunityMembershipAction(workspaceId, {
        communityId: selectedCommunityId,
        memberName,
        memberEmail,
        memberPhone: memberPhone.trim() || undefined,
        platformHandle: platformHandle.trim() || undefined,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setMembers((prev) => [res.data, ...prev]);
      setMemberName("");
      setMemberEmail("");
      setMemberPhone("");
      setPlatformHandle("");
      setStatusMsg(
        `Issued ${res.data.inviteToken} for ${res.data.memberName} (${res.data.planLabel}).`
      );
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleMemberStatus(memberId: string, nextStatus: CommunityMembershipStatus) {
    if (!canEdit || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction(`mem:${memberId}`);
    try {
      const res = await updateCommunityMembershipStatusAction(workspaceId, memberId, nextStatus);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, status: nextStatus } : m))
      );
      setStatusMsg(`Updated member status to ${nextStatus}.`);
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function refreshMembers(communityId: string) {
    setSelectedCommunityId(communityId);
    setActiveTab("members");
    const res = await listCommunityMembersAction(workspaceId, communityId);
    if (res.ok) {
      setMembers((prev) => {
        const other = prev.filter((m) => m.communityId !== communityId);
        return [...res.data, ...other];
      });
    }
  }

  function exportMembersCsv() {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = [
      ["Name", "Email", "Phone", "Handle", "Plan", "Pass Token", "Status", "Expires"],
      ...filteredMembers.map((m) => [
        m.memberName,
        m.memberEmail,
        m.memberPhone ?? "",
        m.platformHandle ?? "",
        m.planLabel,
        m.inviteToken,
        m.status,
        m.expiresAt ? new Date(m.expiresAt).toISOString() : "Lifetime",
      ]),
    ];
    const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tapflow-community-members-${workspaceHandle}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-[#001389] via-[#0034c7] to-[#0052FF] p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-white/80">
              TELEGRAM BOT-ADMIN · DISCORD LEAST-PRIVILEGE ROLES
            </p>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl">
              Paid Telegram &amp; Discord Communities
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs text-white/85 sm:text-sm">
              Launch paid Telegram channels or private Discord servers on your /@{workspaceHandle}{" "}
              storefront. Buyers unlock a 1-time VIP pass &amp; invite automatically after payment.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/@${workspaceHandle}`}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/20"
            >
              <span>View on Storefront</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            {canEdit ? (
              <button
                type="button"
                onClick={startNewCommunity}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white px-5 text-xs font-semibold text-[#001389] shadow-xs hover:bg-[#E8F0FF]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create Community</span>
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Active Communities
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {activeCommunitiesCount}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Active Members
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {activeMembersCount}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Platform Fee
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-verified-ink">
              0% Direct
            </p>
          </div>
        </div>
      </section>

      {statusMsg ? (
        <div
          role="status"
          className="rounded-2xl border border-verified/35 bg-verified-surface px-4 py-3 text-xs font-medium text-verified-ink"
        >
          {statusMsg}
        </div>
      ) : null}
      {errorMsg ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
        >
          {errorMsg}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Community studio tabs">
        <button
          type="button"
          aria-pressed={activeTab === "communities"}
          onClick={() => setActiveTab("communities")}
          className={
            activeTab === "communities"
              ? "min-h-[40px] rounded-full bg-foreground px-5 text-xs font-semibold text-background"
              : "min-h-[40px] rounded-full border border-border bg-background px-5 text-xs font-medium text-muted-foreground"
          }
        >
          Communities &amp; Plans ({communitiesList.length})
        </button>
        <button
          type="button"
          aria-pressed={activeTab === "members"}
          onClick={() => setActiveTab("members")}
          className={
            activeTab === "members"
              ? "min-h-[40px] rounded-full bg-foreground px-5 text-xs font-semibold text-background"
              : "min-h-[40px] rounded-full border border-border bg-background px-5 text-xs font-medium text-muted-foreground"
          }
        >
          Members &amp; Passes ({members.length})
        </button>
      </div>

      {activeTab === "communities" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {showForm && canEdit ? (
            <section className="rounded-3xl border border-border bg-background p-6 shadow-xs lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-foreground">
                  {editingId ? "Edit Paid Community" : "Launch Paid Community"}
                </h2>
                {communitiesList.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setShowForm(false)}
                    className="text-xs font-semibold text-muted-foreground hover:text-foreground"
                  >
                    Hide
                  </button>
                ) : null}
              </div>

              <form onSubmit={handleSaveCommunity} className="mt-4 space-y-3.5">
                <fieldset className="border-0 p-0">
                  <legend className="text-xs font-semibold text-foreground">Platform</legend>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      aria-pressed={platform === "telegram"}
                      onClick={() => setPlatform("telegram")}
                      className={
                        platform === "telegram"
                          ? "min-h-[42px] rounded-xl border-2 border-primary bg-surface-subtle text-xs font-semibold text-foreground"
                          : "min-h-[42px] rounded-xl border border-border bg-background text-xs font-medium text-muted-foreground"
                      }
                    >
                      Telegram Group / Channel
                    </button>
                    <button
                      type="button"
                      aria-pressed={platform === "discord"}
                      onClick={() => setPlatform("discord")}
                      className={
                        platform === "discord"
                          ? "min-h-[42px] rounded-xl border-2 border-primary bg-surface-subtle text-xs font-semibold text-foreground"
                          : "min-h-[42px] rounded-xl border border-border bg-background text-xs font-medium text-muted-foreground"
                      }
                    >
                      Discord Server
                    </button>
                  </div>
                </fieldset>

                <div className="rounded-2xl border border-brand-ice bg-brand-ice-surface p-3 text-[11px] text-brand-cobalt">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {platform === "discord"
                        ? "Least-Privilege Scopes Only (Manage Roles + Invite)"
                        : "Bot-Admin Mode (No personal Telegram OTP required)"}
                    </span>
                  </p>
                </div>

                <div>
                  <label htmlFor="com-name" className="block text-xs font-semibold text-foreground">
                    Community / Storefront Offer Title *
                  </label>
                  <input
                    id="com-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={
                      platform === "discord"
                        ? "Indie Founders Discord Club"
                        : "VIP Signals & Mentorship Telegram"
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                  />
                </div>

                <div>
                  <label htmlFor="com-handle" className="block text-xs font-semibold text-foreground">
                    {platform === "discord" ? "Discord Server ID / Name *" : "Telegram @channel or Group ID *"}
                  </label>
                  <input
                    id="com-handle"
                    type="text"
                    required
                    value={handleOrGuildId}
                    onChange={(e) => setHandleOrGuildId(e.target.value)}
                    placeholder={platform === "discord" ? "guild_10928374" : "@tapflow_vip_club"}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground"
                  />
                </div>

                <div>
                  <label htmlFor="com-invite" className="block text-xs font-semibold text-foreground">
                    Private Invite Link (unlocked only after payment) *
                  </label>
                  <input
                    id="com-invite"
                    type="url"
                    required
                    value={inviteUrl}
                    onChange={(e) => setInviteUrl(e.target.value)}
                    placeholder={
                      platform === "discord"
                        ? "https://discord.gg/your-private-invite"
                        : "https://t.me/+YourPrivateInviteHash"
                    }
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="com-plan" className="block text-xs font-semibold text-foreground">
                      Membership Plan Label
                    </label>
                    <input
                      id="com-plan"
                      type="text"
                      required
                      value={planLabel}
                      onChange={(e) => setPlanLabel(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                    />
                  </div>
                  <div>
                    <label htmlFor="com-price" className="block text-xs font-semibold text-foreground">
                      Price ({currencyDefault})
                    </label>
                    <input
                      id="com-price"
                      type="number"
                      min="0"
                      required
                      value={priceMajor}
                      onChange={(e) => setPriceMajor(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="com-unit" className="block text-xs font-semibold text-foreground">
                      Validity Period
                    </label>
                    <select
                      id="com-unit"
                      value={intervalUnit}
                      onChange={(e) => setIntervalUnit(e.target.value as PlanIntervalUnit)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                    >
                      <option value="months">Months</option>
                      <option value="days">Days</option>
                      <option value="lifetime">Lifetime Access</option>
                    </select>
                  </div>
                  {intervalUnit !== "lifetime" ? (
                    <div>
                      <label htmlFor="com-count" className="block text-xs font-semibold text-foreground">
                        Duration count
                      </label>
                      <input
                        id="com-count"
                        type="number"
                        min="1"
                        max="365"
                        value={intervalCount}
                        onChange={(e) => setIntervalCount(e.target.value)}
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground"
                      />
                    </div>
                  ) : null}
                </div>

                {platform === "discord" ? (
                  <div>
                    <label htmlFor="com-role" className="block text-xs font-semibold text-foreground">
                      Discord Role Name
                    </label>
                    <input
                      id="com-role"
                      type="text"
                      value={roleName}
                      onChange={(e) => setRoleName(e.target.value)}
                      placeholder="VIP Member"
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                    />
                  </div>
                ) : null}

                <div>
                  <label htmlFor="com-desc" className="block text-xs font-semibold text-foreground">
                    Benefits summary
                  </label>
                  <textarea
                    id="com-desc"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Weekly AMAs, private alerts, and direct creator feedback..."
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary-hover disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {busyAction === "save-comm"
                      ? "Publishing..."
                      : editingId
                        ? "Save Changes"
                        : "Publish Community Pass"}
                  </span>
                </button>
              </form>
            </section>
          ) : null}

          <section
            className={`space-y-4 rounded-3xl border border-border bg-background p-6 shadow-xs ${
              showForm && canEdit ? "lg:col-span-7" : "lg:col-span-12"
            }`}
          >
            <div>
              <h2 className="text-base font-semibold text-foreground">Your Paid Communities</h2>
              <p className="text-xs text-muted-foreground">
                Each community automatically lists on /@{workspaceHandle} and unlocks VIP passes on
                payment settlement.
              </p>
            </div>

            {communitiesList.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-surface-subtle/50 p-8 text-center text-xs text-muted-foreground">
                No Telegram or Discord communities yet. Launch your first paid pass on the left!
              </div>
            ) : (
              <div className="space-y-3">
                {communitiesList.map((c) => {
                  const mainPlan = c.plansJson[0];
                  return (
                    <article
                      key={c.id}
                      className="rounded-2xl border border-border bg-surface-subtle/40 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-brand-ice-light px-2.5 py-0.5 text-[10px] font-semibold uppercase text-brand-cobalt">
                              <MessageCircle className="h-3 w-3" aria-hidden="true" />
                              <span>{c.platform}</span>
                            </span>
                            <span className="rounded-full bg-verified-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-verified-ink">
                              {c.status}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                              <Users className="h-3 w-3" aria-hidden="true" />
                              <span>{c.membersCount} members</span>
                            </span>
                          </div>

                          <h3 className="mt-2 text-sm font-semibold text-foreground">{c.name}</h3>
                          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {c.handleOrGuildId}
                            {mainPlan
                              ? ` · ${mainPlan.label} (${formatMinorCurrency(mainPlan.priceMinor, mainPlan.currency)})`
                              : ""}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() => startEditCommunity(c)}
                              className="min-h-[36px] rounded-full border border-border bg-background px-3 text-[11px] font-semibold text-foreground hover:bg-surface-subtle"
                            >
                              Edit
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void refreshMembers(c.id)}
                            className="min-h-[36px] rounded-full border border-border bg-background px-3 text-[11px] font-semibold text-foreground hover:bg-surface-subtle"
                          >
                            Manage Members
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <section className="space-y-4 rounded-3xl border border-border bg-background p-6 shadow-xs">
          {canEdit && communitiesList.length > 0 ? (
            <form
              onSubmit={handleGrantMember}
              className="grid gap-3 rounded-2xl border border-border bg-surface-subtle/50 p-4 md:grid-cols-5"
            >
              <div>
                <label htmlFor="gm-comm" className="block text-[11px] font-semibold text-foreground">
                  Community
                </label>
                <select
                  id="gm-comm"
                  value={selectedCommunityId}
                  onChange={(e) => setSelectedCommunityId(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-border bg-background px-2.5 text-xs text-foreground"
                >
                  {communitiesList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.platform})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="gm-name" className="block text-[11px] font-semibold text-foreground">
                  Member name *
                </label>
                <input
                  id="gm-name"
                  type="text"
                  required
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  placeholder="Riya Verma"
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                />
              </div>
              <div>
                <label htmlFor="gm-email" className="block text-[11px] font-semibold text-foreground">
                  Email *
                </label>
                <input
                  id="gm-email"
                  type="email"
                  required
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  placeholder="riya@example.com"
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                />
              </div>
              <div>
                <label htmlFor="gm-handle" className="block text-[11px] font-semibold text-foreground">
                  Telegram / Discord handle
                </label>
                <input
                  id="gm-handle"
                  type="text"
                  value={platformHandle}
                  onChange={(e) => setPlatformHandle(e.target.value)}
                  placeholder="@riya_handle"
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Member</span>
                </button>
              </div>
            </form>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter member status">
              {(["all", "active", "expired", "revoked"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  aria-pressed={memberStatusFilter === st}
                  onClick={() => setMemberStatusFilter(st)}
                  className={
                    memberStatusFilter === st
                      ? "min-h-[36px] rounded-full bg-foreground px-3.5 text-xs font-semibold capitalize text-background"
                      : "min-h-[36px] rounded-full border border-border bg-surface-subtle px-3.5 text-xs font-medium capitalize text-muted-foreground"
                  }
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <search className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search community members"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search name or email..."
                  className="min-h-[38px] rounded-full border border-border bg-surface-subtle pr-3 pl-8 text-xs text-foreground"
                />
              </search>
              <button
                type="button"
                onClick={exportMembersCsv}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-surface-subtle"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {filteredMembers.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border bg-surface-subtle/40 p-6 text-center text-xs text-muted-foreground">
              No community members match the selected filter yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-surface-subtle text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Member</th>
                    <th className="px-3 py-2.5 font-semibold">Plan</th>
                    <th className="px-3 py-2.5 font-semibold">Pass Token</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredMembers.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-foreground">{m.memberName}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {m.memberEmail}
                          {m.platformHandle ? ` · ${m.platformHandle}` : ""}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 text-foreground">
                        <p>{m.planLabel}</p>
                        <p className="font-mono text-[10px] text-muted-foreground">
                          {m.expiresAt
                            ? `Expires ${new Date(m.expiresAt).toLocaleDateString()}`
                            : "Lifetime"}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-foreground">{m.inviteToken}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={
                            m.status === "active"
                              ? "rounded-full bg-verified-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-verified-ink"
                              : "rounded-full bg-red-100 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-red-800"
                          }
                        >
                          {m.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        {canEdit ? (
                          m.status === "active" ? (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleMemberStatus(m.id, "revoked")}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-red-200 bg-red-50 px-3 text-[11px] font-semibold text-red-800"
                            >
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              <span>Revoke</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleMemberStatus(m.id, "active")}
                              className="inline-flex min-h-[34px] items-center rounded-full border border-border bg-background px-3 text-[11px] font-semibold text-foreground"
                            >
                              Reactivate
                            </button>
                          )
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
