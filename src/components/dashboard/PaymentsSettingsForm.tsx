"use client";

import { CheckCircle2, Lock, ShieldCheck, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { FormEvent, useId, useState } from "react";
import {
  savePaymentRailAction,
  saveWorkspaceTaxProfileAction,
} from "@/modules/commerce/actions";
import type {
  DashboardPaymentRailDto,
  DashboardPaymentsStateDto,
} from "@/modules/commerce/dashboard-queries";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";

interface PaymentsSettingsFormProps {
  initialState: DashboardPaymentsStateDto;
  role: WorkspaceRole;
}

type GatewayRailOption = "razorpay_byo" | "cashfree_byo" | "stripe_byo";

const GATEWAY_OPTIONS: ReadonlyArray<{ value: GatewayRailOption; label: string }> = [
  { value: "razorpay_byo", label: "Razorpay BYO" },
  { value: "cashfree_byo", label: "Cashfree BYO" },
  { value: "stripe_byo", label: "Stripe BYO" },
];

export function PaymentsSettingsForm({ initialState, role }: PaymentsSettingsFormProps) {
  const router = useRouter();
  const canManagePayments = role === "owner" || role === "agency_admin";

  const [rails, setRails] = useState<DashboardPaymentRailDto[]>(initialState.rails);

  const upiRail = rails.find((r) => r.railType === "upi_direct");
  const sandboxRail = rails.find((r) => r.railType === "sandbox_test");
  const initialGateway =
    rails.find(
      (r) =>
        r.railType === "razorpay_byo" ||
        r.railType === "cashfree_byo" ||
        r.railType === "stripe_byo"
    ) ?? null;

  const [upiId, setUpiId] = useState(upiRail?.publicConfigJson.upiId ?? "");
  const [upiName, setUpiName] = useState(
    upiRail?.publicConfigJson.upiName ?? initialState.workspace.displayName
  );
  const [upiLive, setUpiLive] = useState(upiRail ? upiRail.isLive : true);
  const [upiDefault, setUpiDefault] = useState(upiRail ? upiRail.isDefault : true);

  const [sandboxLive, setSandboxLive] = useState(sandboxRail ? sandboxRail.isLive : false);
  const [sandboxDefault, setSandboxDefault] = useState(
    sandboxRail ? sandboxRail.isDefault : false
  );

  const [gatewayRailType, setGatewayRailType] = useState<GatewayRailOption>(
    (initialGateway?.railType as GatewayRailOption | undefined) ?? "razorpay_byo"
  );
  const selectedGatewayRail = rails.find((r) => r.railType === gatewayRailType);
  const [gatewayKeyId, setGatewayKeyId] = useState(
    selectedGatewayRail?.publicConfigJson.keyId ?? ""
  );
  const [gatewaySecret, setGatewaySecret] = useState("");
  const [gatewayWebhookSecret, setGatewayWebhookSecret] = useState("");
  const [gatewayLive, setGatewayLive] = useState(
    selectedGatewayRail ? selectedGatewayRail.isLive : true
  );
  const [gatewayDefault, setGatewayDefault] = useState(
    selectedGatewayRail ? selectedGatewayRail.isDefault : false
  );

  const [legalName, setLegalName] = useState(
    initialState.workspace.taxProfileJson?.legalName ?? initialState.workspace.displayName
  );
  const [gstin, setGstin] = useState(initialState.workspace.taxProfileJson?.gstin ?? "");
  const [stateCode, setStateCode] = useState(
    initialState.workspace.taxProfileJson?.stateCode ?? ""
  );

  const [busySection, setBusySection] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const upiIdInputId = useId();
  const upiNameInputId = useId();
  const gatewayTypeId = useId();
  const gatewayKeyIdField = useId();
  const gatewaySecretField = useId();
  const gatewayWebhookField = useId();
  const legalNameField = useId();
  const gstinField = useId();
  const stateCodeField = useId();

  function upsertLocalRail(saved: DashboardPaymentRailDto) {
    setRails((prev) => {
      const next = prev.map((item) =>
        saved.isDefault ? { ...item, isDefault: false } : item
      );
      const exists = next.some((item) => item.railType === saved.railType);
      if (exists) {
        return next.map((item) => (item.railType === saved.railType ? saved : item));
      }
      return [saved, ...next];
    });
  }

  function handleGatewayTypeChange(nextType: GatewayRailOption) {
    setGatewayRailType(nextType);
    const match = rails.find((r) => r.railType === nextType);
    setGatewayKeyId(match?.publicConfigJson.keyId ?? "");
    setGatewaySecret("");
    setGatewayWebhookSecret("");
    setGatewayLive(match ? match.isLive : true);
    setGatewayDefault(match ? match.isDefault : false);
  }

  async function handleSaveUpi(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManagePayments || busySection) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusySection("upi");

    try {
      const res = await savePaymentRailAction(initialState.workspace.id, {
        railType: "upi_direct",
        upiId: upiId.trim(),
        upiName: upiName.trim(),
        isLive: upiLive,
        isDefault: upiDefault,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      upsertLocalRail({ ...res.data, createdAt: new Date() });
      setStatusMsg("Direct UPI settings saved.");
      router.refresh();
    } finally {
      setBusySection(null);
    }
  }

  async function handleSaveSandbox(nextLive: boolean, nextDefault: boolean) {
    if (!canManagePayments || busySection) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusySection("sandbox");

    try {
      const res = await savePaymentRailAction(initialState.workspace.id, {
        railType: "sandbox_test",
        isLive: nextLive,
        isDefault: nextDefault,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setSandboxLive(res.data.isLive);
      setSandboxDefault(res.data.isDefault);
      upsertLocalRail({ ...res.data, createdAt: new Date() });
      setStatusMsg(
        res.data.isLive ? "Sandbox test rail enabled." : "Sandbox test rail paused."
      );
      router.refresh();
    } finally {
      setBusySection(null);
    }
  }

  async function handleSaveGateway(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManagePayments || busySection) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusySection("gateway");

    try {
      const res = await savePaymentRailAction(initialState.workspace.id, {
        railType: gatewayRailType,
        keyId: gatewayKeyId.trim(),
        secret: gatewaySecret.trim() || undefined,
        webhookSecret: gatewayWebhookSecret.trim() || undefined,
        isLive: gatewayLive,
        isDefault: gatewayDefault,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setGatewaySecret("");
      setGatewayWebhookSecret("");
      upsertLocalRail({ ...res.data, createdAt: new Date() });
      setStatusMsg(`${res.data.label} saved with AES-256-GCM encryption.`);
      router.refresh();
    } finally {
      setBusySection(null);
    }
  }

  async function handleSaveTaxProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManagePayments || busySection) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusySection("tax");

    try {
      const res = await saveWorkspaceTaxProfileAction(initialState.workspace.id, {
        legalName: legalName.trim(),
        gstin: gstin.trim().toUpperCase(),
        stateCode: stateCode.trim().toUpperCase(),
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setGstin(res.data.taxProfileJson.gstin ?? "");
      setStateCode(res.data.taxProfileJson.stateCode ?? "");
      setLegalName(res.data.taxProfileJson.legalName ?? "");
      setStatusMsg("Business GST & tax profile saved.");
      router.refresh();
    } finally {
      setBusySection(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-border bg-background p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-muted-foreground">
              <Wallet className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>0% TapFlow Platform Fee · Direct Settlement</span>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Payments &amp; Tax Settings
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Configure Direct UPI, Sandbox instant testing, encrypted BYO payment gateways, and
              supplier GST invoice metadata for{" "}
              <span className="font-mono font-semibold text-foreground">
                @{initialState.workspace.handle}
              </span>
              .
            </p>
          </div>
        </div>

        {!canManagePayments ? (
          <div
            role="note"
            className="mt-4 rounded-2xl border border-border bg-surface-subtle px-4 py-3 text-xs text-muted-foreground"
          >
            Your workspace role is <span className="font-mono font-semibold">{role}</span>. Only{" "}
            <span className="font-mono font-semibold">owner</span> or{" "}
            <span className="font-mono font-semibold">agency_admin</span> members can modify
            payment rails or tax settings.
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

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Direct UPI Card */}
        <section className="rounded-3xl border border-border bg-background p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-foreground">Direct UPI (0% Fee)</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Generate amount-locked UPI QR codes &amp; verify buyer 12-digit UTR proofs.
              </p>
            </div>
            {upiRail?.isLive ? (
              <span className="rounded-full bg-verified-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-verified-ink">
                Live
              </span>
            ) : null}
          </div>

          <form onSubmit={handleSaveUpi} className="mt-4 space-y-4">
            <div>
              <label htmlFor={upiIdInputId} className="block text-xs font-semibold text-foreground">
                UPI ID (VPA)
              </label>
              <input
                id={upiIdInputId}
                name="upiId"
                type="text"
                disabled={!canManagePayments}
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="creator@okaxis"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 font-mono text-sm text-foreground disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor={upiNameInputId}
                className="block text-xs font-semibold text-foreground"
              >
                Payee Display Name
              </label>
              <input
                id={upiNameInputId}
                name="upiName"
                type="text"
                disabled={!canManagePayments}
                value={upiName}
                onChange={(e) => setUpiName(e.target.value)}
                placeholder="Rohan Fitness Studio"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 text-sm text-foreground disabled:opacity-60"
              />
            </div>

            <div className="flex flex-wrap gap-4">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  disabled={!canManagePayments}
                  checked={upiLive}
                  onChange={(e) => setUpiLive(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <span>Enable on storefront</span>
              </label>

              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  disabled={!canManagePayments}
                  checked={upiDefault}
                  onChange={(e) => setUpiDefault(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <span>Default rail</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={!canManagePayments || busySection !== null}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
            >
              {busySection === "upi" ? "Saving Direct UPI..." : "Save Direct UPI"}
            </button>
          </form>
        </section>

        {/* Business Tax & GST Profile Card */}
        <section className="rounded-3xl border border-border bg-background p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-foreground">Business Tax / GST Profile</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Used to compute CGST+SGST (intra-state) vs IGST (inter-state) on buyer invoices.
              </p>
            </div>
            {initialState.workspace.taxProfileJson?.stateCode ? (
              <span className="rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                State: {initialState.workspace.taxProfileJson.stateCode}
              </span>
            ) : null}
          </div>

          <form onSubmit={handleSaveTaxProfile} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor={legalNameField}
                className="block text-xs font-semibold text-foreground"
              >
                Legal Business Name
              </label>
              <input
                id={legalNameField}
                name="legalName"
                type="text"
                disabled={!canManagePayments}
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="Ananya Studio LLP"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 text-sm text-foreground disabled:opacity-60"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={gstinField}
                  className="block text-xs font-semibold text-foreground"
                >
                  GSTIN (15-char, optional)
                </label>
                <input
                  id={gstinField}
                  name="gstin"
                  type="text"
                  maxLength={15}
                  disabled={!canManagePayments}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="29ABCDE1234F1Z5"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 font-mono text-sm uppercase text-foreground disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor={stateCodeField}
                  className="block text-xs font-semibold text-foreground"
                >
                  Supplier State Code (2-letter)
                </label>
                <input
                  id={stateCodeField}
                  name="stateCode"
                  type="text"
                  maxLength={2}
                  disabled={!canManagePayments}
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                  placeholder="KA"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 font-mono text-sm uppercase text-foreground disabled:opacity-60"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={!canManagePayments || busySection !== null}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
            >
              {busySection === "tax" ? "Saving Tax Profile..." : "Save Tax Profile"}
            </button>
          </form>
        </section>

        {/* BYO Gateway Encrypted Vault Card */}
        <section className="rounded-3xl border border-border bg-background p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-foreground">BYO Payment Gateway</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Bring your own Razorpay, Cashfree, or Stripe credentials stored with AES-256-GCM.
              </p>
            </div>
            {selectedGatewayRail?.hasSecret ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-verified/30 bg-verified-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-verified-ink">
                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Secret Saved (AES-256-GCM)</span>
              </span>
            ) : null}
          </div>

          <form onSubmit={handleSaveGateway} className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={gatewayTypeId}
                  className="block text-xs font-semibold text-foreground"
                >
                  Gateway Provider
                </label>
                <select
                  id={gatewayTypeId}
                  name="railType"
                  disabled={!canManagePayments}
                  value={gatewayRailType}
                  onChange={(e) => handleGatewayTypeChange(e.target.value as GatewayRailOption)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 text-sm text-foreground disabled:opacity-60"
                >
                  {GATEWAY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor={gatewayKeyIdField}
                  className="block text-xs font-semibold text-foreground"
                >
                  Public Key ID
                </label>
                <input
                  id={gatewayKeyIdField}
                  name="keyId"
                  type="text"
                  disabled={!canManagePayments}
                  value={gatewayKeyId}
                  onChange={(e) => setGatewayKeyId(e.target.value)}
                  placeholder="rzp_live_..."
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 font-mono text-sm text-foreground disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={gatewaySecretField}
                  className="block text-xs font-semibold text-foreground"
                >
                  API Key Secret
                </label>
                <input
                  id={gatewaySecretField}
                  name="secret"
                  type="password"
                  autoComplete="off"
                  disabled={!canManagePayments}
                  value={gatewaySecret}
                  onChange={(e) => setGatewaySecret(e.target.value)}
                  placeholder={selectedGatewayRail?.hasSecret ? "•••••••••••• (leave blank to keep)" : "Enter API secret"}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 font-mono text-sm text-foreground disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor={gatewayWebhookField}
                  className="block text-xs font-semibold text-foreground"
                >
                  Webhook Signing Secret
                </label>
                <input
                  id={gatewayWebhookField}
                  name="webhookSecret"
                  type="password"
                  autoComplete="off"
                  disabled={!canManagePayments}
                  value={gatewayWebhookSecret}
                  onChange={(e) => setGatewayWebhookSecret(e.target.value)}
                  placeholder={selectedGatewayRail?.hasSecret ? "•••••••••••• (leave blank to keep)" : "whsec_..."}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 font-mono text-sm text-foreground disabled:opacity-60"
                />
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface-subtle px-3.5 py-2.5">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Webhook Endpoint Path
              </p>
              <p className="mt-0.5 break-all font-mono text-xs text-foreground">
                /api/webhooks/payments/{gatewayRailType}/{initialState.workspace.id}
              </p>
            </div>

            <div className="flex flex-wrap gap-4">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  disabled={!canManagePayments}
                  checked={gatewayLive}
                  onChange={(e) => setGatewayLive(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <span>Enable on storefront</span>
              </label>

              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  disabled={!canManagePayments}
                  checked={gatewayDefault}
                  onChange={(e) => setGatewayDefault(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <span>Default rail</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={!canManagePayments || busySection !== null}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
            >
              {busySection === "gateway" ? "Encrypting & Saving..." : "Save BYO Gateway"}
            </button>
          </form>
        </section>

        {/* Sandbox Instant Test Rail Card */}
        <section className="rounded-3xl border border-border bg-background p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-foreground">Sandbox Instant Test Rail</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Simulate instant paid checkouts in staging without real money movement.
              </p>
            </div>
            <span
              className={
                sandboxLive
                  ? "rounded-full bg-verified-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-verified-ink"
                  : "rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground"
              }
            >
              {sandboxLive ? "Active" : "Paused"}
            </span>
          </div>

          <div className="mt-4 rounded-2xl border border-border bg-surface-subtle p-4 text-xs leading-relaxed text-muted-foreground">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p>
                Sandbox orders settle immediately through{" "}
                <span className="font-mono text-foreground">/api/checkout/sandbox-confirm</span>{" "}
                in non-production environments to verify GST invoices, splits, and buyer portal
                downloads.
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={!canManagePayments || busySection !== null}
              onClick={() => handleSaveSandbox(!sandboxLive, sandboxDefault)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-border bg-surface-subtle px-5 text-xs font-semibold text-foreground transition-colors hover:bg-background disabled:opacity-50"
            >
              {sandboxLive ? "Pause Sandbox Rail" : "Enable Sandbox Rail"}
            </button>

            {sandboxLive && !sandboxDefault ? (
              <button
                type="button"
                disabled={!canManagePayments || busySection !== null}
                onClick={() => handleSaveSandbox(true, true)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-border bg-background px-5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-50"
              >
                Set Sandbox as Default
              </button>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
