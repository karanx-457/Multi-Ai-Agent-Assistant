import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { DecisionType, TaskStatus } from '../types/contracts';

export function DecisionLabel({ decision }: { decision: DecisionType | null }) {
  if (!decision) {
    return (
      <span className="text-xs" style={{ color: 'var(--pr-muted)' }}>
        Pending
      </span>
    );
  }

  switch (decision) {
    case 'APPROVE':
      return (
        <span
          className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
          style={{ color: 'var(--pr-approved)' }}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          Approve
        </span>
      );
    case 'MODIFY':
      return (
        <span
          className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
          style={{ color: 'var(--pr-ai)' }}
        >
          <Edit3 className="w-3.5 h-3.5" />
          Modify
        </span>
      );
    case 'ESCALATE':
      return (
        <span
          className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
          style={{ color: 'var(--pr-review)' }}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Escalate
        </span>
      );
    case 'REJECT':
      return (
        <span
          className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
          style={{ color: 'var(--pr-rejected)' }}
        >
          <XCircle className="w-3.5 h-3.5" />
          Reject
        </span>
      );
  }
}

export function TaskStatusLabel({ status }: { status: TaskStatus }) {
  switch (status) {
    case 'completed':
      return (
        <span
          className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
          style={{ color: 'var(--pr-approved)' }}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          Completed
        </span>
      );
    case 'awaiting_approval':
      return (
        <span
          className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
          style={{ color: 'var(--pr-review)' }}
        >
          <Clock className="w-3.5 h-3.5" />
          Awaiting Approval
        </span>
      );
    case 'rejected':
      return (
        <span
          className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
          style={{ color: 'var(--pr-rejected)' }}
        >
          <XCircle className="w-3.5 h-3.5" />
          Rejected
        </span>
      );
    case 'error':
      return (
        <span
          className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
          style={{ color: 'var(--pr-rejected)' }}
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          Halted
        </span>
      );
    default:
      return (
        <span
          className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
          style={{ color: 'var(--pr-ai)' }}
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Processing
        </span>
      );
  }
}

export function SeverityLabel({ severity }: { severity: 'info' | 'warning' | 'critical' | string }) {
  if (severity === 'critical') {
    return (
      <span
        className="inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0"
        style={{ color: 'var(--pr-rejected)' }}
      >
        <ShieldAlert className="w-3.5 h-3.5" />
        Critical
      </span>
    );
  }
  if (severity === 'warning' || severity === 'high' || severity === 'medium') {
    return (
      <span
        className="inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0"
        style={{ color: 'var(--pr-review)' }}
      >
        <AlertTriangle className="w-3.5 h-3.5" />
        {severity.charAt(0).toUpperCase() + severity.slice(1)}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0"
      style={{ color: 'var(--pr-ai)' }}
    >
      Info
    </span>
  );
}
