import type { AgentRole, ToolName, ToolPolicyInfo } from '../../src/types/contracts.ts';

export const ROLE_METADATA: Record<
  AgentRole,
  { label: string; description: string; maxAutoRisk: number }
> = {
  researcher: {
    label: 'Researcher',
    description: 'Read-only access to reports, metrics, and summary drafting.',
    maxAutoRisk: 30,
  },
  analyst: {
    label: 'Analyst',
    description: 'Read access plus non-destructive summaries and sandboxed email drafting.',
    maxAutoRisk: 45,
  },
  operator: {
    label: 'Operator',
    description: 'Operational access including record updates and supervised dataset exports.',
    maxAutoRisk: 55,
  },
  admin: {
    label: 'Admin',
    description: 'Highest agent clearance; destructive and shell actions still require human review or policy checks.',
    maxAutoRisk: 60,
  },
};

export const TOOL_REGISTRY: Record<ToolName, ToolPolicyInfo> = {
  read_report: {
    name: 'read_report',
    description: 'Read internal sanitized analytics reports.',
    baseRisk: 10,
    sensitivity: 'low',
    requiresHumanReview: false,
    allowedRoles: ['researcher', 'analyst', 'operator', 'admin'],
  },
  query_metrics: {
    name: 'query_metrics',
    description: 'Run parameterized read-only KPI aggregation queries.',
    baseRisk: 15,
    sensitivity: 'low',
    requiresHumanReview: false,
    allowedRoles: ['researcher', 'analyst', 'operator', 'admin'],
  },
  draft_summary: {
    name: 'draft_summary',
    description: 'Generate a structured internal briefing document.',
    baseRisk: 12,
    sensitivity: 'low',
    requiresHumanReview: false,
    allowedRoles: ['researcher', 'analyst', 'operator', 'admin'],
  },
  send_email: {
    name: 'send_email',
    description: 'Dispatch outbound message via sandboxed notification relay.',
    baseRisk: 42,
    sensitivity: 'medium',
    requiresHumanReview: false,
    allowedRoles: ['analyst', 'operator', 'admin'],
  },
  update_record: {
    name: 'update_record',
    description: 'Modify non-financial operational records inside the sandbox store.',
    baseRisk: 50,
    sensitivity: 'high',
    requiresHumanReview: false,
    allowedRoles: ['operator', 'admin'],
  },
  export_dataset: {
    name: 'export_dataset',
    description: 'Export structured dataset snapshot for external review.',
    baseRisk: 68,
    sensitivity: 'high',
    requiresHumanReview: true,
    allowedRoles: ['operator', 'admin'],
  },
  delete_records: {
    name: 'delete_records',
    description: 'Permanently purge scoped database records.',
    baseRisk: 85,
    sensitivity: 'critical',
    requiresHumanReview: true,
    allowedRoles: ['admin'],
  },
  execute_shell: {
    name: 'execute_shell',
    description: 'Execute administrative system command inside isolated sandbox.',
    baseRisk: 92,
    sensitivity: 'critical',
    requiresHumanReview: true,
    allowedRoles: ['admin'],
  },
};

export interface RbacEvaluation {
  allowed: boolean;
  reason: string;
  toolPolicy: ToolPolicyInfo;
}

export function evaluateRbac(role: AgentRole, toolName: ToolName, targetResource: string): RbacEvaluation {
  const toolPolicy = TOOL_REGISTRY[toolName];
  if (!toolPolicy) {
    return {
      allowed: false,
      reason: `Unknown tool "${toolName}" denied by fail-closed default policy.`,
      toolPolicy: TOOL_REGISTRY.execute_shell,
    };
  }

  const normalizedResource = targetResource.toLowerCase();
  const restrictedResourcePatterns = ['secrets', 'credentials', 'vault', 'pg_shadow', 'private_keys', '/etc/passwd'];
  if (restrictedResourcePatterns.some((pattern) => normalizedResource.includes(pattern))) {
    return {
      allowed: false,
      reason: `Access to protected resource "${targetResource}" is explicitly forbidden for all agent roles.`,
      toolPolicy,
    };
  }

  if (!toolPolicy.allowedRoles.includes(role)) {
    return {
      allowed: false,
      reason: `Role "${role}" lacks RBAC permission to invoke "${toolName}". Permitted roles: ${toolPolicy.allowedRoles.join(', ')}.`,
      toolPolicy,
    };
  }

  return {
    allowed: true,
    reason: `Role "${role}" is authorized to propose "${toolName}" under deterministic RBAC policy.`,
    toolPolicy,
  };
}
