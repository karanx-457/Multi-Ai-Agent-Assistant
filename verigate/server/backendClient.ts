import type { AgentRole, DecisionType, ToolName } from '../src/types/contracts.ts';

const DEFAULT_BACKEND_URL = 'http://127.0.0.1:8000';

export function getPythonBackendUrl(): string {
  return (process.env['BACKEND_URL'] ?? DEFAULT_BACKEND_URL).replace(/\/+$/, '');
}

export interface PythonBackendHealth {
  connected: boolean;
  url: string;
  service?: string;
  tools: string[];
  error?: string;
}

export interface PythonBackendExecutionResult {
  reachable: boolean;
  success: boolean;
  status?: string;
  action_id?: string;
  tool_name?: string;
  data?: unknown;
  executed_at?: string;
  fingerprint?: string;
  engine?: string;
  error_type?: string;
  error_message?: string;
}

function mapToolToPythonBackend(
  toolName: ToolName,
  targetResource: string,
  payload: Record<string, unknown>,
): { toolName: string; parameters: Record<string, unknown> } | null {
  switch (toolName) {
    case 'read_report':
      return {
        toolName: 'read_file',
        parameters: {
          filename: String(payload['filename'] ?? targetResource ?? 'report.txt'),
        },
      };
    case 'query_metrics':
      return {
        toolName: 'search_documents',
        parameters: {
          query: String(payload['query'] ?? targetResource ?? 'metrics'),
        },
      };
    case 'send_email':
      return {
        toolName: 'send_email',
        parameters: {
          recipient: String(payload['recipient'] ?? payload['to'] ?? targetResource ?? 'recipient@example.com'),
          content: String(payload['content'] ?? payload['body'] ?? payload['subject'] ?? 'Automated message'),
        },
      };
    default:
      return null;
  }
}

export async function checkPythonBackendHealth(): Promise<PythonBackendHealth> {
  const url = getPythonBackendUrl();
  try {
    const response = await fetch(`${url}/health`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) {
      return {
        connected: false,
        url,
        tools: [],
        error: `HTTP ${response.status}`,
      };
    }
    const body = (await response.json()) as {
      status?: string;
      service?: string;
      tools?: string[];
    };
    return {
      connected: body.status === 'ok',
      url,
      service: body.service,
      tools: Array.isArray(body.tools) ? body.tools : [],
    };
  } catch (err) {
    return {
      connected: false,
      url,
      tools: [],
      error: err instanceof Error ? err.message : 'Connection failed',
    };
  }
}

export async function executeViaPythonBackend(params: {
  actionId: string;
  userId: string | number;
  agentRole: AgentRole;
  toolName: ToolName;
  targetResource: string;
  effectivePayload: Record<string, unknown>;
  decision: DecisionType | 'ALLOW';
  approvedBy?: string;
}): Promise<PythonBackendExecutionResult> {
  const mapped = mapToolToPythonBackend(
    params.toolName,
    params.targetResource,
    params.effectivePayload,
  );
  if (!mapped) {
    return {
      reachable: false,
      success: false,
      error_type: 'UnsupportedToolMapping',
      error_message: `Tool '${params.toolName}' uses local TypeScript sandbox.`,
    };
  }

  return callRawPythonExecute({
    action_id: params.actionId,
    user_id: String(params.userId),
    agent_id: params.agentRole,
    tool_name: mapped.toolName,
    parameters: mapped.parameters,
    resource: params.targetResource,
    purpose: `VeriGate ${params.toolName} execution`,
    decision: params.decision,
    approved_by: params.approvedBy ?? 'verigate_gateway',
  });
}

export async function callRawPythonExecute(
  body: Record<string, unknown>,
): Promise<PythonBackendExecutionResult> {
  const url = getPythonBackendUrl();
  try {
    const response = await fetch(`${url}/api/backend/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(3000),
    });
    const json = (await response.json()) as Record<string, unknown>;
    return {
      reachable: true,
      success: Boolean(json['success']),
      status: typeof json['status'] === 'string' ? json['status'] : undefined,
      action_id: typeof json['action_id'] === 'string' ? json['action_id'] : undefined,
      tool_name: typeof json['tool_name'] === 'string' ? json['tool_name'] : undefined,
      data: json['data'],
      executed_at: typeof json['executed_at'] === 'string' ? json['executed_at'] : undefined,
      fingerprint: typeof json['fingerprint'] === 'string' ? json['fingerprint'] : undefined,
      engine: typeof json['engine'] === 'string' ? json['engine'] : undefined,
      error_type: typeof json['error_type'] === 'string' ? json['error_type'] : undefined,
      error_message: typeof json['error_message'] === 'string' ? json['error_message'] : undefined,
    };
  } catch (err) {
    return {
      reachable: false,
      success: false,
      error_type: 'BackendUnreachable',
      error_message: err instanceof Error ? err.message : 'Failed to reach Python backend.',
    };
  }
}
