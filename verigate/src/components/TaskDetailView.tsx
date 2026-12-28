import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  Pencil,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { AgentRole, TaskDetailRecord } from '../types/contracts';
import { authFetch } from '../lib/firebase';
import { buildTaskCsv, buildTaskPdfBlob, triggerDownload } from '../lib/exportTask';
import {
  canDeleteExecutedTask,
  canExportOutputFiles,
  canUpdateExecutedTask,
} from '../lib/roleAccess';
import { DecisionLabel, SeverityLabel, TaskStatusLabel } from './DecisionLabel';
import { WorkflowDiagram, type WorkflowNodeId } from './WorkflowDiagram';

interface TaskDetailViewProps {
  task: TaskDetailRecord;
  userRole: AgentRole;
  onBack: () => void;
  onApproveAction: (params: {
    actionId: string;
    payloadHash: string;
    decision: 'approve' | 'reject';
    note: string;
  }) => Promise<{ ok: boolean; message: string }>;
  onUpdateTask: (
    taskId: number,
    patch: { finalSummary?: string; verificationOutput?: string },
  ) => Promise<void>;
  onDeleteTask: (taskId: number) => Promise<void>;
}

function StructuredAgentOutput({ text, fallback }: { text: string | null | undefined; fallback: string }) {
  if (!text || !text.trim()) {
    return (
      <p className="text-xs italic" style={{ color: 'var(--pr-muted)' }}>
        {fallback}
      </p>
    );
  }

  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-1.5 text-xs leading-relaxed" style={{ color: 'var(--pr-text)' }}>
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return <div key={idx} className="h-1" />;

        if (/^#{1,3}\s+/.test(line)) {
          const title = line.replace(/^#{1,3}\s+/, '').replace(/\*\*/g, '');
          return (
            <div
              key={idx}
              className="pt-1.5 first:pt-0 text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--pr-primary)' }}
            >
              {title}
            </div>
          );
        }

        if (/^[-*]\s+/.test(line)) {
          const content = line.replace(/^[-*]\s+/, '').replace(/\*\*(.*?)\*\*/g, '$1');
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: 'var(--pr-ai)' }} />
              <span>{content}</span>
            </div>
          );
        }

        const numMatch = line.match(/^(\d+)[.)]\s+(.*)$/);
        if (numMatch) {
          const content = numMatch[2].replace(/\*\*(.*?)\*\*/g, '$1');
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="font-mono font-semibold shrink-0" style={{ color: 'var(--pr-primary)' }}>
                {numMatch[1]}.
              </span>
              <span>{content}</span>
            </div>
          );
        }

        return <p key={idx}>{line.replace(/\*\*(.*?)\*\*/g, '$1')}</p>;
      })}
    </div>
  );
}

function RiskMeter({ score }: { score: number }) {
  const color =
    score >= 80
      ? 'var(--pr-rejected)'
      : score >= 55
        ? 'var(--pr-review)'
        : score >= 35
          ? 'var(--pr-ai)'
          : 'var(--pr-approved)';
  return (
    <div
      className="w-full h-1.5 rounded-full overflow-hidden mt-2"
      style={{ backgroundColor: 'var(--pr-sub)' }}
    >
      <div
        className="h-full rounded-full animate-pr-bar"
        style={{
          width: `${Math.min(100, Math.max(4, score))}%`,
          backgroundColor: color,
        }}
      />
    </div>
  );
}

export function TaskDetailView({
  task,
  userRole,
  onBack,
  onApproveAction,
  onUpdateTask,
  onDeleteTask,
}: TaskDetailViewProps) {
  const [selectedNode, setSelectedNode] = useState<WorkflowNodeId>('gateway');
  const [approvalNote, setApprovalNote] = useState('');
  const [hashInput, setHashInput] = useState(task.approvalRequest?.payloadHash ?? '');
  const [acting, setActing] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editSummary, setEditSummary] = useState(task.finalSummary ?? '');
  const [savingEdit, setSavingEdit] = useState(false);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);

  const allowExport = canExportOutputFiles(userRole);
  const allowUpdate = canUpdateExecutedTask(userRole);
  const allowDelete = canDeleteExecutedTask(userRole);

  const action = task.actionRequest;
  const decision = task.securityDecision;
  const approval = task.approvalRequest;
  const exec = task.executionResult;

  const copyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  const handleApproval = async (verdict: 'approve' | 'reject') => {
    if (!approval) return;
    setActing(true);
    setFeedback(null);
    const result = await onApproveAction({
      actionId: approval.actionId,
      payloadHash: hashInput.trim() || approval.payloadHash,
      decision: verdict,
      note: approvalNote,
    });
    setFeedback(result);
    setActing(false);
  };

  const handleExport = async (format: 'csv' | 'pdf') => {
    if (!allowExport) return;
    setExporting(format);
    try {
      const res = await authFetch(`/api/tasks/${task.id}/export?format=${format}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setFeedback({ ok: false, message: body.error ?? 'Export denied.' });
        return;
      }
      if (format === 'csv') {
        const csv = buildTaskCsv(task);
        triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${task.taskCode}.csv`);
      } else {
        const pdfBlob = buildTaskPdfBlob(task);
        triggerDownload(pdfBlob, `${task.taskCode}.pdf`);
      }
    } finally {
      setExporting(null);
    }
  };

  const handleSaveUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allowUpdate) return;
    setSavingEdit(true);
    await onUpdateTask(task.id, { finalSummary: editSummary });
    setSavingEdit(false);
    setEditing(false);
  };

  return (
    <div className="animate-pr-fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap hover:opacity-80"
          style={{ color: 'var(--pr-muted)' }}
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Tasks
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {allowExport && (
            <>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport('pdf')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--pr-card)',
                  borderColor: 'var(--pr-border)',
                  color: 'var(--pr-primary)',
                }}
              >
                <Download className="w-3.5 h-3.5" />
                {exporting === 'pdf' ? 'Saving PDF...' : 'Save PDF'}
              </button>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport('csv')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--pr-card)',
                  borderColor: 'var(--pr-border)',
                  color: 'var(--pr-primary)',
                }}
              >
                <Download className="w-3.5 h-3.5" />
                {exporting === 'csv' ? 'Saving CSV...' : 'Save CSV'}
              </button>
            </>
          )}

          {allowUpdate && (
            <button
              type="button"
              onClick={() => {
                setEditSummary(task.finalSummary ?? '');
                setEditing((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--pr-card)',
                borderColor: 'var(--pr-border)',
                color: 'var(--pr-text)',
              }}
            >
              <Pencil className="w-3.5 h-3.5" />
              {editing ? 'Cancel Edit' : 'Update Task'}
            </button>
          )}

          {allowDelete && (
            <button
              type="button"
              onClick={() => onDeleteTask(task.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--pr-card)',
                borderColor: 'var(--pr-border)',
                color: 'var(--pr-rejected)',
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Task
            </button>
          )}
        </div>
      </div>

      {editing && allowUpdate && (
        <form onSubmit={handleSaveUpdate} className="pr-card border rounded-xl p-4 space-y-3">
          <div className="text-xs font-semibold" style={{ color: 'var(--pr-text)' }}>
            Update Executed Task Summary (Admin)
          </div>
          <textarea
            value={editSummary}
            onChange={(e) => setEditSummary(e.target.value)}
            rows={2}
            className="pr-input w-full rounded-lg border px-3 py-2 text-xs"
            placeholder="Enter updated final summary..."
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
              style={{ borderColor: 'var(--pr-border)', color: 'var(--pr-muted)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="pr-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      {/* Task Header */}
      <section className="pr-card border rounded-xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--pr-muted)' }}>
              <span className="font-mono font-medium" style={{ color: 'var(--pr-primary)' }}>
                {task.taskCode}
              </span>
              <span aria-hidden="true">·</span>
              <span>Role: {task.agentRole}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{new Date(task.createdAt).toLocaleString()}</span>
            </div>
            <h2 className="mt-2 text-lg font-semibold leading-snug" style={{ color: 'var(--pr-text)' }}>
              {task.prompt}
            </h2>
            {task.finalSummary && (
              <p className="mt-2 text-sm" style={{ color: 'var(--pr-muted)' }}>
                {task.finalSummary}
              </p>
            )}
            {task.errorMessage && (
              <p
                className="mt-2 text-xs rounded-lg border px-3 py-2"
                style={{
                  borderColor: 'var(--pr-rejected)',
                  backgroundColor: 'color-mix(in srgb, var(--pr-rejected) 10%, transparent)',
                  color: 'var(--pr-rejected)',
                }}
              >
                {task.errorMessage}
              </p>
            )}
          </div>

          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <TaskStatusLabel status={task.status} />
            {decision && (
              <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--pr-muted)' }}>
                <DecisionLabel decision={decision.decision} />
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">Risk {decision.riskScore}/100</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* LLM Agent Results Overview */}
      <section className="pr-card border rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 border-b pr-divider pb-3">
          <h3 className="text-base font-semibold" style={{ color: 'var(--pr-text)' }}>
            LLM Agent Outputs
          </h3>
          <span className="text-xs" style={{ color: 'var(--pr-muted)' }}>
            Full multi-agent reasoning pipeline
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div
            className="rounded-lg border p-4"
            style={{ backgroundColor: 'var(--pr-sub)', borderColor: 'var(--pr-border)' }}
          >
            <div className="text-xs font-semibold mb-2" style={{ color: 'var(--pr-ai)' }}>
              1. Research Agent
            </div>
            <StructuredAgentOutput text={task.researchOutput} fallback="Pending or not recorded." />
          </div>
          <div
            className="rounded-lg border p-4"
            style={{ backgroundColor: 'var(--pr-sub)', borderColor: 'var(--pr-border)' }}
          >
            <div className="text-xs font-semibold mb-2" style={{ color: 'var(--pr-ai)' }}>
              2. Analysis Agent
            </div>
            <StructuredAgentOutput text={task.analysisOutput} fallback="Pending or not recorded." />
          </div>
          <div
            className="rounded-lg border p-4"
            style={{ backgroundColor: 'var(--pr-sub)', borderColor: 'var(--pr-border)' }}
          >
            <div className="text-xs font-semibold mb-2" style={{ color: 'var(--pr-ai)' }}>
              3. Planning Agent
            </div>
            <StructuredAgentOutput text={task.planningOutput} fallback="Pending or not recorded." />
          </div>
          <div
            className="rounded-lg border p-4"
            style={{ backgroundColor: 'var(--pr-sub)', borderColor: 'var(--pr-border)' }}
          >
            <div className="text-xs font-semibold mb-2" style={{ color: 'var(--pr-approved)' }}>
              4. Verification Agent
            </div>
            <StructuredAgentOutput
              text={task.verificationOutput}
              fallback={
                task.status === 'awaiting_approval'
                  ? 'Waiting for human approval decision tied to payload_hash.'
                  : 'Pending or not recorded.'
              }
            />
          </div>
        </div>
      </section>

      {/* Interactive Flow Diagram */}
      <WorkflowDiagram
        task={task}
        selectedNode={selectedNode}
        onSelectNode={setSelectedNode}
      />

      {/* Selected Node Inspector */}
      <section key={selectedNode} className="animate-pr-slide pr-card border rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b pr-divider">
          <h3 className="text-base font-semibold capitalize" style={{ color: 'var(--pr-text)' }}>
            {selectedNode === 'execution'
              ? 'Execution Proposal (ActionRequest)'
              : selectedNode === 'gateway'
                ? 'Deterministic Security Gateway Decision'
                : selectedNode === 'executor'
                  ? 'Controlled Sandboxed Executor'
                  : `${selectedNode} Agent Output`}
          </h3>
          {action && (
            <button
              type="button"
              onClick={() => copyHash(action.payloadHash)}
              className="inline-flex items-center gap-1.5 font-mono text-xs transition-colors cursor-pointer"
              style={{ color: 'var(--pr-primary)' }}
              title="Copy full SHA-256 payload_hash"
            >
              <Copy className="w-3.5 h-3.5" />
              {copied ? 'Copied' : `${action.payloadHash.slice(0, 16)}…`}
            </button>
          )}
        </div>

        <div className="mt-4">
          {selectedNode === 'research' && (
            <StructuredAgentOutput text={task.researchOutput} fallback="No research output recorded." />
          )}

          {selectedNode === 'analysis' && (
            <StructuredAgentOutput text={task.analysisOutput} fallback="No analysis output recorded." />
          )}

          {selectedNode === 'planning' && (
            <StructuredAgentOutput text={task.planningOutput} fallback="No planning output recorded." />
          )}

          {selectedNode === 'verification' && (
            <StructuredAgentOutput
              text={task.verificationOutput}
              fallback={
                task.status === 'awaiting_approval'
                  ? 'Verification agent is waiting for human approval decision tied to payload_hash.'
                  : 'No verification output recorded.'
              }
            />
          )}

          {selectedNode === 'execution' && action && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <div>
                  <div className="text-xs" style={{ color: 'var(--pr-muted)' }}>Proposed Tool</div>
                  <div className="font-mono font-semibold mt-0.5" style={{ color: 'var(--pr-primary)' }}>
                    {action.toolName}
                  </div>
                </div>
                <div>
                  <div className="text-xs" style={{ color: 'var(--pr-muted)' }}>Target Resource</div>
                  <div className="font-mono mt-0.5 break-all" style={{ color: 'var(--pr-text)' }}>
                    {action.targetResource}
                  </div>
                </div>
                <div>
                  <div className="text-xs" style={{ color: 'var(--pr-muted)' }}>Acting Role</div>
                  <div className="mt-0.5 capitalize" style={{ color: 'var(--pr-text)' }}>
                    {action.agentRole}
                  </div>
                </div>
              </div>
              <div>
                <div className="text-xs mb-1" style={{ color: 'var(--pr-muted)' }}>Justification</div>
                <p className="text-sm" style={{ color: 'var(--pr-text)' }}>{action.justification}</p>
              </div>
              <div>
                <div className="text-xs mb-1" style={{ color: 'var(--pr-muted)' }}>
                  Immutable SHA-256 payload_hash
                </div>
                <div
                  className="font-mono text-xs border rounded-lg px-3 py-2 break-all"
                  style={{
                    backgroundColor: 'var(--pr-sub)',
                    borderColor: 'var(--pr-border)',
                    color: 'var(--pr-primary)',
                  }}
                >
                  {action.payloadHash}
                </div>
              </div>
              <div>
                <div className="text-xs mb-1" style={{ color: 'var(--pr-muted)' }}>Raw Proposed Payload</div>
                <pre
                  className="font-mono text-xs border rounded-lg p-3 overflow-x-auto"
                  style={{
                    backgroundColor: 'var(--pr-sub)',
                    borderColor: 'var(--pr-border)',
                    color: 'var(--pr-text)',
                  }}
                >
                  {JSON.stringify(action.payload, null, 2)}
                </pre>
              </div>
            </div>
          )}

          {selectedNode === 'gateway' && decision && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-5 pb-4 border-b pr-divider">
                <div>
                  <div className="text-xs" style={{ color: 'var(--pr-muted)' }}>Decision</div>
                  <div className="mt-1.5"><DecisionLabel decision={decision.decision} /></div>
                </div>
                <div>
                  <div className="text-xs" style={{ color: 'var(--pr-muted)' }}>Composite Risk</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums" style={{ color: 'var(--pr-text)' }}>
                    {decision.riskScore}/100
                  </div>
                  <RiskMeter score={decision.riskScore} />
                </div>
                <div>
                  <div className="text-xs" style={{ color: 'var(--pr-muted)' }}>RBAC Clearance</div>
                  <div
                    className="mt-1.5 text-sm font-medium"
                    style={{ color: decision.rbacAllowed ? 'var(--pr-approved)' : 'var(--pr-rejected)' }}
                  >
                    {decision.rbacAllowed ? 'Permitted' : 'Denied'}
                  </div>
                </div>
                <div>
                  <div className="text-xs" style={{ color: 'var(--pr-muted)' }}>Threat Score</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums" style={{ color: 'var(--pr-text)' }}>
                    {decision.threatScore}/100
                  </div>
                  <RiskMeter score={decision.threatScore} />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-medium" style={{ color: 'var(--pr-muted)' }}>
                  Deterministic Rationale
                </div>
                <ul className="space-y-1.5 text-sm" style={{ color: 'var(--pr-text)' }}>
                  {decision.decisionReasons.map((reason, idx) => {
                    const isAlt = reason.startsWith('Safer Alternative:');
                    return (
                      <li
                        key={idx}
                        className={isAlt ? 'rounded-md border px-2.5 py-1.5 text-xs' : ''}
                        style={
                          isAlt
                            ? {
                                backgroundColor: 'var(--pr-sub)',
                                borderColor: 'var(--pr-border)',
                                color: 'var(--pr-approved)',
                              }
                            : undefined
                        }
                      >
                        {reason}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {decision.threatFlags.length > 0 && (
                <div>
                  <div className="text-xs font-medium mb-2" style={{ color: 'var(--pr-muted)' }}>
                    Threat Heuristic Hits
                  </div>
                  <div
                    className="divide-y border rounded-lg"
                    style={{
                      backgroundColor: 'var(--pr-sub)',
                      borderColor: 'var(--pr-border)',
                    }}
                  >
                    {decision.threatFlags.map((flag) => (
                      <div key={flag.ruleId} className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs pr-divider">
                        <div>
                          <div className="font-medium" style={{ color: 'var(--pr-text)' }}>{flag.label}</div>
                          <div className="font-mono mt-0.5" style={{ color: 'var(--pr-muted)' }}>
                            {flag.ruleId} · matched "{flag.matchSnippet}"
                          </div>
                        </div>
                        <SeverityLabel severity={flag.severity} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {decision.piiFound.length > 0 && (
                <div>
                  <div className="text-xs font-medium mb-2" style={{ color: 'var(--pr-muted)' }}>
                    PII Findings
                  </div>
                  <div
                    className="divide-y border rounded-lg"
                    style={{
                      backgroundColor: 'var(--pr-sub)',
                      borderColor: 'var(--pr-border)',
                    }}
                  >
                    {decision.piiFound.map((pii) => (
                      <div key={pii.entityType} className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs pr-divider">
                        <div>
                          <span className="font-mono font-semibold" style={{ color: 'var(--pr-text)' }}>
                            {pii.entityType}
                          </span>
                          <span className="ml-2" style={{ color: 'var(--pr-muted)' }}>
                            {pii.count} match · masked {pii.sampleMasked} → {pii.redactionToken}
                          </span>
                        </div>
                        <SeverityLabel severity={pii.severity} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {decision.modifiedPayload && (
                <div>
                  <div className="text-xs font-medium mb-1" style={{ color: 'var(--pr-ai)' }}>
                    Sanitized / Redacted Payload (Modify)
                  </div>
                  <pre
                    className="font-mono text-xs border rounded-lg p-3 overflow-x-auto"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--pr-ai) 10%, var(--pr-sub))',
                      borderColor: 'color-mix(in srgb, var(--pr-ai) 40%, var(--pr-border))',
                      color: 'var(--pr-text)',
                    }}
                  >
                    {JSON.stringify(decision.modifiedPayload, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}

          {selectedNode === 'executor' && (
            exec ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--pr-muted)' }}>
                  <span className="font-semibold capitalize" style={{ color: 'var(--pr-text)' }}>
                    {exec.status}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    payload_hash verified:{' '}
                    <span style={{ color: exec.payloadHashVerified ? 'var(--pr-approved)' : 'var(--pr-rejected)' }}>
                      {exec.payloadHashVerified ? 'Yes' : 'No (tamper blocked)'}
                    </span>
                  </span>
                </div>
                <pre
                  className="font-mono text-xs border rounded-lg p-3 overflow-x-auto"
                  style={{
                    backgroundColor: 'var(--pr-sub)',
                    borderColor: 'var(--pr-border)',
                    color: 'var(--pr-text)',
                  }}
                >
                  {JSON.stringify(exec.sandboxOutput, null, 2)}
                </pre>
              </div>
            ) : (
              <p className="text-sm" style={{ color: 'var(--pr-muted)' }}>
                Execution has not run yet. Escalated actions remain paused until a human approves the matching payload_hash.
              </p>
            )
          )}
        </div>
      </section>

      {/* Inline Human-in-the-Loop Approval Gate */}
      {approval && approval.status === 'pending' && (
        <section
          className="pr-card border rounded-xl p-6 space-y-4"
          style={{ borderColor: 'var(--pr-review)' }}
        >
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2" style={{ color: 'var(--pr-text)' }}>
              <ShieldAlert className="w-4 h-4" style={{ color: 'var(--pr-review)' }} />
              Human-in-the-Loop Approval Required
            </h3>
            <p className="text-xs mt-1" style={{ color: 'var(--pr-muted)' }}>
              Execution is paused. Submitting an approval executes only if the payload_hash matches the stored immutable hash.
            </p>
          </div>

          <label className="block">
            <span className="text-xs font-medium" style={{ color: 'var(--pr-muted)' }}>
              Submitted payload_hash (edit to test tamper-detection rejection)
            </span>
            <input
              type="text"
              value={hashInput}
              onChange={(e) => setHashInput(e.target.value)}
              className="pr-input mt-1.5 w-full font-mono text-xs rounded-lg border px-3 py-2"
              style={{ color: 'var(--pr-primary)' }}
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium" style={{ color: 'var(--pr-muted)' }}>
              Reviewer Note (Optional)
            </span>
            <input
              type="text"
              value={approvalNote}
              onChange={(e) => setApprovalNote(e.target.value)}
              placeholder="Document review rationale..."
              className="pr-input mt-1.5 w-full text-sm rounded-lg border px-3 py-2"
            />
          </label>

          {feedback && (
            <div
              className="rounded-lg border px-3 py-2 text-xs"
              style={{
                borderColor: feedback.ok ? 'var(--pr-approved)' : 'var(--pr-rejected)',
                backgroundColor: `color-mix(in srgb, ${feedback.ok ? 'var(--pr-approved)' : 'var(--pr-rejected)'} 12%, transparent)`,
                color: feedback.ok ? 'var(--pr-approved)' : 'var(--pr-rejected)',
              }}
            >
              {feedback.message}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={acting}
              onClick={() => handleApproval('approve')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-60 transition-transform active:scale-[0.98] cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'var(--pr-approved)', color: '#061A14' }}
            >
              <CheckCircle2 className="w-4 h-4" />
              Approve & Execute
            </button>
            <button
              type="button"
              disabled={acting}
              onClick={() => handleApproval('reject')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border text-sm font-medium disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
              style={{
                borderColor: 'var(--pr-rejected)',
                backgroundColor: 'color-mix(in srgb, var(--pr-rejected) 10%, transparent)',
                color: 'var(--pr-rejected)',
              }}
            >
              <XCircle className="w-4 h-4" />
              Reject Action
            </button>
          </div>
        </section>
      )}

      {/* Task-Scoped Audit Trail */}
      <section className="pr-card border rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b pr-divider">
          <h3 className="text-base font-semibold" style={{ color: 'var(--pr-text)' }}>
            Task Audit Events
          </h3>
        </div>
        <div className="divide-y pr-divider">
          {task.auditLogs.length === 0 ? (
            <div className="px-6 py-8 text-sm text-center" style={{ color: 'var(--pr-muted)' }}>
              No audit events recorded for this task.
            </div>
          ) : (
            task.auditLogs.map((log) => (
              <div
                key={log.id}
                className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs transition-colors hover:bg-[var(--pr-card-hover)]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold" style={{ color: 'var(--pr-primary)' }}>
                      {log.eventType}
                    </span>
                    <span aria-hidden="true" style={{ color: 'var(--pr-border-strong)' }}>·</span>
                    <span style={{ color: 'var(--pr-muted)' }}>{log.actor}</span>
                    <span aria-hidden="true" style={{ color: 'var(--pr-border-strong)' }}>·</span>
                    <SeverityLabel severity={log.severity} />
                  </div>
                  <p className="mt-1" style={{ color: 'var(--pr-text)' }}>{log.summary}</p>
                </div>
                <div className="font-mono tabular-nums whitespace-nowrap shrink-0" style={{ color: 'var(--pr-muted)' }}>
                  {new Date(log.createdAt).toLocaleTimeString()}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
