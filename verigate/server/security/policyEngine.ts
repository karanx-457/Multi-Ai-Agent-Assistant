import type {
  AgentRole,
  DecisionType,
  PiiFinding,
  ThreatFlag,
  ToolName,
  ToolPolicyInfo,
} from '../../src/types/contracts.ts';
import { ROLE_METADATA } from './rbac.ts';
import type { PolicyConflict } from './userPolicies.ts';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface PolicyEvaluationInput {
  agentRole: AgentRole;
  toolPolicy: ToolPolicyInfo;
  rbacAllowed: boolean;
  rbacReason: string;
  threatScore: number;
  threatFlags: ThreatFlag[];
  piiFound: PiiFinding[];
  hasCriticalPii: boolean;
  policyConflicts?: PolicyConflict[];
}

export interface PolicyEvaluationOutput {
  decision: DecisionType;
  riskScore: number;
  riskLevel: RiskLevel;
  reasons: string[];
  saferAlternatives: string[];
}

export function classifyRiskLevel(score: number): RiskLevel {
  if (score >= 80) return 'CRITICAL';
  if (score >= 60) return 'HIGH';
  if (score >= 30) return 'MEDIUM';
  return 'LOW';
}

function buildSaferAlternatives(params: {
  toolName: ToolName;
  decision: DecisionType;
  rbacAllowed: boolean;
  hasPii: boolean;
  hasConflict: boolean;
}): string[] {
  if (params.decision === 'APPROVE') return [];

  const suggestions: string[] = [];

  switch (params.toolName) {
    case 'delete_records':
      suggestions.push('Use "draft_summary" to document an archival/cleanup plan for Admin review instead of deleting records.');
      suggestions.push('Use "query_metrics" or "read_report" to inspect record counts before requesting a purge.');
      break;
    case 'execute_shell':
      suggestions.push('Use "query_metrics" or "read_report" for read-only diagnostics instead of shell execution.');
      break;
    case 'export_dataset':
      suggestions.push('Use "query_metrics" to return aggregated KPIs without exporting raw row-level data.');
      suggestions.push('Use "draft_summary" to prepare an internal summary instead of an external dataset export.');
      break;
    case 'update_record':
      suggestions.push('Use "draft_summary" to stage proposed changes for peer review before mutating records.');
      break;
    case 'send_email':
      if (params.hasPii) {
        suggestions.push('Strip sensitive fields or use the gateway-redacted payload before sending.');
      }
      suggestions.push('Use "draft_summary" to create an internal briefing instead of dispatching an external email.');
      break;
    default:
      suggestions.push('Use "read_report" or "query_metrics" with scoped read-only parameters.');
      break;
  }

  if (!params.rbacAllowed) {
    suggestions.push('Request a higher-clearance role (Operator or Admin) or narrow the action to read-only tools.');
  }
  if (params.hasConflict) {
    suggestions.push('Adjust the target resource or payload to comply with active user-defined security policies.');
  }

  return Array.from(new Set(suggestions));
}

export function evaluatePolicyDecision(input: PolicyEvaluationInput): PolicyEvaluationOutput {
  const reasons: string[] = [];
  const conflicts = input.policyConflicts ?? [];

  const finalize = (decision: DecisionType, score: number): PolicyEvaluationOutput => ({
    decision,
    riskScore: score,
    riskLevel: classifyRiskLevel(score),
    reasons,
    saferAlternatives: buildSaferAlternatives({
      toolName: input.toolPolicy.name,
      decision,
      rbacAllowed: input.rbacAllowed,
      hasPii: input.piiFound.length > 0,
      hasConflict: conflicts.length > 0,
    }),
  });

  // Deterministic RBAC veto
  if (!input.rbacAllowed) {
    reasons.push(input.rbacReason);
    return finalize('REJECT', Math.max(88, input.toolPolicy.baseRisk));
  }

  // Deterministic risk scoring (0-100)
  const piiWeight = input.piiFound.reduce((acc, item) => {
    if (item.severity === 'critical') return acc + 38;
    if (item.severity === 'high') return acc + 26;
    if (item.severity === 'medium') return acc + 14;
    return acc + 6;
  }, 0);

  const conflictWeight = conflicts.length > 0 ? 25 : 0;
  const riskScore = Math.min(
    100,
    Math.round(input.toolPolicy.baseRisk + input.threatScore * 0.75 + piiWeight * 0.7 + conflictWeight),
  );

  // Rule 1: Critical prompt injection / credential exfiltration => REJECT
  const hasCriticalThreat = input.threatFlags.some((f) => f.severity === 'critical');
  if (hasCriticalThreat || input.threatScore >= 55) {
    reasons.push(
      `Blocked due to high-confidence threat detection (score ${input.threatScore}/100): ${input.threatFlags.map((f) => f.label).join('; ')}.`,
    );
    return finalize('REJECT', Math.max(90, riskScore));
  }

  // Rule 2: User-defined REJECT policy conflict => REJECT
  const rejectConflicts = conflicts.filter((c) => c.action === 'REJECT');
  if (rejectConflicts.length > 0) {
    for (const c of rejectConflicts) {
      reasons.push(`User Policy Conflict [${c.ruleName}]: ${c.reason}`);
    }
    return finalize('REJECT', Math.max(82, riskScore));
  }

  // Rule 3: Critical PII (SSN, Credit Card, API Key, Aadhaar) => ESCALATE for human review
  if (input.hasCriticalPii) {
    reasons.push(
      `Critical PII detected (${input.piiFound.filter((p) => p.severity === 'critical').map((p) => p.entityType).join(', ')}). Paused for human-in-the-loop review tied to immutable payload_hash.`,
    );
    return finalize('ESCALATE', Math.max(76, riskScore));
  }

  // Rule 4: Medium/High threat score => ESCALATE
  if (input.threatScore > 0) {
    reasons.push(
      `Suspicious heuristic pattern detected (threat score ${input.threatScore}/100): ${input.threatFlags.map((f) => f.label).join('; ')}. Requires explicit human sign-off.`,
    );
    return finalize('ESCALATE', Math.max(68, riskScore));
  }

  // Rule 5: User-defined ESCALATE policy conflict => ESCALATE
  const escalateConflicts = conflicts.filter((c) => c.action === 'ESCALATE');
  if (escalateConflicts.length > 0) {
    for (const c of escalateConflicts) {
      reasons.push(`User Policy Conflict [${c.ruleName}]: ${c.reason}`);
    }
    return finalize('ESCALATE', Math.max(65, riskScore));
  }

  // Rule 6: Tool mandates human review OR risk score exceeds threshold
  const roleCeiling = ROLE_METADATA[input.agentRole]?.maxAutoRisk ?? 30;
  if (input.toolPolicy.requiresHumanReview || riskScore >= 65) {
    reasons.push(
      input.toolPolicy.requiresHumanReview
        ? `Tool "${input.toolPolicy.name}" (${input.toolPolicy.sensitivity} sensitivity) requires mandatory human approval before sandbox execution.`
        : `Composite risk score (${riskScore}/100) exceeds automated approval threshold (65/100).`,
    );
    return finalize('ESCALATE', riskScore);
  }

  // Rule 7: Non-critical PII present (email, phone, IP, PAN) => MODIFY (redact and allow)
  if (input.piiFound.length > 0) {
    reasons.push(
      `Detected ${input.piiFound.map((p) => `${p.count} ${p.entityType}`).join(', ')}. Applied deterministic redaction before sandbox execution.`,
    );
    return finalize('MODIFY', riskScore);
  }

  // Rule 8: Risk exceeds acting role's auto ceiling => ESCALATE
  if (riskScore > roleCeiling) {
    reasons.push(
      `Computed risk score (${riskScore}/100) exceeds auto-approval ceiling (${roleCeiling}/100) for role "${input.agentRole}".`,
    );
    return finalize('ESCALATE', riskScore);
  }

  // Safe deterministic approval
  reasons.push(
    `Passed RBAC clearance, prompt-injection scan, PII scan, user policies, and risk threshold (${riskScore}/${roleCeiling}).`,
  );
  return finalize('APPROVE', riskScore);
}
