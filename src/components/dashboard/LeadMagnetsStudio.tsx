"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Bot,
  Check,
  Copy,
  Download,
  Gift,
  Globe,
  LayoutGrid,
  List,
  Monitor,
  Pause,
  Play,
  Plus,
  Search,
  Share2,
  Smartphone,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  Users,
} from "lucide-react";
import { type ChangeEvent, useState } from "react";
import {
  cloneLeadMagnetTemplateAction,
  listCampaignEntriesAction,
  pickGiveawayWinnerAction,
  toggleLeadMagnetStatusAction,
  toggleLeadMagnetStorefrontAction,
  upsertLeadMagnetAction,
} from "@/modules/lead-magnets/actions";
import {
  AUTOMATION_HOOK_CHANNELS,
  CUSTOM_FIELD_TYPES,
  LEAD_MAGNET_COVER_PRESETS,
  LEAD_MAGNET_THEME_STYLES,
  resolveCoverVisual,
  THEME_STYLE_SPECS,
  type AutomationHookChannel,
  type LeadMagnetCustomField,
  type LeadMagnetCustomFieldType,
  type LeadMagnetThemeStyle,
} from "@/modules/lead-magnets/presets";
import type {
  DashboardLeadMagnetDto,
  LeadMagnetCampaignType,
  LeadMagnetEntryDto,
} from "@/modules/lead-magnets/service";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";
import { LeadMagnetShareDialog } from "./lead-magnets/LeadMagnetShareDialog";

interface LeadMagnetsStudioProps {
  workspaceId: string;
  workspaceHandle: string;
  initialCampaigns: DashboardLeadMagnetDto[];
  role: WorkspaceRole;
}

async function compressCoverImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file (PNG, JPG, GIF, or WebP).");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Cover image must be 5 MB or smaller.");
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode that image file."));
      el.src = bitmapUrl;
    });

    const width = 640;
    const height = 280;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas image processing unavailable.");

    const imgRatio = (img.naturalWidth || width) / (img.naturalHeight || height);
    const targetRatio = width / height;
    let sx = 0;
    let sy = 0;
    let sw = img.naturalWidth || width;
    let sh = img.naturalHeight || height;

    if (imgRatio > targetRatio) {
      sw = Math.round(sh * targetRatio);
      sx = Math.max(0, Math.floor(((img.naturalWidth || width) - sw) / 2));
    } else {
      sh = Math.round(sw / targetRatio);
      sy = Math.max(0, Math.floor(((img.naturalHeight || height) - sh) / 2));
    }

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
    const webp = canvas.toDataURL("image/webp", 0.85);
    if (webp.startsWith("data:image/webp;base64,") && webp.length <= 300_000) {
      return webp;
    }
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function LeadMagnetsStudio({
  workspaceId,
  workspaceHandle,
  initialCampaigns,
  role,
}: LeadMagnetsStudioProps) {
  const router = useRouter();
  const canEdit = role !== "analyst";

  const [campaigns, setCampaigns] = useState<DashboardLeadMagnetDto[]>(initialCampaigns);
  const [viewMode, setViewMode] = useState<"hub" | "builder">("hub");
  const [builderStep, setBuilderStep] = useState<1 | 2>(1);
  const [previewViewport, setPreviewViewport] = useState<"mobile" | "desktop">("desktop");
  const [hubTab, setHubTab] = useState<"published" | "drafts">("published");
  const [typeFilter, setTypeFilter] = useState<"all" | LeadMagnetCampaignType>("all");
  const [sortBy, setSortBy] = useState<"newest" | "responses">("newest");
  const [listLayout, setListLayout] = useState<"list" | "grid">("list");
  const [searchQuery, setSearchQuery] = useState("");
  const [templateCodeInput, setTemplateCodeInput] = useState("");
  const [shareTarget, setShareTarget] = useState<DashboardLeadMagnetDto | null>(null);

  // Builder form state
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [campaignType, setCampaignType] = useState<LeadMagnetCampaignType>("lead_magnet");
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [rewardLabel, setRewardLabel] = useState("");
  const [deliveryUrl, setDeliveryUrl] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState<string>("preset:cobalt_wave");
  const [customFields, setCustomFields] = useState<LeadMagnetCustomField[]>([]);
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] = useState<LeadMagnetCustomFieldType>("text");
  const [newFieldRequired, setNewFieldRequired] = useState(false);
  const [newFieldOptions, setNewFieldOptions] = useState("");

  const [customThankYouMessage, setCustomThankYouMessage] = useState("");
  const [successTitle, setSuccessTitle] = useState("");
  const [successButtonText, setSuccessButtonText] = useState("");
  const [buttonText, setButtonText] = useState("");
  const [buttonColorHex, setButtonColorHex] = useState("");
  const [buttonTextColorHex, setButtonTextColorHex] = useState("");
  const [themeStyle, setThemeStyle] = useState<LeadMagnetThemeStyle>("light_cobalt");
  const [showOnStorefront, setShowOnStorefront] = useState(false);
  const [templateEnabled, setTemplateEnabled] = useState(false);
  const [automationHookChannel, setAutomationHookChannel] =
    useState<AutomationHookChannel>("whatsapp");
  const [requirePhone, setRequirePhone] = useState(false);
  const [endsAt, setEndsAt] = useState("");

  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(
    initialCampaigns[0]?.id ?? null
  );
  const [entries, setEntries] = useState<LeadMagnetEntryDto[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const publishedList = campaigns.filter((c) => c.status === "active");
  const draftList = campaigns.filter((c) => c.status !== "active");
  const activeTabList = hubTab === "published" ? publishedList : draftList;
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleCampaigns = [...activeTabList]
    .filter((c) => {
      if (typeFilter !== "all" && c.campaignType !== typeFilter) return false;
      if (!normalizedQuery) return true;
      return (
        c.title.toLowerCase().includes(normalizedQuery) ||
        c.slug.toLowerCase().includes(normalizedQuery) ||
        c.rewardLabel.toLowerCase().includes(normalizedQuery)
      );
    })
    .sort((a, b) =>
      sortBy === "responses"
        ? b.entriesCount - a.entriesCount
        : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

  const totalEntries = campaigns.reduce((sum, c) => sum + c.entriesCount, 0);
  const giveawaysDrawn = campaigns.filter((c) => Boolean(c.winnerEntryId)).length;

  function openNewBuilder() {
    setStatusMsg(null);
    setErrorMsg(null);
    setEditingId(undefined);
    setCampaignType("lead_magnet");
    setTitle("");
    setSlug("");
    setDescription("");
    setRewardLabel("");
    setDeliveryUrl("");
    setCoverImageUrl("preset:cobalt_wave");
    setCustomFields([]);
    setNewFieldLabel("");
    setNewFieldType("text");
    setNewFieldRequired(false);
    setNewFieldOptions("");
    setCustomThankYouMessage("");
    setSuccessTitle("");
    setSuccessButtonText("");
    setButtonText("");
    setButtonColorHex("");
    setButtonTextColorHex("");
    setThemeStyle("light_cobalt");
    setShowOnStorefront(true);
    setTemplateEnabled(false);
    setAutomationHookChannel("whatsapp");
    setRequirePhone(false);
    setEndsAt("");
    setBuilderStep(1);
    setViewMode("builder");
  }

  function openEditBuilder(c: DashboardLeadMagnetDto) {
    setStatusMsg(null);
    setErrorMsg(null);
    setEditingId(c.id);
    setCampaignType(c.campaignType);
    setTitle(c.title);
    setSlug(c.slug);
    setDescription(c.description);
    setRewardLabel(c.rewardLabel);
    setDeliveryUrl(c.deliveryUrl ?? "");
    setCoverImageUrl(c.coverImageUrl ?? "preset:cobalt_wave");
    setCustomFields(c.customFieldsJson);
    setNewFieldLabel("");
    setNewFieldType("text");
    setNewFieldRequired(false);
    setNewFieldOptions("");
    setCustomThankYouMessage(c.customThankYouMessage ?? "");
    setSuccessTitle(c.successTitle ?? "");
    setSuccessButtonText(c.successButtonText ?? "");
    setButtonText(c.buttonText ?? "");
    setButtonColorHex(c.buttonColorHex ?? "");
    setButtonTextColorHex(c.buttonTextColorHex ?? "");
    setThemeStyle(c.themeStyle);
    setShowOnStorefront(c.showOnStorefront);
    setTemplateEnabled(c.templateEnabled);
    setAutomationHookChannel(c.automationHookChannel ?? "whatsapp");
    setRequirePhone(c.requirePhone);
    setEndsAt(c.endsAt ? new Date(c.endsAt).toISOString().slice(0, 10) : "");
    setBuilderStep(1);
    setViewMode("builder");
  }

  function addCustomQuestion() {
    const label = newFieldLabel.trim();
    if (!label) return;
    const options =
      newFieldType === "single_select"
        ? newFieldOptions
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 12)
        : undefined;
    if (newFieldType === "single_select" && (!options || options.length < 2)) {
      setErrorMsg("Single-select questions need at least 2 comma-separated options.");
      return;
    }
    setErrorMsg(null);
    setCustomFields((prev) => [
      ...prev.slice(0, 11),
      {
        id: `q_${Date.now().toString(36)}_${prev.length}`,
        label,
        type: newFieldType,
        required: newFieldRequired,
        ...(options ? { options } : {}),
      },
    ]);
    setNewFieldLabel("");
    setNewFieldOptions("");
    setNewFieldRequired(false);
  }

  function moveCustomQuestion(idx: number, dir: -1 | 1) {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= customFields.length) return;
    setCustomFields((prev) => {
      const copy = [...prev];
      const item = copy[idx]!;
      copy[idx] = copy[nextIdx]!;
      copy[nextIdx] = item;
      return copy;
    });
  }

  async function handleCoverUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !canEdit) return;
    setErrorMsg(null);
    setUploadingCover(true);
    try {
      const dataUrl = await compressCoverImage(file);
      setCoverImageUrl(dataUrl);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Failed to process cover image.");
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleSaveCampaign(targetStatus: "draft" | "active") {
    if (!canEdit || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction(`save:${targetStatus}`);

    try {
      const cleanBtnHex = /^#[0-9a-fA-F]{6}$/.test(buttonColorHex.trim())
        ? buttonColorHex.trim().toUpperCase()
        : null;
      const cleanBtnTextHex = /^#[0-9a-fA-F]{6}$/.test(buttonTextColorHex.trim())
        ? buttonTextColorHex.trim().toUpperCase()
        : null;

      const res = await upsertLeadMagnetAction(workspaceId, {
        ...(editingId ? { id: editingId } : {}),
        campaignType,
        title: title.trim() || "Untitled Lead Magnet",
        slug: slug.trim() || title.trim() || "lead-magnet",
        description,
        rewardLabel: rewardLabel.trim() || "Free Resource",
        deliveryUrl: deliveryUrl.trim() || null,
        coverImageUrl,
        customFieldsJson: customFields,
        customThankYouMessage: customThankYouMessage.trim() || null,
        successTitle: successTitle.trim() || null,
        successButtonText: successButtonText.trim() || null,
        buttonText: buttonText.trim() || null,
        buttonColorHex: cleanBtnHex,
        buttonTextColorHex: cleanBtnTextHex,
        themeStyle,
        showOnStorefront,
        templateEnabled,
        automationHookChannel,
        requirePhone,
        endsAt: endsAt ? new Date(`${endsAt}T23:59:59Z`).toISOString() : null,
        status: targetStatus,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      const saved = res.data;
      setCampaigns((prev) => {
        const exists = prev.some((item) => item.id === saved.id);
        return exists
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...prev];
      });
      setSelectedCampaignId(saved.id);
      setHubTab(saved.status === "active" ? "published" : "drafts");
      setViewMode("hub");
      setStatusMsg(
        saved.status === "active"
          ? `Published "${saved.title}"! Share /g/@${workspaceHandle}/${saved.slug} with your audience.`
          : `Saved draft "${saved.title}".`
      );
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCloneByCode() {
    if (!canEdit || !templateCodeInput.trim() || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction("clone");
    try {
      const res = await cloneLeadMagnetTemplateAction(workspaceId, templateCodeInput);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setCampaigns((prev) => [res.data, ...prev]);
      setTemplateCodeInput("");
      setHubTab("drafts");
      setStatusMsg(`Imported "${res.data.title}" into Drafts!`);
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleStorefront(c: DashboardLeadMagnetDto) {
    if (!canEdit || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction(`store:${c.id}`);
    try {
      const res = await toggleLeadMagnetStorefrontAction(
        workspaceId,
        c.id,
        !c.showOnStorefront
      );
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setCampaigns((prev) => prev.map((item) => (item.id === c.id ? res.data : item)));
      setStatusMsg(
        res.data.showOnStorefront
          ? `"${c.title}" added to /@${workspaceHandle} storefront!`
          : `"${c.title}" removed from storefront.`
      );
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleStatus(c: DashboardLeadMagnetDto) {
    if (!canEdit || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    const nextStatus = c.status === "active" ? "paused" : "active";
    setBusyAction(`status:${c.id}`);
    try {
      const res = await toggleLeadMagnetStatusAction(workspaceId, c.id, nextStatus);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setCampaigns((prev) => prev.map((item) => (item.id === c.id ? res.data : item)));
      setStatusMsg(`Campaign "${c.title}" is now ${nextStatus}.`);
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleViewEntries(c: DashboardLeadMagnetDto) {
    setSelectedCampaignId(c.id);
    setLoadingEntries(true);
    setErrorMsg(null);
    try {
      const res = await listCampaignEntriesAction(workspaceId, c.id);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setEntries(res.data);
    } finally {
      setLoadingEntries(false);
    }
  }

  async function handlePickWinner(c: DashboardLeadMagnetDto) {
    if (!canEdit || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction(`winner:${c.id}`);
    try {
      const res = await pickGiveawayWinnerAction(workspaceId, c.id);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setCampaigns((prev) =>
        prev.map((item) => (item.id === c.id ? res.data.campaign : item))
      );
      setStatusMsg(
        `Winner picked for "${c.title}": ${res.data.winner.name} (${res.data.winner.email})!`
      );
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopyUrl(c: DashboardLeadMagnetDto) {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/g/@${workspaceHandle}/${c.slug}`
        : `https://tapflow.bio/g/@${workspaceHandle}/${c.slug}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard may fail in non-HTTPS contexts
    }
    setCopiedId(c.id);
    setStatusMsg(`Copied public link: ${url}`);
    window.setTimeout(() => setCopiedId(null), 2200);
  }

  function handleExportCsv() {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    if (entries.length > 0 && selectedCampaign) {
      const customCols = selectedCampaign.customFieldsJson;
      const rows = [
        [
          "Name",
          "Email",
          "Phone",
          "Social",
          "Bonus Entries",
          ...customCols.map((f) => f.label),
        ],
        ...entries.map((e) => [
          e.name,
          e.email,
          e.phone ?? "",
          e.socialHandle ?? "",
          String(e.bonusEntries),
          ...customCols.map((f) => e.responsesJson[f.id] ?? ""),
        ]),
      ];
      const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
      downloadCsvFile(csv, `${selectedCampaign.slug}-entrants.csv`);
      return;
    }

    const rows = [
      ["Title", "Type", "Slug", "Status", "Entries", "On Storefront", "Reward"],
      ...campaigns.map((c) => [
        c.title,
        c.campaignType,
        c.slug,
        c.status,
        String(c.entriesCount),
        c.showOnStorefront ? "Yes" : "No",
        c.rewardLabel,
      ]),
    ];
    const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
    downloadCsvFile(csv, `tapflow-lead-magnets-${workspaceHandle}.csv`);
  }

  function downloadCsvFile(csv: string, filename: string) {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  const previewCover = resolveCoverVisual(coverImageUrl);
  const previewTheme = THEME_STYLE_SPECS[themeStyle];
  const selectedCampaign = campaigns.find((c) => c.id === selectedCampaignId) ?? null;

  if (viewMode === "builder") {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-border bg-background px-5 py-3.5 shadow-xs">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setViewMode("hub")}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3.5 text-xs font-semibold text-foreground hover:bg-background"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Hub</span>
            </button>
            <h1 className="text-base font-semibold text-foreground">
              {editingId ? "Edit Lead Magnet / Giveaway" : "New Lead Magnet"}
            </h1>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <button
              type="button"
              onClick={() => setBuilderStep(1)}
              className={
                builderStep === 1
                  ? "min-h-[34px] rounded-full bg-primary px-3 font-semibold text-primary-foreground"
                  : "min-h-[34px] rounded-full bg-surface-subtle px-3 text-foreground"
              }
            >
              Step 1 · Basic Info &amp; Questions
            </button>
            <button
              type="button"
              onClick={() => setBuilderStep(2)}
              className={
                builderStep === 2
                  ? "min-h-[34px] rounded-full bg-primary px-3 font-semibold text-primary-foreground"
                  : "min-h-[34px] rounded-full bg-surface-subtle px-3 text-foreground"
              }
            >
              Step 2 · Automation &amp; Style
            </button>
          </div>
        </div>

        {errorMsg ? (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
          >
            {errorMsg}
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-12">
          <section className="rounded-3xl border border-border bg-background p-6 shadow-xs lg:col-span-5">
            {builderStep === 1 ? (
              <div className="space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-foreground">
                    Basic Information &amp; Questions
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Customize your cover, hook, resource URL, and extra registration questions.
                  </p>
                </div>

                <fieldset className="border-0 p-0">
                  <legend className="text-xs font-semibold text-foreground">Campaign mode</legend>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!canEdit}
                      aria-pressed={campaignType === "lead_magnet"}
                      onClick={() => setCampaignType("lead_magnet")}
                      className={
                        campaignType === "lead_magnet"
                          ? "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-primary bg-surface-subtle px-3 text-xs font-semibold text-foreground"
                          : "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-medium text-muted-foreground"
                      }
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Lead Magnet</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canEdit}
                      aria-pressed={campaignType === "giveaway"}
                      onClick={() => setCampaignType("giveaway")}
                      className={
                        campaignType === "giveaway"
                          ? "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-primary bg-surface-subtle px-3 text-xs font-semibold text-foreground"
                          : "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-medium text-muted-foreground"
                      }
                    >
                      <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Giveaway (+2 Viral Ref)</span>
                    </button>
                  </div>
                </fieldset>

                <div>
                  <p className="text-xs font-semibold text-foreground">Cover Media *</p>
                  <div className="mt-2 overflow-hidden rounded-2xl border border-border bg-surface-subtle p-3">
                    {previewCover.type === "image" && previewCover.imageUrl ? (
                      <img
                        src={previewCover.imageUrl}
                        alt="Selected cover preview"
                        className="h-24 w-full rounded-xl object-cover"
                      />
                    ) : (
                      <div
                        style={{ background: previewCover.cssBackground }}
                        className="h-24 w-full rounded-xl"
                      />
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                      {LEAD_MAGNET_COVER_PRESETS.map((preset) => {
                        const active = coverImageUrl === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            aria-label={`Use ${preset.label} cover`}
                            aria-pressed={active}
                            onClick={() => setCoverImageUrl(preset.id)}
                            style={{ background: preset.cssBackground }}
                            className={
                              active
                                ? "h-8 w-8 rounded-full border-2 border-foreground ring-2 ring-primary/40"
                                : "h-8 w-8 rounded-full border border-border transition-transform hover:scale-105"
                            }
                          />
                        );
                      })}
                    </div>

                    <div className="mt-3 flex justify-center">
                      <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-surface-subtle">
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{uploadingCover ? "Processing..." : "+ Add your own Image"}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          disabled={!canEdit || uploadingCover}
                          onChange={handleCoverUpload}
                          aria-label="Upload lead magnet cover image"
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="lm-title" className="text-xs font-semibold text-foreground">
                      {campaignType === "giveaway" ? "Giveaway Title *" : "Lead Magnet Title *"}
                    </label>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {title.length}/120
                    </span>
                  </div>
                  <input
                    id="lm-title"
                    type="text"
                    maxLength={120}
                    required
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      if (!editingId) {
                        setSlug(
                          e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9]+/g, "-")
                            .replace(/^-+|-+$/g, "")
                            .slice(0, 44)
                        );
                      }
                    }}
                    placeholder="Get the 30-day Deep-dive E-Book"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="lm-desc" className="text-xs font-semibold text-foreground">
                      Description
                    </label>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {description.length}/500
                    </span>
                  </div>
                  <textarea
                    id="lm-desc"
                    rows={2}
                    maxLength={500}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Unlock insights with this 30-day deep-dive e-book journey"
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground"
                  />
                </div>

                <div>
                  <label htmlFor="lm-slug" className="block text-xs font-semibold text-foreground">
                    Public link slug *
                  </label>
                  <div className="mt-1 flex items-center rounded-xl border border-border bg-surface-subtle px-3">
                    <span className="truncate font-mono text-[11px] text-muted-foreground">
                      /g/@{workspaceHandle}/
                    </span>
                    <input
                      id="lm-slug"
                      type="text"
                      required
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      placeholder="30-day-ebook"
                      className="min-h-[40px] min-w-0 flex-1 bg-transparent pl-1 font-mono text-xs text-foreground focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="lm-reward" className="block text-xs font-semibold text-foreground">
                      Reward / Prize label *
                    </label>
                    <input
                      id="lm-reward"
                      type="text"
                      required
                      value={rewardLabel}
                      onChange={(e) => setRewardLabel(e.target.value)}
                      placeholder="Download Free PDF"
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                    />
                  </div>
                  <div>
                    <label htmlFor="lm-url" className="block text-xs font-semibold text-foreground">
                      {campaignType === "giveaway" ? "Bonus URL (optional)" : "Download URL *"}
                    </label>
                    <input
                      id="lm-url"
                      type="url"
                      value={deliveryUrl}
                      onChange={(e) => setDeliveryUrl(e.target.value)}
                      placeholder="https://notion.so/..."
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                    />
                  </div>
                </div>

                <div className="space-y-3 rounded-2xl border border-border bg-surface-subtle/60 p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-foreground">
                      Custom Questions ({customFields.length})
                    </p>
                    <span className="text-[11px] text-muted-foreground">
                      Name &amp; Email included
                    </span>
                  </div>

                  {customFields.length > 0 ? (
                    <ul className="space-y-2">
                      {customFields.map((field, idx) => (
                        <li
                          key={field.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-foreground">
                              {field.label} {field.required ? "*" : ""}
                            </p>
                            <p className="font-mono text-[10px] text-muted-foreground">
                              {field.type}
                              {field.options ? ` (${field.options.join(", ")})` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Move ${field.label} up`}
                              disabled={idx === 0}
                              onClick={() => moveCustomQuestion(idx, -1)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground disabled:opacity-40"
                            >
                              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${field.label} down`}
                              disabled={idx === customFields.length - 1}
                              onClick={() => moveCustomQuestion(idx, 1)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground disabled:opacity-40"
                            >
                              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${field.label}`}
                              onClick={() =>
                                setCustomFields((prev) => prev.filter((f) => f.id !== field.id))
                              }
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label htmlFor="cf-label" className="sr-only">
                        New question label
                      </label>
                      <input
                        id="cf-label"
                        type="text"
                        value={newFieldLabel}
                        onChange={(e) => setNewFieldLabel(e.target.value)}
                        placeholder="e.g. What is your niche?"
                        className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                      />
                    </div>
                    <div>
                      <label htmlFor="cf-type" className="sr-only">
                        Question type
                      </label>
                      <select
                        id="cf-type"
                        value={newFieldType}
                        onChange={(e) =>
                          setNewFieldType(e.target.value as LeadMagnetCustomFieldType)
                        }
                        className="min-h-[40px] w-full rounded-xl border border-border bg-background px-2.5 text-xs text-foreground"
                      >
                        {CUSTOM_FIELD_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t.replace("_", " ")}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {newFieldType === "single_select" ? (
                    <input
                      type="text"
                      aria-label="Single select options comma-separated"
                      value={newFieldOptions}
                      onChange={(e) => setNewFieldOptions(e.target.value)}
                      placeholder="Options: Fitness, Tech, Finance"
                      className="min-h-[38px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                    />
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-foreground">
                      <input
                        type="checkbox"
                        checked={newFieldRequired}
                        onChange={(e) => setNewFieldRequired(e.target.checked)}
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                      <span>Required field</span>
                    </label>
                    <button
                      type="button"
                      onClick={addCustomQuestion}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-surface-subtle"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Question</span>
                    </button>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setBuilderStep(2)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-foreground px-6 text-xs font-semibold text-background hover:opacity-90"
                  >
                    <span>Save and Continue</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-foreground">
                    Advanced Settings, Automations &amp; Styling
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Connect WhatsApp or Instagram AutoDM, customize thank-you messages, and style buttons.
                  </p>
                </div>

                <div className="space-y-2.5 rounded-2xl border border-brand-ice bg-brand-ice-surface p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-brand-cobalt">
                        Multi-Channel Follow-Up Hook
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Pair this form with instant WhatsApp, Instagram AutoDM, Telegram, or Email.
                      </p>
                    </div>
                    <Link
                      href={`/dashboard/automations?channel=${automationHookChannel === "email" ? "all" : automationHookChannel}`}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full border border-brand-ice bg-background px-3 text-[11px] font-semibold text-brand-cobalt hover:bg-brand-ice-light"
                    >
                      <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Open AutoDM</span>
                    </Link>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {AUTOMATION_HOOK_CHANNELS.map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        aria-pressed={automationHookChannel === ch}
                        onClick={() => setAutomationHookChannel(ch)}
                        className={
                          automationHookChannel === ch
                            ? "min-h-[34px] rounded-full bg-brand-cobalt px-3 text-[11px] font-semibold capitalize text-white"
                            : "min-h-[34px] rounded-full border border-brand-ice bg-background px-3 text-[11px] font-medium capitalize text-foreground"
                        }
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5 rounded-2xl border border-border bg-surface-subtle/50 p-3.5">
                  <p className="text-xs font-semibold text-foreground">
                    Custom Post-Submission Card
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      type="text"
                      aria-label="Success title"
                      maxLength={80}
                      value={successTitle}
                      onChange={(e) => setSuccessTitle(e.target.value)}
                      placeholder="Title: Form Submitted Successfully!"
                      className="min-h-[40px] rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                    />
                    <input
                      type="text"
                      aria-label="Success download button label"
                      maxLength={40}
                      value={successButtonText}
                      onChange={(e) => setSuccessButtonText(e.target.value)}
                      placeholder="CTA: Open / Download Reward"
                      className="min-h-[40px] rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                    />
                  </div>
                  <textarea
                    id="lm-thankyou"
                    aria-label="Custom post-submission message"
                    rows={2}
                    maxLength={400}
                    value={customThankYouMessage}
                    onChange={(e) => setCustomThankYouMessage(e.target.value)}
                    placeholder="Thanks for joining! Click below to access your freebie right away."
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground"
                  />
                </div>

                <fieldset className="border-0 p-0">
                  <legend className="text-xs font-semibold text-foreground">Theme &amp; Button Styling</legend>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {LEAD_MAGNET_THEME_STYLES.map((styleId) => {
                      const spec = THEME_STYLE_SPECS[styleId];
                      const active = themeStyle === styleId;
                      return (
                        <button
                          key={styleId}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setThemeStyle(styleId)}
                          className={
                            active
                              ? "flex flex-col rounded-2xl border-2 border-primary bg-surface-subtle p-2 text-left"
                              : "flex flex-col rounded-2xl border border-border bg-background p-2 text-left hover:bg-surface-subtle"
                          }
                        >
                          <div
                            className={`mb-1.5 h-9 w-full rounded-lg border p-1 ${spec.pageBgClass}`}
                          >
                            <div className={`h-full w-full rounded border ${spec.cardClass}`} />
                          </div>
                          <span className="text-[11px] font-semibold text-foreground">
                            {spec.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                    <input
                      type="text"
                      aria-label="Form CTA button text"
                      maxLength={40}
                      value={buttonText}
                      onChange={(e) => setButtonText(e.target.value)}
                      placeholder="Button: Get it now"
                      className="min-h-[40px] rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                    />
                    <input
                      type="text"
                      aria-label="Custom button hex color"
                      maxLength={7}
                      value={buttonColorHex}
                      onChange={(e) => setButtonColorHex(e.target.value)}
                      placeholder="Btn BG #2F45FF"
                      className="min-h-[40px] rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground"
                    />
                    <input
                      type="text"
                      aria-label="Custom button text hex color"
                      maxLength={7}
                      value={buttonTextColorHex}
                      onChange={(e) => setButtonTextColorHex(e.target.value)}
                      placeholder="Btn Text #FFFFFF"
                      className="min-h-[40px] rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground"
                    />
                  </div>
                </fieldset>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="lm-ends" className="block text-xs font-semibold text-foreground">
                      End date (optional)
                    </label>
                    <input
                      id="lm-ends"
                      type="date"
                      value={endsAt}
                      onChange={(e) => setEndsAt(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                    />
                  </div>
                  <div className="space-y-1.5 pt-2">
                    <label className="flex min-h-[34px] cursor-pointer items-center gap-2 text-xs text-foreground">
                      <input
                        type="checkbox"
                        checked={requirePhone}
                        onChange={(e) => setRequirePhone(e.target.checked)}
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                      <span>Require WhatsApp / Phone</span>
                    </label>
                    <label className="flex min-h-[34px] cursor-pointer items-center gap-2 text-xs text-foreground">
                      <input
                        type="checkbox"
                        checked={showOnStorefront}
                        onChange={(e) => setShowOnStorefront(e.target.checked)}
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                      <span>Show on /@{workspaceHandle} Storefront</span>
                    </label>
                    <label className="flex min-h-[34px] cursor-pointer items-center gap-2 text-xs text-foreground">
                      <input
                        type="checkbox"
                        checked={templateEnabled}
                        onChange={(e) => setTemplateEnabled(e.target.checked)}
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                      <span>Share reusable Template Code</span>
                    </label>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                  <button
                    type="button"
                    onClick={() => setBuilderStep(1)}
                    className="inline-flex min-h-[42px] items-center gap-1 rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-surface-subtle"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Back</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!canEdit || busyAction !== null}
                      onClick={() => handleSaveCampaign("draft")}
                      className="inline-flex min-h-[42px] items-center rounded-full border border-border bg-surface-subtle px-4 text-xs font-semibold text-foreground hover:bg-background disabled:opacity-60"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      disabled={!canEdit || busyAction !== null}
                      onClick={() => handleSaveCampaign("active")}
                      className="inline-flex min-h-[42px] items-center rounded-full bg-foreground px-5 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-60"
                    >
                      {busyAction === "save:active" ? "Publishing..." : "Publish"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          <aside className="rounded-3xl border border-border bg-surface-subtle p-5 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Live Preview</span>
              <div className="flex items-center gap-1 rounded-full border border-border bg-background p-1">
                <button
                  type="button"
                  aria-label="Preview desktop"
                  aria-pressed={previewViewport === "desktop"}
                  onClick={() => setPreviewViewport("desktop")}
                  className={
                    previewViewport === "desktop"
                      ? "inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface-subtle text-primary"
                      : "inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground"
                  }
                >
                  <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Preview mobile"
                  aria-pressed={previewViewport === "mobile"}
                  onClick={() => setPreviewViewport("mobile")}
                  className={
                    previewViewport === "mobile"
                      ? "inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface-subtle text-primary"
                      : "inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground"
                  }
                >
                  <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              className={
                previewViewport === "mobile"
                  ? `mx-auto max-w-[360px] rounded-3xl border border-border p-4 ${previewTheme.pageBgClass}`
                  : `rounded-3xl border border-border p-6 ${previewTheme.pageBgClass}`
              }
            >
              <div
                className={`mx-auto max-w-sm overflow-hidden rounded-2xl border ${previewTheme.cardClass}`}
              >
                {previewCover.type === "image" && previewCover.imageUrl ? (
                  <img
                    src={previewCover.imageUrl}
                    alt="Cover preview"
                    className="h-28 w-full object-cover"
                  />
                ) : (
                  <div
                    style={{ background: previewCover.cssBackground }}
                    className="h-28 w-full"
                  />
                )}
                <div className="space-y-3 p-5">
                  <p className={`text-base font-semibold ${previewTheme.titleClass}`}>
                    {title.trim() || "Get the 30-day Deep-dive E-Book"}
                  </p>
                  <p className={`text-xs ${previewTheme.mutedClass}`}>
                    {description.trim() ||
                      "Unlock insights with this 30-day deep-dive resource journey."}
                  </p>

                  <div className="space-y-2 pt-1">
                    <div
                      className={`rounded-lg border px-3 py-2 text-[11px] opacity-80 ${previewTheme.inputClass}`}
                    >
                      What&apos;s your name?
                    </div>
                    <div
                      className={`rounded-lg border px-3 py-2 text-[11px] opacity-80 ${previewTheme.inputClass}`}
                    >
                      Add your email
                    </div>
                    {requirePhone ? (
                      <div
                        className={`rounded-lg border px-3 py-2 text-[11px] opacity-80 ${previewTheme.inputClass}`}
                      >
                        Add your WhatsApp / phone
                      </div>
                    ) : null}
                    {customFields.map((field) => (
                      <div
                        key={field.id}
                        className={`rounded-lg border px-3 py-2 text-[11px] opacity-80 ${previewTheme.inputClass}`}
                      >
                        {field.label}
                        {field.required ? " *" : ""}
                      </div>
                    ))}
                    <div
                      style={{
                        ...(/^#[0-9a-fA-F]{6}$/.test(buttonColorHex.trim())
                          ? { backgroundColor: buttonColorHex.trim() }
                          : {}),
                        ...(/^#[0-9a-fA-F]{6}$/.test(buttonTextColorHex.trim())
                          ? { color: buttonTextColorHex.trim() }
                          : {}),
                      }}
                      className={`mt-2 rounded-full py-2.5 text-center text-xs font-semibold ${previewTheme.ctaClass}`}
                    >
                      {buttonText.trim() ||
                        (campaignType === "giveaway"
                          ? `Enter Giveaway — ${rewardLabel.trim() || "Win Prize"}`
                          : `Get it now — ${rewardLabel.trim() || "Free PDF"}`)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-[#001389] via-[#0034c7] to-[#0052FF] p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Lead Magnets &amp; Giveaways
            </h1>
            <p className="mt-1 text-xs text-white/85 sm:text-sm">
              Custom registration questions, Storefront freebie blocks, WhatsApp &amp; AutoDM hooks,
              and viral giveaways with weighted winner draws.
            </p>
          </div>
          {canEdit ? (
            <button
              type="button"
              onClick={openNewBuilder}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white px-5 text-xs font-semibold text-[#001389] shadow-xs hover:bg-[#E8F0FF]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New Lead Magnet</span>
            </button>
          ) : null}
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Total Responses
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{totalEntries}</p>
          </div>
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Published Campaigns
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {publishedList.length}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Giveaways Drawn
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{giveawaysDrawn}</p>
          </div>
        </div>
      </section>

      {canEdit ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-ice bg-brand-ice-surface px-4 py-3">
          <p className="text-xs font-medium text-brand-cobalt">
            Have a shared Lead Magnet template code? Clone any creator template in 1 click.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="lm-clone-code" className="sr-only">
              Enter template code
            </label>
            <input
              id="lm-clone-code"
              type="text"
              value={templateCodeInput}
              onChange={(e) => setTemplateCodeInput(e.target.value)}
              placeholder="e.g. TF-AB12CD"
              className="min-h-[38px] w-40 rounded-full border border-brand-ice bg-background px-3 font-mono text-xs text-foreground uppercase"
            />
            <button
              type="button"
              disabled={!templateCodeInput.trim() || busyAction !== null}
              onClick={handleCloneByCode}
              className="min-h-[38px] rounded-full bg-brand-cobalt px-4 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
            >
              {busyAction === "clone" ? "Cloning..." : "Clone Template"}
            </button>
          </div>
        </div>
      ) : null}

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

      <section className="space-y-4 rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={hubTab === "published"}
              onClick={() => setHubTab("published")}
              className={
                hubTab === "published"
                  ? "min-h-[38px] rounded-full bg-foreground px-4 text-xs font-semibold text-background"
                  : "min-h-[38px] rounded-full border border-border bg-surface-subtle px-4 text-xs font-medium text-muted-foreground"
              }
            >
              Published ({publishedList.length})
            </button>
            <button
              type="button"
              aria-pressed={hubTab === "drafts"}
              onClick={() => setHubTab("drafts")}
              className={
                hubTab === "drafts"
                  ? "min-h-[38px] rounded-full bg-foreground px-4 text-xs font-semibold text-background"
                  : "min-h-[38px] rounded-full border border-border bg-surface-subtle px-4 text-xs font-medium text-muted-foreground"
              }
            >
              Draft &amp; Paused ({draftList.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <search className="relative min-w-[180px]">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search lead magnets"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search campaigns..."
                className="min-h-[38px] w-full rounded-full border border-border bg-surface-subtle pr-3 pl-9 text-xs text-foreground"
              />
            </search>

            <label htmlFor="lm-type-filter" className="sr-only">
              Filter by campaign type
            </label>
            <select
              id="lm-type-filter"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as "all" | LeadMagnetCampaignType)}
              className="min-h-[38px] rounded-full border border-border bg-background px-3 text-xs font-medium text-foreground"
            >
              <option value="all">All Types</option>
              <option value="lead_magnet">Lead Magnets</option>
              <option value="giveaway">Giveaways</option>
            </select>

            <label htmlFor="lm-sort" className="sr-only">
              Sort campaigns
            </label>
            <select
              id="lm-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "newest" | "responses")}
              className="min-h-[38px] rounded-full border border-border bg-background px-3 text-xs font-medium text-foreground"
            >
              <option value="newest">Sort: Newest</option>
              <option value="responses">Sort: Most Entries</option>
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-surface-subtle"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>

            <div className="flex items-center rounded-full border border-border bg-surface-subtle p-0.5">
              <button
                type="button"
                aria-label="List view"
                aria-pressed={listLayout === "list"}
                onClick={() => setListLayout("list")}
                className={
                  listLayout === "list"
                    ? "inline-flex h-8 w-8 items-center justify-center rounded-full bg-background text-foreground shadow-xs"
                    : "inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground"
                }
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={listLayout === "grid"}
                onClick={() => setListLayout("grid")}
                className={
                  listLayout === "grid"
                    ? "inline-flex h-8 w-8 items-center justify-center rounded-full bg-background text-foreground shadow-xs"
                    : "inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground"
                }
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {visibleCampaigns.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface-subtle/50 p-8 text-center">
            <p className="text-sm font-semibold text-foreground">
              {campaigns.length === 0
                ? "Grow your audience with irresistible lead magnets"
                : "No campaigns match your current filter"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Share checklists, e-books, or creator giveaways — and capture leads automatically.
            </p>
            {canEdit ? (
              <button
                type="button"
                onClick={openNewBuilder}
                className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-foreground px-5 text-xs font-semibold text-background"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Start Growing Now</span>
              </button>
            ) : null}
          </div>
        ) : (
          <div
            className={
              listLayout === "grid" ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3" : "space-y-3"
            }
          >
            {visibleCampaigns.map((c) => {
              const cover = resolveCoverVisual(c.coverImageUrl);
              return (
                <article
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-subtle/40 p-3.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {cover.type === "image" && cover.imageUrl ? (
                      <img
                        src={cover.imageUrl}
                        alt={c.title}
                        className="h-12 w-12 shrink-0 rounded-xl border border-border object-cover"
                      />
                    ) : (
                      <div
                        style={{ background: cover.cssBackground }}
                        className="h-12 w-12 shrink-0 rounded-xl border border-border"
                      />
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="truncate text-sm font-semibold text-foreground">
                          {c.title}
                        </h2>
                        <span className="rounded-full bg-brand-ice-light px-2 py-0.5 text-[10px] font-semibold text-brand-cobalt">
                          {c.campaignType === "giveaway" ? "Giveaway" : "Lead Magnet"}
                        </span>
                        <span
                          className={
                            c.status === "active"
                              ? "rounded-full bg-verified-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-verified-ink"
                              : "rounded-full bg-background px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                          }
                        >
                          {c.status === "active" ? "Enabled" : c.status}
                        </span>
                        {c.templateCode ? (
                          <span className="rounded-full border border-border bg-background px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                            Code: {c.templateCode} ({c.templateUsageCount})
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
                        <span>/g/@{workspaceHandle}/{c.slug}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3 w-3" aria-hidden="true" />
                          {c.entriesCount}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {canEdit ? (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        aria-pressed={c.showOnStorefront}
                        onClick={() => handleToggleStorefront(c)}
                        className={
                          c.showOnStorefront
                            ? "inline-flex min-h-[38px] items-center gap-1 rounded-full border border-primary/40 bg-brand-ice-surface px-3 text-[11px] font-semibold text-brand-cobalt"
                            : "inline-flex min-h-[38px] items-center gap-1 rounded-full border border-border bg-background px-3 text-[11px] font-semibold text-foreground hover:bg-surface-subtle"
                        }
                      >
                        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{c.showOnStorefront ? "On Store" : "Add to Store"}</span>
                      </button>
                    ) : null}

                    <Link
                      href={`/dashboard/automations?channel=${c.automationHookChannel && c.automationHookChannel !== "email" ? c.automationHookChannel : "instagram"}`}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-border bg-background px-3 text-[11px] font-semibold text-foreground hover:bg-surface-subtle"
                    >
                      <Bot className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      <span>AutoDM</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => setShareTarget(c)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-border bg-background px-3 text-[11px] font-semibold text-foreground hover:bg-surface-subtle"
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Promote</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyUrl(c)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-border bg-background px-3 text-[11px] font-semibold text-foreground hover:bg-surface-subtle"
                    >
                      {copiedId === c.id ? (
                        <Check className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedId === c.id ? "Copied" : "Copy"}</span>
                    </button>

                    <Link
                      href={`/g/@${workspaceHandle}/${c.slug}`}
                      target="_blank"
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-border bg-background px-3 text-[11px] font-semibold text-foreground hover:bg-surface-subtle"
                    >
                      <span>Open</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>

                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => openEditBuilder(c)}
                        className="inline-flex min-h-[38px] items-center rounded-full border border-border bg-background px-3 text-[11px] font-semibold text-foreground hover:bg-surface-subtle"
                      >
                        Edit
                      </button>
                    ) : null}

                    {canEdit && c.status !== "ended" && c.status !== "draft" ? (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => handleToggleStatus(c)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-border bg-background px-3 text-[11px] font-semibold text-foreground hover:bg-surface-subtle"
                      >
                        {c.status === "active" ? (
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{c.status === "active" ? "Pause" : "Resume"}</span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => handleViewEntries(c)}
                      className="inline-flex min-h-[38px] items-center rounded-full border border-border bg-background px-3 text-[11px] font-semibold text-foreground hover:bg-surface-subtle"
                    >
                      Entrants
                    </button>

                    {canEdit &&
                    c.campaignType === "giveaway" &&
                    !c.winnerEntryId &&
                    c.entriesCount > 0 ? (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => handlePickWinner(c)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-foreground px-3.5 text-[11px] font-semibold text-background hover:opacity-90"
                      >
                        <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Pick Winner</span>
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {selectedCampaign ? (
          <div className="border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-foreground">
                Entrants for &ldquo;{selectedCampaign.title}&rdquo;
              </h3>
              {entries.length > 0 ? (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-border bg-surface-subtle px-3 text-[11px] font-semibold text-foreground hover:bg-background"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  <span>Download Entrants CSV</span>
                </button>
              ) : null}
            </div>
            {loadingEntries ? (
              <p className="mt-2 text-xs text-muted-foreground">Loading entrants...</p>
            ) : entries.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Click &ldquo;Entrants&rdquo; on a campaign to inspect registered leads &amp; custom answers.
              </p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-2xl border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-surface-subtle text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Name</th>
                      <th className="px-3 py-2 font-semibold">Email</th>
                      <th className="px-3 py-2 font-semibold">Phone / Social</th>
                      <th className="px-3 py-2 font-semibold">Bonus Tickets</th>
                      {selectedCampaign.customFieldsJson.map((f) => (
                        <th key={f.id} className="px-3 py-2 font-semibold">
                          {f.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {entries.map((entry) => (
                      <tr key={entry.id}>
                        <td className="px-3 py-2 font-medium text-foreground">{entry.name}</td>
                        <td className="px-3 py-2 font-mono text-muted-foreground">
                          {entry.email}
                        </td>
                        <td className="px-3 py-2 font-mono text-muted-foreground">
                          {[entry.phone, entry.socialHandle].filter(Boolean).join(" · ") || "—"}
                        </td>
                        <td className="px-3 py-2 font-mono text-foreground">
                          +{entry.bonusEntries}
                        </td>
                        {selectedCampaign.customFieldsJson.map((f) => (
                          <td key={f.id} className="px-3 py-2 text-muted-foreground">
                            {entry.responsesJson[f.id] || "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </section>

      <LeadMagnetShareDialog
        campaign={shareTarget}
        workspaceHandle={workspaceHandle}
        onClose={() => setShareTarget(null)}
      />
    </div>
  );
}
