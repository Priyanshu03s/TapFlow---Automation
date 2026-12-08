"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bot,
  CheckCircle2,
  FlaskConical,
  Play,
  Plus,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import { FormEvent, useId, useState } from "react";
import {
  processWorkspaceDueJobsAction,
  publishAutomationFlowAction,
  runShadowSimulatorAction,
  saveAutomationFlowDraftAction,
} from "@/modules/automations/actions";
import type {
  DashboardAutomationsStateDto,
  DashboardFlowDto,
} from "@/modules/automations/dashboard-queries";
import type {
  AutoDmStep,
  ExecuteInboundAutomationResult,
} from "@/modules/automations/engine";
import type { ChannelKind } from "@/modules/channels/types";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";

interface AutomationsStudioProps {
  workspaceId: string;
  workspaceHandle: string;
  initialState: DashboardAutomationsStateDto;
  role: WorkspaceRole;
}

type ChannelScopeOption =
  | "omnichannel"
  | "whatsapp"
  | "instagram"
  | "messenger"
  | "telegram";

interface EditorDraftFormState {
  id?: string;
  name: string;
  channelScope: ChannelScopeOption;
  keywordsText: string;
  excludeKeywordsText: string;
  fuzzyHinglish: boolean;
  replyText: string;
  attachProductId: string;
  secretDiscountPct: string;
  secretExpiryMinutes: string;
  captureLead: boolean;
  delayMinutes: string;
  followupText: string;
}

const SIM_PRESETS: ReadonlyArray<{ label: string; text: string }> = [
  { label: "Hinglish ask", text: "bhai meal guide link bhej do" },
  { label: "Stop-word guard", text: "mat bhejo link please" },
  { label: "Lead phone + keyword", text: "send guide plz +919876543210" },
];

type AgenticSubmitEvent = SubmitEvent & {
  agentInvoked?: boolean;
  respondWith?: (response: Promise<unknown>) => void;
};

const SHADOW_SIMULATOR_FORM_ATTRS: Record<string, string> = {
  toolname: "tapflow_shadow_simulate_autodm",
  tooldescription:
    "Test an inbound follower message against Draft and Live AutoDM flows without sending real messages.",
  toolautosubmit: "",
};

const SIM_CHANNEL_PARAM_ATTRS: Record<string, string> = {
  toolparamdescription:
    "Messaging channel to simulate (whatsapp, instagram, messenger, or telegram).",
};

const SIM_TRIGGER_PARAM_ATTRS: Record<string, string> = {
  toolparamdescription:
    "Inbound event kind: dm_message for Direct Message or comment_trigger for Reel/Post comment.",
};

const SIM_TEXT_PARAM_ATTRS: Record<string, string> = {
  toolparamdescription:
    "Inbound follower message text to dry-run against Draft and Live AutoDM flows.",
};

function flowToEditorState(flow?: DashboardFlowDto | null): EditorDraftFormState {
  if (!flow) {
    return {
      name: "",
      channelScope: "omnichannel",
      keywordsText: "guide, link, macro",
      excludeKeywordsText: "",
      fuzzyHinglish: true,
      replyText: "Hey! Grab your instant offer link here: {{secret_link}}",
      attachProductId: "",
      secretDiscountPct: "20",
      secretExpiryMinutes: "60",
      captureLead: true,
      delayMinutes: "0",
      followupText: "Still interested? Your private link is open inside the storefront.",
    };
  }

  const steps = flow.draftStepsJson;
  const replyStep = steps.find(
    (s): s is Extract<AutoDmStep, { type: "send_reply" }> => s.type === "send_reply"
  );
  const attachStep = steps.find(
    (s): s is Extract<AutoDmStep, { type: "attach_product_offer" }> =>
      s.type === "attach_product_offer"
  );
  const hasCapture = steps.some((s) => s.type === "capture_lead");
  const delayStep = steps.find(
    (s): s is Extract<AutoDmStep, { type: "delay_followup" }> => s.type === "delay_followup"
  );

  const scope = (
    ["omnichannel", "whatsapp", "instagram", "messenger", "telegram"].includes(
      flow.channelScope
    )
      ? flow.channelScope
      : "omnichannel"
  ) as ChannelScopeOption;

  return {
    id: flow.id,
    name: flow.name,
    channelScope: scope,
    keywordsText: flow.triggerRulesJson.keywords.join(", "),
    excludeKeywordsText: (flow.triggerRulesJson.excludeKeywords ?? []).join(", "),
    fuzzyHinglish: flow.triggerRulesJson.fuzzyHinglish,
    replyText: replyStep?.text ?? "Here is your storefront offer: {{secret_link}}",
    attachProductId: attachStep?.productId ?? "",
    secretDiscountPct:
      attachStep?.secretDiscountBps != null
        ? String(Math.round(attachStep.secretDiscountBps / 100))
        : "0",
    secretExpiryMinutes:
      attachStep?.secretExpiryMinutes != null ? String(attachStep.secretExpiryMinutes) : "60",
    captureLead: hasCapture,
    delayMinutes: delayStep ? String(delayStep.delayMinutes) : "0",
    followupText: delayStep?.text ?? "",
  };
}

function parseCommaTags(raw: string): string[] {
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function AutomationsStudio({
  workspaceId,
  workspaceHandle,
  initialState,
  role,
}: AutomationsStudioProps) {
  const router = useRouter();
  const runsCaptionId = useId();
  const canEdit = role !== "analyst";

  const [flows, setFlows] = useState<DashboardFlowDto[]>(initialState.flows);
  const recentRuns = initialState.recentRuns;
  const dmJobsList = initialState.dmJobs;
  const leadsList = initialState.leads;

  const [selectedFlowId, setSelectedFlowId] = useState<string | null>(
    initialState.flows[0]?.id ?? null
  );
  const [formState, setFormState] = useState<EditorDraftFormState>(() =>
    flowToEditorState(initialState.flows[0] ?? null)
  );

  const [simChannel, setSimChannel] = useState<ChannelKind>("whatsapp");
  const [simTriggerKind, setSimTriggerKind] = useState<"dm_message" | "comment_trigger">(
    "dm_message"
  );
  const [simText, setSimText] = useState("bhai macro guide link bhej do");
  const [simResult, setSimResult] = useState<Extract<
    ExecuteInboundAutomationResult,
    { mode: "dry_run_shadow" }
  > | null>(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedFlow = flows.find((f) => f.id === selectedFlowId) ?? null;
  const queuedJobsCount = dmJobsList.filter((j) => j.status === "queued").length;
  const liveFlowsCount = flows.filter((f) => f.status === "live").length;

  function selectFlow(flow: DashboardFlowDto | null) {
    setStatusMsg(null);
    setErrorMsg(null);
    setSelectedFlowId(flow?.id ?? null);
    setFormState(flowToEditorState(flow));
  }

  function buildStepsFromForm(): AutoDmStep[] {
    const steps: AutoDmStep[] = [];
    if (formState.attachProductId) {
      const pctNum = Number(formState.secretDiscountPct || "0");
      const discountBps = Number.isFinite(pctNum)
        ? Math.max(0, Math.min(9500, Math.round(pctNum * 100)))
        : 0;
      const expiryNum = Number(formState.secretExpiryMinutes || "60");
      const expiryMinutes = Number.isFinite(expiryNum)
        ? Math.max(5, Math.min(10_080, Math.round(expiryNum)))
        : 60;
      steps.push({
        type: "attach_product_offer",
        productId: formState.attachProductId,
        secretDiscountBps: discountBps,
        secretExpiryMinutes: expiryMinutes,
      });
    }
    if (formState.captureLead) {
      steps.push({ type: "capture_lead" });
    }
    steps.push({
      type: "send_reply",
      text: formState.replyText.trim(),
    });
    const delayNum = Number(formState.delayMinutes || "0");
    if (Number.isFinite(delayNum) && Math.round(delayNum) >= 1 && formState.followupText.trim()) {
      steps.push({
        type: "delay_followup",
        delayMinutes: Math.min(43_200, Math.round(delayNum)),
        text: formState.followupText.trim(),
      });
    }
    return steps;
  }

  async function handleSaveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction("save-draft");

    try {
      const keywords = parseCommaTags(formState.keywordsText);
      const excludeKeywords = parseCommaTags(formState.excludeKeywordsText);
      const steps = buildStepsFromForm();

      const res = await saveAutomationFlowDraftAction(workspaceId, {
        ...(formState.id ? { id: formState.id } : {}),
        name: formState.name.trim(),
        channelScope: formState.channelScope,
        keywords,
        excludeKeywords,
        fuzzyHinglish: formState.fuzzyHinglish,
        steps,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      const saved = res.data;
      const hasDraftDiff =
        saved.liveStepsJson === null ||
        JSON.stringify(saved.draftStepsJson) !== JSON.stringify(saved.liveStepsJson);
      const dto: DashboardFlowDto = { ...saved, hasDraftDiff };

      setFlows((prev) => {
        const exists = prev.some((f) => f.id === dto.id);
        return exists ? prev.map((f) => (f.id === dto.id ? dto : f)) : [dto, ...prev];
      });
      setSelectedFlowId(dto.id);
      setFormState(flowToEditorState(dto));
      setStatusMsg(
        dto.status === "live"
          ? `Saved draft for "${dto.name}". Live version remains unchanged until you click Publish.`
          : `Saved draft flow "${dto.name}".`
      );
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePublish(nextStatus: "live" | "paused") {
    if (!canEdit || !selectedFlow || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction("publish");

    try {
      const res = await publishAutomationFlowAction(workspaceId, selectedFlow.id, nextStatus);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      const saved = res.data;
      const hasDraftDiff =
        saved.liveStepsJson === null ||
        JSON.stringify(saved.draftStepsJson) !== JSON.stringify(saved.liveStepsJson);
      const dto: DashboardFlowDto = { ...saved, hasDraftDiff };

      setFlows((prev) => prev.map((f) => (f.id === dto.id ? dto : f)));
      setFormState(flowToEditorState(dto));
      setStatusMsg(
        nextStatus === "live"
          ? `Published "${dto.name}" to live channels.`
          : `Paused live execution for "${dto.name}".`
      );
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  function handleRunSimulator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nativeEvent = event.nativeEvent as AgenticSubmitEvent;
    const isAgentInvoked = nativeEvent.agentInvoked === true;
    const respondWith =
      typeof nativeEvent.respondWith === "function"
        ? nativeEvent.respondWith.bind(nativeEvent)
        : null;

    if (busyAction) {
      if (isAgentInvoked && respondWith) {
        respondWith(
          Promise.resolve({ ok: false, error: "Simulator is already running a dry-run." })
        );
      }
      return;
    }

    const formData = new FormData(event.currentTarget);
    const rawChannel = formData.get("channel");
    const channel = (
      typeof rawChannel === "string" &&
      ["whatsapp", "instagram", "messenger", "telegram"].includes(rawChannel)
        ? rawChannel
        : simChannel
    ) as ChannelKind;
    const rawTrigger = formData.get("triggerKind");
    const triggerKind =
      rawTrigger === "comment_trigger" || rawTrigger === "dm_message"
        ? rawTrigger
        : simTriggerKind;
    const rawInbound = formData.get("inboundText");
    const inboundText = (typeof rawInbound === "string" ? rawInbound : simText).trim();

    if (channel !== simChannel) setSimChannel(channel);
    if (triggerKind !== simTriggerKind) setSimTriggerKind(triggerKind);
    if (inboundText !== simText) setSimText(inboundText);

    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction("simulate");

    const simPromise = (async () => {
      try {
        const res = await runShadowSimulatorAction(workspaceId, {
          ...(selectedFlowId ? { flowId: selectedFlowId } : {}),
          channel,
          inboundText,
          triggerKind,
        });

        if (!res.ok) {
          setErrorMsg(res.error);
          return { ok: false, error: res.error };
        }
        setSimResult(res.data);
        setStatusMsg("Shadow Dry-Run completed without touching live buyers or outbound APIs.");
        router.refresh();
        return res.data;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Shadow Dry-Run failed.";
        setErrorMsg(message);
        return { ok: false, error: message };
      } finally {
        setBusyAction(null);
      }
    })();

    if (isAgentInvoked && respondWith) {
      respondWith(simPromise);
    }
  }

  async function handleProcessDueJobs() {
    if (!canEdit || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction("jobs");

    try {
      const res = await processWorkspaceDueJobsAction(workspaceId);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setStatusMsg(
        `Processed ${res.data.processed} due job(s): ${res.data.done} sent, ${res.data.cancelled} cancelled, ${res.data.failed} failed.`
      );
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-border bg-background p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-muted-foreground">
              <Bot className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span className="font-mono">@{workspaceHandle}</span>
              <span aria-hidden="true">·</span>
              <span>Zero-Key Hinglish Matcher + Shadow Dry-Run</span>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Omnichannel AutoDM &amp; Shadow Simulator
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Build Hinglish-aware keyword flows, inject signed DM secret offers, and test Draft
              vs Live side-by-side before publishing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="rounded-2xl border border-border bg-surface-subtle px-4 py-2 text-xs">
              <span className="text-muted-foreground">Live Flows: </span>
              <span className="font-mono font-semibold tabular-nums text-foreground">
                {liveFlowsCount}
              </span>
            </div>
            <div className="rounded-2xl border border-border bg-surface-subtle px-4 py-2 text-xs">
              <span className="text-muted-foreground">Captured Leads: </span>
              <span className="font-mono font-semibold tabular-nums text-foreground">
                {leadsList.length}
              </span>
            </div>
            <Link
              href="/dashboard/channels"
              className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle"
            >
              Channel Vault
            </Link>
          </div>
        </div>

        {statusMsg ? (
          <div
            role="status"
            className="mt-4 rounded-2xl border border-verified/35 bg-verified-surface px-4 py-3 text-xs font-medium text-verified-ink"
          >
            {statusMsg}
          </div>
        ) : null}
        {errorMsg ? (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
          >
            {errorMsg}
          </div>
        ) : null}
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="space-y-4 rounded-3xl border border-border bg-background p-6 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Flow Builder (Draft vs Live)
              </h2>
              <p className="text-xs text-muted-foreground">
                Saving a draft never breaks live campaigns until you click Publish Flow.
              </p>
            </div>
            {canEdit ? (
              <button
                type="button"
                onClick={() => selectFlow(null)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-4 text-xs font-semibold text-foreground transition-colors hover:bg-background"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New Flow</span>
              </button>
            ) : null}
          </div>

          {flows.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {flows.map((flow) => {
                const isActive = flow.id === selectedFlowId;
                return (
                  <button
                    key={flow.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => selectFlow(flow)}
                    className={
                      isActive
                        ? "inline-flex min-h-[44px] items-center gap-2 rounded-full border-2 border-primary bg-surface-subtle px-4 text-xs font-semibold text-foreground"
                        : "inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-background px-4 text-xs font-medium text-muted-foreground hover:text-foreground"
                    }
                  >
                    <span>{flow.name}</span>
                    <span
                      className={
                        flow.status === "live"
                          ? "rounded-full bg-verified-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-verified-ink"
                          : "rounded-full bg-surface-subtle px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                      }
                    >
                      {flow.status}
                    </span>
                    {flow.hasDraftDiff ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                        draft diff
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}

          <form onSubmit={handleSaveDraft} className="space-y-4 border-t border-border pt-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="flow-name"
                  className="block text-xs font-semibold text-foreground"
                >
                  Flow name
                </label>
                <input
                  id="flow-name"
                  name="name"
                  type="text"
                  required
                  disabled={!canEdit || busyAction !== null}
                  value={formState.name}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="Meal Guide AutoDM"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="flow-scope"
                  className="block text-xs font-semibold text-foreground"
                >
                  Channel scope
                </label>
                <select
                  id="flow-scope"
                  name="channelScope"
                  disabled={!canEdit || busyAction !== null}
                  value={formState.channelScope}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      channelScope: e.target.value as ChannelScopeOption,
                    }))
                  }
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground disabled:opacity-60"
                >
                  <option value="omnichannel">Omnichannel (All Connected)</option>
                  <option value="whatsapp">WhatsApp Cloud</option>
                  <option value="instagram">Instagram DM &amp; Comments</option>
                  <option value="messenger">Messenger</option>
                  <option value="telegram">Telegram Bot</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="flow-keywords"
                  className="block text-xs font-semibold text-foreground"
                >
                  Trigger keywords (comma-separated)
                </label>
                <input
                  id="flow-keywords"
                  name="keywords"
                  type="text"
                  required
                  disabled={!canEdit || busyAction !== null}
                  value={formState.keywordsText}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, keywordsText: e.target.value }))
                  }
                  placeholder="macro, meal, guide"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="flow-stop-words"
                  className="block text-xs font-semibold text-foreground"
                >
                  Custom stop-words (optional)
                </label>
                <input
                  id="flow-stop-words"
                  name="excludeKeywords"
                  type="text"
                  disabled={!canEdit || busyAction !== null}
                  value={formState.excludeKeywordsText}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      excludeKeywordsText: e.target.value,
                    }))
                  }
                  placeholder="refund, spam"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground disabled:opacity-60"
                />
              </div>
            </div>

            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                disabled={!canEdit || busyAction !== null}
                checked={formState.fuzzyHinglish}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, fuzzyHinglish: e.target.checked }))
                }
                className="h-4 w-4 rounded border-border accent-primary"
              />
              <span>
                Enable Free Zero-Key Hinglish &amp; Typo Matcher (&quot;bhej do&quot;,
                &quot;kitna&quot;, typos)
              </span>
            </label>

            <div>
              <label
                htmlFor="flow-reply-text"
                className="block text-xs font-semibold text-foreground"
              >
                Primary reply template (supports{" "}
                <span className="font-mono">{"{{secret_link}}"}</span> /{" "}
                <span className="font-mono">{"{{product_link}}"}</span>)
              </label>
              <textarea
                id="flow-reply-text"
                name="replyText"
                rows={3}
                required
                disabled={!canEdit || busyAction !== null}
                value={formState.replyText}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, replyText: e.target.value }))
                }
                className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground disabled:opacity-60"
              />
            </div>

            <div className="rounded-2xl border border-border bg-surface-subtle p-4 space-y-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>Attach Storefront Offer &amp; HMAC DM Secret Price</span>
              </p>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="flow-attach-offer"
                    className="block text-xs font-medium text-foreground"
                  >
                    Published offer
                  </label>
                  <select
                    id="flow-attach-offer"
                    disabled={!canEdit || busyAction !== null}
                    value={formState.attachProductId}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, attachProductId: e.target.value }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground disabled:opacity-60"
                  >
                    <option value="">None (text reply only)</option>
                    {initialState.publishedProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="flow-secret-pct"
                    className="block text-xs font-medium text-foreground"
                  >
                    DM secret off %
                  </label>
                  <input
                    id="flow-secret-pct"
                    type="number"
                    min="0"
                    max="95"
                    disabled={!canEdit || busyAction !== null || !formState.attachProductId}
                    value={formState.secretDiscountPct}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        secretDiscountPct: e.target.value,
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    disabled={!canEdit || busyAction !== null}
                    checked={formState.captureLead}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, captureLead: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span>Extract email/phone into Leads</span>
                </label>

                <div className="flex items-center gap-2">
                  <label
                    htmlFor="flow-delay-mins"
                    className="text-xs font-medium text-foreground"
                  >
                    Follow-up delay (mins)
                  </label>
                  <input
                    id="flow-delay-mins"
                    type="number"
                    min="0"
                    max="43200"
                    disabled={!canEdit || busyAction !== null}
                    value={formState.delayMinutes}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, delayMinutes: e.target.value }))
                    }
                    className="min-h-[44px] w-24 rounded-xl border border-border bg-background px-2.5 font-mono text-xs text-foreground disabled:opacity-60"
                  />
                </div>
              </div>

              {Number(formState.delayMinutes) >= 1 ? (
                <div>
                  <label
                    htmlFor="flow-followup-text"
                    className="block text-xs font-medium text-foreground"
                  >
                    Delayed follow-up message
                  </label>
                  <input
                    id="flow-followup-text"
                    type="text"
                    disabled={!canEdit || busyAction !== null}
                    value={formState.followupText}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, followupText: e.target.value }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground disabled:opacity-60"
                  />
                </div>
              ) : null}
            </div>

            {canEdit ? (
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 hover:bg-primary-hover active:scale-[0.98] disabled:opacity-60"
                >
                  {busyAction === "save-draft" ? "Saving Draft..." : "Save Draft"}
                </button>

                {selectedFlow ? (
                  <>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handlePublish("live")}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-verified/40 bg-verified-surface px-5 text-xs font-semibold text-verified-ink transition-colors hover:bg-verified-surface/80 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Publish Flow</span>
                    </button>

                    {selectedFlow.status === "live" ? (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => handlePublish("paused")}
                        className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-4 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"
                      >
                        Pause Live
                      </button>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : null}
          </form>
        </section>

        <aside className="space-y-6 lg:col-span-5">
          <section className="rounded-3xl border border-border bg-background p-6 shadow-xs">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-base font-semibold text-foreground">Shadow Dry-Run Simulator</h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Tests both Draft and Live versions side-by-side without emitting outbound DMs or
              minting redeemable secret links.
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {SIM_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setSimText(preset.text)}
                  className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-surface-subtle px-3 text-[11px] font-medium text-foreground transition-colors hover:bg-background"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <form {...SHADOW_SIMULATOR_FORM_ATTRS} onSubmit={handleRunSimulator} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="sim-channel"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Test channel
                  </label>
                  <select
                    id="sim-channel"
                    name="channel"
                    {...SIM_CHANNEL_PARAM_ATTRS}
                    value={simChannel}
                    onChange={(e) => setSimChannel(e.target.value as ChannelKind)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  >
                    <option value="whatsapp">WhatsApp DM</option>
                    <option value="instagram">Instagram</option>
                    <option value="messenger">Messenger</option>
                    <option value="telegram">Telegram</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="sim-trigger"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Event kind
                  </label>
                  <select
                    id="sim-trigger"
                    name="triggerKind"
                    {...SIM_TRIGGER_PARAM_ATTRS}
                    value={simTriggerKind}
                    onChange={(e) =>
                      setSimTriggerKind(
                        e.target.value === "comment_trigger" ? "comment_trigger" : "dm_message"
                      )
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  >
                    <option value="dm_message">Direct Message</option>
                    <option value="comment_trigger">Reel / Post Comment</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="sim-inbound-text"
                  className="block text-xs font-semibold text-foreground"
                >
                  Inbound follower message
                </label>
                <input
                  id="sim-inbound-text"
                  name="inboundText"
                  type="text"
                  required
                  {...SIM_TEXT_PARAM_ATTRS}
                  value={simText}
                  onChange={(e) => setSimText(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                />
              </div>

              <button
                type="submit"
                disabled={busyAction !== null}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 hover:bg-primary-hover active:scale-[0.98] disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busyAction === "simulate" ? "Simulating..." : "Run Shadow Dry-Run"}</span>
              </button>
            </form>

            {simResult ? (
              <div
                data-testid="shadow-simulator-output"
                className="mt-4 space-y-3 border-t border-border pt-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-foreground">
                    Match: {simResult.matchResult.matchType}
                    {simResult.matchResult.matchedKeyword
                      ? ` (${simResult.matchResult.matchedKeyword})`
                      : ""}
                  </span>
                  <span
                    className={
                      simResult.diffChanged
                        ? "rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-900"
                        : "rounded-full bg-verified-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-verified-ink"
                    }
                  >
                    {simResult.diffChanged ? "Draft Differs From Live" : "Matches Live"}
                  </span>
                </div>

                <div className="rounded-2xl border border-primary/25 bg-surface-subtle p-3.5">
                  <p className="font-mono text-[11px] font-semibold text-primary">
                    Draft Reply Preview
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-xs text-foreground">
                    {simResult.draftPreview?.replyText ?? "No draft reply triggered."}
                  </p>
                </div>

                <div className="rounded-2xl border border-border bg-background p-3.5">
                  <p className="font-mono text-[11px] font-semibold text-muted-foreground">
                    Live Reply Preview
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-xs text-foreground">
                    {simResult.livePreview?.replyText ??
                      "No live reply published yet (draft-only)."}
                  </p>
                </div>
              </div>
            ) : null}
          </section>

          <section className="rounded-3xl border border-border bg-background p-6 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Send className="h-4 w-4 text-primary" aria-hidden="true" />
                <h2 className="text-base font-semibold text-foreground">Scheduled DM Jobs</h2>
              </div>
              <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 font-mono text-xs tabular-nums text-foreground">
                {queuedJobsCount} queued
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Runs abandoned-cart reminders (skipping settled orders) and delayed follow-ups
              idempotently.
            </p>
            {canEdit ? (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleProcessDueJobs}
                className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-full border border-border bg-surface-subtle px-4 text-xs font-semibold text-foreground transition-colors hover:bg-background disabled:opacity-60"
              >
                {busyAction === "jobs" ? "Processing..." : "Process Due Jobs"}
              </button>
            ) : null}
          </section>
        </aside>
      </div>

      <section className="rounded-3xl border border-border bg-background p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id={runsCaptionId} className="text-base font-semibold text-foreground">
              Recent Automation Executions
            </h2>
            <p className="text-xs text-muted-foreground">
              Deduplicated live triggers and Shadow Dry-Run flight logs.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-subtle px-3 py-1 font-mono text-xs text-muted-foreground">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{leadsList.length} leads captured</span>
          </span>
        </div>

        {recentRuns.length === 0 ? (
          <p className="mt-4 text-xs text-muted-foreground">
            No automation runs yet. Run the Shadow Dry-Run Simulator above to test a flow.
          </p>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={runsCaptionId}
            className="table-wrapper mt-4"
          >
            <table
              className="tf-data-table w-full text-left text-xs"
              style={
                {
                  "--label-1": '"Channel"',
                  "--label-2": '"Mode"',
                  "--label-3": '"Status"',
                  "--label-4": '"Contact"',
                } as React.CSSProperties
              }
            >
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="px-3 py-2.5 font-semibold">Channel</th>
                  <th className="px-3 py-2.5 font-semibold">Mode</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Contact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {recentRuns.map((run) => (
                  <tr key={run.id}>
                    <th scope="row" className="px-3 py-3 font-mono font-medium text-foreground">
                      {run.channel}
                    </th>
                    <td className="px-3 py-3 text-foreground">
                      {run.isSimulation ? "Shadow Dry-Run" : "Live Webhook"}
                    </td>
                    <td className="px-3 py-3 font-mono text-foreground">{run.status}</td>
                    <td className="px-3 py-3 font-mono text-muted-foreground">
                      {run.contactRef}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
