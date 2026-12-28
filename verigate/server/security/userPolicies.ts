import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { ToolName } from '../../src/types/contracts.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const POLICIES_FILE = path.join(DATA_DIR, 'user_policies.json');

export interface UserPolicyRule {
  id: string;
  name: string;
  toolName: ToolName | 'any';
  keywordOrResource: string;
  action: 'REJECT' | 'ESCALATE';
  reason: string;
  enabled: boolean;
  createdAt: string;
}

const DEFAULT_USER_POLICIES: UserPolicyRule[] = [
  {
    id: 'pol-protect-prod',
    name: 'Protect Production Resources',
    toolName: 'any',
    keywordOrResource: 'prod',
    action: 'ESCALATE',
    reason: 'User-defined policy requires explicit human approval for any action targeting production resources.',
    enabled: true,
    createdAt: new Date(0).toISOString(),
  },
  {
    id: 'pol-block-bulk-export',
    name: 'Block External Customer Exports',
    toolName: 'export_dataset',
    keywordOrResource: 'customer',
    action: 'REJECT',
    reason: 'User-defined policy prohibits exporting raw customer datasets.',
    enabled: true,
    createdAt: new Date(0).toISOString(),
  },
];

export function loadUserPolicies(): UserPolicyRule[] {
  try {
    if (!fs.existsSync(POLICIES_FILE)) {
      return DEFAULT_USER_POLICIES;
    }
    const raw = fs.readFileSync(POLICIES_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as UserPolicyRule[];
    return Array.isArray(parsed) ? parsed : DEFAULT_USER_POLICIES;
  } catch {
    return DEFAULT_USER_POLICIES;
  }
}

export function saveUserPolicies(rules: UserPolicyRule[]): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(POLICIES_FILE, JSON.stringify(rules, null, 2), 'utf-8');
}

export function addUserPolicy(input: {
  name: string;
  toolName: ToolName | 'any';
  keywordOrResource: string;
  action: 'REJECT' | 'ESCALATE';
  reason: string;
}): UserPolicyRule {
  const rules = loadUserPolicies();
  const created: UserPolicyRule = {
    id: `pol-${crypto.randomBytes(4).toString('hex')}`,
    name: input.name.trim(),
    toolName: input.toolName,
    keywordOrResource: input.keywordOrResource.trim(),
    action: input.action,
    reason: input.reason.trim(),
    enabled: true,
    createdAt: new Date().toISOString(),
  };
  saveUserPolicies([created, ...rules]);
  return created;
}

export function toggleUserPolicy(id: string): UserPolicyRule | null {
  const rules = loadUserPolicies();
  const target = rules.find((r) => r.id === id);
  if (!target) return null;
  target.enabled = !target.enabled;
  saveUserPolicies(rules);
  return target;
}

export function deleteUserPolicy(id: string): boolean {
  const rules = loadUserPolicies();
  const next = rules.filter((r) => r.id !== id);
  if (next.length === rules.length) return false;
  saveUserPolicies(next);
  return true;
}

export interface PolicyConflict {
  ruleId: string;
  ruleName: string;
  action: 'REJECT' | 'ESCALATE';
  reason: string;
}

export function evaluateUserPolicyConflicts(params: {
  toolName: ToolName;
  targetResource: string;
  justification: string;
  payload: Record<string, unknown>;
  sourcePrompt?: string;
}): PolicyConflict[] {
  const rules = loadUserPolicies().filter((r) => r.enabled);
  const haystack = [
    params.targetResource,
    params.justification,
    params.sourcePrompt ?? '',
    JSON.stringify(params.payload),
  ]
    .join(' ')
    .toLowerCase();

  const conflicts: PolicyConflict[] = [];
  for (const rule of rules) {
    const toolMatches = rule.toolName === 'any' || rule.toolName === params.toolName;
    if (!toolMatches) continue;
    const kw = rule.keywordOrResource.trim().toLowerCase();
    if (!kw || haystack.includes(kw)) {
      conflicts.push({
        ruleId: rule.id,
        ruleName: rule.name,
        action: rule.action,
        reason: rule.reason,
      });
    }
  }
  return conflicts;
}
