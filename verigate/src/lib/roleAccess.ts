import { AGENT_ROLES, type AgentRole } from '../types/contracts';

export type AppViewId = 'overview' | 'tasks' | 'approvals' | 'gateway' | 'audit' | 'policies';

export const ROLE_DESCRIPTIONS: Record<AgentRole, { label: string; summary: string }> = {
  researcher: {
    label: 'Researcher',
    summary: 'Read & Write tasks (no update, delete, or export)',
  },
  analyst: {
    label: 'Analyst',
    summary: 'Read-only access (no task creation, update, delete, or export)',
  },
  operator: {
    label: 'Operator',
    summary: 'Read & Write tasks + Approvals (no update, delete, or export)',
  },
  admin: {
    label: 'Admin',
    summary: 'Full access: Read, Write, Update, Delete & Export PDF/CSV',
  },
};

const PENDING_ROLE_KEY = 'verigate_pending_role';
const USER_ROLE_PREFIX = 'verigate_role_';

function isValidRole(value: string | null): value is AgentRole {
  return Boolean(value && (AGENT_ROLES as readonly string[]).includes(value));
}

export function setPendingRole(role: AgentRole): void {
  try {
    localStorage.setItem(PENDING_ROLE_KEY, role);
  } catch {
    // storage unavailable
  }
}

export function getPendingRole(): AgentRole {
  try {
    const raw = localStorage.getItem(PENDING_ROLE_KEY);
    if (isValidRole(raw)) return raw;
  } catch {
    // storage unavailable
  }
  return 'researcher';
}

export function saveUserRole(uid: string, role: AgentRole): void {
  try {
    localStorage.setItem(`${USER_ROLE_PREFIX}${uid}`, role);
    localStorage.setItem(PENDING_ROLE_KEY, role);
  } catch {
    // storage unavailable
  }
}

export function loadUserRole(uid: string | null): AgentRole {
  if (!uid) return getPendingRole();
  try {
    const stored = localStorage.getItem(`${USER_ROLE_PREFIX}${uid}`);
    if (isValidRole(stored)) return stored;
  } catch {
    // storage unavailable
  }
  return getPendingRole();
}

export function getAllowedAgentRoles(userRole: AgentRole): AgentRole[] {
  const rank: Record<AgentRole, number> = {
    researcher: 0,
    analyst: 1,
    operator: 2,
    admin: 3,
  };
  const maxRank = rank[userRole];
  return AGENT_ROLES.filter((r) => rank[r] <= maxRank);
}

export function canAccessView(role: AgentRole, view: AppViewId): boolean {
  switch (role) {
    case 'researcher':
      return view === 'overview' || view === 'tasks' || view === 'policies';
    case 'analyst':
      return view === 'overview' || view === 'tasks' || view === 'audit' || view === 'policies';
    case 'operator':
    case 'admin':
      return true;
  }
}

export function canWriteTasks(role: AgentRole): boolean {
  return role !== 'analyst';
}

export function canUpdateExecutedTask(role: AgentRole): boolean {
  return role === 'admin';
}

export function canDeleteExecutedTask(role: AgentRole): boolean {
  return role === 'admin';
}

export function canExportOutputFiles(role: AgentRole): boolean {
  return role === 'admin';
}
