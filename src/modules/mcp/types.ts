import type { WorkspaceRole } from "@/modules/workspaces/rbac";

export const MCP_SCOPES = [
  "mcp:read",
  "mcp:draft",
  "mcp:propose",
  "agency:workspaces:read",
  "agency:reports:read",
  "agency:approvals:write",
] as const;

export type McpScope = (typeof MCP_SCOPES)[number];

export const PROPOSAL_RISK_LEVELS = [
  "low_risk_copy",
  "live_catalog",
  "live_flow_publish",
  "billing_sensitive",
] as const;

export type ProposalRiskLevel = (typeof PROPOSAL_RISK_LEVELS)[number];

export const PROPOSAL_TARGET_ENTITIES = [
  "product_copy",
  "product_price",
  "storefront_theme",
  "automation_flow_publish",
] as const;

export type ProposalTargetEntity = (typeof PROPOSAL_TARGET_ENTITIES)[number];

export const PROPOSAL_ACTOR_TYPES = ["remote_mcp", "webmcp"] as const;
export type ProposalActorType = (typeof PROPOSAL_ACTOR_TYPES)[number];

export const PROPOSAL_STATUSES = [
  "pending_approval",
  "approved",
  "rejected",
  "applied",
] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export interface McpAuthContext {
  tokenId: string;
  workspaceId: string;
  label: string;
  scopes: McpScope[];
  mintedByUserId: string | null;
  mintedByRole: WorkspaceRole;
  allowLowRiskApprove: boolean;
}

export type ApproveProposalActor =
  | { kind: "human_dashboard"; userId: string }
  | { kind: "telegram_ops"; operatorUserId: number }
  | { kind: "remote_mcp"; auth: McpAuthContext };

export interface MaskedMcpTokenDto {
  id: string;
  workspaceId: string;
  label: string;
  scopes: McpScope[];
  mintedByUserId: string | null;
  allowLowRiskApprove: boolean;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface ChangeProposalDto {
  id: string;
  workspaceId: string;
  actorType: ProposalActorType;
  targetEntity: ProposalTargetEntity;
  targetId: string;
  beforeJson: Record<string, unknown>;
  afterJson: Record<string, unknown>;
  riskLevel: ProposalRiskLevel;
  status: ProposalStatus;
  reviewedByUserId: string | null;
  createdAt: Date;
}
