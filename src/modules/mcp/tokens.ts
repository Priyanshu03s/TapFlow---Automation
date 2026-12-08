import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import { mcpTokens, workspaceMembers } from "@/db/schema";
import { hashSha256Hex } from "@/lib/crypto";
import { UserFacingError } from "@/lib/errors";
import { requireWorkspaceRole, type WorkspaceRole } from "@/modules/workspaces/rbac";
import {
  MCP_SCOPES,
  type MaskedMcpTokenDto,
  type McpAuthContext,
  type McpScope,
} from "./types";

const MCP_TOKEN_PREFIX = "tf_mcp_";
const MAX_RAW_TOKEN_LENGTH = 256;
const ALLOWED_TOKEN_MINTER_ROLES = new Set<string>(["owner", "agency_admin"]);
const MCP_SCOPE_SET = new Set<string>(MCP_SCOPES);

const MintMcpTokenSchema = z.strictObject({
  label: z.string().trim().min(1, "Token label is required").max(80),
  scopes: z
    .array(z.enum(MCP_SCOPES))
    .min(1, "At least one MCP scope is required")
    .max(MCP_SCOPES.length),
  allowLowRiskApprove: z.boolean().optional().default(false),
});

const MASKED_MCP_TOKEN_COLUMNS = {
  id: mcpTokens.id,
  workspaceId: mcpTokens.workspaceId,
  label: mcpTokens.label,
  scopesJson: mcpTokens.scopesJson,
  mintedByUserId: mcpTokens.mintedByUserId,
  allowLowRiskApprove: mcpTokens.allowLowRiskApprove,
  revokedAt: mcpTokens.revokedAt,
  createdAt: mcpTokens.createdAt,
};

function sanitizeScopes(rawScopes: readonly string[]): McpScope[] {
  const deduped: McpScope[] = [];
  const seen = new Set<string>();
  for (const scope of rawScopes) {
    if (MCP_SCOPE_SET.has(scope) && !seen.has(scope)) {
      seen.add(scope);
      deduped.push(scope as McpScope);
    }
  }
  return deduped;
}

function mapTokenRowToMaskedDto(row: {
  id: string;
  workspaceId: string;
  label: string;
  scopesJson: string[];
  mintedByUserId: string | null;
  allowLowRiskApprove: boolean;
  revokedAt: Date | null;
  createdAt: Date;
}): MaskedMcpTokenDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    label: row.label,
    scopes: sanitizeScopes(Array.isArray(row.scopesJson) ? row.scopesJson : []),
    mintedByUserId: row.mintedByUserId ?? null,
    allowLowRiskApprove: Boolean(row.allowLowRiskApprove),
    revokedAt: row.revokedAt ?? null,
    createdAt: row.createdAt,
  };
}

/**
 * Mints a workspace-scoped hashed Bearer token (`tf_mcp_...`) for `agency_admin`+ members.
 * Only the workspace `owner` may mint a token with `allowLowRiskApprove: true`.
 * Plaintext is returned once and never stored or returned again.
 */
export async function mintMcpToken(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  rawInput: { label: string; scopes: McpScope[]; allowLowRiskApprove?: boolean }
): Promise<{ token: MaskedMcpTokenDto; plaintextToken: string }> {
  const cleanWorkspaceId = typeof workspaceId === "string" ? workspaceId.trim() : "";
  if (!cleanWorkspaceId) {
    throw new UserFacingError("Workspace ID is required");
  }

  const membership = await requireWorkspaceRole(db, userId, cleanWorkspaceId, "agency_admin");

  const parsed = MintMcpTokenSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new UserFacingError(parsed.error.issues[0]?.message ?? "Invalid MCP token input");
  }

  if (parsed.data.allowLowRiskApprove && membership.role !== "owner") {
    throw new UserFacingError(
      "Forbidden: only workspace owner can enable remote low-risk approvals"
    );
  }

  const scopes = sanitizeScopes(parsed.data.scopes);
  const plaintextToken = `${MCP_TOKEN_PREFIX}${crypto.randomBytes(24).toString("base64url")}`;
  const tokenHash = hashSha256Hex(plaintextToken);
  const tokenId = `mcpt_${nanoid(16)}`;

  const [inserted] = await db
    .insert(mcpTokens)
    .values({
      id: tokenId,
      workspaceId: cleanWorkspaceId,
      tokenHash,
      scopesJson: scopes,
      label: parsed.data.label,
      mintedByUserId: membership.userId,
      allowLowRiskApprove: parsed.data.allowLowRiskApprove,
    })
    .returning();

  if (!inserted) {
    throw new Error("Failed to mint MCP token");
  }

  return {
    token: mapTokenRowToMaskedDto(inserted),
    plaintextToken,
  };
}

/**
 * Lists non-secret masked MCP token metadata for a workspace (`analyst`+ RBAC).
 */
export async function listMcpTokens(
  db: TapFlowDb,
  userId: string,
  workspaceId: string
): Promise<MaskedMcpTokenDto[]> {
  const cleanWorkspaceId = typeof workspaceId === "string" ? workspaceId.trim() : "";
  if (!cleanWorkspaceId) {
    throw new UserFacingError("Workspace ID is required");
  }

  await requireWorkspaceRole(db, userId, cleanWorkspaceId, "analyst");

  const rows = await db
    .select(MASKED_MCP_TOKEN_COLUMNS)
    .from(mcpTokens)
    .where(eq(mcpTokens.workspaceId, cleanWorkspaceId))
    .orderBy(desc(mcpTokens.createdAt), desc(mcpTokens.id));

  return rows.map(mapTokenRowToMaskedDto);
}

/**
 * Revokes a workspace MCP token idempotently for `agency_admin`+ members.
 */
export async function revokeMcpToken(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  tokenId: string
): Promise<MaskedMcpTokenDto> {
  const cleanWorkspaceId = typeof workspaceId === "string" ? workspaceId.trim() : "";
  const cleanTokenId = typeof tokenId === "string" ? tokenId.trim() : "";
  if (!cleanWorkspaceId || !cleanTokenId) {
    throw new UserFacingError("Workspace ID and token ID are required");
  }

  await requireWorkspaceRole(db, userId, cleanWorkspaceId, "agency_admin");

  const [revoked] = await db
    .update(mcpTokens)
    .set({
      revokedAt: sql`COALESCE(${mcpTokens.revokedAt}, NOW())`,
    })
    .where(and(eq(mcpTokens.id, cleanTokenId), eq(mcpTokens.workspaceId, cleanWorkspaceId)))
    .returning();

  if (!revoked) {
    throw new UserFacingError("MCP token not found in workspace");
  }

  return mapTokenRowToMaskedDto(revoked);
}

/**
 * Verifies a raw `tf_mcp_...` bearer token against SHA-256 hashes and enforces live
 * workspace membership + role re-verification (failing closed `null` if revoked,
 * removed, or demoted below `agency_admin`, and stripping `allowLowRiskApprove`
 * unless the minter still holds `owner`).
 */
export async function verifyMcpBearerToken(
  db: TapFlowDb,
  rawToken: string
): Promise<McpAuthContext | null> {
  if (typeof rawToken !== "string") {
    return null;
  }
  const cleanToken = rawToken.trim();
  if (
    !cleanToken ||
    !cleanToken.startsWith(MCP_TOKEN_PREFIX) ||
    cleanToken.length > MAX_RAW_TOKEN_LENGTH
  ) {
    return null;
  }

  const tokenHash = hashSha256Hex(cleanToken);
  const [row] = await db
    .select({
      id: mcpTokens.id,
      workspaceId: mcpTokens.workspaceId,
      label: mcpTokens.label,
      scopesJson: mcpTokens.scopesJson,
      mintedByUserId: mcpTokens.mintedByUserId,
      allowLowRiskApprove: mcpTokens.allowLowRiskApprove,
      revokedAt: mcpTokens.revokedAt,
    })
    .from(mcpTokens)
    .where(eq(mcpTokens.tokenHash, tokenHash))
    .limit(1);

  if (!row || row.revokedAt !== null || !row.mintedByUserId) {
    return null;
  }

  const [membership] = await db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, row.workspaceId),
        eq(workspaceMembers.userId, row.mintedByUserId)
      )
    )
    .limit(1);

  if (!membership || !ALLOWED_TOKEN_MINTER_ROLES.has(membership.role)) {
    return null;
  }

  const liveRole = membership.role as WorkspaceRole;

  return {
    tokenId: row.id,
    workspaceId: row.workspaceId,
    label: row.label,
    scopes: sanitizeScopes(Array.isArray(row.scopesJson) ? row.scopesJson : []),
    mintedByUserId: row.mintedByUserId,
    mintedByRole: liveRole,
    allowLowRiskApprove: Boolean(row.allowLowRiskApprove) && liveRole === "owner",
  };
}

/**
 * Checks whether an authenticated MCP token context grants the required scope.
 */
export function hasMcpScope(ctx: McpAuthContext, required: McpScope): boolean {
  return ctx.scopes.includes(required);
}

/**
 * Enforces that an authenticated MCP token context grants the required scope.
 */
export function assertMcpScope(ctx: McpAuthContext, required: McpScope): void {
  if (!hasMcpScope(ctx, required)) {
    throw new UserFacingError(`Forbidden: missing required MCP scope '${required}'`);
  }
}
