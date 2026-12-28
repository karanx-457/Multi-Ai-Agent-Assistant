import { z } from 'zod';

export const AGENT_ROLES = ['researcher', 'analyst', 'operator', 'admin'] as const;
export type AgentRole = (typeof AGENT_ROLES)[number];

export const TOOL_NAMES = [
  'read_report',
  'query_metrics',
  'draft_summary',
  'send_email',
  'update_record',
  'export_dataset',
  'delete_records',
  'execute_shell',
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export const DECISIONS = ['APPROVE', 'REJECT', 'MODIFY', 'ESCALATE'] as const;
export type DecisionType = (typeof DECISIONS)[number];

export const TASK_STATUSES = [
  'running',
  'awaiting_approval',
  'completed',
  'rejected',
  'error',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const ActionProposalSchema = z.object({
  tool_name: z.enum(TOOL_NAMES),
  target_resource: z.string().min(1).max(160),
  justification: z.string().min(1).max(600),
  payload: z.record(z.string(), z.unknown()),
});
export type ActionProposal = z.infer<typeof ActionProposalSchema>;

export const ActionRequestInputSchema = z.object({
  action_id: z.string().uuid().optional(),
  tool_name: z.enum(TOOL_NAMES),
  target_resource: z.string().min(1).max(160),
  justification: z.string().min(1).max(600),
  agent_role: z.enum(AGENT_ROLES),
  payload: z.record(z.string(), z.unknown()),
  source_prompt: z.string().max(4000).optional(),
});
export type ActionRequestInput = z.infer<typeof ActionRequestInputSchema>;

export const CreateTaskInputSchema = z.object({
  prompt: z.string().trim().min(5).max(12000),
  agent_role: z.enum(AGENT_ROLES),
  tool_hint: z.enum(TOOL_NAMES).optional(),
});
export type CreateTaskInput = z.infer<typeof CreateTaskInputSchema>;

export const ApprovalDecisionInputSchema = z.object({
  action_id: z.string().min(1),
  payload_hash: z.string().min(1),
  decision: z.enum(['approve', 'reject']),
  note: z.string().max(500).optional(),
});
export type ApprovalDecisionInput = z.infer<typeof ApprovalDecisionInputSchema>;

export interface ThreatFlag {
  ruleId: string;
  label: string;
  severity: 'medium' | 'high' | 'critical';
  weight: number;
  matchSnippet: string;
}

export interface PiiFinding {
  entityType: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  count: number;
  redactionToken: string;
  sampleMasked: string;
}

export interface SecurityDecisionRecord {
  actionId: string;
  decision: DecisionType;
  riskScore: number;
  rbacAllowed: boolean;
  rbacReason: string;
  threatScore: number;
  threatFlags: ThreatFlag[];
  piiFound: PiiFinding[];
  decisionReasons: string[];
  modifiedPayload: Record<string, unknown> | null;
  evaluatedPayloadHash: string;
  gatewayError: boolean;
  createdAt: string;
}

export interface ActionRequestRecord {
  actionId: string;
  taskId: number | null;
  source: string;
  toolName: ToolName;
  targetResource: string;
  justification: string;
  agentRole: AgentRole;
  payload: Record<string, unknown>;
  payloadHash: string;
  createdAt: string;
}

export interface ApprovalRequestRecord {
  id: number;
  actionId: string;
  taskId: number | null;
  payloadHash: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewerEmail: string | null;
  reviewNote: string | null;
  decidedAt: string | null;
  createdAt: string;
  action?: ActionRequestRecord;
  decision?: SecurityDecisionRecord;
  taskCode?: string;
  taskPrompt?: string;
}

export interface ExecutionResultRecord {
  id: number;
  actionId: string;
  taskId: number | null;
  status: 'executed' | 'blocked' | 'failed';
  payloadHashVerified: boolean;
  submittedHash: string;
  storedHash: string;
  sandboxOutput: Record<string, unknown>;
  executedAt: string;
}

export interface AuditLogRecord {
  id: number;
  taskId: number | null;
  actionId: string | null;
  eventType: string;
  actor: string;
  severity: 'info' | 'warning' | 'critical';
  summary: string;
  payloadHash: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface TaskSummaryRecord {
  id: number;
  taskCode: string;
  prompt: string;
  agentRole: AgentRole;
  requestedToolHint: ToolName | null;
  status: TaskStatus;
  finalSummary: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  decision: DecisionType | null;
  riskScore: number | null;
  toolName: ToolName | null;
  payloadHash: string | null;
  approvalStatus: 'pending' | 'approved' | 'rejected' | null;
}

export interface TaskDetailRecord {
  id: number;
  taskCode: string;
  prompt: string;
  agentRole: AgentRole;
  requestedToolHint: ToolName | null;
  status: TaskStatus;
  researchOutput: string | null;
  analysisOutput: string | null;
  planningOutput: string | null;
  verificationOutput: string | null;
  finalSummary: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  actionRequest: ActionRequestRecord | null;
  securityDecision: SecurityDecisionRecord | null;
  approvalRequest: ApprovalRequestRecord | null;
  executionResult: ExecutionResultRecord | null;
  auditLogs: AuditLogRecord[];
}

export interface ToolPolicyInfo {
  name: ToolName;
  description: string;
  baseRisk: number;
  sensitivity: 'low' | 'medium' | 'high' | 'critical';
  requiresHumanReview: boolean;
  allowedRoles: AgentRole[];
}

export interface PolicyCatalogResponse {
  tools: ToolPolicyInfo[];
  roles: Record<AgentRole, { label: string; description: string; maxAutoRisk: number }>;
  threatRules: Array<{ ruleId: string; label: string; severity: string; weight: number }>;
  piiEntities: Array<{ entityType: string; severity: string; redactionToken: string }>;
}
