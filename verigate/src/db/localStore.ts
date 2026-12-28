import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const DB_FILE = path.join(DATA_DIR, 'local_db.json');

interface StoredUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  createdAt: string;
}

interface StoredTask {
  id: number;
  taskCode: string;
  userId: number;
  prompt: string;
  agentRole: string;
  requestedToolHint: string | null;
  status: string;
  researchOutput: string | null;
  analysisOutput: string | null;
  planningOutput: string | null;
  verificationOutput: string | null;
  finalSummary: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

interface StoredActionRequest {
  id: number;
  actionId: string;
  taskId: number | null;
  userId: number;
  source: string;
  toolName: string;
  targetResource: string;
  justification: string;
  agentRole: string;
  payloadJson: string;
  payloadHash: string;
  createdAt: string;
}

interface StoredSecurityDecision {
  id: number;
  actionId: string;
  decision: string;
  riskScore: number;
  rbacAllowed: boolean;
  rbacReason: string;
  threatScore: number;
  threatFlagsJson: string;
  piiFoundJson: string;
  decisionReasonsJson: string;
  modifiedPayloadJson: string | null;
  evaluatedPayloadHash: string;
  gatewayError: boolean;
  createdAt: string;
}

interface StoredApprovalRequest {
  id: number;
  actionId: string;
  taskId: number | null;
  userId: number;
  payloadHash: string;
  status: string;
  reviewerEmail: string | null;
  reviewNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

interface StoredExecutionResult {
  id: number;
  actionId: string;
  taskId: number | null;
  status: string;
  payloadHashVerified: boolean;
  submittedHash: string;
  storedHash: string;
  sandboxOutputJson: string;
  executedAt: string;
}

interface StoredAuditLog {
  id: number;
  taskId: number | null;
  actionId: string | null;
  userId: number;
  eventType: string;
  actor: string;
  severity: string;
  summary: string;
  payloadHash: string | null;
  metadataJson: string | null;
  createdAt: string;
}

interface LocalDatabase {
  seq: number;
  users: StoredUser[];
  tasks: StoredTask[];
  actionRequests: StoredActionRequest[];
  securityDecisions: StoredSecurityDecision[];
  approvalRequests: StoredApprovalRequest[];
  executionResults: StoredExecutionResult[];
  auditLogs: StoredAuditLog[];
}

function emptyDb(): LocalDatabase {
  return {
    seq: 1,
    users: [],
    tasks: [],
    actionRequests: [],
    securityDecisions: [],
    approvalRequests: [],
    executionResults: [],
    auditLogs: [],
  };
}

function loadDb(): LocalDatabase {
  try {
    if (!fs.existsSync(DB_FILE)) {
      return emptyDb();
    }
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    return { ...emptyDb(), ...(JSON.parse(raw) as Partial<LocalDatabase>) };
  } catch {
    return emptyDb();
  }
}

function saveDb(state: LocalDatabase): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(state, null, 2), 'utf-8');
}

function nextId(state: LocalDatabase): number {
  const id = state.seq;
  state.seq += 1;
  return id;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapAction(row: StoredActionRequest): ActionRequestRecord {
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
    createdAt: row.createdAt,
  };
}

function mapDecision(row: StoredSecurityDecision): SecurityDecisionRecord {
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
    createdAt: row.createdAt,
  };
}

function mapExecution(row: StoredExecutionResult): ExecutionResultRecord {
  return {
    id: row.id,
    actionId: row.actionId,
    taskId: row.taskId,
    status: row.status as 'executed' | 'blocked' | 'failed',
    payloadHashVerified: row.payloadHashVerified,
    submittedHash: row.submittedHash,
    storedHash: row.storedHash,
    sandboxOutput: safeJsonParse<Record<string, unknown>>(row.sandboxOutputJson, {}),
    executedAt: row.executedAt,
  };
}

function mapAudit(row: StoredAuditLog): AuditLogRecord {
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
    createdAt: row.createdAt,
  };
}

export const localStore = {
  async upsertUser(uid: string, email: string, displayName?: string) {
    const state = loadDb();
    const existing = state.users.find((u) => u.uid === uid);
    if (existing) {
      existing.email = email;
      existing.displayName = displayName ?? null;
      saveDb(state);
      return existing;
    }
    const created: StoredUser = {
      id: nextId(state),
      uid,
      email,
      displayName: displayName ?? null,
      createdAt: new Date().toISOString(),
    };
    state.users.push(created);
    saveDb(state);
    return created;
  },

  async createTaskRecord(params: {
    taskCode: string;
    userId: number;
    prompt: string;
    agentRole: AgentRole;
    requestedToolHint?: ToolName;
  }) {
    const state = loadDb();
    const now = new Date().toISOString();
    const row: StoredTask = {
      id: nextId(state),
      taskCode: params.taskCode,
      userId: params.userId,
      prompt: params.prompt,
      agentRole: params.agentRole,
      requestedToolHint: params.requestedToolHint ?? null,
      status: 'running',
      researchOutput: null,
      analysisOutput: null,
      planningOutput: null,
      verificationOutput: null,
      finalSummary: null,
      errorMessage: null,
      createdAt: now,
      updatedAt: now,
    };
    state.tasks.push(row);
    saveDb(state);
    return row;
  },

  async updateTaskRecord(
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
    const state = loadDb();
    const row = state.tasks.find((t) => t.id === taskId && t.userId === userId);
    if (!row) return undefined;
    Object.assign(row, patch, { updatedAt: new Date().toISOString() });
    saveDb(state);
    return row;
  },

  async insertActionRequest(params: {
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
    const state = loadDb();
    const row: StoredActionRequest = {
      id: nextId(state),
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
      createdAt: new Date().toISOString(),
    };
    state.actionRequests.push(row);
    saveDb(state);
    return row;
  },

  async insertSecurityDecision(params: {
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
    const state = loadDb();
    const row: StoredSecurityDecision = {
      id: nextId(state),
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
      createdAt: new Date().toISOString(),
    };
    state.securityDecisions.push(row);
    saveDb(state);
    return row;
  },

  async insertApprovalRequest(params: {
    actionId: string;
    taskId: number | null;
    userId: number;
    payloadHash: string;
  }) {
    const state = loadDb();
    const row: StoredApprovalRequest = {
      id: nextId(state),
      actionId: params.actionId,
      taskId: params.taskId,
      userId: params.userId,
      payloadHash: params.payloadHash,
      status: 'pending',
      reviewerEmail: null,
      reviewNote: null,
      decidedAt: null,
      createdAt: new Date().toISOString(),
    };
    state.approvalRequests.push(row);
    saveDb(state);
    return row;
  },

  async insertExecutionResult(params: {
    actionId: string;
    taskId: number | null;
    status: 'executed' | 'blocked' | 'failed';
    payloadHashVerified: boolean;
    submittedHash: string;
    storedHash: string;
    sandboxOutput: Record<string, unknown>;
  }) {
    const state = loadDb();
    const row: StoredExecutionResult = {
      id: nextId(state),
      actionId: params.actionId,
      taskId: params.taskId,
      status: params.status,
      payloadHashVerified: params.payloadHashVerified,
      submittedHash: params.submittedHash,
      storedHash: params.storedHash,
      sandboxOutputJson: JSON.stringify(params.sandboxOutput),
      executedAt: new Date().toISOString(),
    };
    state.executionResults.push(row);
    saveDb(state);
    return row;
  },

  async insertAuditLog(params: {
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
    const state = loadDb();
    const row: StoredAuditLog = {
      id: nextId(state),
      taskId: params.taskId ?? null,
      actionId: params.actionId ?? null,
      userId: params.userId,
      eventType: params.eventType,
      actor: params.actor,
      severity: params.severity,
      summary: params.summary,
      payloadHash: params.payloadHash ?? null,
      metadataJson: params.metadata ? JSON.stringify(params.metadata) : null,
      createdAt: new Date().toISOString(),
    };
    state.auditLogs.push(row);
    saveDb(state);
    return row;
  },

  async listTasksForUser(userId: number): Promise<TaskSummaryRecord[]> {
    const state = loadDb();
    const taskRows = state.tasks
      .filter((t) => t.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 100);

    const actionByTask = new Map<number, StoredActionRequest>();
    for (const a of state.actionRequests) {
      if (a.userId === userId && a.taskId !== null) actionByTask.set(a.taskId, a);
    }
    const decisionByAction = new Map(
      state.securityDecisions.map((d) => [d.actionId, d]),
    );
    const approvalByAction = new Map(
      state.approvalRequests
        .filter((ap) => ap.userId === userId)
        .map((ap) => [ap.actionId, ap]),
    );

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
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
        decision: (dec?.decision as DecisionType) ?? null,
        riskScore: dec?.riskScore ?? null,
        toolName: (act?.toolName as ToolName) ?? null,
        payloadHash: act?.payloadHash ?? null,
        approvalStatus: (app?.status as 'pending' | 'approved' | 'rejected') ?? null,
      };
    });
  },

  async getTaskDetailForUser(
    taskId: number,
    userId: number,
  ): Promise<TaskDetailRecord | null> {
    const state = loadDb();
    const task = state.tasks.find((t) => t.id === taskId && t.userId === userId);
    if (!task) return null;

    const act = state.actionRequests.find(
      (a) => a.taskId === taskId && a.userId === userId,
    );
    const dec = act
      ? state.securityDecisions.find((d) => d.actionId === act.actionId)
      : undefined;
    const app = act
      ? state.approvalRequests.find(
          (ap) => ap.actionId === act.actionId && ap.userId === userId,
        )
      : undefined;
    const exec = act
      ? state.executionResults
          .filter((e) => e.actionId === act.actionId)
          .sort((a, b) => b.executedAt.localeCompare(a.executedAt))[0]
      : undefined;
    const logs = state.auditLogs
      .filter((l) => l.taskId === taskId && l.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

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
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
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
            decidedAt: app.decidedAt,
            createdAt: app.createdAt,
          }
        : null,
      executionResult: exec ? mapExecution(exec) : null,
      auditLogs: logs.map(mapAudit),
    };
  },

  async listApprovalsForUser(userId: number): Promise<ApprovalRequestRecord[]> {
    const state = loadDb();
    const rows = state.approvalRequests
      .filter((ap) => ap.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const actMap = new Map(
      state.actionRequests
        .filter((a) => a.userId === userId)
        .map((a) => [a.actionId, a]),
    );
    const decMap = new Map(state.securityDecisions.map((d) => [d.actionId, d]));
    const taskMap = new Map(
      state.tasks.filter((t) => t.userId === userId).map((t) => [t.id, t]),
    );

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
        decidedAt: ap.decidedAt,
        createdAt: ap.createdAt,
        action: act ? mapAction(act) : undefined,
        decision: dec ? mapDecision(dec) : undefined,
        taskCode: t?.taskCode,
        taskPrompt: t?.prompt,
      };
    });
  },

  async getApprovalBundleByActionId(actionId: string, userId: number) {
    const state = loadDb();
    const approval = state.approvalRequests.find(
      (ap) => ap.actionId === actionId && ap.userId === userId,
    );
    if (!approval) return null;

    const action = state.actionRequests.find(
      (a) => a.actionId === actionId && a.userId === userId,
    );
    const decision = state.securityDecisions.find((d) => d.actionId === actionId);
    const task = approval.taskId
      ? state.tasks.find((t) => t.id === approval.taskId && t.userId === userId) ?? null
      : null;

    return {
      approval,
      action: action ? mapAction(action) : null,
      decision: decision ? mapDecision(decision) : null,
      task,
    };
  },

  async updateApprovalDecision(params: {
    actionId: string;
    userId: number;
    status: 'approved' | 'rejected';
    reviewerEmail: string;
    reviewNote: string | null;
  }) {
    const state = loadDb();
    const row = state.approvalRequests.find(
      (ap) => ap.actionId === params.actionId && ap.userId === params.userId,
    );
    if (!row) return undefined;
    row.status = params.status;
    row.reviewerEmail = params.reviewerEmail;
    row.reviewNote = params.reviewNote;
    row.decidedAt = new Date().toISOString();
    saveDb(state);
    return row;
  },

  async listAuditLogsForUser(userId: number): Promise<AuditLogRecord[]> {
    const state = loadDb();
    return state.auditLogs
      .filter((l) => l.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 250)
      .map(mapAudit);
  },

  async deleteTaskForUser(taskId: number, userId: number): Promise<boolean> {
    const state = loadDb();
    const before = state.tasks.length;
    state.tasks = state.tasks.filter(
      (t) => !(t.id === taskId && t.userId === userId),
    );
    if (state.tasks.length === before) return false;
    state.actionRequests = state.actionRequests.filter((a) => a.taskId !== taskId);
    state.approvalRequests = state.approvalRequests.filter((a) => a.taskId !== taskId);
    state.executionResults = state.executionResults.filter((e) => e.taskId !== taskId);
    state.auditLogs = state.auditLogs.filter((l) => l.taskId !== taskId);
    saveDb(state);
    return true;
  },
};
