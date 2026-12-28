import crypto from 'node:crypto';

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }
  const sorted: Record<string, unknown> = {};
  const keys = Object.keys(value as Record<string, unknown>).sort();
  for (const key of keys) {
    sorted[key] = canonicalize((value as Record<string, unknown>)[key]);
  }
  return sorted;
}

export function canonicalJson(payload: Record<string, unknown>): string {
  return JSON.stringify(canonicalize(payload));
}

export function computePayloadHash(input: {
  actionId: string;
  toolName: string;
  targetResource: string;
  agentRole: string;
  payload: Record<string, unknown>;
}): string {
  const canonical = canonicalJson({
    action_id: input.actionId,
    agent_role: input.agentRole,
    payload: input.payload,
    target_resource: input.targetResource,
    tool_name: input.toolName,
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function verifyPayloadHashEqual(submittedHash: string, storedHash: string): boolean {
  if (typeof submittedHash !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const a = Buffer.from(submittedHash.trim().toLowerCase(), 'utf8');
  const b = Buffer.from(storedHash.trim().toLowerCase(), 'utf8');
  if (a.length !== b.length || a.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}
