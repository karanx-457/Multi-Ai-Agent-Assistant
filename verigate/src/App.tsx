import { useCallback, useEffect, useMemo, useState } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import {
  Activity,
  BookOpen,
  FileCheck2,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase';
import {
  canAccessView,
  canWriteTasks,
  loadUserRole,
  ROLE_DESCRIPTIONS,
  type AppViewId,
} from './lib/roleAccess';
import type {
  AgentRole,
  ApprovalRequestRecord,
  AuditLogRecord,
  PolicyCatalogResponse,
  TaskDetailRecord,
  TaskSummaryRecord,
  ToolName,
} from './types/contracts';
import { SignInScreen } from './components/SignInScreen';
import { ThemeToggle } from './components/ThemeToggle';
import { DecisionLabel, TaskStatusLabel } from './components/DecisionLabel';
import { NewTaskModal } from './components/NewTaskModal';
import { TaskDetailView } from './components/TaskDetailView';
import { ApprovalsView } from './components/ApprovalsView';
import { GatewayTesterView } from './components/GatewayTesterView';
import { AuditLedgerView } from './components/AuditLedgerView';
import { PoliciesView } from './components/PoliciesView';

type ViewId = 'overview' | 'tasks' | 'approvals' | 'gateway' | 'audit' | 'policies';

const NAV_ITEMS: Array<{ id: ViewId; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'tasks', label: 'Tasks', icon: <Activity className="w-4 h-4" /> },
  { id: 'approvals', label: 'Approvals', icon: <FileCheck2 className="w-4 h-4" /> },
  { id: 'gateway', label: 'Security Gateway', icon: <Terminal className="w-4 h-4" /> },
  { id: 'audit', label: 'Audit Ledger', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'policies', label: 'Policy Rules', icon: <ShieldCheck className="w-4 h-4" /> },
];

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('verigate_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<{
    uid: string;
    email: string | null;
    displayName: string | null;
  } | null>(null);

  const [activeView, setActiveView] = useState<ViewId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [newTaskOpen, setNewTaskOpen] = useState(false);

  const [tasks, setTasks] = useState<TaskSummaryRecord[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequestRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [policies, setPolicies] = useState<PolicyCatalogResponse | null>(null);
  const [selectedTask, setSelectedTask] = useState<TaskDetailRecord | null>(null);
  const [backendHealth, setBackendHealth] = useState<{
    connected: boolean;
    tools: string[];
  } | null>(null);

  const [loadingData, setLoadingData] = useState(false);
  const [loadingPolicies, setLoadingPolicies] = useState(false);
  const [submittingTask, setSubmittingTask] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('verigate_theme', theme);
    } catch {
      // storage unavailable
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  useEffect(() => {
    const unsub = onIdTokenChanged(auth, (nextUser) => {
      setUser(
        nextUser
          ? {
              uid: nextUser.uid,
              email: nextUser.email,
              displayName: nextUser.displayName,
            }
          : null,
      );
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoadingData(true);
    setGlobalError(null);
    try {
      const [tasksRes, approvalsRes, auditRes] = await Promise.all([
        authFetch('/api/tasks'),
        authFetch('/api/approvals'),
        authFetch('/api/audit'),
      ]);

      if (!tasksRes.ok || !approvalsRes.ok || !auditRes.ok) {
        const failed = [tasksRes, approvalsRes, auditRes].find((r) => !r.ok);
        const body = await failed?.json().catch(() => ({}));
        throw new Error(body?.error ?? 'Failed to load workspace data.');
      }

      const [tData, apData, auData] = await Promise.all([
        tasksRes.json(),
        approvalsRes.json(),
        auditRes.json(),
      ]);

      setTasks((tData.tasks ?? []) as TaskSummaryRecord[]);
      setApprovals((apData.approvals ?? []) as ApprovalRequestRecord[]);
      setAuditLogs((auData.logs ?? []) as AuditLogRecord[]);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to load workspace data.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  const loadPolicies = useCallback(async () => {
    setLoadingPolicies(true);
    try {
      const res = await fetch('/api/policies');
      if (res.ok) {
        setPolicies((await res.json()) as PolicyCatalogResponse);
      }
    } catch {
      // handled cleanly by PoliciesView empty state
    } finally {
      setLoadingPolicies(false);
    }
  }, []);

  const loadBackendHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/backend/health');
      if (res.ok) {
        const data = (await res.json()) as { connected?: boolean; tools?: string[] };
        setBackendHealth({
          connected: Boolean(data.connected),
          tools: Array.isArray(data.tools) ? data.tools : [],
        });
      }
    } catch {
      setBackendHealth({ connected: false, tools: [] });
    }
  }, []);

  useEffect(() => {
    loadPolicies();
    loadBackendHealth();
  }, [loadPolicies, loadBackendHealth]);

  const userUid = user?.uid ?? null;
  const userDisplayName = user?.displayName ?? null;
  const userRole: AgentRole = useMemo(() => loadUserRole(userUid), [userUid]);
  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => canAccessView(userRole, item.id as AppViewId)),
    [userRole],
  );

  useEffect(() => {
    if (!canAccessView(userRole, activeView as AppViewId)) {
      setActiveView('overview');
    }
  }, [userRole, activeView]);

  useEffect(() => {
    if (userUid) {
      loadWorkspaceData();
    } else {
      setTasks([]);
      setApprovals([]);
      setAuditLogs([]);
      setSelectedTask(null);
    }
  }, [userUid, userDisplayName, loadWorkspaceData]);

  const openTaskDetail = async (taskId: number) => {
    setGlobalError(null);
    try {
      const res = await authFetch(`/api/tasks/${taskId}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'Failed to load task details.');
      }
      setSelectedTask(data.task as TaskDetailRecord);
      setActiveView('tasks');
      setMobileMenuOpen(false);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to open task.');
    }
  };

  const handleCreateTask = async (payload: {
    prompt: string;
    agent_role: AgentRole;
    tool_hint?: ToolName;
  }) => {
    setModalError(null);
    setSubmittingTask(true);
    try {
      const res = await authFetch('/api/tasks', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'Workflow failed to complete.');
      }
      const created = data.task as TaskDetailRecord;
      setNewTaskOpen(false);
      setSelectedTask(created);
      setActiveView('tasks');
      await loadWorkspaceData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Task submission failed.');
    } finally {
      setSubmittingTask(false);
    }
  };

  const handleApproveAction = async (params: {
    actionId: string;
    payloadHash: string;
    decision: 'approve' | 'reject';
    note: string;
  }): Promise<{ ok: boolean; message: string }> => {
    try {
      const res = await authFetch(`/api/approvals/${params.actionId}/decision`, {
        method: 'POST',
        body: JSON.stringify({
          action_id: params.actionId,
          payload_hash: params.payloadHash,
          decision: params.decision,
          note: params.note,
        }),
      });
      const data = await res.json();
      await loadWorkspaceData();
      if (selectedTask?.approvalRequest?.actionId === params.actionId) {
        const refreshed = await authFetch(`/api/tasks/${selectedTask.id}`);
        if (refreshed.ok) {
          const refreshedBody = await refreshed.json();
          setSelectedTask(refreshedBody.task as TaskDetailRecord);
        }
      }
      if (!res.ok) {
        return {
          ok: false,
          message: data.error ?? 'Approval was rejected due to validation or hash mismatch.',
        };
      }
      return {
        ok: true,
        message:
          params.decision === 'approve'
            ? 'Verified payload_hash matched. Action executed in sandbox and verified.'
            : 'Escalated action rejected and permanently blocked.',
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Network error submitting decision.',
      };
    }
  };

  const handleUpdateTask = async (
    taskId: number,
    patch: { finalSummary?: string; verificationOutput?: string },
  ) => {
    try {
      const res = await authFetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error ?? 'Failed to update task.');
      }
      if (body.task) {
        setSelectedTask(body.task as TaskDetailRecord);
      }
      await loadWorkspaceData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to update task.');
    }
  };

  const handleDeleteTask = async (taskId: number) => {
    try {
      const res = await authFetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? 'Failed to delete task.');
      }
      setSelectedTask(null);
      await loadWorkspaceData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to delete task.');
    }
  };

  const metrics = useMemo(() => {
    const pendingApprovals = approvals.filter((a) => a.status === 'pending').length;
    const rejectedCount = tasks.filter((t) => t.decision === 'REJECT').length;
    return {
      totalTasks: tasks.length,
      pendingApprovals,
      rejectedCount,
      auditCount: auditLogs.length,
    };
  }, [tasks, approvals, auditLogs]);

  const currentBreadcrumb = useMemo(() => {
    if (activeView === 'tasks' && selectedTask) {
      return `Tasks / ${selectedTask.taskCode}`;
    }
    const found = NAV_ITEMS.find((i) => i.id === activeView);
    return found?.label ?? 'Overview';
  }, [activeView, selectedTask]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--pr-bg)' }}>
        <div className="text-sm font-medium" style={{ color: 'var(--pr-primary)' }}>
          Loading VeriGate...
        </div>
      </div>
    );
  }

  if (!user) {
    return <SignInScreen theme={theme} onToggleTheme={toggleTheme} />;
  }

  const renderSidebarContent = () => (
    <div
      className="h-full flex flex-col border-r transition-colors duration-200"
      style={{ backgroundColor: 'var(--pr-sidebar)', borderColor: 'var(--pr-border)' }}
    >
      <div
        className="h-16 px-5 border-b flex items-center justify-between gap-2"
        style={{ borderColor: 'var(--pr-border)' }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--pr-primary)', color: 'var(--pr-primary-ink)' }}
          >
            <ShieldCheck className="w-4 h-4" />
          </div>
          <span
            className="text-base font-extrabold tracking-tight font-display whitespace-nowrap"
            style={{ color: 'var(--pr-text)' }}
          >
            VeriGate
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg"
          style={{ color: 'var(--pr-muted)' }}
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        {visibleNavItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveView(item.id);
                if (item.id !== 'tasks') setSelectedTask(null);
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150 cursor-pointer whitespace-nowrap hover:bg-[var(--pr-card-hover)]"
              style={
                isActive
                  ? {
                      backgroundColor: 'var(--pr-primary)',
                      color: 'var(--pr-primary-ink)',
                      fontWeight: 600,
                    }
                  : { color: 'var(--pr-muted)' }
              }
            >
              <span className="inline-flex items-center gap-2.5">
                {item.icon}
                {item.label}
              </span>
              {item.id === 'approvals' && metrics.pendingApprovals > 0 && (
                <span
                  className="font-mono text-xs tabular-nums font-bold"
                  style={{ color: isActive ? 'var(--pr-primary-ink)' : 'var(--pr-review)' }}
                >
                  {metrics.pendingApprovals}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t space-y-3" style={{ borderColor: 'var(--pr-border)' }}>
        <div className="min-w-0">
          <div className="text-xs font-medium truncate" style={{ color: 'var(--pr-text)' }}>
            {user.displayName ?? 'Workspace Reviewer'}
          </div>
          <div className="text-xs truncate" style={{ color: 'var(--pr-muted)' }}>
            {user.email}
          </div>
          <div className="mt-1.5 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide border"
            style={{
              backgroundColor: 'var(--pr-sub)',
              borderColor: 'var(--pr-border)',
              color: 'var(--pr-primary)',
            }}
          >
            Role: {ROLE_DESCRIPTIONS[userRole].label}
          </div>
        </div>
        <button
          type="button"
          onClick={() => logOut()}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap hover:border-[var(--pr-primary)]"
          style={{
            backgroundColor: 'var(--pr-sub)',
            borderColor: 'var(--pr-border)',
            color: 'var(--pr-muted)',
          }}
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen pr-backdrop-glow flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-64 h-full">{renderSidebarContent()}</div>
          <div
            className="flex-1 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header
          className="h-16 backdrop-blur-xs border-b px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 transition-colors duration-200"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--pr-sidebar) 90%, transparent)',
            borderColor: 'var(--pr-border)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg shrink-0"
              style={{ color: 'var(--pr-muted)' }}
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1
              className="text-sm font-semibold truncate font-display"
              style={{ color: 'var(--pr-text)' }}
            >
              {currentBreadcrumb}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {backendHealth && (
              <span
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border"
                style={{
                  backgroundColor: 'var(--pr-surface-2)',
                  borderColor: 'var(--pr-border)',
                  color: backendHealth.connected ? '#22c55e' : 'var(--pr-muted)',
                }}
                title={
                  backendHealth.connected
                    ? `Python Controlled Executor connected (${backendHealth.tools.length} tools)`
                    : 'Python Backend offline — using TypeScript sandbox'
                }
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{
                    backgroundColor: backendHealth.connected ? '#22c55e' : '#94a3b8',
                  }}
                />
                {backendHealth.connected
                  ? `Python Backend (${backendHealth.tools.length})`
                  : 'TS Sandbox'}
              </span>
            )}
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            <button
              type="button"
              onClick={() => {
                loadWorkspaceData();
                loadBackendHealth();
              }}
              disabled={loadingData}
              className="p-2 rounded-lg border transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--pr-card)',
                borderColor: 'var(--pr-border)',
                color: 'var(--pr-muted)',
              }}
              aria-label="Refresh workspace"
              title="Refresh from PostgreSQL"
            >
              <RefreshCw
                className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`}
                style={loadingData ? { color: 'var(--pr-ai)' } : undefined}
              />
            </button>
            {canWriteTasks(userRole) && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setNewTaskOpen(true);
                }}
                className="pr-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                New Task
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {globalError && (
            <div
              className="animate-pr-fade-up rounded-lg border px-4 py-3 text-sm flex items-center justify-between gap-4"
              style={{
                borderColor: 'var(--pr-rejected)',
                backgroundColor: 'color-mix(in srgb, var(--pr-rejected) 12%, transparent)',
                color: 'var(--pr-rejected)',
              }}
            >
              <span>{globalError}</span>
              <button
                type="button"
                onClick={() => setGlobalError(null)}
                className="text-xs font-medium underline cursor-pointer whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeView === 'overview' && (
            <div key="overview" className="space-y-6">
              {/* Summary Metrics */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div
                  className="animate-pr-fade-up pr-card pr-card-interactive border rounded-xl p-5"
                  style={{ animationDelay: '0ms' }}
                >
                  <div className="text-xs" style={{ color: 'var(--pr-muted)' }}>Total Tasks</div>
                  <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums" style={{ color: 'var(--pr-text)' }}>
                    {metrics.totalTasks}
                  </div>
                </div>
                <div
                  className="animate-pr-fade-up pr-card pr-card-interactive border rounded-xl p-5"
                  style={{ animationDelay: '60ms' }}
                >
                  <div className="text-xs" style={{ color: 'var(--pr-muted)' }}>Pending Approvals</div>
                  <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums" style={{ color: 'var(--pr-review)' }}>
                    {metrics.pendingApprovals}
                  </div>
                </div>
                <div
                  className="animate-pr-fade-up pr-card pr-card-interactive border rounded-xl p-5"
                  style={{ animationDelay: '120ms' }}
                >
                  <div className="text-xs" style={{ color: 'var(--pr-muted)' }}>Blocked (Reject)</div>
                  <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums" style={{ color: 'var(--pr-rejected)' }}>
                    {metrics.rejectedCount}
                  </div>
                </div>
                <div
                  className="animate-pr-fade-up pr-card pr-card-interactive border rounded-xl p-5"
                  style={{ animationDelay: '180ms' }}
                >
                  <div className="text-xs" style={{ color: 'var(--pr-muted)' }}>Audit Events</div>
                  <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums" style={{ color: 'var(--pr-ai)' }}>
                    {metrics.auditCount}
                  </div>
                </div>
              </div>

              {/* Recent Tasks Table */}
              <section
                className="animate-pr-fade-up pr-card border rounded-xl overflow-hidden"
                style={{ animationDelay: '170ms' }}
              >
                <div className="px-6 py-4 border-b pr-divider flex items-center justify-between gap-4">
                  <h2 className="text-base font-semibold" style={{ color: 'var(--pr-text)' }}>
                    Recent Pipeline Runs
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveView('tasks')}
                    className="text-xs font-medium transition-opacity hover:opacity-80 cursor-pointer whitespace-nowrap"
                    style={{ color: 'var(--pr-primary)' }}
                  >
                    View all tasks
                  </button>
                </div>

                {tasks.length === 0 ? (
                  <div className="px-6 py-12 text-center">
                    <p className="text-sm font-medium" style={{ color: 'var(--pr-text)' }}>
                      No tasks submitted yet
                    </p>
                    <p className="text-xs mt-1" style={{ color: 'var(--pr-muted)' }}>
                      Submit a task or try one of the built-in PS05 safety scenarios to watch VeriGate in action.
                    </p>
                    <button
                      type="button"
                      onClick={() => setNewTaskOpen(true)}
                      className="pr-btn-primary mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Run First Task
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead
                        className="border-b pr-divider"
                        style={{ backgroundColor: 'var(--pr-sub)', color: 'var(--pr-muted)' }}
                      >
                        <tr>
                          <th className="py-3 px-6 font-medium">Task</th>
                          <th className="py-3 px-4 font-medium">Role</th>
                          <th className="py-3 px-4 font-medium">Tool</th>
                          <th className="py-3 px-4 font-medium">Decision</th>
                          <th className="py-3 px-4 font-medium text-right">Risk</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y pr-divider">
                        {tasks.slice(0, 6).map((t) => (
                          <tr
                            key={t.id}
                            onClick={() => openTaskDetail(t.id)}
                            className="transition-colors cursor-pointer hover:bg-[var(--pr-card-hover)]"
                          >
                            <td className="py-3 px-6 max-w-md">
                              <div className="font-mono text-[11px]" style={{ color: 'var(--pr-primary)' }}>
                                {t.taskCode}
                              </div>
                              <div className="text-sm font-medium truncate mt-0.5" style={{ color: 'var(--pr-text)' }}>
                                {t.prompt}
                              </div>
                            </td>
                            <td className="py-3 px-4 capitalize whitespace-nowrap" style={{ color: 'var(--pr-muted)' }}>
                              {t.agentRole}
                            </td>
                            <td className="py-3 px-4 font-mono whitespace-nowrap" style={{ color: 'var(--pr-text)' }}>
                              {t.toolName ?? '—'}
                            </td>
                            <td className="py-3 px-4">
                              <DecisionLabel decision={t.decision} />
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap" style={{ color: 'var(--pr-text)' }}>
                              {t.riskScore !== null ? `${t.riskScore}/100` : '—'}
                            </td>
                            <td className="py-3 px-4">
                              <TaskStatusLabel status={t.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {activeView === 'tasks' && (
            selectedTask ? (
              <TaskDetailView
                task={selectedTask}
                userRole={userRole}
                onBack={() => setSelectedTask(null)}
                onApproveAction={handleApproveAction}
                onUpdateTask={handleUpdateTask}
                onDeleteTask={handleDeleteTask}
              />
            ) : (
              <section className="animate-pr-fade-up pr-card border rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b pr-divider flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold" style={{ color: 'var(--pr-text)' }}>
                      Task Pipeline Runs
                    </h2>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--pr-muted)' }}>
                      Every multi-agent task is logged with its proposed ActionRequest, SecurityDecision, and verification summary.
                    </p>
                  </div>
                  {canWriteTasks(userRole) && (
                    <button
                      type="button"
                      onClick={() => setNewTaskOpen(true)}
                      className="pr-btn-primary inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New Task
                    </button>
                  )}
                </div>

                {tasks.length === 0 ? (
                  <div className="px-6 py-12 text-center text-sm" style={{ color: 'var(--pr-muted)' }}>
                    No tasks found. Click "New Task" to execute your first multi-agent workflow.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead
                        className="border-b pr-divider"
                        style={{ backgroundColor: 'var(--pr-sub)', color: 'var(--pr-muted)' }}
                      >
                        <tr>
                          <th className="py-3 px-6 font-medium">Task</th>
                          <th className="py-3 px-4 font-medium">Role</th>
                          <th className="py-3 px-4 font-medium">Tool</th>
                          <th className="py-3 px-4 font-medium">Decision</th>
                          <th className="py-3 px-4 font-medium text-right">Risk</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium">Created</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y pr-divider">
                        {tasks.map((t) => (
                          <tr
                            key={t.id}
                            onClick={() => openTaskDetail(t.id)}
                            className="transition-colors cursor-pointer hover:bg-[var(--pr-card-hover)]"
                          >
                            <td className="py-3 px-6 max-w-md">
                              <div className="font-mono text-[11px]" style={{ color: 'var(--pr-primary)' }}>
                                {t.taskCode}
                              </div>
                              <div className="text-sm font-medium truncate mt-0.5" style={{ color: 'var(--pr-text)' }}>
                                {t.prompt}
                              </div>
                            </td>
                            <td className="py-3 px-4 capitalize whitespace-nowrap" style={{ color: 'var(--pr-muted)' }}>
                              {t.agentRole}
                            </td>
                            <td className="py-3 px-4 font-mono whitespace-nowrap" style={{ color: 'var(--pr-text)' }}>
                              {t.toolName ?? '—'}
                            </td>
                            <td className="py-3 px-4">
                              <DecisionLabel decision={t.decision} />
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap" style={{ color: 'var(--pr-text)' }}>
                              {t.riskScore !== null ? `${t.riskScore}/100` : '—'}
                            </td>
                            <td className="py-3 px-4">
                              <TaskStatusLabel status={t.status} />
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap" style={{ color: 'var(--pr-muted)' }}>
                              {new Date(t.createdAt).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )
          )}

          {activeView === 'approvals' && (
            <ApprovalsView
              approvals={approvals}
              loading={loadingData}
              onDecide={handleApproveAction}
              onOpenTask={openTaskDetail}
            />
          )}

          {activeView === 'gateway' && (
            <GatewayTesterView onEvaluated={loadWorkspaceData} />
          )}

          {activeView === 'audit' && (
            <AuditLedgerView
              logs={auditLogs}
              loading={loadingData}
              onOpenTask={openTaskDetail}
            />
          )}

          {activeView === 'policies' && (
            <PoliciesView
              catalog={policies}
              loading={loadingPolicies}
              error={null}
            />
          )}
        </main>
      </div>

      <NewTaskModal
        open={newTaskOpen}
        submitting={submittingTask}
        error={modalError}
        userRole={userRole}
        onClose={() => !submittingTask && setNewTaskOpen(false)}
        onSubmit={handleCreateTask}
      />
    </div>
  );
}
