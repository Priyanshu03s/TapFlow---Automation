"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { FormEvent, useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  TapFlowWebMcpBridge,
  type WebMcpToolStatusDto,
} from "@/components/ai/TapFlowWebMcpBridge";
import { formatMinorCurrency } from "@/lib/pricing";
import {
  approveProposalAction,
  mintMcpTokenAction,
  rejectProposalAction,
  revokeMcpTokenAction,
  stageWebMcpProposalAction,
} from "@/modules/mcp/actions";
import type {
  DashboardAiControlStateDto,
  DashboardAiLiveProductDto,
} from "@/modules/mcp/dashboard-queries";
import {
  MCP_SCOPES,
  type ChangeProposalDto,
  type MaskedMcpTokenDto,
  type McpScope,
} from "@/modules/mcp/types";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";

interface AiControlPlaneProps {
  initialState: DashboardAiControlStateDto;
  role: WorkspaceRole;
}

const SCOPE_DESCRIPTIONS: Record<McpScope, string> = {
  "mcp:read": "Read workspace summary, offers, orders, and analytics",
  "mcp:draft": "Create and update draft offers and draft AutoDM flows only",
  "mcp:propose": "Stage ChangeProposals for human review (never mutates live state)",
  "agency:workspaces:read": "List accessible workspaces under agency membership",
  "agency:reports:read": "Read closed-window ROAS and revenue reports",
  "agency:approvals:write": "Remote approve low_risk_copy only (requires Owner opt-in)",
};

const PROPOSAL_STATUS_STYLES: Record<string, string> = {
  pending_approval: "border-amber-300 bg-amber-50 text-amber-900",
  applied: "border-verified/35 bg-verified-surface text-verified-ink",
  approved: "border-primary/30 bg-primary/10 text-primary",
  rejected: "border-red-200 bg-red-50 text-red-800",
};

const RISK_BADGE_STYLES: Record<string, string> = {
  low_risk_copy: "border-border bg-surface-subtle text-foreground",
  live_catalog: "border-amber-300 bg-amber-50 text-amber-900",
  live_flow_publish: "border-amber-300 bg-amber-50 text-amber-900",
  billing_sensitive: "border-red-200 bg-red-50 text-red-800",
};

function formatUtcTimestamp(raw: Date | string | null | undefined): string {
  if (!raw) return "—";
  const d = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function buildDefaultDemoTitle(currentTitle: string): string {
  const suffix = " (AI Copy Refresh)";
  if (currentTitle.endsWith(suffix)) {
    return currentTitle.slice(0, 120);
  }
  const maxBaseLen = Math.max(1, 120 - suffix.length);
  return `${currentTitle.slice(0, maxBaseLen).trimEnd()}${suffix}`;
}

function buildDefaultDemoDescription(currentDesc: string): string {
  const base = currentDesc.trim() || "Instant digital access with direct UPI & gateway checkout.";
  const suffix = " · Updated copy staged via WebMCP for human review.";
  if (base.endsWith(suffix)) {
    return base.slice(0, 1000);
  }
  const maxBaseLen = Math.max(1, 1000 - suffix.length);
  return `${base.slice(0, maxBaseLen).trimEnd()}${suffix}`;
}

function formatDiffEntries(
  beforeJson: Record<string, unknown>,
  afterJson: Record<string, unknown>
): Array<{ field: string; beforeVal: string; afterVal: string }> {
  return Object.keys(afterJson).map((field) => ({
    field,
    beforeVal:
      beforeJson[field] === undefined
        ? "—"
        : typeof beforeJson[field] === "string"
          ? beforeJson[field]
          : JSON.stringify(beforeJson[field]),
    afterVal:
      typeof afterJson[field] === "string"
        ? afterJson[field]
        : JSON.stringify(afterJson[field]),
  }));
}

export function AiControlPlane({ initialState, role }: AiControlPlaneProps) {
  const router = useRouter();
  const isOwner = role === "owner";
  const canManageTokens = role === "owner" || role === "agency_admin";
  const canStageOrReview = role !== "analyst";

  const workspaceId = initialState.summary.id;
  const workspaceHandle = initialState.summary.handle;

  const [tokens, setTokens] = useState<MaskedMcpTokenDto[]>(initialState.tokens);
  const [proposals, setProposals] = useState<ChangeProposalDto[]>(initialState.proposals);
  const [liveProducts, setLiveProducts] = useState<DashboardAiLiveProductDto[]>(
    initialState.liveProducts
  );
  const [webMcpTools, setWebMcpTools] = useState<WebMcpToolStatusDto[]>([]);

  // Mint token form state
  const [tokenLabel, setTokenLabel] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<McpScope[]>([
    "mcp:read",
    "mcp:draft",
    "mcp:propose",
  ]);
  const [allowLowRiskApprove, setAllowLowRiskApprove] = useState(false);
  const [mintedSecret, setMintedSecret] = useState<{
    tokenId: string;
    label: string;
    plaintextToken: string;
  } | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Manual WebMCP Stage Copy Proposal Demo form state
  const initialProduct = initialState.liveProducts[0] ?? null;
  const [demoProductId, setDemoProductId] = useState(initialProduct?.id ?? "");
  const [demoTitle, setDemoTitle] = useState(
    initialProduct ? buildDefaultDemoTitle(initialProduct.title) : ""
  );
  const [demoDesc, setDemoDesc] = useState(
    initialProduct ? buildDefaultDemoDescription(initialProduct.description) : ""
  );
  const [demoNotifyTelegram, setDemoNotifyTelegram] = useState(true);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const tokenLabelId = useId();
  const allowLowRiskId = useId();
  const demoProductSelectId = useId();
  const demoTitleId = useId();
  const demoDescId = useId();
  const demoNotifyId = useId();
  const tokensTableCaptionId = useId();
  const proposalsTableCaptionId = useId();

  const pendingProposalsCount = useMemo(
    () => proposals.filter((p) => p.status === "pending_approval").length,
    [proposals]
  );

  const activeTokensCount = useMemo(
    () => tokens.filter((t) => t.revokedAt === null).length,
    [tokens]
  );

  const selectedDemoProduct = useMemo(
    () => liveProducts.find((p) => p.id === demoProductId) ?? liveProducts[0] ?? null,
    [liveProducts, demoProductId]
  );

  const webMcpSupported = webMcpTools.some((tool) => tool.state.supported);
  const registeredToolsCount = webMcpTools.filter((tool) => tool.state.registered).length;

  useEffect(() => {
    setTokens(initialState.tokens);
  }, [initialState.tokens]);

  useEffect(() => {
    setProposals(initialState.proposals);
  }, [initialState.proposals]);

  useEffect(() => {
    setLiveProducts(initialState.liveProducts);
    if (initialState.liveProducts.length === 0) {
      setDemoProductId("");
      setDemoTitle("");
      setDemoDesc("");
      return;
    }
    const stillValid = demoProductId
      ? initialState.liveProducts.find((p) => p.id === demoProductId)
      : undefined;
    if (!stillValid) {
      const next = initialState.liveProducts[0];
      setDemoProductId(next.id);
      setDemoTitle(buildDefaultDemoTitle(next.title));
      setDemoDesc(buildDefaultDemoDescription(next.description));
    }
  }, [initialState.liveProducts, demoProductId]);

  const handleProposalStagedFromBridge = useCallback((staged: ChangeProposalDto) => {
    setProposals((prev) => [staged, ...prev.filter((item) => item.id !== staged.id)]);
    setStatusMsg(
      `WebMCP staged proposal ${staged.id} (${staged.targetEntity}) for human review.`
    );
  }, []);

  function toggleScope(scope: McpScope) {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((item) => item !== scope) : [...prev, scope]
    );
  }

  function handleDemoProductChange(nextId: string) {
    setDemoProductId(nextId);
    const matched = liveProducts.find((p) => p.id === nextId);
    if (matched) {
      setDemoTitle(buildDefaultDemoTitle(matched.title));
      setDemoDesc(buildDefaultDemoDescription(matched.description));
    }
  }

  async function handleMintToken(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManageTokens || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setCopiedSecret(false);

    if (selectedScopes.length === 0) {
      setErrorMsg("Select at least one MCP scope before minting a token.");
      return;
    }

    setBusyAction("mint-token");
    try {
      const res = await mintMcpTokenAction(workspaceId, {
        label: tokenLabel.trim(),
        scopes: selectedScopes,
        allowLowRiskApprove: isOwner ? allowLowRiskApprove : false,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setTokens((prev) => [res.data.token, ...prev]);
      setMintedSecret({
        tokenId: res.data.token.id,
        label: res.data.token.label,
        plaintextToken: res.data.plaintextToken,
      });
      setTokenLabel("");
      setAllowLowRiskApprove(false);
      setStatusMsg(
        `Minted MCP token "${res.data.token.label}". Copy it now — it will never be shown again.`
      );
      router.refresh();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Failed to mint MCP token.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopyMintedSecret() {
    if (!mintedSecret || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(mintedSecret.plaintextToken);
      setCopiedSecret(true);
    } catch {
      setErrorMsg("Clipboard write unavailable; copy the Bearer token manually.");
    }
  }

  async function handleRevokeToken(token: MaskedMcpTokenDto) {
    if (!canManageTokens || busyAction || token.revokedAt !== null) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction(`revoke:${token.id}`);

    try {
      const res = await revokeMcpTokenAction(workspaceId, token.id);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setTokens((prev) => prev.map((item) => (item.id === token.id ? res.data : item)));
      if (mintedSecret?.tokenId === token.id) {
        setMintedSecret(null);
      }
      setStatusMsg(`Revoked MCP token "${res.data.label}".`);
      router.refresh();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Failed to revoke MCP token.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleStageDemoProposal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canStageOrReview || !selectedDemoProduct || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction("stage-demo");

    try {
      const res = await stageWebMcpProposalAction(workspaceId, {
        targetEntity: "product_copy",
        targetId: selectedDemoProduct.id,
        beforeJson: {
          title: selectedDemoProduct.title,
          description: selectedDemoProduct.description,
        },
        afterJson: {
          title: demoTitle.trim(),
          description: demoDesc.trim(),
        },
        riskLevel: "low_risk_copy",
        notifyTelegram: demoNotifyTelegram,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setProposals((prev) => [res.data, ...prev]);
      setStatusMsg(
        `Staged WebMCP copy proposal ${res.data.id} for "${selectedDemoProduct.title}". Review and approve below.`
      );
      router.refresh();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Failed to stage copy proposal.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleApproveProposal(proposal: ChangeProposalDto) {
    if (!canStageOrReview || busyAction || proposal.status !== "pending_approval") return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction(`approve:${proposal.id}`);

    try {
      const res = await approveProposalAction(workspaceId, proposal.id);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setProposals((prev) => prev.map((item) => (item.id === proposal.id ? res.data : item)));

      if (res.data.targetEntity === "product_copy") {
        const nextTitle =
          typeof res.data.afterJson.title === "string" ? res.data.afterJson.title : undefined;
        const nextDesc =
          typeof res.data.afterJson.description === "string"
            ? res.data.afterJson.description
            : undefined;
        setLiveProducts((prev) =>
          prev.map((prod) =>
            prod.id === res.data.targetId
              ? {
                  ...prod,
                  ...(nextTitle !== undefined ? { title: nextTitle } : {}),
                  ...(nextDesc !== undefined ? { description: nextDesc } : {}),
                }
              : prod
          )
        );
      }

      setStatusMsg(`Approved & applied proposal ${proposal.id} to live storefront state.`);
      router.refresh();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Failed to approve proposal.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRejectProposal(proposal: ChangeProposalDto) {
    if (!canStageOrReview || busyAction || proposal.status !== "pending_approval") return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction(`reject:${proposal.id}`);

    try {
      const res = await rejectProposalAction(workspaceId, proposal.id);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setProposals((prev) => prev.map((item) => (item.id === proposal.id ? res.data : item)));
      setStatusMsg(`Rejected proposal ${proposal.id}. Live state was not modified.`);
      router.refresh();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Failed to reject proposal.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      <TapFlowWebMcpBridge
        workspaceId={workspaceId}
        summary={initialState.summary}
        liveProducts={liveProducts}
        pendingProposalsCount={pendingProposalsCount}
        role={role}
        onStatusChange={setWebMcpTools}
        onProposalStaged={handleProposalStagedFromBridge}
      />

      {/* Hero Summary Card */}
      <section className="rounded-3xl border border-border bg-background p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-muted-foreground">
              <Cpu className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span className="font-mono">@{workspaceHandle}</span>
              <span aria-hidden="true">·</span>
              <span>Remote MCP v2 &amp; Browser WebMCP</span>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              AI &amp; MCP Control Plane
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Mint scoped Bearer tokens for external MCP clients, inspect browser WebMCP tools,
              and review Dual Safe Gate ChangeProposals before anything touches live buyers.
            </p>
          </div>

          <dl className="flex flex-wrap gap-3">
            <div className="rounded-2xl border border-border bg-surface-subtle px-4 py-2.5">
              <dt className="text-[11px] font-medium text-muted-foreground">Active Tokens</dt>
              <dd className="font-mono text-lg font-semibold tabular-nums text-foreground">
                {activeTokensCount}
              </dd>
            </div>
            <div className="rounded-2xl border border-border bg-surface-subtle px-4 py-2.5">
              <dt className="text-[11px] font-medium text-muted-foreground">Pending Proposals</dt>
              <dd className="font-mono text-lg font-semibold tabular-nums text-foreground">
                {pendingProposalsCount}
              </dd>
            </div>
            <div className="rounded-2xl border border-border bg-surface-subtle px-4 py-2.5">
              <dt className="text-[11px] font-medium text-muted-foreground">Live Offers</dt>
              <dd className="font-mono text-lg font-semibold tabular-nums text-foreground">
                {liveProducts.length}
              </dd>
            </div>
            <div className="rounded-2xl border border-border bg-surface-subtle px-4 py-2.5">
              <dt className="text-[11px] font-medium text-muted-foreground">AutoDM Flows</dt>
              <dd className="font-mono text-lg font-semibold tabular-nums text-foreground">
                {initialState.flows.length}
              </dd>
            </div>
          </dl>
        </div>

        {role === "analyst" ? (
          <div
            role="status"
            data-testid="ai-analyst-readonly-banner"
            className="mt-4 flex items-center gap-2 rounded-2xl border border-border bg-surface-subtle px-4 py-3 text-xs text-muted-foreground"
          >
            <Lock className="h-4 w-4 shrink-0 text-foreground" aria-hidden="true" />
            <span>
              Read-only access for <span className="font-mono font-semibold">{role}</span>.{" "}
              <span className="font-mono font-semibold">editor</span>+ is required to stage or
              review proposals, and <span className="font-mono font-semibold">agency_admin</span>+
              is required to mint or revoke MCP tokens.
            </span>
          </div>
        ) : role === "editor" ? (
          <div
            role="note"
            className="mt-4 rounded-2xl border border-border bg-surface-subtle px-4 py-3 text-xs text-muted-foreground"
          >
            Role <span className="font-mono font-semibold">{role}</span> can stage WebMCP proposals
            and approve or reject proposals. Minting or revoking MCP Bearer tokens requires{" "}
            <span className="font-mono font-semibold">agency_admin</span> or{" "}
            <span className="font-mono font-semibold">owner</span>.
          </div>
        ) : null}

        {statusMsg ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 flex items-center gap-2 rounded-2xl border border-verified/35 bg-verified-surface px-4 py-3 text-xs font-medium text-verified-ink"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusMsg}</span>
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

      {/* Remote MCP Endpoint & Token Vault */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="min-w-0 space-y-4 rounded-3xl border border-border bg-background p-6 shadow-xs lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Mint MCP Bearer Token</span>
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Endpoint:{" "}
                <code className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                  POST /api/mcp
                </code>{" "}
                (Streamable HTTP + Bearer auth)
              </p>
            </div>
          </div>

          {mintedSecret ? (
            <div
              data-testid="minted-token-secret"
              role="status"
              aria-live="polite"
              className="space-y-3 rounded-2xl border border-verified/40 bg-verified-surface p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-verified-ink">
                    Token minted for &ldquo;{mintedSecret.label}&rdquo;
                  </p>
                  <p className="mt-0.5 text-[11px] text-verified-ink">
                    Shown once only — copy this Bearer token now. Only its SHA-256 hash is stored.
                  </p>
                </div>
              </div>
              <code className="block break-all rounded-xl border border-verified/30 bg-background px-3 py-2.5 font-mono text-xs text-foreground">
                {mintedSecret.plaintextToken}
              </code>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyMintedSecret}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
                >
                  {copiedSecret ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy Token</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setMintedSecret(null)}
                  className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ) : null}

          <form onSubmit={handleMintToken} className="space-y-4">
            <div>
              <label htmlFor={tokenLabelId} className="block text-xs font-semibold text-foreground">
                Token label
              </label>
              <input
                id={tokenLabelId}
                name="label"
                type="text"
                required
                maxLength={80}
                disabled={!canManageTokens || busyAction !== null}
                value={tokenLabel}
                onChange={(e) => setTokenLabel(e.target.value)}
                placeholder="Claude Desktop / Agency Ops"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 text-sm text-foreground disabled:opacity-60"
              />
            </div>

            <fieldset disabled={!canManageTokens || busyAction !== null} className="space-y-2">
              <legend className="text-xs font-semibold text-foreground">Allowed MCP Scopes</legend>
              <div className="space-y-1.5 rounded-2xl border border-border bg-surface-subtle p-3">
                {MCP_SCOPES.map((scope) => {
                  const checked = selectedScopes.includes(scope);
                  return (
                    <label
                      key={scope}
                      className="flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-xl px-2 py-1.5 text-xs hover:bg-background"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!canManageTokens || busyAction !== null}
                        onChange={() => toggleScope(scope)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-primary"
                      />
                      <span className="min-w-0">
                        <span className="block font-mono font-semibold text-foreground">
                          {scope}
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          {SCOPE_DESCRIPTIONS[scope]}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="rounded-2xl border border-border bg-surface-subtle p-3.5">
              <label
                htmlFor={allowLowRiskId}
                className="flex min-h-[44px] cursor-pointer items-start gap-2.5 text-xs"
              >
                <input
                  id={allowLowRiskId}
                  name="allowLowRiskApprove"
                  type="checkbox"
                  disabled={!isOwner || busyAction !== null}
                  checked={isOwner ? allowLowRiskApprove : false}
                  onChange={(e) => setAllowLowRiskApprove(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-primary disabled:opacity-50"
                />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                    <span>Allow remote low-risk copy approvals</span>
                    {!isOwner ? (
                      <span className="rounded-full border border-border bg-background px-2 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
                        Owner role required
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">
                    Dual Safe Gate opt-in: lets this token remotely apply{" "}
                    <span className="font-mono">low_risk_copy</span> proposals only. Pricing,
                    themes with branding removal, and live flow publishes still require human
                    approval.
                  </span>
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={!canManageTokens || busyAction !== null || selectedScopes.length === 0}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busyAction === "mint-token" ? "Minting Token..." : "Mint Token"}</span>
            </button>
          </form>
        </section>

        {/* Minted Tokens Inventory */}
        <section className="min-w-0 rounded-3xl border border-border bg-background p-6 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">Minted MCP Tokens</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Tokens are stored as SHA-256 digests and re-verify live workspace RBAC on every
                request.
              </p>
            </div>
            <Link
              href="/dashboard/channels"
              className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-surface-subtle px-4 text-xs font-semibold text-foreground transition-colors hover:bg-background"
            >
              Telegram Ops Vault
            </Link>
          </div>

          {tokens.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-border bg-surface-subtle p-6 text-center">
              <p className="text-sm font-semibold text-foreground">No MCP tokens minted yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Mint a scoped Bearer token to connect Claude, Cursor, or an agency automation
                client to <span className="font-mono">/api/mcp</span>.
              </p>
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-labelledby={tokensTableCaptionId}
              className="table-wrapper mt-4"
            >
              <table
                className="tf-data-table text-left text-xs"
                style={
                  {
                    "--label-1": '"Token"',
                    "--label-2": '"Scopes"',
                    "--label-3": '"Status"',
                    "--label-4": '"Actions"',
                  } as React.CSSProperties
                }
              >
                <caption id={tokensTableCaptionId} className="sr-only">
                  Workspace MCP Bearer tokens, scopes, status, and revocation controls
                </caption>
                <thead>
                  <tr className="border-b border-border bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <th scope="col" className="px-3 py-3">
                      Token
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Scopes
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Status
                    </th>
                    <th scope="col" className="px-3 py-3 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {tokens.map((token) => {
                    const isRevoked = token.revokedAt !== null;
                    return (
                      <tr key={token.id} className="align-top">
                        <th scope="row" className="px-3 py-3.5 font-normal text-foreground">
                          <p className="break-words font-semibold text-foreground">{token.label}</p>
                          <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                            {token.id}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {formatUtcTimestamp(token.createdAt)}
                          </p>
                          {token.allowLowRiskApprove ? (
                            <span className="mt-1 inline-flex items-center rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-primary">
                              allowLowRiskApprove
                            </span>
                          ) : null}
                        </th>

                        <td data-label="Scopes" className="px-3 py-3.5">
                          <div className="flex min-w-0 flex-wrap gap-1">
                            {token.scopes.map((scope) => (
                              <span
                                key={scope}
                                className="rounded-full border border-border bg-surface-subtle px-2 py-0.5 font-mono text-[10px] text-foreground"
                              >
                                {scope}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td data-label="Status" className="px-3 py-3.5">
                          {isRevoked ? (
                            <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-red-800">
                              Revoked
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full border border-verified/35 bg-verified-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-verified-ink">
                              Active
                            </span>
                          )}
                        </td>

                        <td data-label="Actions" className="px-3 py-3.5 text-right">
                          {!isRevoked ? (
                            <button
                              type="button"
                              disabled={!canManageTokens || busyAction !== null}
                              onClick={() => handleRevokeToken(token)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3.5 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                {busyAction === `revoke:${token.id}` ? "Revoking..." : "Revoke"}
                              </span>
                            </button>
                          ) : (
                            <span className="font-mono text-[11px] text-muted-foreground">
                              Revoked {formatUtcTimestamp(token.revokedAt)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* In-Page AI & WebMCP Inspector + Stage Copy Proposal Demo */}
      <section className="rounded-3xl border border-border bg-background p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-base font-semibold text-foreground">
                In-Page AI &amp; WebMCP Inspector
              </h2>
              <span
                data-testid="webmcp-support-status"
                className={
                  webMcpSupported
                    ? "rounded-full border border-verified/35 bg-verified-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-verified-ink"
                    : "rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground"
                }
              >
                {webMcpSupported
                  ? `WebMCP Supported · ${registeredToolsCount}/3 Registered`
                  : "WebMCP Browser API Not Detected (In-Page Demo Active)"}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Imperative tools mount safely via <span className="font-mono">useWebMCP</span> (
              <span className="font-mono">document.modelContext</span>). Declarative Shadow Dry-Run
              agentic form is also exposed on{" "}
              <Link
                href="/dashboard/automations"
                className="font-semibold text-primary underline underline-offset-2"
              >
                Automations Studio
              </Link>
              .
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-3 lg:col-span-6">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Registered Imperative WebMCP Tools
            </h3>
            <ul className="space-y-2.5">
              {webMcpTools.map((tool) => (
                <li
                  key={tool.name}
                  className="rounded-2xl border border-border bg-surface-subtle p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="break-all font-mono text-xs font-semibold text-foreground">
                      {tool.name}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full border border-border bg-background px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground">
                        {tool.readOnly ? "readOnlyHint" : "consequentialHint"}
                      </span>
                      <span
                        className={
                          tool.state.registered
                            ? "rounded-full border border-verified/35 bg-verified-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-verified-ink"
                            : "rounded-full border border-border bg-background px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                        }
                      >
                        {!tool.enabled
                          ? "disabled (analyst)"
                          : tool.state.registered
                            ? "registered"
                            : tool.state.supported
                              ? "pending"
                              : "standby"}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">{tool.description}</p>
                  {tool.state.error ? (
                    <p className="mt-1 text-[11px] font-medium text-red-700">
                      Registration error: {tool.state.error.message}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>

          <div className="min-w-0 rounded-2xl border border-border bg-surface-subtle p-5 lg:col-span-6">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-primary" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-foreground">
                Draft Live Offer Copy Proposal
              </h3>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Stages a <span className="font-mono">webmcp</span> ChangeProposal against a published
              offer without altering live copy until approved below or in Telegram Ops.
            </p>

            {liveProducts.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-border bg-background p-4 text-xs text-muted-foreground">
                No published offers found in this workspace.{" "}
                <Link
                  href="/dashboard/storefront"
                  className="font-semibold text-primary underline underline-offset-2"
                >
                  Publish an offer in Storefront Studio
                </Link>{" "}
                to stage a live copy proposal.
              </div>
            ) : (
              <form onSubmit={handleStageDemoProposal} className="mt-4 space-y-3.5">
                <div>
                  <label
                    htmlFor={demoProductSelectId}
                    className="block text-xs font-semibold text-foreground"
                  >
                    Target published offer
                  </label>
                  <select
                    id={demoProductSelectId}
                    name="targetId"
                    disabled={!canStageOrReview || busyAction !== null}
                    value={selectedDemoProduct?.id ?? ""}
                    onChange={(e) => handleDemoProductChange(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground disabled:opacity-60"
                  >
                    {liveProducts.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.title} ({formatMinorCurrency(product.priceMinor, product.currency)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={demoTitleId}
                    className="block text-xs font-semibold text-foreground"
                  >
                    Proposed offer title
                  </label>
                  <input
                    id={demoTitleId}
                    name="proposedTitle"
                    type="text"
                    required
                    maxLength={120}
                    disabled={!canStageOrReview || busyAction !== null}
                    value={demoTitle}
                    onChange={(e) => setDemoTitle(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground disabled:opacity-60"
                  />
                </div>

                <div>
                  <label
                    htmlFor={demoDescId}
                    className="block text-xs font-semibold text-foreground"
                  >
                    Proposed offer description
                  </label>
                  <textarea
                    id={demoDescId}
                    name="proposedDescription"
                    rows={2}
                    maxLength={1000}
                    disabled={!canStageOrReview || busyAction !== null}
                    value={demoDesc}
                    onChange={(e) => setDemoDesc(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground disabled:opacity-60"
                  />
                </div>

                <label
                  htmlFor={demoNotifyId}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-medium text-foreground"
                >
                  <input
                    id={demoNotifyId}
                    type="checkbox"
                    disabled={!canStageOrReview || busyAction !== null}
                    checked={demoNotifyTelegram}
                    onChange={(e) => setDemoNotifyTelegram(e.target.checked)}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span>Dispatch Telegram Ops inline approval alert (when connected)</span>
                </label>

                <button
                  type="submit"
                  disabled={!canStageOrReview || busyAction !== null}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {busyAction === "stage-demo"
                      ? "Staging Copy Proposal..."
                      : "Stage Copy Proposal Demo"}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Dual Safe Gate Proposals Review Queue */}
      <section className="rounded-3xl border border-border bg-background p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>AI Change Proposals (Dual Safe Gate)</span>
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              All remote MCP and WebMCP mutations land here first. Approve to apply atomically with
              optimistic concurrency checks, or reject with zero side effects.
            </p>
          </div>
          <span className="rounded-full border border-border bg-surface-subtle px-3 py-1 font-mono text-xs text-foreground">
            {pendingProposalsCount} pending / {proposals.length} total
          </span>
        </div>

        {proposals.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-border bg-surface-subtle p-8 text-center">
            <p className="text-sm font-semibold text-foreground">No AI change proposals yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Stage a copy proposal using the Inspector demo above, a WebMCP browser agent, or an
              authenticated Remote MCP client.
            </p>
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={proposalsTableCaptionId}
            className="table-wrapper mt-4"
          >
            <table
              className="tf-data-table text-left text-xs"
              style={
                {
                  "--label-1": '"Target & Source"',
                  "--label-2": '"Proposed Diff"',
                  "--label-3": '"Status"',
                  "--label-4": '"Actions"',
                } as React.CSSProperties
              }
            >
              <caption id={proposalsTableCaptionId} className="sr-only">
                Staged AI change proposals with before/after diffs and human approval actions
              </caption>
              <thead>
                <tr className="border-b border-border bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <th scope="col" className="px-3 py-3">
                    Target &amp; Source
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Proposed Diff
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {proposals.map((proposal) => {
                  const statusBadge =
                    PROPOSAL_STATUS_STYLES[proposal.status] ??
                    "border-border bg-surface-subtle text-foreground";
                  const riskBadge =
                    RISK_BADGE_STYLES[proposal.riskLevel] ??
                    "border-border bg-surface-subtle text-foreground";
                  const diffRows = formatDiffEntries(proposal.beforeJson, proposal.afterJson);
                  const isPending = proposal.status === "pending_approval";

                  return (
                    <tr key={proposal.id} className="align-top">
                      <th scope="row" className="px-3 py-3.5 font-normal text-foreground">
                        <p className="font-mono text-xs font-semibold text-foreground">
                          {proposal.targetEntity}
                        </p>
                        <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                          {proposal.targetId}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <span className="rounded-full border border-border bg-surface-subtle px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground">
                            {proposal.actorType}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${riskBadge}`}
                          >
                            {proposal.riskLevel !== "low_risk_copy" ? (
                              <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                            ) : null}
                            <span>{proposal.riskLevel}</span>
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                          {proposal.id} · {formatUtcTimestamp(proposal.createdAt)}
                        </p>
                      </th>

                      <td data-label="Proposed Diff" className="px-3 py-3.5">
                        <ul className="w-full min-w-0 space-y-2 text-left sm:max-w-sm">
                          {diffRows.map((diff) => (
                            <li
                              key={diff.field}
                              className="rounded-xl border border-border bg-surface-subtle p-2.5"
                            >
                              <p className="font-mono text-[10px] font-semibold text-muted-foreground">
                                {diff.field}
                              </p>
                              <p className="mt-0.5 break-words text-[11px] text-muted-foreground line-through">
                                {diff.beforeVal}
                              </p>
                              <p className="mt-0.5 break-words text-xs font-medium text-foreground">
                                {diff.afterVal}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </td>

                      <td data-label="Status" className="px-3 py-3.5">
                        <div className="space-y-1 text-left">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${statusBadge}`}
                          >
                            {proposal.status}
                          </span>
                          {proposal.reviewedByUserId ? (
                            <p className="break-all font-mono text-[10px] text-muted-foreground">
                              By {proposal.reviewedByUserId}
                            </p>
                          ) : null}
                        </div>
                      </td>

                      <td data-label="Actions" className="px-3 py-3.5 text-right">
                        {isPending ? (
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={!canStageOrReview || busyAction !== null}
                              onClick={() => handleApproveProposal(proposal)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                {busyAction === `approve:${proposal.id}`
                                  ? "Applying..."
                                  : "Approve & Apply"}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={!canStageOrReview || busyAction !== null}
                              onClick={() => handleRejectProposal(proposal)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3.5 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                {busyAction === `reject:${proposal.id}`
                                  ? "Rejecting..."
                                  : "Reject"}
                              </span>
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono text-[11px] text-muted-foreground">
                            Reviewed
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
