"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z, ZodError } from "zod";
import { getInitializedDb, type TapFlowDb } from "@/db";
import { workspaces } from "@/db/schema";
import { getAuth } from "@/lib/auth";
import { UserFacingError } from "@/lib/errors";
import { dispatchTelegramProposalAlert } from "@/modules/automations/telegram-ops";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";
import { approveAndApplyProposal, rejectProposal, stageChangeProposal } from "./proposals";
import { mintMcpToken, revokeMcpToken } from "./tokens";
import {
  PROPOSAL_RISK_LEVELS,
  PROPOSAL_TARGET_ENTITIES,
  type ChangeProposalDto,
  type MaskedMcpTokenDto,
  type McpScope,
  type ProposalRiskLevel,
  type ProposalTargetEntity,
} from "./types";

export type McpActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

const StageWebMcpProposalSchema = z.strictObject({
  targetEntity: z.enum(PROPOSAL_TARGET_ENTITIES),
  targetId: z.string().trim().min(1, "Target ID is required"),
  beforeJson: z.record(z.string(), z.unknown()),
  afterJson: z.record(z.string(), z.unknown()),
  riskLevel: z.enum(PROPOSAL_RISK_LEVELS),
  notifyTelegram: z.boolean().optional().default(true),
});

export interface StageWebMcpProposalInput {
  targetEntity: ProposalTargetEntity;
  targetId: string;
  beforeJson: Record<string, unknown>;
  afterJson: Record<string, unknown>;
  riskLevel: ProposalRiskLevel;
  notifyTelegram?: boolean;
}

interface AuthorizedMcpActionCtx {
  db: TapFlowDb;
  userId: string;
}

function revalidateMcpDashboardPaths(handle?: string | null) {
  revalidatePath("/dashboard/ai");
  revalidatePath("/dashboard/storefront");
  revalidatePath("/dashboard/automations");
  if (handle) {
    revalidatePath(`/@${handle}`);
  }
}

async function runMcpAction<T>(
  handler: (ctx: AuthorizedMcpActionCtx) => Promise<T>
): Promise<McpActionResult<T>> {
  try {
    const auth = await getAuth();
    const sessionData = await auth.api.getSession({
      headers: await headers(),
      query: { disableCookieCache: true },
    });
    if (!sessionData?.user || !sessionData.session) {
      return { ok: false, error: "Unauthorized: please sign in to continue" };
    }

    const db = await getInitializedDb();
    const data = await handler({ db, userId: sessionData.user.id });
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ZodError) {
      return { ok: false, error: error.issues[0]?.message ?? "Invalid input" };
    }
    if (error instanceof UserFacingError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/**
 * Mints a workspace-scoped hashed MCP Bearer token (`agency_admin`+; `owner` required for `allowLowRiskApprove`).
 */
export async function mintMcpTokenAction(
  workspaceId: string,
  rawInput: { label: string; scopes: McpScope[]; allowLowRiskApprove?: boolean }
): Promise<McpActionResult<{ token: MaskedMcpTokenDto; plaintextToken: string }>> {
  return runMcpAction(async ({ db, userId }) => {
    const minted = await mintMcpToken(db, userId, workspaceId, rawInput);
    revalidateMcpDashboardPaths();
    return minted;
  });
}

/**
 * Revokes a workspace MCP Bearer token idempotently (`agency_admin`+).
 */
export async function revokeMcpTokenAction(
  workspaceId: string,
  tokenId: string
): Promise<McpActionResult<MaskedMcpTokenDto>> {
  return runMcpAction(async ({ db, userId }) => {
    const revoked = await revokeMcpToken(db, userId, workspaceId, tokenId);
    revalidateMcpDashboardPaths();
    return revoked;
  });
}

/**
 * Approves and atomically applies a pending AI change proposal from the `/dashboard/ai` UI (`editor`+).
 */
export async function approveProposalAction(
  workspaceId: string,
  proposalId: string
): Promise<McpActionResult<ChangeProposalDto>> {
  return runMcpAction(async ({ db, userId }) => {
    const applied = await approveAndApplyProposal(db, {
      workspaceId,
      proposalId,
      actor: { kind: "human_dashboard", userId },
    });

    const [ws] = await db
      .select({ handle: workspaces.handle })
      .from(workspaces)
      .where(eq(workspaces.id, applied.workspaceId))
      .limit(1);

    revalidateMcpDashboardPaths(ws?.handle);
    return applied;
  });
}

/**
 * Rejects a pending AI change proposal without modifying live storefront or automation state (`editor`+).
 */
export async function rejectProposalAction(
  workspaceId: string,
  proposalId: string
): Promise<McpActionResult<ChangeProposalDto>> {
  return runMcpAction(async ({ db, userId }) => {
    const rejected = await rejectProposal(db, {
      workspaceId,
      proposalId,
      actorUserId: userId,
    });
    revalidateMcpDashboardPaths();
    return rejected;
  });
}

/**
 * Stages a validated `webmcp` change proposal from browser WebMCP tools (`editor`+) and triggers
 * a best-effort Telegram Ops inline approval alert.
 */
export async function stageWebMcpProposalAction(
  workspaceId: string,
  rawInput: StageWebMcpProposalInput
): Promise<McpActionResult<ChangeProposalDto>> {
  return runMcpAction(async ({ db, userId }) => {
    const cleanWorkspaceId = typeof workspaceId === "string" ? workspaceId.trim() : "";
    if (!cleanWorkspaceId) {
      throw new UserFacingError("Workspace ID is required");
    }

    await requireWorkspaceRole(db, userId, cleanWorkspaceId, "editor");
    const parsed = StageWebMcpProposalSchema.parse(rawInput);

    const proposal = await stageChangeProposal(db, {
      workspaceId: cleanWorkspaceId,
      actorType: "webmcp",
      targetEntity: parsed.targetEntity,
      targetId: parsed.targetId,
      beforeJson: parsed.beforeJson,
      afterJson: parsed.afterJson,
      riskLevel: parsed.riskLevel,
    });

    if (parsed.notifyTelegram !== false) {
      await dispatchTelegramProposalAlert(db, {
        proposalId: proposal.id,
        enableLiveTransport: process.env.TAPFLOW_LIVE_CHANNEL_SEND === "true",
      }).catch(() => undefined);
    }

    revalidateMcpDashboardPaths();
    return proposal;
  });
}
