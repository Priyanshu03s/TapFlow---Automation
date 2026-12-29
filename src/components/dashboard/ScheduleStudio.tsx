"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bot,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Grid3x3,
  Image as ImageIcon,
  Layers,
  List,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { type DragEvent, FormEvent, useMemo, useState } from "react";
import {
  deleteScheduledPostAction,
  moveScheduledPostDateAction,
  publishScheduledPostNowAction,
  upsertScheduledPostAction,
} from "@/modules/schedule/actions";
import type {
  SchedulePlatform,
  SchedulePostFormat,
  SchedulePostStatus,
  ScheduledPostDto,
} from "@/modules/schedule/service";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";

interface FlowOption {
  id: string;
  name: string;
  channelScope: string;
}

interface LeadMagnetOption {
  id: string;
  title: string;
  slug: string;
}

interface ScheduleStudioProps {
  workspaceId: string;
  workspaceHandle: string;
  initialPosts: ScheduledPostDto[];
  flows: FlowOption[];
  leadMagnets: LeadMagnetOption[];
  connectedChannels: string[];
  role: WorkspaceRole;
}

type ViewTab = "month" | "week" | "list" | "grid";

const PLATFORM_LABELS: Record<SchedulePlatform, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  linkedin: "LinkedIn",
};

const PLATFORM_BADGES: Record<SchedulePlatform, string> = {
  instagram: "border-[#E1306C]/30 bg-[#E1306C]/10 text-[#C11856]",
  facebook: "border-[#006AFF]/30 bg-[#006AFF]/10 text-[#0051CC]",
  linkedin: "border-[#0A66C2]/30 bg-[#0A66C2]/10 text-[#084D92]",
};

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function buildMonthGrid(year: number, month: number): Date[] {
  const firstOfMonth = new Date(year, month, 1);
  const mondayOffset = (firstOfMonth.getDay() + 6) % 7; // 0 = Monday
  const start = new Date(year, month, 1 - mondayOffset);
  const cells: Date[] = [];
  for (let i = 0; i < 42; i++) {
    cells.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }
  return cells;
}

function buildWeekDays(anchor: Date): Date[] {
  const mondayOffset = (anchor.getDay() + 6) % 7;
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - mondayOffset);
  return Array.from({ length: 7 }, (_, i) => {
    return new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
  });
}

export function ScheduleStudio({
  workspaceId,
  workspaceHandle,
  initialPosts,
  flows,
  leadMagnets,
  connectedChannels,
  role,
}: ScheduleStudioProps) {
  const router = useRouter();
  const canEdit = role !== "analyst";

  const [posts, setPosts] = useState<ScheduledPostDto[]>(initialPosts);
  const [viewTab, setViewTab] = useState<ViewTab>("month");
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [selectedYmd, setSelectedYmd] = useState<string>(() => toYmd(new Date()));
  const [statusFilter, setStatusFilter] = useState<"all" | SchedulePostStatus>("all");
  const [platformFilter, setPlatformFilter] = useState<"all" | SchedulePlatform>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [draggingPostId, setDraggingPostId] = useState<string | null>(null);

  // Composer state
  const [showComposer, setShowComposer] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [platform, setPlatform] = useState<SchedulePlatform>("instagram");
  const [postFormat, setPostFormat] = useState<SchedulePostFormat>("reel");
  const [caption, setCaption] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [firstComment, setFirstComment] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [scheduleDate, setScheduleDate] = useState(() => toYmd(new Date()));
  const [scheduleTime, setScheduleTime] = useState("10:00");
  const [linkedFlowId, setLinkedFlowId] = useState("");
  const [linkedLeadMagnetId, setLinkedLeadMagnetId] = useState("");

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const scheduledCount = posts.filter((p) => p.status === "scheduled").length;
  const draftCount = posts.filter((p) => p.status === "draft").length;
  const publishedCount = posts.filter((p) => p.status === "published").length;
  const armedCount = posts.filter((p) => Boolean(p.linkedFlowId)).length;

  const monthCells = useMemo(
    () => buildMonthGrid(cursorDate.getFullYear(), cursorDate.getMonth()),
    [cursorDate]
  );
  const weekDays = useMemo(() => buildWeekDays(cursorDate), [cursorDate]);

  const postsByYmd = useMemo(() => {
    const map = new Map<string, ScheduledPostDto[]>();
    for (const p of posts) {
      if (!p.scheduledFor) continue;
      const key = toYmd(new Date(p.scheduledFor));
      const list = map.get(key) ?? [];
      list.push(p);
      map.set(key, list);
    }
    return map;
  }, [posts]);

  const selectedDayPosts = postsByYmd.get(selectedYmd) ?? [];

  const filteredPosts = posts.filter((p) => {
    if (statusFilter !== "all" && p.status !== statusFilter) return false;
    if (platformFilter !== "all" && p.platform !== platformFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        p.caption.toLowerCase().includes(q) ||
        (p.hashtags ?? "").toLowerCase().includes(q) ||
        p.platform.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const igGridPosts = posts.filter((p) => p.platform === "instagram");

  function openNewComposer(prefillYmd?: string) {
    setStatusMsg(null);
    setErrorMsg(null);
    setEditingId(undefined);
    setPlatform("instagram");
    setPostFormat("reel");
    setCaption("");
    setHashtags("");
    setFirstComment("");
    setMediaUrl("");
    setScheduleDate(prefillYmd ?? selectedYmd);
    setScheduleTime("10:00");
    setLinkedFlowId(flows[0]?.id ?? "");
    setLinkedLeadMagnetId("");
    setShowComposer(true);
  }

  function openEditComposer(p: ScheduledPostDto) {
    setStatusMsg(null);
    setErrorMsg(null);
    setEditingId(p.id);
    setPlatform(p.platform);
    setPostFormat(p.postFormat);
    setCaption(p.caption);
    setHashtags(p.hashtags ?? "");
    setFirstComment(p.firstComment ?? "");
    setMediaUrl(p.mediaUrl ?? "");
    if (p.scheduledFor) {
      const d = new Date(p.scheduledFor);
      setScheduleDate(toYmd(d));
      setScheduleTime(
        `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
      );
    } else {
      setScheduleDate(selectedYmd);
      setScheduleTime("10:00");
    }
    setLinkedFlowId(p.linkedFlowId ?? "");
    setLinkedLeadMagnetId(p.linkedLeadMagnetId ?? "");
    setShowComposer(true);
  }

  async function submitPost(
    targetStatus: "draft" | "scheduled" | "published",
    event?: FormEvent<HTMLFormElement>
  ) {
    event?.preventDefault();
    if (!canEdit || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction(`save:${targetStatus}`);

    try {
      const isoDate =
        scheduleDate && scheduleTime
          ? new Date(`${scheduleDate}T${scheduleTime}:00`).toISOString()
          : null;

      const res = await upsertScheduledPostAction(workspaceId, {
        ...(editingId ? { id: editingId } : {}),
        platform,
        postFormat,
        caption,
        hashtags: hashtags.trim() || null,
        firstComment: firstComment.trim() || null,
        mediaUrl: mediaUrl.trim() || null,
        linkedFlowId: linkedFlowId || null,
        linkedLeadMagnetId: linkedLeadMagnetId || null,
        scheduledFor: isoDate,
        timezone: "Asia/Kolkata",
        status: targetStatus,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      const saved = res.data;
      setPosts((prev) => {
        const exists = prev.some((item) => item.id === saved.id);
        return exists
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...prev];
      });
      setShowComposer(false);
      setStatusMsg(
        saved.status === "scheduled"
          ? `Scheduled ${PLATFORM_LABELS[saved.platform]} ${saved.postFormat} cleanly.`
          : saved.status === "published"
            ? `Marked ${PLATFORM_LABELS[saved.platform]} post as Published!`
            : "Saved post as Draft."
      );
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleMovePost(postId: string, targetYmd: string) {
    if (!canEdit || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction(`move:${postId}`);
    try {
      const res = await moveScheduledPostDateAction(workspaceId, postId, targetYmd);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setPosts((prev) => prev.map((p) => (p.id === postId ? res.data : p)));
      setSelectedYmd(targetYmd);
      setStatusMsg(`Rescheduled post to ${targetYmd}.`);
      router.refresh();
    } finally {
      setBusyAction(null);
      setDraggingPostId(null);
    }
  }

  async function handlePublishNow(postId: string) {
    if (!canEdit || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction(`pub:${postId}`);
    try {
      const res = await publishScheduledPostNowAction(workspaceId, postId);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setPosts((prev) => prev.map((p) => (p.id === postId ? res.data : p)));
      setStatusMsg("Post marked Published!");
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDelete(postId: string) {
    if (!canEdit || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction(`del:${postId}`);
    try {
      const res = await deleteScheduledPostAction(workspaceId, postId);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setStatusMsg("Deleted scheduled post.");
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  function handleDayDrop(e: DragEvent<HTMLDivElement>, ymd: string) {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || draggingPostId;
    if (id) {
      void handleMovePost(id, ymd);
    }
  }

  const monthHeading = cursorDate.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-[#001389] via-[#0034c7] to-[#0052FF] p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-white/80">
              INSTAGRAM · FACEBOOK · LINKEDIN
            </p>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl">
              Post Scheduler &amp; Content Calendar
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs text-white/85 sm:text-sm">
              Draft and schedule posts, reels, and carousels — and arm every post with an instant
              TapFlow AutoDM keyword or Lead Magnet.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/automations"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/20"
            >
              <Bot className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Channels ({connectedChannels.length} connected)</span>
            </Link>
            {canEdit ? (
              <button
                type="button"
                onClick={() => openNewComposer()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white px-5 text-xs font-semibold text-[#001389] shadow-xs hover:bg-[#E8F0FF]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Schedule Post</span>
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Scheduled
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{scheduledCount}</p>
          </div>
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Drafts Ready
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{draftCount}</p>
          </div>
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Published
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{publishedCount}</p>
          </div>
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              AutoDM Armed
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{armedCount}</p>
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

      {showComposer ? (
        <section className="rounded-3xl border border-border bg-background p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                {editingId ? "Edit Post" : "Compose & Schedule Post"}
              </h2>
              <p className="text-xs text-muted-foreground">
                Works offline or live — plan anytime, connect channels whenever you are ready.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              className="min-h-[38px] rounded-full border border-border bg-surface-subtle px-4 text-xs font-semibold text-foreground hover:bg-background"
            >
              Close
            </button>
          </div>

          <form
            onSubmit={(e) => void submitPost("scheduled", e)}
            className="mt-4 grid gap-4 md:grid-cols-12"
          >
            <div className="space-y-3.5 md:col-span-7">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="sp-platform" className="block text-xs font-semibold text-foreground">
                    Platform
                  </label>
                  <select
                    id="sp-platform"
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value as SchedulePlatform)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="instagram">Instagram</option>
                    <option value="facebook">Facebook Page</option>
                    <option value="linkedin">LinkedIn</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="sp-format" className="block text-xs font-semibold text-foreground">
                    Format
                  </label>
                  <select
                    id="sp-format"
                    value={postFormat}
                    onChange={(e) => setPostFormat(e.target.value as SchedulePostFormat)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="reel">Reel / Short Video</option>
                    <option value="post">Single Post</option>
                    <option value="carousel">Carousel</option>
                    <option value="story">Story</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="sp-caption" className="block text-xs font-semibold text-foreground">
                  Post caption *
                </label>
                <textarea
                  id="sp-caption"
                  rows={4}
                  required
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder='Comment "GUIDE" and I will DM my free workflow directly to your inbox!'
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="sp-hashtags" className="block text-xs font-semibold text-foreground">
                    Hashtags (optional)
                  </label>
                  <input
                    id="sp-hashtags"
                    type="text"
                    value={hashtags}
                    onChange={(e) => setHashtags(e.target.value)}
                    placeholder="#creator #growth #tapflow"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  />
                </div>
                <div>
                  <label htmlFor="sp-first-comment" className="block text-xs font-semibold text-foreground">
                    First comment (optional)
                  </label>
                  <input
                    id="sp-first-comment"
                    type="text"
                    value={firstComment}
                    onChange={(e) => setFirstComment(e.target.value)}
                    placeholder="Grab the link in bio or reply GUIDE!"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="sp-media-url" className="block text-xs font-semibold text-foreground">
                  Media / Cover URL (https://..., optional)
                </label>
                <input
                  id="sp-media-url"
                  type="url"
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder="https://images.unsplash.com/..."
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                />
              </div>
            </div>

            <div className="space-y-3.5 rounded-2xl border border-border bg-surface-subtle/60 p-4 md:col-span-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="sp-date" className="block text-xs font-semibold text-foreground">
                    Date
                  </label>
                  <input
                    id="sp-date"
                    type="date"
                    value={scheduleDate}
                    onChange={(e) => setScheduleDate(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  />
                </div>
                <div>
                  <label htmlFor="sp-time" className="block text-xs font-semibold text-foreground">
                    Time (IST)
                  </label>
                  <input
                    id="sp-time"
                    type="time"
                    value={scheduleTime}
                    onChange={(e) => setScheduleTime(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="sp-flow" className="block text-xs font-semibold text-foreground">
                  Arm AutoDM Flow on this post
                </label>
                <select
                  id="sp-flow"
                  value={linkedFlowId}
                  onChange={(e) => setLinkedFlowId(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                >
                  <option value="">None</option>
                  {flows.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.channelScope})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sp-lm" className="block text-xs font-semibold text-foreground">
                  Attach Lead Magnet / Giveaway
                </label>
                <select
                  id="sp-lm"
                  value={linkedLeadMagnetId}
                  onChange={(e) => setLinkedLeadMagnetId(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                >
                  <option value="">None</option>
                  {leadMagnets.map((lm) => (
                    <option key={lm.id} value={lm.id}>
                      {lm.title} (/g/@{workspaceHandle}/{lm.slug})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void submitPost("draft")}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-surface-subtle disabled:opacity-60"
                >
                  Save Draft
                </button>
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
                >
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{busyAction === "save:scheduled" ? "Scheduling..." : "Schedule Post"}</span>
                </button>
              </div>
            </div>
          </form>
        </section>
      ) : null}

      <section className="space-y-4 rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Calendar view">
            {(
              [
                { id: "month", label: "Month", icon: CalendarIcon },
                { id: "week", label: "Week", icon: Layers },
                { id: "list", label: "List", icon: List },
                { id: "grid", label: "IG Grid", icon: Grid3x3 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = viewTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setViewTab(item.id)}
                  className={
                    active
                      ? "inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-semibold text-background"
                      : "inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-4 text-xs font-medium text-muted-foreground hover:text-foreground"
                  }
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-border bg-surface-subtle px-3 py-1 font-mono text-[11px] text-muted-foreground">
              Asia/Kolkata (GMT+05:30)
            </span>

            {viewTab === "month" || viewTab === "week" ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous period"
                  onClick={() =>
                    setCursorDate((prev) =>
                      viewTab === "week"
                        ? new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() - 7)
                        : new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                    )
                  }
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground hover:bg-surface-subtle"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="min-w-[120px] text-center text-xs font-semibold text-foreground">
                  {monthHeading}
                </span>
                <button
                  type="button"
                  aria-label="Next period"
                  onClick={() =>
                    setCursorDate((prev) =>
                      viewTab === "week"
                        ? new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 7)
                        : new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                    )
                  }
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground hover:bg-surface-subtle"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {viewTab === "month" ? (
          <div className="space-y-4">
            <p className="text-[11px] text-muted-foreground">
              Click any day to schedule, or drag any scheduled pill to another day to reschedule.
            </p>
            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
                <div key={day} className="py-1">
                  {day}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {monthCells.map((cell) => {
                const ymd = toYmd(cell);
                const isCurrentMonth = cell.getMonth() === cursorDate.getMonth();
                const isSelected = ymd === selectedYmd;
                const dayPosts = postsByYmd.get(ymd) ?? [];
                return (
                  <div
                    key={ymd}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => handleDayDrop(e, ymd)}
                    className={
                      isSelected
                        ? "min-h-[84px] rounded-2xl border-2 border-primary bg-surface-subtle p-1.5 text-left"
                        : isCurrentMonth
                          ? "min-h-[84px] rounded-2xl border border-border bg-background p-1.5 text-left"
                          : "min-h-[84px] rounded-2xl border border-border/50 bg-surface-subtle/40 p-1.5 text-left opacity-65"
                    }
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedYmd(ymd)}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-semibold text-foreground hover:bg-primary/10"
                    >
                      {cell.getDate()}
                    </button>
                    <div className="mt-1 space-y-1">
                      {dayPosts.slice(0, 2).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          draggable={canEdit}
                          onDragStart={(e) => {
                            setDraggingPostId(p.id);
                            e.dataTransfer.setData("text/plain", p.id);
                          }}
                          onClick={() => openEditComposer(p)}
                          className={`block w-full truncate rounded-md border px-1.5 py-0.5 text-left text-[10px] font-semibold ${PLATFORM_BADGES[p.platform]}`}
                        >
                          {p.caption}
                        </button>
                      ))}
                      {dayPosts.length > 2 ? (
                        <span className="block px-1 font-mono text-[10px] text-muted-foreground">
                          +{dayPosts.length - 2} more
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rounded-2xl border border-border bg-surface-subtle/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-foreground">
                  Selected day: <span className="font-mono">{selectedYmd}</span>
                </h3>
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => openNewComposer(selectedYmd)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-foreground px-3.5 text-[11px] font-semibold text-background"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>Add on {selectedYmd}</span>
                  </button>
                ) : null}
              </div>
              {selectedDayPosts.length === 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">Nothing scheduled on this day yet.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {selectedDayPosts.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${PLATFORM_BADGES[p.platform]}`}
                        >
                          {PLATFORM_LABELS[p.platform]} · {p.postFormat}
                        </span>
                        <p className="mt-1 truncate font-medium text-foreground">{p.caption}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditComposer(p)}
                        className="min-h-[34px] rounded-full border border-border px-3 text-[11px] font-semibold text-foreground"
                      >
                        Edit
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}

        {viewTab === "week" ? (
          <div className="grid gap-3 md:grid-cols-7">
            {weekDays.map((day) => {
              const ymd = toYmd(day);
              const items = postsByYmd.get(ymd) ?? [];
              return (
                <div
                  key={ymd}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDayDrop(e, ymd)}
                  className="flex min-h-[160px] flex-col justify-between rounded-2xl border border-border bg-surface-subtle/50 p-3"
                >
                  <div>
                    <p className="font-mono text-[11px] font-semibold text-foreground">
                      {day.toLocaleDateString("en-US", { weekday: "short", day: "numeric" })}
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {items.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => openEditComposer(p)}
                          className={`block w-full rounded-xl border p-2 text-left text-[11px] font-medium ${PLATFORM_BADGES[p.platform]}`}
                        >
                          <p className="font-semibold uppercase">{p.platform}</p>
                          <p className="mt-0.5 line-clamp-2 text-foreground">{p.caption}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => openNewComposer(ymd)}
                      className="mt-2 inline-flex min-h-[32px] w-full items-center justify-center rounded-full border border-border bg-background text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                    >
                      + Add
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        {viewTab === "list" ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter post status">
                {(["all", "scheduled", "draft", "published", "failed"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={statusFilter === st}
                    onClick={() => setStatusFilter(st)}
                    className={
                      statusFilter === st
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
                    aria-label="Search scheduled posts"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search caption or tag..."
                    className="min-h-[38px] rounded-full border border-border bg-surface-subtle pr-3 pl-8 text-xs text-foreground"
                  />
                </search>

                <select
                  aria-label="Filter by platform"
                  value={platformFilter}
                  onChange={(e) =>
                    setPlatformFilter(e.target.value as "all" | SchedulePlatform)
                  }
                  className="min-h-[38px] rounded-full border border-border bg-background px-3 text-xs font-medium text-foreground"
                >
                  <option value="all">All Platforms</option>
                  <option value="instagram">Instagram</option>
                  <option value="facebook">Facebook</option>
                  <option value="linkedin">LinkedIn</option>
                </select>
              </div>
            </div>

            {filteredPosts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-surface-subtle/40 p-8 text-center text-xs text-muted-foreground">
                No posts match your current filter. Click &ldquo;Schedule Post&rdquo; above to create one!
              </div>
            ) : (
              <div className="space-y-3">
                {filteredPosts.map((p) => (
                  <article
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-subtle/40 p-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase ${PLATFORM_BADGES[p.platform]}`}
                        >
                          {p.platform} · {p.postFormat}
                        </span>
                        <span className="rounded-full bg-background px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground border border-border">
                          {p.status}
                        </span>
                        {p.linkedFlowId ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-ice-surface px-2.5 py-0.5 text-[10px] font-semibold text-brand-cobalt">
                            <Bot className="h-3 w-3" aria-hidden="true" />
                            <span>AutoDM Armed</span>
                          </span>
                        ) : null}
                        {p.linkedLeadMagnetId ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-verified-surface px-2.5 py-0.5 text-[10px] font-semibold text-verified-ink">
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            <span>Lead Magnet Linked</span>
                          </span>
                        ) : null}
                      </div>

                      <p className="text-sm font-medium text-foreground">{p.caption}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {p.scheduledFor
                          ? `Scheduled: ${new Date(p.scheduledFor).toLocaleString()}`
                          : "Unscheduled Draft"}
                      </p>
                    </div>

                    {canEdit ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditComposer(p)}
                          className="min-h-[36px] rounded-full border border-border bg-background px-3 text-[11px] font-semibold text-foreground hover:bg-surface-subtle"
                        >
                          Edit
                        </button>
                        {p.status !== "published" ? (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handlePublishNow(p.id)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-verified-surface px-3 text-[11px] font-semibold text-verified-ink border border-verified/30"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Mark Published</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          aria-label="Delete scheduled post"
                          disabled={busyAction !== null}
                          onClick={() => void handleDelete(p.id)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {viewTab === "grid" ? (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Visual Instagram Feed Preview ({igGridPosts.length} Instagram posts planned or live)
            </p>
            {igGridPosts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-surface-subtle/40 p-8 text-center text-xs text-muted-foreground">
                Schedule or draft an Instagram Post or Reel to preview your 3-column grid here.
              </div>
            ) : (
              <div className="mx-auto grid max-w-2xl grid-cols-3 gap-2">
                {igGridPosts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => openEditComposer(p)}
                    className="group relative aspect-square overflow-hidden rounded-2xl border border-border bg-brand-ice-surface p-3 text-left"
                  >
                    {p.mediaUrl ? (
                      <img
                        src={p.mediaUrl}
                        alt={p.caption}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full flex-col justify-between">
                        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-background/90 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-foreground">
                          {p.postFormat === "reel" ? (
                            <Film className="h-3 w-3 text-primary" aria-hidden="true" />
                          ) : (
                            <ImageIcon className="h-3 w-3 text-primary" aria-hidden="true" />
                          )}
                          <span>{p.postFormat}</span>
                        </span>
                        <p className="line-clamp-4 text-xs font-medium text-foreground">
                          {p.caption}
                        </p>
                      </div>
                    )}
                    <span className="absolute right-2 bottom-2 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase text-white">
                      {p.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
