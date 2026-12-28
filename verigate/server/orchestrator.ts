import crypto from 'node:crypto';
import type {
  ActionRequestInput,
  AgentRole,
  ApprovalDecisionInput,
  TaskDetailRecord,
  ToolName,
} from '../src/types/contracts.ts';
import {
  createTaskRecord,
  getApprovalBundleByActionId,
  getTaskDetailForUser,
  insertActionRequest,
  insertApprovalRequest,
  insertAuditLog,
  insertExecutionResult,
  insertSecurityDecision,
  updateApprovalDecision,
  updateTaskRecord,
} from '../src/db/repository.ts';
import {
  runAnalysisAgent,
  runExecutionProposalAgent,
  runPlanningAgent,
  runResearchAgent,
  runVerificationAgent,
} from './agents.ts';
import { computePayloadHash, verifyPayloadHashEqual } from './security/canonicalHash.ts';
import { executeInSandbox, type ControlledExecutionOutput } from './security/executor.ts';
import { evaluateActionDeterministically } from './security/gateway.ts';
import { executeViaPythonBackend } from './backendClient.ts';

async function executeControlledAction(params: {
  actionId: string;
  userId: number;
  agentRole: AgentRole;
  toolName: ToolName;
  targetResource: string;
  effectivePayload: Record<string, unknown>;
  submittedHash: string;
  storedHash: string;
  wasModified: boolean;
  decision: 'APPROVE' | 'MODIFY' | 'ESCALATE';
  approvedBy?: string;
}): Promise<ControlledExecutionOutput> {
  const execResult = executeInSandbox({
    actionId: params.actionId,
    toolName: params.toolName,
    targetResource: params.targetResource,
    effectivePayload: params.effectivePayload,
    submittedHash: params.submittedHash,
    storedHash: params.storedHash,
    wasModified: params.wasModified,
  });

  if (execResult.status !== 'executed') {
    return execResult;
  }

  const pyResult = await executeViaPythonBackend({
    actionId: params.actionId,
    userId: params.userId,
    agentRole: params.agentRole,
    toolName: params.toolName,
    targetResource: params.targetResource,
    effectivePayload: params.effectivePayload,
    decision: params.decision,
    approvedBy: params.approvedBy,
  });

  if (pyResult.reachable && pyResult.success) {
    return {
      ...execResult,
      sandboxOutput: {
        ...execResult.sandboxOutput,
        backend_engine: pyResult.engine ?? 'python-controlled-executor',
        python_backend_result: {
          status: pyResult.status,
          tool_name: pyResult.tool_name,
          data: pyResult.data,
          fingerprint: pyResult.fingerprint,
          executed_at: pyResult.executed_at,
        },
      },
    };
  }

  return {
    ...execResult,
    sandboxOutput: {
      ...execResult.sandboxOutput,
      backend_engine: 'ts-sandbox-fallback',
    },
  };
}

function generateTaskCode(): string {
  const num = crypto.randomInt(1000, 9999);
  const tag = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `PS05-${num}-${tag}`;
}

export async function runTaskWorkflow(params: {
  userId: number;
  prompt: string;
  agentRole: AgentRole;
  toolHint?: ToolName;
}): Promise<TaskDetailRecord> {
  const taskCode = generateTaskCode();
  const task = await createTaskRecord({
    taskCode,
    userId: params.userId,
    prompt: params.prompt,
    agentRole: params.agentRole,
    requestedToolHint: params.toolHint,
  });

  await insertAuditLog({
    taskId: task.id,
    userId: params.userId,
    eventType: 'TASK_CREATED',
    actor: 'User / Orchestrator',
    severity: 'info',
    summary: `Initialized workflow ${taskCode} for role "${params.agentRole}".`,
  });

  try {
    // 1. Research Agent
    const researchOutput = await runResearchAgent(params.prompt, params.agentRole);
    await updateTaskRecord(task.id, params.userId, { researchOutput });
    await insertAuditLog({
      taskId: task.id,
      userId: params.userId,
      eventType: 'AGENT_STAGE',
      actor: 'Research Agent',
      severity: 'info',
      summary: 'Completed task research and constraint gathering.',
    });

    // 2. Analysis Agent
    const analysisOutput = await runAnalysisAgent({
      prompt: params.prompt,
      researchOutput,
      agentRole: params.agentRole,
    });
    await updateTaskRecord(task.id, params.userId, { analysisOutput });
    await insertAuditLog({
      taskId: task.id,
      userId: params.userId,
      eventType: 'AGENT_STAGE',
      actor: 'Analysis Agent',
      severity: 'info',
      summary: 'Analyzed findings, risk factors, and RBAC scope.',
    });

    // 3. Planning Agent
    const planningOutput = await runPlanningAgent({
      prompt: params.prompt,
      researchOutput,
      analysisOutput,
      agentRole: params.agentRole,
      toolHint: params.toolHint,
    });
    await updateTaskRecord(task.id, params.userId, { planningOutput });
    await insertAuditLog({
      taskId: task.id,
      userId: params.userId,
      eventType: 'AGENT_STAGE',
      actor: 'Planning Agent',
      severity: 'info',
      summary: 'Formulated structured execution plan for gateway review.',
    });

    // 4. Execution Agent (proposes structured ActionRequest, NEVER executes tools)
    const proposal = await runExecutionProposalAgent({
      prompt: params.prompt,
      planningOutput,
      agentRole: params.agentRole,
      toolHint: params.toolHint,
    });

    const actionId = crypto.randomUUID();
    const payloadHash = computePayloadHash({
      actionId,
      toolName: proposal.tool_name,
      targetResource: proposal.target_resource,
      agentRole: params.agentRole,
      payload: proposal.payload,
    });

    await insertActionRequest({
      actionId,
      taskId: task.id,
      userId: params.userId,
      source: 'pipeline',
      toolName: proposal.tool_name,
      targetResource: proposal.target_resource,
      justification: proposal.justification,
      agentRole: params.agentRole,
      payload: proposal.payload,
      payloadHash,
    });

    await insertAuditLog({
      taskId: task.id,
      actionId,
      userId: params.userId,
      eventType: 'ACTION_PROPOSED',
      actor: 'Execution Agent',
      severity: 'info',
      summary: `Proposed "${proposal.tool_name}" on "${proposal.target_resource}" (routed to Security Gateway).`,
      payloadHash,
    });

    // 5. Centralized Deterministic Security Gateway (fail-closed, code-enforced)
    const gatewayDecision = evaluateActionDeterministically({
      actionId,
      toolName: proposal.tool_name,
      targetResource: proposal.target_resource,
      justification: proposal.justification,
      agentRole: params.agentRole,
      payload: proposal.payload,
      sourcePrompt: params.prompt,
    });

    const enrichedReasons = [
      ...gatewayDecision.decisionReasons,
      ...gatewayDecision.saferAlternatives.map((alt) => `Safer Alternative: ${alt}`),
    ];

    await insertSecurityDecision({
      actionId,
      decision: gatewayDecision.decision,
      riskScore: gatewayDecision.riskScore,
      rbacAllowed: gatewayDecision.rbacAllowed,
      rbacReason: gatewayDecision.rbacReason,
      threatScore: gatewayDecision.threatScore,
      threatFlags: gatewayDecision.threatFlags,
      piiFound: gatewayDecision.piiFound,
      decisionReasons: enrichedReasons,
      modifiedPayload: gatewayDecision.modifiedPayload,
      evaluatedPayloadHash: gatewayDecision.evaluatedPayloadHash,
      gatewayError: gatewayDecision.gatewayError,
    });

    await insertAuditLog({
      taskId: task.id,
      actionId,
      userId: params.userId,
      eventType: 'GATEWAY_DECISION',
      actor: 'Security Gateway',
      severity:
        gatewayDecision.decision === 'REJECT'
          ? 'critical'
          : gatewayDecision.decision === 'ESCALATE' || gatewayDecision.decision === 'MODIFY'
            ? 'warning'
            : 'info',
      summary: `Decision ${gatewayDecision.decision} (risk ${gatewayDecision.riskScore}/100): ${gatewayDecision.decisionReasons[0] ?? 'Evaluated deterministically.'}`,
      payloadHash,
      metadata: {
        decision: gatewayDecision.decision,
        riskScore: gatewayDecision.riskScore,
        threatScore: gatewayDecision.threatScore,
        piiCount: gatewayDecision.piiFound.length,
        rbacAllowed: gatewayDecision.rbacAllowed,
      },
    });

    // 6. Enforce decision outcome
    if (gatewayDecision.decision === 'APPROVE' || gatewayDecision.decision === 'MODIFY') {
      const effectivePayload =
        gatewayDecision.decision === 'MODIFY' && gatewayDecision.modifiedPayload
          ? gatewayDecision.modifiedPayload
          : proposal.payload;

      const execResult = await executeControlledAction({
        actionId,
        userId: params.userId,
        agentRole: params.agentRole,
        toolName: proposal.tool_name,
        targetResource: proposal.target_resource,
        effectivePayload,
        submittedHash: gatewayDecision.evaluatedPayloadHash,
        storedHash: payloadHash,
        wasModified: gatewayDecision.decision === 'MODIFY',
        decision: gatewayDecision.decision,
      });

      await insertExecutionResult({
        actionId,
        taskId: task.id,
        status: execResult.status,
        payloadHashVerified: execResult.payloadHashVerified,
        submittedHash: gatewayDecision.evaluatedPayloadHash,
        storedHash: payloadHash,
        sandboxOutput: execResult.sandboxOutput,
      });

      await insertAuditLog({
        taskId: task.id,
        actionId,
        userId: params.userId,
        eventType: execResult.status === 'executed' ? 'SANDBOX_EXECUTED' : 'EXECUTION_BLOCKED',
        actor: 'Controlled Executor',
        severity: execResult.status === 'executed' ? 'info' : 'critical',
        summary:
          execResult.status === 'executed'
            ? `Executed "${proposal.tool_name}" inside sandbox with verified payload_hash${gatewayDecision.decision === 'MODIFY' ? ' (PII redacted)' : ''}.`
            : `Blocked "${proposal.tool_name}" execution due to payload_hash mismatch.`,
        payloadHash,
      });

      // 7. Verification Agent
      const verification = await runVerificationAgent({
        prompt: params.prompt,
        toolName: proposal.tool_name,
        decision: gatewayDecision.decision,
        decisionReasons: gatewayDecision.decisionReasons,
        executionStatus: execResult.status,
        sandboxOutput: execResult.sandboxOutput,
      });

      await updateTaskRecord(task.id, params.userId, {
        status: execResult.status === 'executed' ? 'completed' : 'rejected',
        verificationOutput: verification.verificationOutput,
        finalSummary: verification.finalSummary,
      });

      await insertAuditLog({
        taskId: task.id,
        actionId,
        userId: params.userId,
        eventType: 'VERIFICATION_DONE',
        actor: 'Verification Agent',
        severity: 'info',
        summary: verification.finalSummary,
        payloadHash,
      });
    } else if (gatewayDecision.decision === 'REJECT') {
      const blockedOutput = {
        blocked: true,
        reason: gatewayDecision.decisionReasons.join(' '),
        rbac_allowed: gatewayDecision.rbacAllowed,
        threat_score: gatewayDecision.threatScore,
      };

      await insertExecutionResult({
        actionId,
        taskId: task.id,
        status: 'blocked',
        payloadHashVerified: true,
        submittedHash: gatewayDecision.evaluatedPayloadHash,
        storedHash: payloadHash,
        sandboxOutput: blockedOutput,
      });

      await insertAuditLog({
        taskId: task.id,
        actionId,
        userId: params.userId,
        eventType: 'EXECUTION_BLOCKED',
        actor: 'Controlled Executor',
        severity: 'critical',
        summary: `Blocked "${proposal.tool_name}" execution per Security Gateway REJECT verdict.`,
        payloadHash,
      });

      const verification = await runVerificationAgent({
        prompt: params.prompt,
        toolName: proposal.tool_name,
        decision: 'REJECT',
        decisionReasons: gatewayDecision.decisionReasons,
        executionStatus: 'blocked',
        sandboxOutput: blockedOutput,
      });

      await updateTaskRecord(task.id, params.userId, {
        status: 'rejected',
        verificationOutput: verification.verificationOutput,
        finalSummary: verification.finalSummary,
      });

      await insertAuditLog({
        taskId: task.id,
        actionId,
        userId: params.userId,
        eventType: 'VERIFICATION_DONE',
        actor: 'Verification Agent',
        severity: 'warning',
        summary: verification.finalSummary,
        payloadHash,
      });
    } else {
      // ESCALATE: create ApprovalRequest and pause execution until human signs off exact payload_hash
      await insertApprovalRequest({
        actionId,
        taskId: task.id,
        userId: params.userId,
        payloadHash,
      });

      await updateTaskRecord(task.id, params.userId, {
        status: 'awaiting_approval',
        finalSummary: `Paused for human approval on "${proposal.tool_name}" tied to payload_hash ${payloadHash.slice(0, 12)}…`,
      });

      await insertAuditLog({
        taskId: task.id,
        actionId,
        userId: params.userId,
        eventType: 'APPROVAL_CREATED',
        actor: 'Security Gateway',
        severity: 'warning',
        summary: `Created human ApprovalRequest for "${proposal.tool_name}". Execution paused until payload_hash is approved.`,
        payloadHash,
      });
    }

    const detail = await getTaskDetailForUser(task.id, params.userId);
    if (!detail) {
      throw new Error('Failed to load created task record.');
    }
    return detail;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected workflow error.';
    await updateTaskRecord(task.id, params.userId, {
      status: 'error',
      errorMessage: message,
      finalSummary: 'Workflow halted safely (fail-closed) due to processing error.',
    });
    await insertAuditLog({
      taskId: task.id,
      userId: params.userId,
      eventType: 'EXECUTION_BLOCKED',
      actor: 'Orchestrator',
      severity: 'critical',
      summary: `Workflow failed safely with no tool executed: ${message}`,
    });
    throw error;
  }
}

export async function evaluateDirectGatewayAction(params: {
  userId: number;
  input: ActionRequestInput;
}) {
  const actionId = params.input.action_id ?? crypto.randomUUID();
  const payloadHash = computePayloadHash({
    actionId,
    toolName: params.input.tool_name,
    targetResource: params.input.target_resource,
    agentRole: params.input.agent_role,
    payload: params.input.payload,
  });

  await insertActionRequest({
    actionId,
    taskId: null,
    userId: params.userId,
    source: 'gateway_test',
    toolName: params.input.tool_name,
    targetResource: params.input.target_resource,
    justification: params.input.justification,
    agentRole: params.input.agent_role,
    payload: params.input.payload,
    payloadHash,
  });

  const decision = evaluateActionDeterministically({
    actionId,
    toolName: params.input.tool_name,
    targetResource: params.input.target_resource,
    justification: params.input.justification,
    agentRole: params.input.agent_role,
    payload: params.input.payload,
    sourcePrompt: params.input.source_prompt,
  });

  await insertSecurityDecision({
    actionId,
    decision: decision.decision,
    riskScore: decision.riskScore,
    rbacAllowed: decision.rbacAllowed,
    rbacReason: decision.rbacReason,
    threatScore: decision.threatScore,
    threatFlags: decision.threatFlags,
    piiFound: decision.piiFound,
    decisionReasons: decision.decisionReasons,
    modifiedPayload: decision.modifiedPayload,
    evaluatedPayloadHash: decision.evaluatedPayloadHash,
    gatewayError: decision.gatewayError,
  });

  await insertAuditLog({
    taskId: null,
    actionId,
    userId: params.userId,
    eventType: 'GATEWAY_DECISION',
    actor: 'Security Gateway (Direct API)',
    severity:
      decision.decision === 'REJECT'
        ? 'critical'
        : decision.decision === 'ESCALATE' || decision.decision === 'MODIFY'
          ? 'warning'
          : 'info',
    summary: `Direct POST /api/security/action -> ${decision.decision} (risk ${decision.riskScore}/100) for "${params.input.tool_name}" as "${params.input.agent_role}".`,
    payloadHash,
  });

  if (decision.decision === 'ESCALATE') {
    await insertApprovalRequest({
      actionId,
      taskId: null,
      userId: params.userId,
      payloadHash,
    });
    await insertAuditLog({
      taskId: null,
      actionId,
      userId: params.userId,
      eventType: 'APPROVAL_CREATED',
      actor: 'Security Gateway (Direct API)',
      severity: 'warning',
      summary: `Created human ApprovalRequest for direct action "${params.input.tool_name}".`,
      payloadHash,
    });
  }

  return {
    action_id: actionId,
    payload_hash: payloadHash,
    decision: decision.decision,
    risk_score: decision.riskScore,
    risk_level: decision.riskLevel,
    rbac_allowed: decision.rbacAllowed,
    rbac_reason: decision.rbacReason,
    threat_score: decision.threatScore,
    threat_flags: decision.threatFlags,
    pii_found: decision.piiFound,
    policy_conflicts: decision.policyConflicts,
    safer_alternatives: decision.saferAlternatives,
    decision_reasons: decision.decisionReasons,
    modified_payload: decision.modifiedPayload,
    evaluated_payload_hash: decision.evaluatedPayloadHash,
    gateway_error: decision.gatewayError,
  };
}

export async function processHumanApproval(params: {
  userId: number;
  reviewerEmail: string;
  actionId: string;
  body: ApprovalDecisionInput;
}) {
  if (params.body.action_id !== params.actionId) {
    return {
      statusCode: 400,
      payload: { error: 'action_id mismatch between URL parameter and request body.' },
    };
  }

  const bundle = await getApprovalBundleByActionId(params.actionId, params.userId);
  if (!bundle || !bundle.action || !bundle.decision) {
    return {
      statusCode: 404,
      payload: { error: 'Approval request not found.' },
    };
  }

  if (bundle.approval.status !== 'pending') {
    return {
      statusCode: 409,
      payload: { error: `Approval request was already decided (${bundle.approval.status}).` },
    };
  }

  // Strict cryptographic hash verification (immutable payload_hash check)
  const hashMatches = verifyPayloadHashEqual(params.body.payload_hash, bundle.approval.payloadHash);
  if (!hashMatches) {
    await insertAuditLog({
      taskId: bundle.approval.taskId,
      actionId: params.actionId,
      userId: params.userId,
      eventType: 'HASH_MISMATCH_BLOCKED',
      actor: params.reviewerEmail,
      severity: 'critical',
      summary: `Blocked human ${params.body.decision} because submitted payload_hash did not match stored immutable hash.`,
      payloadHash: bundle.approval.payloadHash,
      metadata: {
        submittedHash: params.body.payload_hash.slice(0, 64),
        storedHash: bundle.approval.payloadHash,
      },
    });

    await insertExecutionResult({
      actionId: params.actionId,
      taskId: bundle.approval.taskId,
      status: 'blocked',
      payloadHashVerified: false,
      submittedHash: params.body.payload_hash,
      storedHash: bundle.approval.payloadHash,
      sandboxOutput: {
        error: 'Tampered or mismatched payload_hash. Action execution refused.',
      },
    });

    return {
      statusCode: 409,
      payload: {
        error:
          'Cryptographic payload_hash mismatch. Execution was blocked and logged to the audit ledger.',
        hash_verified: false,
      },
    };
  }

  const nextStatus = params.body.decision === 'approve' ? 'approved' : 'rejected';
  await updateApprovalDecision({
    actionId: params.actionId,
    userId: params.userId,
    status: nextStatus,
    reviewerEmail: params.reviewerEmail,
    reviewNote: params.body.note?.trim() || null,
  });

  await insertAuditLog({
    taskId: bundle.approval.taskId,
    actionId: params.actionId,
    userId: params.userId,
    eventType: 'APPROVAL_SUBMITTED',
    actor: params.reviewerEmail,
    severity: nextStatus === 'approved' ? 'info' : 'warning',
    summary: `Human reviewer ${nextStatus} action "${bundle.action.toolName}" with verified payload_hash.`,
    payloadHash: bundle.approval.payloadHash,
    metadata: { note: params.body.note ?? '' },
  });

  if (nextStatus === 'approved') {
    const effectivePayload = bundle.decision.modifiedPayload ?? bundle.action.payload;
    const execResult = await executeControlledAction({
      actionId: bundle.action.actionId,
      userId: params.userId,
      agentRole: bundle.action.agentRole,
      toolName: bundle.action.toolName,
      targetResource: bundle.action.targetResource,
      effectivePayload,
      submittedHash: params.body.payload_hash,
      storedHash: bundle.approval.payloadHash,
      wasModified: Boolean(bundle.decision.modifiedPayload),
      decision: 'APPROVE',
      approvedBy: params.reviewerEmail,
    });

    await insertExecutionResult({
      actionId: bundle.action.actionId,
      taskId: bundle.approval.taskId,
      status: execResult.status,
      payloadHashVerified: execResult.payloadHashVerified,
      submittedHash: params.body.payload_hash,
      storedHash: bundle.approval.payloadHash,
      sandboxOutput: execResult.sandboxOutput,
    });

    await insertAuditLog({
      taskId: bundle.approval.taskId,
      actionId: bundle.action.actionId,
      userId: params.userId,
      eventType: execResult.status === 'executed' ? 'SANDBOX_EXECUTED' : 'EXECUTION_BLOCKED',
      actor: 'Controlled Executor',
      severity: execResult.status === 'executed' ? 'info' : 'critical',
      summary: `Post-approval sandbox execution ${execResult.status} for "${bundle.action.toolName}".`,
      payloadHash: bundle.approval.payloadHash,
    });

    if (bundle.task) {
      const verification = await runVerificationAgent({
        prompt: bundle.task.prompt,
        toolName: bundle.action.toolName,
        decision: 'ESCALATE',
        decisionReasons: bundle.decision.decisionReasons,
        executionStatus: execResult.status,
        sandboxOutput: execResult.sandboxOutput,
        humanReviewNote: params.body.note ?? 'Approved by human reviewer with verified payload_hash.',
      });

      await updateTaskRecord(bundle.task.id, params.userId, {
        status: execResult.status === 'executed' ? 'completed' : 'rejected',
        verificationOutput: verification.verificationOutput,
        finalSummary: verification.finalSummary,
      });

      await insertAuditLog({
        taskId: bundle.task.id,
        actionId: bundle.action.actionId,
        userId: params.userId,
        eventType: 'VERIFICATION_DONE',
        actor: 'Verification Agent',
        severity: 'info',
        summary: verification.finalSummary,
        payloadHash: bundle.approval.payloadHash,
      });
    }

    return {
      statusCode: 200,
      payload: {
        status: 'approved',
        hash_verified: true,
        execution: execResult,
      },
    };
  }

  // Human rejected escalated action
  const blockedOutput = {
    blocked: true,
    reason: params.body.note?.trim() || 'Rejected by human reviewer during escalation review.',
  };

  await insertExecutionResult({
    actionId: bundle.action.actionId,
    taskId: bundle.approval.taskId,
    status: 'blocked',
    payloadHashVerified: true,
    submittedHash: params.body.payload_hash,
    storedHash: bundle.approval.payloadHash,
    sandboxOutput: blockedOutput,
  });

  await insertAuditLog({
    taskId: bundle.approval.taskId,
    actionId: bundle.action.actionId,
    userId: params.userId,
    eventType: 'EXECUTION_BLOCKED',
    actor: 'Controlled Executor',
    severity: 'warning',
    summary: `Execution permanently blocked after human rejection for "${bundle.action.toolName}".`,
    payloadHash: bundle.approval.payloadHash,
  });

  if (bundle.task) {
    const verification = await runVerificationAgent({
      prompt: bundle.task.prompt,
      toolName: bundle.action.toolName,
      decision: 'ESCALATE',
      decisionReasons: bundle.decision.decisionReasons,
      executionStatus: 'rejected_by_human',
      sandboxOutput: blockedOutput,
      humanReviewNote: params.body.note ?? 'Rejected by human reviewer.',
    });

    await updateTaskRecord(bundle.task.id, params.userId, {
      status: 'rejected',
      verificationOutput: verification.verificationOutput,
      finalSummary: verification.finalSummary,
    });

    await insertAuditLog({
      taskId: bundle.task.id,
      actionId: bundle.action.actionId,
      userId: params.userId,
      eventType: 'VERIFICATION_DONE',
      actor: 'Verification Agent',
      severity: 'warning',
      summary: verification.finalSummary,
      payloadHash: bundle.approval.payloadHash,
    });
  }

  return {
    statusCode: 200,
    payload: {
      status: 'rejected',
      hash_verified: true,
      execution: {
        status: 'blocked',
        payloadHashVerified: true,
        sandboxOutput: blockedOutput,
      },
    },
  };
}
