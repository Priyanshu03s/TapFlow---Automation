"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useWebMCP, type WebMCPState } from "use-webmcp-tool";
import type { WebMCP } from "webmcp-types";
import { z } from "zod";
import { stageWebMcpProposalAction } from "@/modules/mcp/actions";
import type {
  DashboardAiLiveProductDto,
  DashboardAiSummaryWithRoleDto,
} from "@/modules/mcp/dashboard-queries";
import {
  PROPOSAL_RISK_LEVELS,
  PROPOSAL_TARGET_ENTITIES,
  type ChangeProposalDto,
} from "@/modules/mcp/types";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";

export interface WebMcpToolStatusDto {
  name: string;
  description: string;
  readOnly: boolean;
  enabled: boolean;
  state: WebMCPState;
}

export interface TapFlowWebMcpBridgeProps {
  workspaceId: string;
  summary: DashboardAiSummaryWithRoleDto;
  liveProducts: DashboardAiLiveProductDto[];
  pendingProposalsCount: number;
  role: WorkspaceRole;
  onStatusChange?: (tools: WebMcpToolStatusDto[]) => void;
  onProposalStaged?: (proposal: ChangeProposalDto) => void;
}

const THEME_PRESETS = [
  "studio_paper",
  "minimal_mono",
  "sandstone_warm",
  "midnight_slate",
] as const;

const THEME_LAYOUTS = ["list", "bento_pro"] as const;

const GET_CONTEXT_INPUT_SCHEMA = {
  type: "object",
  properties: {},
  additionalProperties: false,
} as const;

const STAGE_PROPOSAL_INPUT_SCHEMA = {
  type: "object",
  properties: {
    targetEntity: {
      type: "string",
      enum: [...PROPOSAL_TARGET_ENTITIES],
      description: "Target entity type to stage a change proposal for.",
    },
    targetId: {
      type: "string",
      minLength: 1,
      maxLength: 128,
      description: "ID of the target workspace, product, or automation flow.",
    },
    beforeJson: {
      type: "object",
      description: "Baseline field values matching current live state.",
    },
    afterJson: {
      type: "object",
      description: "Proposed field updates awaiting human approval.",
    },
    riskLevel: {
      type: "string",
      enum: [...PROPOSAL_RISK_LEVELS],
      description: "Risk tier for Dual Safe Gate review.",
    },
    notifyTelegram: {
      type: "boolean",
      description: "Whether to send a Telegram Ops approval card if connected.",
    },
  },
  required: ["targetEntity", "targetId", "beforeJson", "afterJson", "riskLevel"],
  additionalProperties: false,
} as const;

const PREVIEW_THEME_INPUT_SCHEMA = {
  type: "object",
  properties: {
    preset: {
      type: "string",
      enum: [...THEME_PRESETS],
      description: "Candidate storefront palette preset.",
    },
    layout: {
      type: "string",
      enum: [...THEME_LAYOUTS],
      description: "Candidate storefront layout mode.",
    },
  },
  additionalProperties: false,
} as const;

const READ_ONLY_ANNOTATIONS: WebMCP.ToolAnnotations = {
  readOnlyHint: true,
};

const CONSEQUENTIAL_WRITE_ANNOTATIONS: WebMCP.ToolAnnotations = {
  readOnlyHint: false,
  consequentialHint: true,
};

const GetDashboardContextArgsSchema = z.strictObject({});

const StageProposalArgsSchema = z.strictObject({
  targetEntity: z.enum(PROPOSAL_TARGET_ENTITIES),
  targetId: z.string().trim().min(1, "targetId is required").max(128, "targetId is too long"),
  beforeJson: z.record(z.string(), z.unknown()),
  afterJson: z.record(z.string(), z.unknown()),
  riskLevel: z.enum(PROPOSAL_RISK_LEVELS),
  notifyTelegram: z.boolean().optional(),
});

const PreviewThemeDiffArgsSchema = z.strictObject({
  preset: z.enum(THEME_PRESETS).optional(),
  layout: z.enum(THEME_LAYOUTS).optional(),
});

const TOOL_DESCRIPTIONS = {
  getContext:
    "Return non-secret TapFlow workspace summary (handle, displayName, planTier, role), published offers, and pending AI proposal count.",
  stageProposal:
    "Stage a validated WebMCP ChangeProposal (actorType='webmcp') in pending_approval status without mutating live state.",
  previewThemeDiff:
    "Preview a non-mutating before/after storefront theme preset and layout diff against the active workspace.",
} as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Registers TapFlow's lifecycle-managed WebMCP browser tools via the official `useWebMCP` hook.
 */
export function TapFlowWebMcpBridge({
  workspaceId,
  summary,
  liveProducts,
  pendingProposalsCount,
  role,
  onStatusChange,
  onProposalStaged,
}: TapFlowWebMcpBridgeProps) {
  const router = useRouter();
  const canStageProposals = role !== "analyst";

  const onStatusChangeRef = useRef(onStatusChange);
  const onProposalStagedRef = useRef(onProposalStaged);

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
    onProposalStagedRef.current = onProposalStaged;
  });

  const getContextState = useWebMCP<Record<string, unknown>, unknown>({
    name: "tapflow_get_dashboard_context",
    description: TOOL_DESCRIPTIONS.getContext,
    inputSchema: GET_CONTEXT_INPUT_SCHEMA,
    annotations: READ_ONLY_ANNOTATIONS,
    execute: (rawArgs, { signal }) => {
      if (signal.aborted) {
        return { error: "Tool execution was aborted" };
      }

      const candidate = rawArgs === undefined ? {} : rawArgs;
      if (!isPlainObject(candidate)) {
        return { error: "Invalid arguments: expected an empty object" };
      }
      const parsed = GetDashboardContextArgsSchema.safeParse(candidate);
      if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message ?? "Unexpected arguments provided" };
      }

      return {
        workspace: {
          id: summary.id,
          handle: summary.handle,
          displayName: summary.displayName,
          planTier: summary.planTier,
          role,
        },
        liveOffers: liveProducts.map((product) => ({
          id: product.id,
          title: product.title,
          slug: product.slug,
          priceMinor: product.priceMinor,
          currency: product.currency,
        })),
        pendingProposalsCount,
      };
    },
  });

  const stageProposalState = useWebMCP<Record<string, unknown>, unknown>({
    name: "tapflow_stage_proposal_via_webmcp",
    description: TOOL_DESCRIPTIONS.stageProposal,
    inputSchema: STAGE_PROPOSAL_INPUT_SCHEMA,
    annotations: CONSEQUENTIAL_WRITE_ANNOTATIONS,
    enabled: canStageProposals,
    execute: async (rawArgs, { signal }) => {
      if (signal.aborted) {
        return { error: "Tool execution was aborted" };
      }

      if (!canStageProposals) {
        return { error: "Forbidden: analyst role cannot stage WebMCP proposals" };
      }

      if (!isPlainObject(rawArgs)) {
        return { error: "Invalid arguments: expected a proposal input object" };
      }

      const parsed = StageProposalArgsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message ?? "Invalid proposal input" };
      }

      if (!isPlainObject(parsed.data.beforeJson) || !isPlainObject(parsed.data.afterJson)) {
        return { error: "beforeJson and afterJson must be plain JSON objects" };
      }

      try {
        const res = await stageWebMcpProposalAction(workspaceId, {
          targetEntity: parsed.data.targetEntity,
          targetId: parsed.data.targetId,
          beforeJson: parsed.data.beforeJson,
          afterJson: parsed.data.afterJson,
          riskLevel: parsed.data.riskLevel,
          notifyTelegram: parsed.data.notifyTelegram,
        });

        if (signal.aborted) {
          return { error: "Tool execution was aborted" };
        }

        if (!res.ok) {
          return { error: res.error };
        }

        onProposalStagedRef.current?.(res.data);
        router.refresh();
        return res.data;
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Failed to stage WebMCP proposal",
        };
      }
    },
  });

  const previewThemeState = useWebMCP<Record<string, unknown>, unknown>({
    name: "tapflow_preview_storefront_theme_diff",
    description: TOOL_DESCRIPTIONS.previewThemeDiff,
    inputSchema: PREVIEW_THEME_INPUT_SCHEMA,
    annotations: READ_ONLY_ANNOTATIONS,
    execute: (rawArgs, { signal }) => {
      if (signal.aborted) {
        return { error: "Tool execution was aborted" };
      }

      if (!isPlainObject(rawArgs)) {
        return { error: "Invalid arguments: expected theme preview options" };
      }

      const parsed = PreviewThemeDiffArgsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message ?? "Invalid theme preview options" };
      }

      if (parsed.data.preset === undefined && parsed.data.layout === undefined) {
        return { error: "Provide at least one of 'preset' or 'layout' to preview a theme diff" };
      }

      const before = {
        preset: summary.themeConfig.preset,
        layout: summary.themeConfig.layout,
      };
      const after = {
        preset: parsed.data.preset ?? before.preset,
        layout: parsed.data.layout ?? before.layout,
      };

      const changedFields: Array<"preset" | "layout"> = [];
      if (after.preset !== before.preset) changedFields.push("preset");
      if (after.layout !== before.layout) changedFields.push("layout");

      return {
        workspaceHandle: summary.handle,
        before,
        after,
        changedFields,
        changed: changedFields.length > 0,
        mutatedDb: false,
      };
    },
  });

  useEffect(() => {
    onStatusChangeRef.current?.([
      {
        name: "tapflow_get_dashboard_context",
        description: TOOL_DESCRIPTIONS.getContext,
        readOnly: true,
        enabled: true,
        state: getContextState,
      },
      {
        name: "tapflow_stage_proposal_via_webmcp",
        description: TOOL_DESCRIPTIONS.stageProposal,
        readOnly: false,
        enabled: canStageProposals,
        state: stageProposalState,
      },
      {
        name: "tapflow_preview_storefront_theme_diff",
        description: TOOL_DESCRIPTIONS.previewThemeDiff,
        readOnly: true,
        enabled: true,
        state: previewThemeState,
      },
    ]);
  }, [
    canStageProposals,
    getContextState.supported,
    getContextState.registered,
    getContextState.error,
    stageProposalState.supported,
    stageProposalState.registered,
    stageProposalState.error,
    previewThemeState.supported,
    previewThemeState.registered,
    previewThemeState.error,
  ]);

  return null;
}
