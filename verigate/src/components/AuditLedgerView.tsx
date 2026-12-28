import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import type { AuditLogRecord } from '../types/contracts';
import { SeverityLabel } from './DecisionLabel';

interface AuditLedgerViewProps {
  logs: AuditLogRecord[];
  loading: boolean;
  onOpenTask: (taskId: number) => void;
}

export function AuditLedgerView({ logs, loading, onOpenTask }: AuditLedgerViewProps) {
  const [query, setQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'info' | 'warning' | 'critical'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((log) => {
      if (severityFilter !== 'all' && log.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.eventType.toLowerCase().includes(q) ||
        log.actor.toLowerCase().includes(q) ||
        (log.payloadHash ?? '').toLowerCase().includes(q)
      );
    });
  }, [logs, query, severityFilter]);

  const exportCsv = () => {
    const headers = ['id', 'timestamp', 'event_type', 'actor', 'severity', 'summary', 'payload_hash'];
    const escapeCell = (val: string | number | null | undefined) =>
      `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filtered.map((l) =>
      [l.id, l.createdAt, l.eventType, l.actor, l.severity, l.summary, l.payloadHash].map(escapeCell).join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `verigate-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="animate-pr-fade-up pr-card border rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b pr-divider flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--pr-muted)' }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search event, actor, summary, or hash..."
              className="pr-input w-full pl-9 pr-3 py-2 text-sm rounded-lg border"
            />
          </div>

          <div
            className="inline-flex items-center gap-1 p-1 border rounded-lg"
            style={{ backgroundColor: 'var(--pr-sub)', borderColor: 'var(--pr-border)' }}
          >
            {(['all', 'info', 'warning', 'critical'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className="px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap"
                style={
                  severityFilter === sev
                    ? { backgroundColor: 'var(--pr-primary)', color: 'var(--pr-primary-ink)' }
                    : { color: 'var(--pr-muted)' }
                }
              >
                {sev}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap hover:border-[var(--pr-primary)]"
          style={{
            backgroundColor: 'var(--pr-sub)',
            borderColor: 'var(--pr-border)',
            color: 'var(--pr-text)',
          }}
        >
          <Download className="w-3.5 h-3.5" />
          Download CSV
        </button>
      </div>

      {loading ? (
        <div className="p-6 space-y-3">
          <div className="h-8 rounded pr-skeleton" />
          <div className="h-8 rounded pr-skeleton" />
          <div className="h-8 rounded pr-skeleton" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="px-6 py-12 text-center text-sm" style={{ color: 'var(--pr-muted)' }}>
          No audit events match your current filter.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead
              className="border-b pr-divider"
              style={{ backgroundColor: 'var(--pr-sub)', color: 'var(--pr-muted)' }}
            >
              <tr>
                <th className="py-3 px-4 font-medium">Time</th>
                <th className="py-3 px-4 font-medium">Event</th>
                <th className="py-3 px-4 font-medium">Actor</th>
                <th className="py-3 px-4 font-medium">Severity</th>
                <th className="py-3 px-4 font-medium">Summary</th>
                <th className="py-3 px-4 font-medium">payload_hash</th>
              </tr>
            </thead>
            <tbody className="divide-y pr-divider">
              {filtered.map((log) => (
                <tr key={log.id} className="transition-colors hover:bg-[var(--pr-card-hover)]">
                  <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap" style={{ color: 'var(--pr-muted)' }}>
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 font-mono font-semibold whitespace-nowrap" style={{ color: 'var(--pr-primary)' }}>
                    {log.eventType}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap" style={{ color: 'var(--pr-text)' }}>
                    {log.actor}
                  </td>
                  <td className="py-3 px-4"><SeverityLabel severity={log.severity} /></td>
                  <td className="py-3 px-4 min-w-[260px]" style={{ color: 'var(--pr-text)' }}>
                    {log.summary}
                    {log.taskId && (
                      <button
                        type="button"
                        onClick={() => onOpenTask(log.taskId!)}
                        className="ml-2 hover:underline cursor-pointer whitespace-nowrap font-medium"
                        style={{ color: 'var(--pr-primary)' }}
                      >
                        View task
                      </button>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono whitespace-nowrap" style={{ color: 'var(--pr-muted)' }}>
                    {log.payloadHash ? `${log.payloadHash.slice(0, 12)}…` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
