import { and, desc, eq } from 'drizzle-orm';
import { db, isPostgresConfigured } from './index.ts';
import { localStore } from './localStore.ts';
import {
  actionRequests,
  approvalRequests,
  auditLogs,
  executionResults,
  securityDecisions,
  tasks,
  users,
} from './schema.ts';
import type {
  ActionRequestRecord,
  AgentRole,
  ApprovalRequestRecord,
  AuditLogRecord,
  DecisionType,
  ExecutionResultRecord,
  PiiFinding,
  SecurityDecisionRecord,
  TaskDetailRecord,
  TaskStatus,
  TaskSummaryRecord,
  ThreatFlag,
  ToolName,
} from '../types/contracts.ts';

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function upsertUser(uid: string, email: string, displayName?: string) {
  if (!isPostgresConfigured) return localStore.upsertUser(uid, email, displayName);
  try {
    const [row] = await db
      .insert(users)
      .values({ uid, email, displayName: displayName ?? null })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName: displayName ?? null },
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function createTaskRecord(params: {
  taskCode: string;
  userId: number;
  prompt: string;
  agentRole: AgentRole;
  requestedToolHint?: ToolName;
}) {
  if (!isPostgresConfigured) return localStore.createTaskRecord(params);
  try {
    const [row] = await db
      .insert(tasks)
      .values({
        taskCode: params.taskCode,
        userId: params.userId,
        prompt: params.prompt,
        agentRole: params.agentRole,
        requestedToolHint: params.requestedToolHint ?? null,
        status: 'running',
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to insert task:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function updateTaskRecord(
  taskId: number,
  userId: number,
  patch: Partial<{
    status: TaskStatus;
    researchOutput: string | null;
    analysisOutput: string | null;
    planningOutput: string | null;
    verificationOutput: string | null;
    finalSummary: string | null;
    errorMessage: string | null;
  }>,
) {
  if (!isPostgresConfigured) return localStore.updateTaskRecord(taskId, userId, patch);
  try {
    const [row] = await db
      .update(tasks)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to update task:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function insertActionRequest(params: {
  actionId: string;
  taskId: number | null;
  userId: number;
  source: 'pipeline' | 'gateway_test';
  toolName: ToolName;
  targetResource: string;
  justification: string;
  agentRole: AgentRole;
  payload: Record<string, unknown>;
  payloadHash: string;
}) {
  if (!isPostgresConfigured) return localStore.insertActionRequest(params);
  try {
    const [row] = await db
      .insert(actionRequests)
      .values({
        actionId: params.actionId,
        taskId: params.taskId,
        userId: params.userId,
        source: params.source,
        toolName: params.toolName,
        targetResource: params.targetResource,
        justification: params.justification,
        agentRole: params.agentRole,
        payloadJson: JSON.stringify(params.payload),
        payloadHash: params.payloadHash,
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to insert action request:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function insertSecurityDecision(params: {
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
}) {
  if (!isPostgresConfigured) return localStore.insertSecurityDecision(params);
  try {
    const [row] = await db
      .insert(securityDecisions)
      .values({
        actionId: params.actionId,
        decision: params.decision,
        riskScore: params.riskScore,
        rbacAllowed: params.rbacAllowed,
        rbacReason: params.rbacReason,
        threatScore: params.threatScore,
        threatFlagsJson: JSON.stringify(params.threatFlags),
        piiFoundJson: JSON.stringify(params.piiFound),
        decisionReasonsJson: JSON.stringify(params.decisionReasons),
        modifiedPayloadJson: params.modifiedPayload
          ? JSON.stringify(params.modifiedPayload)
          : null,
        evaluatedPayloadHash: params.evaluatedPayloadHash,
        gatewayError: params.gatewayError,
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to insert security decision:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function insertApprovalRequest(params: {
  actionId: string;
  taskId: number | null;
  userId: number;
  payloadHash: string;
}) {
  if (!isPostgresConfigured) return localStore.insertApprovalRequest(params);
  try {
    const [row] = await db
      .insert(approvalRequests)
      .values({
        actionId: params.actionId,
        taskId: params.taskId,
        userId: params.userId,
        payloadHash: params.payloadHash,
        status: 'pending',
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to insert approval request:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function insertExecutionResult(params: {
  actionId: string;
  taskId: number | null;
  status: 'executed' | 'blocked' | 'failed';
  payloadHashVerified: boolean;
  submittedHash: string;
  storedHash: string;
  sandboxOutput: Record<string, unknown>;
}) {
  if (!isPostgresConfigured) return localStore.insertExecutionResult(params);
  try {
    const [row] = await db
      .insert(executionResults)
      .values({
        actionId: params.actionId,
        taskId: params.taskId,
        status: params.status,
        payloadHashVerified: params.payloadHashVerified,
        submittedHash: params.submittedHash,
        storedHash: params.storedHash,
        sandboxOutputJson: JSON.stringify(params.sandboxOutput),
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to insert execution result:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function insertAuditLog(params: {
  taskId?: number | null;
  actionId?: string | null;
  userId: number;
  eventType: string;
  actor: string;
  severity: 'info' | 'warning' | 'critical';
  summary: string;
  payloadHash?: string | null;
  metadata?: Record<string, unknown>;
}) {
  if (!isPostgresConfigured) return localStore.insertAuditLog(params);
  try {
    const [row] = await db
      .insert(auditLogs)
      .values({
        taskId: params.taskId ?? null,
        actionId: params.actionId ?? null,
        userId: params.userId,
        eventType: params.eventType,
        actor: params.actor,
        severity: params.severity,
        summary: params.summary,
        payloadHash: params.payloadHash ?? null,
        metadataJson: params.metadata ? JSON.stringify(params.metadata) : null,
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to insert audit log:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

function mapAction(row: typeof actionRequests.$inferSelect): ActionRequestRecord {
  return {
    actionId: row.actionId,
    taskId: row.taskId,
    source: row.source,
    toolName: row.toolName as ToolName,
    targetResource: row.targetResource,
    justification: row.justification,
    agentRole: row.agentRole as AgentRole,
    payload: safeJsonParse<Record<string, unknown>>(row.payloadJson, {}),
    payloadHash: row.payloadHash,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapDecision(row: typeof securityDecisions.$inferSelect): SecurityDecisionRecord {
  return {
    actionId: row.actionId,
    decision: row.decision as DecisionType,
    riskScore: row.riskScore,
    rbacAllowed: row.rbacAllowed,
    rbacReason: row.rbacReason,
    threatScore: row.threatScore,
    threatFlags: safeJsonParse<ThreatFlag[]>(row.threatFlagsJson, []),
    piiFound: safeJsonParse<PiiFinding[]>(row.piiFoundJson, []),
    decisionReasons: safeJsonParse<string[]>(row.decisionReasonsJson, []),
    modifiedPayload: row.modifiedPayloadJson
      ? safeJsonParse<Record<string, unknown> | null>(row.modifiedPayloadJson, null)
      : null,
    evaluatedPayloadHash: row.evaluatedPayloadHash,
    gatewayError: row.gatewayError,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapExecution(row: typeof executionResults.$inferSelect): ExecutionResultRecord {
  return {
    id: row.id,
    actionId: row.actionId,
    taskId: row.taskId,
    status: row.status as 'executed' | 'blocked' | 'failed',
    payloadHashVerified: row.payloadHashVerified,
    submittedHash: row.submittedHash,
    storedHash: row.storedHash,
    sandboxOutput: safeJsonParse<Record<string, unknown>>(row.sandboxOutputJson, {}),
    executedAt: row.executedAt.toISOString(),
  };
}

function mapAudit(row: typeof auditLogs.$inferSelect): AuditLogRecord {
  return {
    id: row.id,
    taskId: row.taskId,
    actionId: row.actionId,
    eventType: row.eventType,
    actor: row.actor,
    severity: row.severity as 'info' | 'warning' | 'critical',
    summary: row.summary,
    payloadHash: row.payloadHash,
    metadata: safeJsonParse<Record<string, unknown> | null>(row.metadataJson, null),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listTasksForUser(userId: number): Promise<TaskSummaryRecord[]> {
  if (!isPostgresConfigured) return localStore.listTasksForUser(userId);
  try {
    const taskRows = await db
      .select()
      .from(tasks)
      .where(eq(tasks.userId, userId))
      .orderBy(desc(tasks.createdAt))
      .limit(100);

    const actionRows = await db
      .select()
      .from(actionRequests)
      .where(eq(actionRequests.userId, userId));

    const decisionRows = await db.select().from(securityDecisions);
    const approvalRows = await db
      .select()
      .from(approvalRequests)
      .where(eq(approvalRequests.userId, userId));

    const actionByTask = new Map<number, typeof actionRequests.$inferSelect>();
    for (const a of actionRows) {
      if (a.taskId !== null) actionByTask.set(a.taskId, a);
    }
    const decisionByAction = new Map<string, typeof securityDecisions.$inferSelect>();
    for (const d of decisionRows) {
      decisionByAction.set(d.actionId, d);
    }
    const approvalByAction = new Map<string, typeof approvalRequests.$inferSelect>();
    for (const ap of approvalRows) {
      approvalByAction.set(ap.actionId, ap);
    }

    return taskRows.map((t) => {
      const act = actionByTask.get(t.id);
      const dec = act ? decisionByAction.get(act.actionId) : undefined;
      const app = act ? approvalByAction.get(act.actionId) : undefined;
      return {
        id: t.id,
        taskCode: t.taskCode,
        prompt: t.prompt,
        agentRole: t.agentRole as AgentRole,
        requestedToolHint: t.requestedToolHint as ToolName | null,
        status: t.status as TaskStatus,
        finalSummary: t.finalSummary,
        errorMessage: t.errorMessage,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
        decision: (dec?.decision as DecisionType) ?? null,
        riskScore: dec?.riskScore ?? null,
        toolName: (act?.toolName as ToolName) ?? null,
        payloadHash: act?.payloadHash ?? null,
        approvalStatus: (app?.status as 'pending' | 'approved' | 'rejected') ?? null,
      };
    });
  } catch (error) {
    console.error('Failed to list tasks:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getTaskDetailForUser(
  taskId: number,
  userId: number,
): Promise<TaskDetailRecord | null> {
  if (!isPostgresConfigured) return localStore.getTaskDetailForUser(taskId, userId);
  try {
    const [task] = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .limit(1);
    if (!task) return null;

    const [act] = await db
      .select()
      .from(actionRequests)
      .where(and(eq(actionRequests.taskId, taskId), eq(actionRequests.userId, userId)))
      .limit(1);

    const dec = act
      ? (
          await db
            .select()
            .from(securityDecisions)
            .where(eq(securityDecisions.actionId, act.actionId))
            .limit(1)
        )[0]
      : undefined;

    const app = act
      ? (
          await db
            .select()
            .from(approvalRequests)
            .where(and(eq(approvalRequests.actionId, act.actionId), eq(approvalRequests.userId, userId)))
            .limit(1)
        )[0]
      : undefined;

    const exec = act
      ? (
          await db
            .select()
            .from(executionResults)
            .where(eq(executionResults.actionId, act.actionId))
            .orderBy(desc(executionResults.executedAt))
            .limit(1)
        )[0]
      : undefined;

    const logs = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.taskId, taskId), eq(auditLogs.userId, userId)))
      .orderBy(desc(auditLogs.createdAt));

    return {
      id: task.id,
      taskCode: task.taskCode,
      prompt: task.prompt,
      agentRole: task.agentRole as AgentRole,
      requestedToolHint: task.requestedToolHint as ToolName | null,
      status: task.status as TaskStatus,
      researchOutput: task.researchOutput,
      analysisOutput: task.analysisOutput,
      planningOutput: task.planningOutput,
      verificationOutput: task.verificationOutput,
      finalSummary: task.finalSummary,
      errorMessage: task.errorMessage,
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString(),
      actionRequest: act ? mapAction(act) : null,
      securityDecision: dec ? mapDecision(dec) : null,
      approvalRequest: app
        ? {
            id: app.id,
            actionId: app.actionId,
            taskId: app.taskId,
            payloadHash: app.payloadHash,
            status: app.status as 'pending' | 'approved' | 'rejected',
            reviewerEmail: app.reviewerEmail,
            reviewNote: app.reviewNote,
            decidedAt: app.decidedAt ? app.decidedAt.toISOString() : null,
            createdAt: app.createdAt.toISOString(),
          }
        : null,
      executionResult: exec ? mapExecution(exec) : null,
      auditLogs: logs.map(mapAudit),
    };
  } catch (error) {
    console.error('Failed to load task detail:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listApprovalsForUser(userId: number): Promise<ApprovalRequestRecord[]> {
  if (!isPostgresConfigured) return localStore.listApprovalsForUser(userId);
  try {
    const rows = await db
      .select()
      .from(approvalRequests)
      .where(eq(approvalRequests.userId, userId))
      .orderBy(desc(approvalRequests.createdAt));

    const actRows = await db
      .select()
      .from(actionRequests)
      .where(eq(actionRequests.userId, userId));
    const decRows = await db.select().from(securityDecisions);
    const taskRows = await db.select().from(tasks).where(eq(tasks.userId, userId));

    const actMap = new Map(actRows.map((a) => [a.actionId, a]));
    const decMap = new Map(decRows.map((d) => [d.actionId, d]));
    const taskMap = new Map(taskRows.map((t) => [t.id, t]));

    return rows.map((ap) => {
      const act = actMap.get(ap.actionId);
      const dec = decMap.get(ap.actionId);
      const t = ap.taskId ? taskMap.get(ap.taskId) : undefined;
      return {
        id: ap.id,
        actionId: ap.actionId,
        taskId: ap.taskId,
        payloadHash: ap.payloadHash,
        status: ap.status as 'pending' | 'approved' | 'rejected',
        reviewerEmail: ap.reviewerEmail,
        reviewNote: ap.reviewNote,
        decidedAt: ap.decidedAt ? ap.decidedAt.toISOString() : null,
        createdAt: ap.createdAt.toISOString(),
        action: act ? mapAction(act) : undefined,
        decision: dec ? mapDecision(dec) : undefined,
        taskCode: t?.taskCode,
        taskPrompt: t?.prompt,
      };
    });
  } catch (error) {
    console.error('Failed to list approvals:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getApprovalBundleByActionId(actionId: string, userId: number) {
  if (!isPostgresConfigured) return localStore.getApprovalBundleByActionId(actionId, userId);
  try {
    const [approval] = await db
      .select()
      .from(approvalRequests)
      .where(and(eq(approvalRequests.actionId, actionId), eq(approvalRequests.userId, userId)))
      .limit(1);
    if (!approval) return null;

    const [action] = await db
      .select()
      .from(actionRequests)
      .where(and(eq(actionRequests.actionId, actionId), eq(actionRequests.userId, userId)))
      .limit(1);

    const [decision] = await db
      .select()
      .from(securityDecisions)
      .where(eq(securityDecisions.actionId, actionId))
      .limit(1);

    const task = approval.taskId
      ? (
          await db
            .select()
            .from(tasks)
            .where(and(eq(tasks.id, approval.taskId), eq(tasks.userId, userId)))
            .limit(1)
        )[0]
      : null;

    return {
      approval,
      action: action ? mapAction(action) : null,
      decision: decision ? mapDecision(decision) : null,
      task,
    };
  } catch (error) {
    console.error('Failed to load approval bundle:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateApprovalDecision(params: {
  actionId: string;
  userId: number;
  status: 'approved' | 'rejected';
  reviewerEmail: string;
  reviewNote: string | null;
}) {
  if (!isPostgresConfigured) return localStore.updateApprovalDecision(params);
  try {
    const [row] = await db
      .update(approvalRequests)
      .set({
        status: params.status,
        reviewerEmail: params.reviewerEmail,
        reviewNote: params.reviewNote,
        decidedAt: new Date(),
      })
      .where(
        and(eq(approvalRequests.actionId, params.actionId), eq(approvalRequests.userId, params.userId)),
      )
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to update approval:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export async function listAuditLogsForUser(userId: number): Promise<AuditLogRecord[]> {
  if (!isPostgresConfigured) return localStore.listAuditLogsForUser(userId);
  try {
    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userId, userId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(250);
    return rows.map(mapAudit);
  } catch (error) {
    console.error('Failed to list audit logs:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteTaskForUser(taskId: number, userId: number): Promise<boolean> {
  if (!isPostgresConfigured) return localStore.deleteTaskForUser(taskId, userId);
  try {
    const deleted = await db
      .delete(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .returning({ id: tasks.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete task:', error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}
