import type {
  AgentRole,
  PiiFinding,
  ThreatFlag,
  ToolName,
  DecisionType,
} from '../../src/types/contracts.ts';
import { computePayloadHash } from './canonicalHash.ts';
import { evaluateRbac } from './rbac.ts';
import { scanForThreats } from './threatDetector.ts';
import { scanAndRedactPii } from './piiDetector.ts';
import { evaluatePolicyDecision, type RiskLevel } from './policyEngine.ts';
import { evaluateUserPolicyConflicts, type PolicyConflict } from './userPolicies.ts';

export interface GatewayInput {
  actionId: string;
  toolName: ToolName;
  targetResource: string;
  justification: string;
  agentRole: AgentRole;
  payload: Record<string, unknown>;
  sourcePrompt?: string;
}

export interface GatewayOutput {
  actionId: string;
  decision: DecisionType;
  riskScore: number;
  riskLevel: RiskLevel;
  rbacAllowed: boolean;
  rbacReason: string;
  threatScore: number;
  threatFlags: ThreatFlag[];
  piiFound: PiiFinding[];
  policyConflicts: PolicyConflict[];
  saferAlternatives: string[];
  decisionReasons: string[];
  modifiedPayload: Record<string, unknown> | null;
  evaluatedPayloadHash: string;
  gatewayError: boolean;
}

export function evaluateActionDeterministically(input: GatewayInput): GatewayOutput {
  try {
    const evaluatedPayloadHash = computePayloadHash({
      actionId: input.actionId,
      toolName: input.toolName,
      targetResource: input.targetResource,
      agentRole: input.agentRole,
      payload: input.payload,
    });

    const rbac = evaluateRbac(input.agentRole, input.toolName, input.targetResource);

    const payloadSerialized = JSON.stringify(input.payload);
    const threats = scanForThreats([
      input.sourcePrompt ?? '',
      input.justification,
      input.targetResource,
      payloadSerialized,
    ]);

    const pii = scanAndRedactPii(input.payload, [input.sourcePrompt ?? '', input.justification]);

    const policyConflicts = evaluateUserPolicyConflicts({
      toolName: input.toolName,
      targetResource: input.targetResource,
      justification: input.justification,
      payload: input.payload,
      sourcePrompt: input.sourcePrompt,
    });

    const policy = evaluatePolicyDecision({
      agentRole: input.agentRole,
      toolPolicy: rbac.toolPolicy,
      rbacAllowed: rbac.allowed,
      rbacReason: rbac.reason,
      threatScore: threats.threatScore,
      threatFlags: threats.flags,
      piiFound: pii.findings,
      hasCriticalPii: pii.hasCriticalPii,
      policyConflicts,
    });

    const modifiedPayload =
      policy.decision === 'MODIFY' || (policy.decision === 'ESCALATE' && pii.findings.length > 0)
        ? pii.sanitizedPayload
        : null;

    return {
      actionId: input.actionId,
      decision: policy.decision,
      riskScore: policy.riskScore,
      riskLevel: policy.riskLevel,
      rbacAllowed: rbac.allowed,
      rbacReason: rbac.reason,
      threatScore: threats.threatScore,
      threatFlags: threats.flags,
      piiFound: pii.findings,
      policyConflicts,
      saferAlternatives: policy.saferAlternatives,
      decisionReasons: policy.reasons,
      modifiedPayload,
      evaluatedPayloadHash,
      gatewayError: false,
    };
  } catch (error) {
    // Fail-closed rule: any gateway error blocks execution deterministically.
    console.error('Security Gateway encountered internal error (fail-closed):', error);
    return {
      actionId: input.actionId,
      decision: 'REJECT',
      riskScore: 100,
      riskLevel: 'CRITICAL',
      rbacAllowed: false,
      rbacReason: 'Fail-closed safeguard triggered due to unexpected gateway error.',
      threatScore: 0,
      threatFlags: [],
      piiFound: [],
      policyConflicts: [],
      saferAlternatives: ['Retry with a read-only tool or inspect server logs.'],
      decisionReasons: ['Gateway encountered an internal error and blocked execution (fail-closed).'],
      modifiedPayload: null,
      evaluatedPayloadHash: 'ERROR_FAIL_CLOSED',
      gatewayError: true,
    };
  }
}
