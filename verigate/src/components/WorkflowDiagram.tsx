import {
  ArrowRight,
  Cpu,
  Database,
  FileCheck2,
  GitBranch,
  Lock,
  Search,
  ShieldCheck,
  Terminal,
  User,
} from 'lucide-react';
import type { TaskDetailRecord } from '../types/contracts';

export type WorkflowNodeId =
  | 'research'
  | 'analysis'
  | 'planning'
  | 'execution'
  | 'gateway'
  | 'executor'
  | 'verification';

interface WorkflowDiagramProps {
  task?: TaskDetailRecord | null;
  selectedNode?: WorkflowNodeId;
  onSelectNode?: (node: WorkflowNodeId) => void;
  compact?: boolean;
}

export function WorkflowDiagram({
  task,
  selectedNode,
  onSelectNode,
  compact = false,
}: WorkflowDiagramProps) {
  const decision = task?.securityDecision?.decision ?? null;
  const execStatus = task?.executionResult?.status ?? null;

  const getNodeState = (node: WorkflowNodeId): 'idle' | 'ai' | 'done' | 'warn' | 'blocked' => {
    if (!task) return 'idle';
    if (node === 'research') return task.researchOutput ? 'done' : 'ai';
    if (node === 'analysis') return task.analysisOutput ? 'done' : task.researchOutput ? 'ai' : 'idle';
    if (node === 'planning') return task.planningOutput ? 'done' : task.analysisOutput ? 'ai' : 'idle';
    if (node === 'execution') return task.actionRequest ? 'done' : task.planningOutput ? 'ai' : 'idle';
    if (node === 'gateway') {
      if (!decision) return 'idle';
      if (decision === 'REJECT') return 'blocked';
      if (decision === 'ESCALATE') return 'warn';
      if (decision === 'MODIFY') return 'ai';
      return 'done';
    }
    if (node === 'executor') {
      if (task.status === 'awaiting_approval') return 'warn';
      if (execStatus === 'blocked') return 'blocked';
      if (execStatus === 'executed') return 'done';
      return 'idle';
    }
    if (node === 'verification') {
      if (!task.verificationOutput) return 'idle';
      return task.status === 'rejected' ? 'blocked' : 'done';
    }
    return 'idle';
  };

  const nodeAccentColor = (node: WorkflowNodeId) => {
    const state = getNodeState(node);
    if (state === 'blocked') return 'var(--pr-rejected)';
    if (state === 'warn') return 'var(--pr-review)';
    if (state === 'ai') return 'var(--pr-ai)';
    if (state === 'done') return 'var(--pr-approved)';
    return 'var(--pr-primary)';
  };

  const stateMeta = (node: WorkflowNodeId): string => {
    if (!task) {
      const defaults: Record<WorkflowNodeId, string> = {
        research: 'Gathers context',
        analysis: 'Assesses risk',
        planning: 'Drafts steps',
        execution: 'Emits proposal',
        gateway: 'Code-enforced rules',
        executor: 'Hash-verified run',
        verification: 'Validates outcome',
      };
      return defaults[node];
    }
    if (node === 'research') return task.researchOutput ? 'Completed' : 'Pending';
    if (node === 'analysis') return task.analysisOutput ? 'Completed' : 'Pending';
    if (node === 'planning') return task.planningOutput ? 'Completed' : 'Pending';
    if (node === 'execution') return task.actionRequest ? task.actionRequest.toolName : 'Pending';
    if (node === 'gateway')
      return decision ? `${decision} · ${task.securityDecision?.riskScore}/100` : 'Pending';
    if (node === 'executor') {
      if (task.status === 'awaiting_approval') return 'Paused · approval';
      return execStatus ? execStatus.charAt(0).toUpperCase() + execStatus.slice(1) : 'Pending';
    }
    if (node === 'verification') return task.verificationOutput ? 'Verified' : 'Waiting';
    return '';
  };

  const flowStrokeColor = () => {
    if (decision === 'REJECT') return 'var(--pr-rejected)';
    if (decision === 'ESCALATE') return 'var(--pr-review)';
    if (decision === 'APPROVE') return 'var(--pr-approved)';
    return 'var(--pr-ai)';
  };

  const renderNodeButton = (
    node: WorkflowNodeId,
    title: string,
    icon: React.ReactNode,
    delayMs: number,
  ) => {
    const state = getNodeState(node);
    const accent = nodeAccentColor(node);
    const active = selectedNode === node;

    return (
      <button
        key={node}
        type="button"
        onClick={() => onSelectNode?.(node)}
        style={{
          animationDelay: `${delayMs}ms`,
          backgroundColor:
            state === 'idle'
              ? 'var(--pr-card)'
              : `color-mix(in srgb, ${accent} 10%, var(--pr-card))`,
          borderColor:
            active
              ? 'var(--pr-primary)'
              : state === 'idle'
                ? 'var(--pr-border)'
                : `color-mix(in srgb, ${accent} 48%, var(--pr-border))`,
          color: 'var(--pr-text)',
          boxShadow: active ? `0 0 0 2px color-mix(in srgb, var(--pr-primary) 35%, transparent)` : 'none',
        }}
        className={`animate-pr-fade-up pr-card-interactive text-left rounded-lg border px-3.5 py-3 focus-visible:outline-none ${
          onSelectNode ? 'cursor-pointer' : 'cursor-default'
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span className="shrink-0" style={{ color: accent }}>
            {icon}
          </span>
          <span className="truncate">{title}</span>
        </div>
        <div
          className="mt-1.5 text-[11px] font-mono truncate tabular-nums"
          style={{ color: 'var(--pr-muted)' }}
        >
          {stateMeta(node)}
        </div>
      </button>
    );
  };

  return (
    <div
      className={`space-y-4 ${compact ? '' : 'pr-card border rounded-xl p-5 lg:p-6'}`}
    >
      {!compact && (
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b pr-divider">
          <div>
            <h2 className="text-sm font-semibold" style={{ color: 'var(--pr-text)' }}>
              Multi-Agent Action Verification Pipeline
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--pr-muted)' }}>
              Every proposed tool call passes through deterministic checks before execution.
            </p>
          </div>
          {onSelectNode && (
            <span className="text-xs font-medium" style={{ color: 'var(--pr-primary)' }}>
              Select any stage to inspect
            </span>
          )}
        </div>
      )}

      {/* Entry & Orchestrator */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
        <div
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border font-medium whitespace-nowrap shrink-0"
          style={{
            backgroundColor: 'var(--pr-sub)',
            borderColor: 'var(--pr-border)',
            color: 'var(--pr-text)',
          }}
        >
          <User className="w-3.5 h-3.5" style={{ color: 'var(--pr-primary)' }} />
          User Task Input
        </div>
        <ArrowRight
          className="w-3.5 h-3.5 hidden sm:block shrink-0"
          style={{ color: 'var(--pr-ai)' }}
        />
        <div
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border font-medium whitespace-nowrap shrink-0"
          style={{
            backgroundColor: 'var(--pr-sub)',
            borderColor: 'var(--pr-border)',
            color: 'var(--pr-text)',
          }}
        >
          <GitBranch className="w-3.5 h-3.5" style={{ color: 'var(--pr-ai)' }} />
          Workflow Orchestrator
        </div>
        <ArrowRight
          className="w-3.5 h-3.5 hidden sm:block shrink-0"
          style={{ color: 'var(--pr-ai)' }}
        />
        <div className="text-xs font-mono truncate" style={{ color: 'var(--pr-muted)' }}>
          {task ? `${task.taskCode} · role=${task.agentRole}` : 'POST /api/tasks'}
        </div>
      </div>

      {/* Zone 1: Task Workflow */}
      <div
        className="rounded-lg border p-4"
        style={{ backgroundColor: 'var(--pr-sub)', borderColor: 'var(--pr-border)' }}
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-xs font-semibold" style={{ color: 'var(--pr-text)' }}>
            Task Workflow
          </span>
          <span className="text-[11px]" style={{ color: 'var(--pr-muted)' }}>
            Agents never call tools directly
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {renderNodeButton('research', 'Research Agent', <Search className="w-3.5 h-3.5" />, 40)}
          {renderNodeButton('analysis', 'Analysis Agent', <Cpu className="w-3.5 h-3.5" />, 90)}
          {renderNodeButton('planning', 'Planning Agent', <GitBranch className="w-3.5 h-3.5" />, 140)}
          {renderNodeButton('execution', 'Execution Proposal', <Terminal className="w-3.5 h-3.5" />, 190)}
        </div>
      </div>

      {/* Animated SVG Flow Connector with Traveling Packet */}
      <div className="flex items-center justify-center gap-3">
        <svg width="24" height="36" viewBox="0 0 24 36" fill="none" className="shrink-0 overflow-visible" aria-hidden="true">
          <line
            x1="12"
            y1="0"
            x2="12"
            y2="28"
            stroke={flowStrokeColor()}
            strokeWidth="2"
            strokeDasharray="4 4"
            className="animate-pr-flow-dash"
          />
          <circle
            cx="12"
            cy="4"
            r="3"
            fill={flowStrokeColor()}
            className="animate-pr-packet"
          />
          <path
            d="M7 24L12 31L17 24"
            stroke={flowStrokeColor()}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="text-[11px]" style={{ color: 'var(--pr-muted)' }}>
          ActionRequest schema + SHA-256 payload_hash routed to Action Review
        </span>
      </div>

      {/* Zone 2: Action Review & Enforcement */}
      <div
        className="rounded-lg border p-4"
        style={{ backgroundColor: 'var(--pr-sub)', borderColor: 'var(--pr-border-strong)' }}
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-xs font-semibold" style={{ color: 'var(--pr-text)' }}>
            Action Review & Enforcement
          </span>
          <span className="text-[11px] font-medium" style={{ color: 'var(--pr-review)' }}>
            Fail-closed deterministic checks
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {renderNodeButton('gateway', 'Security Gateway', <ShieldCheck className="w-3.5 h-3.5" />, 240)}
          {renderNodeButton('executor', 'Controlled Executor', <Lock className="w-3.5 h-3.5" />, 290)}
          {renderNodeButton('verification', 'Verification Agent', <FileCheck2 className="w-3.5 h-3.5" />, 340)}
        </div>
      </div>

      {/* Zone 3: Backing Services */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs" style={{ color: 'var(--pr-muted)' }}>
        <div
          className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg border"
          style={{
            backgroundColor: 'var(--pr-sub)',
            borderColor: 'color-mix(in srgb, var(--pr-ai) 35%, var(--pr-border))',
          }}
        >
          <Cpu className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--pr-ai)' }} />
          <span className="font-medium whitespace-nowrap" style={{ color: 'var(--pr-text)' }}>
            Model Service
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate">Server-side Gemini Interactions API</span>
        </div>
        <div
          className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg border"
          style={{
            backgroundColor: 'var(--pr-sub)',
            borderColor: 'color-mix(in srgb, var(--pr-primary) 35%, var(--pr-border))',
          }}
        >
          <Database className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--pr-primary)' }} />
          <span className="font-medium whitespace-nowrap" style={{ color: 'var(--pr-text)' }}>
            Audit Store
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate">PostgreSQL with immutable payload_hash</span>
        </div>
      </div>
    </div>
  );
}
