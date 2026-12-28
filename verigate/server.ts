import 'dotenv/config';
import dotenv from 'dotenv';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  AGENT_ROLES,
  ActionRequestInputSchema,
  ApprovalDecisionInputSchema,
  CreateTaskInputSchema,
  type AgentRole,
  type PolicyCatalogResponse,
} from './src/types/contracts.ts';
import {
  deleteTaskForUser,
  getTaskDetailForUser,
  insertAuditLog,
  listApprovalsForUser,
  listAuditLogsForUser,
  listTasksForUser,
  updateTaskRecord,
  upsertUser,
} from './src/db/repository.ts';
import {
  evaluateDirectGatewayAction,
  processHumanApproval,
  runTaskWorkflow,
} from './server/orchestrator.ts';
import { ROLE_METADATA, TOOL_REGISTRY } from './server/security/rbac.ts';
import { THREAT_RULES } from './server/security/threatDetector.ts';
import { PII_RULES } from './server/security/piiDetector.ts';
import {
  callRawPythonExecute,
  checkPythonBackendHealth,
} from './server/backendClient.ts';
import {
  addUserPolicy,
  deleteUserPolicy,
  loadUserPolicies,
  toggleUserPolicy,
} from './server/security/userPolicies.ts';

const app = express();
const PORT = Number(process.env['PORT'] ?? 3000);

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '1mb' }));

async function resolveCurrentUser(req: AuthRequest) {
  const uid = req.user!.uid;
  const email = req.user!.email ?? 'unknown@user';
  const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
  return upsertUser(uid, email, name);
}

const ROLE_RANK: Record<AgentRole, number> = {
  researcher: 0,
  analyst: 1,
  operator: 2,
  admin: 3,
};

function getHeaderRole(req: AuthRequest): AgentRole | null {
  const raw = req.header('x-user-role')?.trim().toLowerCase();
  if (raw && (AGENT_ROLES as readonly string[]).includes(raw)) {
    return raw as AgentRole;
  }
  return null;
}

// Public read-only deterministic policy catalog (contains no user data or secrets)
app.get('/api/policies', (_req, res) => {
  const catalog: PolicyCatalogResponse = {
    tools: Object.values(TOOL_REGISTRY),
    roles: ROLE_METADATA,
    threatRules: THREAT_RULES.map((r) => ({
      ruleId: r.ruleId,
      label: r.label,
      severity: r.severity,
      weight: r.weight,
    })),
    piiEntities: PII_RULES.map((p) => ({
      entityType: p.entityType,
      severity: p.severity,
      redactionToken: p.redactionToken,
    })),
  };
  res.json(catalog);
});

// User-defined security policies (conflict detection)
app.get('/api/user-policies', (_req, res) => {
  res.json({ policies: loadUserPolicies() });
});

app.post('/api/user-policies', requireAuth, (req: AuthRequest, res) => {
  const headerRole = getHeaderRole(req);
  if (headerRole && ROLE_RANK[headerRole] < ROLE_RANK['operator']) {
    res.status(403).json({
      error: `Access denied: role "${headerRole}" is not permitted to create user-defined policies.`,
    });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const name = String(body['name'] ?? '').trim();
  const toolName = String(body['toolName'] ?? 'any').trim();
  const keywordOrResource = String(body['keywordOrResource'] ?? '').trim();
  const action = String(body['action'] ?? 'ESCALATE').toUpperCase();
  const reason = String(body['reason'] ?? '').trim();

  if (!name || !reason || (action !== 'REJECT' && action !== 'ESCALATE')) {
    res.status(400).json({ error: 'Invalid user policy payload.' });
    return;
  }
  const created = addUserPolicy({
    name,
    toolName: toolName === 'any' ? 'any' : (toolName as (typeof TOOL_REGISTRY)[keyof typeof TOOL_REGISTRY]['name']),
    keywordOrResource,
    action,
    reason,
  });
  res.status(201).json({ policy: created });
});

app.patch('/api/user-policies/:id/toggle', requireAuth, (req: AuthRequest, res) => {
  const headerRole = getHeaderRole(req);
  if (headerRole && ROLE_RANK[headerRole] < ROLE_RANK['operator']) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const updated = toggleUserPolicy(req.params.id);
  if (!updated) {
    res.status(404).json({ error: 'User policy not found.' });
    return;
  }
  res.json({ policy: updated });
});

app.delete('/api/user-policies/:id', requireAuth, (req: AuthRequest, res) => {
  const headerRole = getHeaderRole(req);
  if (headerRole && ROLE_RANK[headerRole] < ROLE_RANK['operator']) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const deleted = deleteUserPolicy(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'User policy not found.' });
    return;
  }
  res.json({ deleted: true });
});

// Python Controlled Execution Engine health & direct execution bridge
app.get('/api/backend/health', async (_req, res) => {
  const health = await checkPythonBackendHealth();
  res.json(health);
});

app.post('/api/backend/execute', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const body =
      req.body && typeof req.body === 'object'
        ? (req.body as Record<string, unknown>)
        : {};
    const result = await callRawPythonExecute({
      ...body,
      user_id: body['user_id'] ?? String(user.id),
    });
    if (!result.reachable) {
      res.status(503).json(result);
      return;
    }
    res.status(result.success ? 200 : 403).json(result);
  } catch (error) {
    console.error('POST /api/backend/execute failed:', error);
    const message = error instanceof Error ? error.message : 'Backend execution failed.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/tasks', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const items = await listTasksForUser(user.id);
    res.json({ tasks: items });
  } catch (error) {
    console.error('GET /api/tasks failed:', error);
    const message = error instanceof Error ? error.message : 'Failed to load tasks.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/tasks/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const taskId = Number(req.params.id);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const user = await resolveCurrentUser(req);
    const detail = await getTaskDetailForUser(taskId, user.id);
    if (!detail) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json({ task: detail });
  } catch (error) {
    console.error('GET /api/tasks/:id failed:', error);
    const message = error instanceof Error ? error.message : 'Failed to load task.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/tasks', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = CreateTaskInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid task input.',
        details: parsed.error.flatten(),
      });
      return;
    }
    const headerRole = getHeaderRole(req);
    if (headerRole === 'analyst') {
      res.status(403).json({
        error: 'Access denied: analyst role has read-only permissions and cannot create tasks.',
      });
      return;
    }
    if (headerRole && ROLE_RANK[parsed.data.agent_role] > ROLE_RANK[headerRole]) {
      res.status(403).json({
        error: `Access denied: role "${headerRole}" cannot execute tasks as "${parsed.data.agent_role}".`,
      });
      return;
    }
    const user = await resolveCurrentUser(req);
    const detail = await runTaskWorkflow({
      userId: user.id,
      prompt: parsed.data.prompt,
      agentRole: parsed.data.agent_role,
      toolHint: parsed.data.tool_hint,
    });
    res.status(201).json({ task: detail });
  } catch (error) {
    console.error('POST /api/tasks failed:', error);
    const message = error instanceof Error ? error.message : 'Workflow execution failed.';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/tasks/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const headerRole = getHeaderRole(req);
    if (headerRole !== 'admin') {
      res.status(403).json({
        error: 'Access denied: only Admin can update executed tasks.',
      });
      return;
    }
    const taskId = Number(req.params.id);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const finalSummary =
      typeof body['finalSummary'] === 'string' ? body['finalSummary'].trim() : undefined;
    const verificationOutput =
      typeof body['verificationOutput'] === 'string'
        ? body['verificationOutput'].trim()
        : undefined;

    if (finalSummary === undefined && verificationOutput === undefined) {
      res.status(400).json({ error: 'Provide finalSummary or verificationOutput to update.' });
      return;
    }

    const user = await resolveCurrentUser(req);
    const updated = await updateTaskRecord(taskId, user.id, {
      ...(finalSummary !== undefined ? { finalSummary } : {}),
      ...(verificationOutput !== undefined ? { verificationOutput } : {}),
    });
    if (!updated) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    await insertAuditLog({
      taskId,
      userId: user.id,
      eventType: 'TASK_UPDATED',
      actor: user.email,
      severity: 'info',
      summary: `Admin updated executed task #${taskId}.`,
    });

    const detail = await getTaskDetailForUser(taskId, user.id);
    res.json({ task: detail });
  } catch (error) {
    console.error('PATCH /api/tasks/:id failed:', error);
    const message = error instanceof Error ? error.message : 'Failed to update task.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/tasks/:id/export', requireAuth, async (req: AuthRequest, res) => {
  try {
    const headerRole = getHeaderRole(req);
    if (headerRole !== 'admin') {
      res.status(403).json({
        error: 'Access denied: only Admin can export task output files.',
      });
      return;
    }
    const taskId = Number(req.params.id);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const user = await resolveCurrentUser(req);
    const detail = await getTaskDetailForUser(taskId, user.id);
    if (!detail) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    await insertAuditLog({
      taskId,
      userId: user.id,
      eventType: 'TASK_EXPORTED',
      actor: user.email,
      severity: 'info',
      summary: `Admin exported ${String(req.query['format'] ?? 'file').toUpperCase()} for ${detail.taskCode}.`,
    });

    res.json({ task: detail });
  } catch (error) {
    console.error('GET /api/tasks/:id/export failed:', error);
    const message = error instanceof Error ? error.message : 'Failed to export task.';
    res.status(500).json({ error: message });
  }
});

app.delete('/api/tasks/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const headerRole = getHeaderRole(req);
    if (headerRole !== 'admin') {
      res.status(403).json({
        error: 'Access denied: only Admin can delete executed tasks.',
      });
      return;
    }
    const taskId = Number(req.params.id);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const user = await resolveCurrentUser(req);
    const deleted = await deleteTaskForUser(taskId, user.id);
    if (!deleted) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/tasks/:id failed:', error);
    const message = error instanceof Error ? error.message : 'Failed to delete task.';
    res.status(500).json({ error: message });
  }
});

// Frozen Security Gateway contract: POST /api/security/action
app.post('/api/security/action', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = ActionRequestInputSchema.safeParse(req.body);
    if (!parsed.success) {
      // Fail-closed: malformed ActionRequest returns REJECT
      res.status(400).json({
        decision: 'REJECT',
        gateway_error: false,
        error: 'ActionRequest schema validation failed (fail-closed rejection).',
        details: parsed.error.flatten(),
      });
      return;
    }
    const user = await resolveCurrentUser(req);
    const result = await evaluateDirectGatewayAction({
      userId: user.id,
      input: parsed.data,
    });
    res.json(result);
  } catch (error) {
    console.error('POST /api/security/action failed (fail-closed):', error);
    res.status(500).json({
      decision: 'REJECT',
      gateway_error: true,
      error: 'Security Gateway error triggered fail-closed block.',
    });
  }
});

app.get('/api/approvals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const approvals = await listApprovalsForUser(user.id);
    res.json({ approvals });
  } catch (error) {
    console.error('GET /api/approvals failed:', error);
    const message = error instanceof Error ? error.message : 'Failed to load approval queue.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/approvals/:actionId/decision', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = ApprovalDecisionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid approval payload. Must include action_id, payload_hash, and decision.',
        details: parsed.error.flatten(),
      });
      return;
    }
    const headerRole = getHeaderRole(req);
    if (headerRole && ROLE_RANK[headerRole] < ROLE_RANK['operator']) {
      res.status(403).json({
        error: `Access denied: role "${headerRole}" is not permitted to approve or reject escalated actions.`,
      });
      return;
    }
    const user = await resolveCurrentUser(req);
    const outcome = await processHumanApproval({
      userId: user.id,
      reviewerEmail: user.email,
      actionId: req.params.actionId,
      body: parsed.data,
    });
    res.status(outcome.statusCode).json(outcome.payload);
  } catch (error) {
    console.error('POST /api/approvals/:actionId/decision failed:', error);
    const message = error instanceof Error ? error.message : 'Failed to process approval.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/audit', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const logs = await listAuditLogsForUser(user.id);
    res.json({ logs });
  } catch (error) {
    console.error('GET /api/audit failed:', error);
    const message = error instanceof Error ? error.message : 'Failed to load audit logs.';
    res.status(500).json({ error: message });
  }
});

// Unknown API routes return clean JSON 404
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const host = process.env['HOST'] ?? '0.0.0.0';
  app.listen(PORT, host, () => {
    console.log(`VeriGate server listening on http://localhost:${PORT} (bound to ${host})`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start VeriGate server:', error);
  process.exit(1);
});
