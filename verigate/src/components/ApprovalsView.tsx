import { useState } from 'react';
import { CheckCircle2, RotateCcw, ShieldAlert, XCircle } from 'lucide-react';
import type { ApprovalRequestRecord } from '../types/contracts';
import { DecisionLabel, SeverityLabel } from './DecisionLabel';

interface ApprovalsViewProps {
  approvals: ApprovalRequestRecord[];
  loading: boolean;
  onDecide: (params: {
    actionId: string;
    payloadHash: string;
    decision: 'approve' | 'reject';
    note: string;
  }) => Promise<{ ok: boolean; message: string }>;
  onOpenTask: (taskId: number) => void;
}

export function ApprovalsView({
  approvals,
  loading,
  onDecide,
  onOpenTask,
}: ApprovalsViewProps) {
  const [filter, setFilter] = useState<'all' | 'pending' | 'decided'>('pending');
  const [hashOverrides, setHashOverrides] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, { ok: boolean; message: string }>>({});

  const filtered = approvals.filter((item) => {
    if (filter === 'pending') return item.status === 'pending';
    if (filter === 'decided') return item.status !== 'pending';
    return true;
  });

  const handleAction = async (item: ApprovalRequestRecord, decision: 'approve' | 'reject') => {
    setBusyId(item.actionId);
    const submittedHash = (hashOverrides[item.actionId] ?? item.payloadHash).trim();
    const res = await onDecide({
      actionId: item.actionId,
      payloadHash: submittedHash,
      decision,
      note: notes[item.actionId] ?? '',
    });
    setFeedback((prev) => ({ ...prev, [item.actionId]: res }));
    setBusyId(null);
  };

  return (
    <div className="animate-pr-fade-up space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          className="inline-flex items-center gap-1 p-1 border rounded-lg"
          style={{ backgroundColor: 'var(--pr-sub)', borderColor: 'var(--pr-border)' }}
        >
          {(['pending', 'decided', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className="px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap"
              style={
                filter === tab
                  ? { backgroundColor: 'var(--pr-primary)', color: 'var(--pr-primary-ink)' }
                  : { color: 'var(--pr-muted)' }
              }
            >
              {tab}
            </button>
          ))}
        </div>
        <span className="text-xs tabular-nums" style={{ color: 'var(--pr-muted)' }}>
          {filtered.length} {filtered.length === 1 ? 'request' : 'requests'}
        </span>
      </div>

      {loading ? (
        <div className="pr-card border rounded-xl p-6 space-y-3">
          <div className="h-6 w-56 rounded pr-skeleton" />
          <div className="h-24 w-full rounded pr-skeleton" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="pr-card border rounded-xl px-6 py-12 text-center">
          <p className="text-sm font-medium" style={{ color: 'var(--pr-text)' }}>
            No {filter === 'all' ? '' : filter} approval requests
          </p>
          <p className="text-xs mt-1" style={{ color: 'var(--pr-muted)' }}>
            High-risk, sensitive tool, or critical PII actions escalated by the Security Gateway appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item, idx) => {
            const currentHash = hashOverrides[item.actionId] ?? item.payloadHash;
            const isTampered = currentHash.trim().toLowerCase() !== item.payloadHash.toLowerCase();
            const itemFeedback = feedback[item.actionId];

            return (
              <div
                key={item.actionId}
                style={{ animationDelay: `${idx * 50}ms` }}
                className="animate-pr-fade-up pr-card border rounded-xl p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--pr-muted)' }}>
                      <span className="font-mono font-semibold" style={{ color: 'var(--pr-primary)' }}>
                        {item.action?.toolName ?? 'action'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Role: {item.action?.agentRole ?? 'unknown'}</span>
                      {item.taskCode && (
                        <>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => item.taskId && onOpenTask(item.taskId)}
                            className="font-mono hover:underline cursor-pointer"
                            style={{ color: 'var(--pr-text)' }}
                          >
                            {item.taskCode}
                          </button>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{new Date(item.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="mt-1.5 text-sm font-medium" style={{ color: 'var(--pr-text)' }}>
                      {item.taskPrompt ?? item.action?.justification ?? 'Escalated Security Gateway action'}
                    </p>
                    {item.decision && (
                      <p className="mt-1 text-xs" style={{ color: 'var(--pr-muted)' }}>
                        {item.decision.decisionReasons[0]}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <DecisionLabel decision={item.decision?.decision ?? 'ESCALATE'} />
                    <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--pr-muted)' }}>
                      Risk {item.decision?.riskScore ?? '—'}/100
                    </span>
                  </div>
                </div>

                {item.decision && item.decision.piiFound.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--pr-muted)' }}>
                    <span className="font-medium" style={{ color: 'var(--pr-text)' }}>Detected PII:</span>
                    {item.decision.piiFound.map((p) => (
                      <span key={p.entityType} className="inline-flex items-center gap-1.5">
                        <span className="font-mono" style={{ color: 'var(--pr-text)' }}>{p.entityType}</span>
                        <SeverityLabel severity={p.severity} />
                      </span>
                    ))}
                  </div>
                )}

                {item.action && (
                  <pre
                    className="font-mono text-xs border rounded-lg p-3 overflow-x-auto"
                    style={{
                      backgroundColor: 'var(--pr-sub)',
                      borderColor: 'var(--pr-border)',
                      color: 'var(--pr-text)',
                    }}
                  >
                    {JSON.stringify(item.decision?.modifiedPayload ?? item.action.payload, null, 2)}
                  </pre>
                )}

                {item.status === 'pending' ? (
                  <div className="space-y-3 pt-3 border-t pr-divider">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-medium" style={{ color: 'var(--pr-muted)' }}>
                          Immutable payload_hash binding
                        </span>
                        <div className="flex items-center gap-3 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setHashOverrides((prev) => ({
                                ...prev,
                                [item.actionId]: `${item.payloadHash.slice(0, -4)}dead`,
                              }))
                            }
                            className="hover:underline cursor-pointer"
                            style={{ color: 'var(--pr-review)' }}
                          >
                            Simulate tamper
                          </button>
                          {isTampered && (
                            <button
                              type="button"
                              onClick={() =>
                                setHashOverrides((prev) => ({
                                  ...prev,
                                  [item.actionId]: item.payloadHash,
                                }))
                              }
                              className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                              style={{ color: 'var(--pr-muted)' }}
                            >
                              <RotateCcw className="w-3 h-3" />
                              Restore
                            </button>
                          )}
                        </div>
                      </div>
                      <input
                        type="text"
                        value={currentHash}
                        onChange={(e) =>
                          setHashOverrides((prev) => ({
                            ...prev,
                            [item.actionId]: e.target.value,
                          }))
                        }
                        className="pr-input w-full font-mono text-xs rounded-lg border px-3 py-2"
                        style={
                          isTampered
                            ? {
                                borderColor: 'var(--pr-rejected)',
                                backgroundColor: 'color-mix(in srgb, var(--pr-rejected) 10%, var(--pr-input))',
                                color: 'var(--pr-rejected)',
                              }
                            : { color: 'var(--pr-primary)' }
                        }
                      />
                      {isTampered && (
                        <p className="mt-1 text-xs flex items-center gap-1" style={{ color: 'var(--pr-rejected)' }}>
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Hash differs from stored record. Server will reject with 409 Conflict and audit the attempt.
                        </p>
                      )}
                    </div>

                    <input
                      type="text"
                      placeholder="Reviewer rationale (optional)..."
                      value={notes[item.actionId] ?? ''}
                      onChange={(e) =>
                        setNotes((prev) => ({ ...prev, [item.actionId]: e.target.value }))
                      }
                      className="pr-input w-full text-sm rounded-lg border px-3 py-2"
                    />

                    {itemFeedback && (
                      <div
                        className="rounded-lg border px-3 py-2 text-xs"
                        style={{
                          borderColor: itemFeedback.ok ? 'var(--pr-approved)' : 'var(--pr-rejected)',
                          backgroundColor: `color-mix(in srgb, ${itemFeedback.ok ? 'var(--pr-approved)' : 'var(--pr-rejected)'} 12%, transparent)`,
                          color: itemFeedback.ok ? 'var(--pr-approved)' : 'var(--pr-rejected)',
                        }}
                      >
                        {itemFeedback.message}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={busyId === item.actionId}
                        onClick={() => handleAction(item, 'approve')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-60 transition-transform active:scale-[0.98] cursor-pointer whitespace-nowrap"
                        style={{ backgroundColor: 'var(--pr-approved)', color: '#061A14' }}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Approve & Execute
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.actionId}
                        onClick={() => handleAction(item, 'reject')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border text-sm font-medium disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                        style={{
                          borderColor: 'var(--pr-rejected)',
                          backgroundColor: 'color-mix(in srgb, var(--pr-rejected) 10%, transparent)',
                          color: 'var(--pr-rejected)',
                        }}
                      >
                        <XCircle className="w-4 h-4" />
                        Reject
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="pt-3 border-t pr-divider flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--pr-muted)' }}>
                    <span>
                      Decision:{' '}
                      <strong
                        className="capitalize"
                        style={{ color: item.status === 'approved' ? 'var(--pr-approved)' : 'var(--pr-rejected)' }}
                      >
                        {item.status}
                      </strong>{' '}
                      by {item.reviewerEmail ?? 'reviewer'}
                      {item.reviewNote ? ` · "${item.reviewNote}"` : ''}
                    </span>
                    <span className="font-mono">{item.payloadHash.slice(0, 16)}…</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
