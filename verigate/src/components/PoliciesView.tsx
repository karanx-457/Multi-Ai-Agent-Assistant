import { useCallback, useEffect, useState } from 'react';
import { Check, Minus, Plus, Trash2 } from 'lucide-react';
import { TOOL_NAMES, type AgentRole, type PolicyCatalogResponse, type ToolName } from '../types/contracts';
import { authFetch } from '../lib/firebase';
import { SeverityLabel } from './DecisionLabel';

interface UserPolicyRule {
  id: string;
  name: string;
  toolName: ToolName | 'any';
  keywordOrResource: string;
  action: 'REJECT' | 'ESCALATE';
  reason: string;
  enabled: boolean;
}

interface PoliciesViewProps {
  catalog: PolicyCatalogResponse | null;
  loading: boolean;
  error: string | null;
}

const ROLE_ORDER: AgentRole[] = ['researcher', 'analyst', 'operator', 'admin'];

export function PoliciesView({ catalog, loading, error }: PoliciesViewProps) {
  const [userPolicies, setUserPolicies] = useState<UserPolicyRule[]>([]);
  const [ruleName, setRuleName] = useState('');
  const [ruleTool, setRuleTool] = useState<string>('any');
  const [ruleKeyword, setRuleKeyword] = useState('');
  const [ruleAction, setRuleAction] = useState<'REJECT' | 'ESCALATE'>('ESCALATE');
  const [ruleReason, setRuleReason] = useState('');
  const [policyFeedback, setPolicyFeedback] = useState<string | null>(null);

  const loadUserPolicies = useCallback(async () => {
    try {
      const res = await fetch('/api/user-policies');
      if (res.ok) {
        const data = (await res.json()) as { policies?: UserPolicyRule[] };
        setUserPolicies(data.policies ?? []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadUserPolicies();
  }, [loadUserPolicies]);

  const handleAddPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setPolicyFeedback(null);
    try {
      const res = await authFetch('/api/user-policies', {
        method: 'POST',
        body: JSON.stringify({
          name: ruleName,
          toolName: ruleTool,
          keywordOrResource: ruleKeyword,
          action: ruleAction,
          reason: ruleReason,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPolicyFeedback(body?.error ?? 'Failed to add policy.');
        return;
      }
      setRuleName('');
      setRuleKeyword('');
      setRuleReason('');
      await loadUserPolicies();
    } catch (err) {
      setPolicyFeedback(err instanceof Error ? err.message : 'Failed to add policy.');
    }
  };

  const handleTogglePolicy = async (id: string) => {
    setPolicyFeedback(null);
    const res = await authFetch(`/api/user-policies/${encodeURIComponent(id)}/toggle`, {
      method: 'PATCH',
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setPolicyFeedback(body?.error ?? 'Permission denied.');
      return;
    }
    await loadUserPolicies();
  };

  const handleDeletePolicy = async (id: string) => {
    setPolicyFeedback(null);
    const res = await authFetch(`/api/user-policies/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setPolicyFeedback(body?.error ?? 'Permission denied.');
      return;
    }
    await loadUserPolicies();
  };
  if (loading) {
    return (
      <div className="pr-card border rounded-xl p-6 space-y-3">
        <div className="h-5 w-48 rounded pr-skeleton" />
        <div className="h-32 w-full rounded pr-skeleton" />
      </div>
    );
  }

  if (error || !catalog) {
    return (
      <div
        className="pr-card border rounded-xl p-6 text-sm"
        style={{ borderColor: 'var(--pr-rejected)', color: 'var(--pr-rejected)' }}
      >
        {error ?? 'Policy catalog is unavailable.'}
      </div>
    );
  }

  return (
    <div className="animate-pr-fade-up space-y-6">
      {/* RBAC Matrix */}
      <section className="pr-card border rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b pr-divider">
          <h2 className="text-base font-semibold" style={{ color: 'var(--pr-text)' }}>
            Deterministic RBAC Tool Matrix
          </h2>
          <p className="text-xs mt-1" style={{ color: 'var(--pr-muted)' }}>
            Executed strictly in application code before any tool runs. Roles cannot exceed their tool permissions or risk ceiling.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead
              className="border-b pr-divider text-xs"
              style={{ backgroundColor: 'var(--pr-sub)', color: 'var(--pr-muted)' }}
            >
              <tr>
                <th className="py-3 px-6 font-medium">Tool</th>
                <th className="py-3 px-3 font-medium text-right">Base Risk</th>
                <th className="py-3 px-3 font-medium">Review</th>
                {ROLE_ORDER.map((role) => (
                  <th key={role} className="py-3 px-3 font-medium text-center">
                    <div style={{ color: 'var(--pr-text)' }}>{catalog.roles[role].label}</div>
                    <div className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--pr-muted)' }}>
                      max {catalog.roles[role].maxAutoRisk}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y pr-divider">
              {catalog.tools.map((tool) => (
                <tr key={tool.name} className="transition-colors hover:bg-[var(--pr-card-hover)]">
                  <td className="py-3 px-6">
                    <div className="font-mono text-xs font-semibold" style={{ color: 'var(--pr-primary)' }}>
                      {tool.name}
                    </div>
                    <div className="text-xs mt-0.5" style={{ color: 'var(--pr-muted)' }}>
                      {tool.description}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs tabular-nums" style={{ color: 'var(--pr-text)' }}>
                    {tool.baseRisk}/100
                  </td>
                  <td className="py-3 px-3 text-xs whitespace-nowrap" style={{ color: 'var(--pr-muted)' }}>
                    {tool.requiresHumanReview ? (
                      <span style={{ color: 'var(--pr-review)' }}>Mandatory</span>
                    ) : (
                      'Policy-based'
                    )}
                  </td>
                  {ROLE_ORDER.map((role) => {
                    const allowed = tool.allowedRoles.includes(role);
                    return (
                      <td key={role} className="py-3 px-3 text-center">
                        {allowed ? (
                          <span
                            className="inline-flex items-center justify-center"
                            style={{ color: 'var(--pr-approved)' }}
                            title={`${role} allowed`}
                          >
                            <Check className="w-4 h-4" />
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center justify-center"
                            style={{ color: 'var(--pr-border-strong)' }}
                            title={`${role} denied`}
                          >
                            <Minus className="w-4 h-4" />
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Threat Heuristics */}
        <section className="pr-card border rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b pr-divider">
            <h2 className="text-base font-semibold" style={{ color: 'var(--pr-text)' }}>
              Prompt-Injection & Threat Heuristics
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--pr-muted)' }}>
              Weighted pattern rules scanning prompts, justifications, target resources, and JSON payloads.
            </p>
          </div>
          <div className="divide-y pr-divider">
            {catalog.threatRules.map((rule) => (
              <div
                key={rule.ruleId}
                className="px-6 py-3 flex items-center justify-between gap-4 transition-colors hover:bg-[var(--pr-card-hover)]"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate" style={{ color: 'var(--pr-text)' }}>
                    {rule.label}
                  </div>
                  <div className="text-xs font-mono" style={{ color: 'var(--pr-muted)' }}>
                    {rule.ruleId}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <SeverityLabel severity={rule.severity} />
                  <span
                    className="font-mono text-xs tabular-nums w-12 text-right"
                    style={{ color: 'var(--pr-ai)' }}
                  >
                    +{rule.weight}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* PII Recognizers */}
        <section className="pr-card border rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b pr-divider">
            <h2 className="text-base font-semibold" style={{ color: 'var(--pr-text)' }}>
              PII Detection & Redaction Rules
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--pr-muted)' }}>
              Non-critical PII triggers automatic redaction (Modify); critical PII triggers human escalation.
            </p>
          </div>
          <div className="divide-y pr-divider">
            {catalog.piiEntities.map((item) => (
              <div
                key={item.entityType}
                className="px-6 py-3 flex items-center justify-between gap-4 transition-colors hover:bg-[var(--pr-card-hover)]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-mono font-semibold" style={{ color: 'var(--pr-text)' }}>
                    {item.entityType}
                  </div>
                  <div className="text-xs font-mono mt-0.5" style={{ color: 'var(--pr-primary)' }}>
                    {item.redactionToken}
                  </div>
                </div>
                <SeverityLabel severity={item.severity} />
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* User-Defined Policies (Conflict Detection) */}
      <section className="pr-card border rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b pr-divider">
          <h2 className="text-base font-semibold" style={{ color: 'var(--pr-text)' }}>
            User-Defined Security Policies
          </h2>
          <p className="text-xs mt-1" style={{ color: 'var(--pr-muted)' }}>
            Custom rules checked by the Security Gateway to flag conflicts and block or escalate matching tool calls.
          </p>
        </div>

        <form onSubmit={handleAddPolicy} className="p-6 border-b pr-divider grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <input
            type="text"
            value={ruleName}
            onChange={(e) => setRuleName(e.target.value)}
            placeholder="Policy name"
            required
            className="pr-input rounded-lg border px-3 py-2 text-xs"
          />
          <select
            value={ruleTool}
            onChange={(e) => setRuleTool(e.target.value)}
            className="pr-input rounded-lg border px-3 py-2 text-xs"
          >
            <option value="any">Any Tool</option>
            {TOOL_NAMES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <input
            type="text"
            value={ruleKeyword}
            onChange={(e) => setRuleKeyword(e.target.value)}
            placeholder="Resource / keyword (e.g. prod)"
            className="pr-input rounded-lg border px-3 py-2 text-xs"
          />
          <select
            value={ruleAction}
            onChange={(e) => setRuleAction(e.target.value as 'REJECT' | 'ESCALATE')}
            className="pr-input rounded-lg border px-3 py-2 text-xs"
          >
            <option value="ESCALATE">ESCALATE</option>
            <option value="REJECT">REJECT</option>
          </select>
          <div className="flex gap-2">
            <input
              type="text"
              value={ruleReason}
              onChange={(e) => setRuleReason(e.target.value)}
              placeholder="Conflict reason"
              required
              className="pr-input flex-1 min-w-0 rounded-lg border px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="pr-btn-primary inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
          {policyFeedback && (
            <div className="sm:col-span-5 text-xs" style={{ color: 'var(--pr-rejected)' }}>
              {policyFeedback}
            </div>
          )}
        </form>

        <div className="divide-y pr-divider">
          {userPolicies.length === 0 ? (
            <div className="px-6 py-6 text-xs text-center" style={{ color: 'var(--pr-muted)' }}>
              No user-defined policies configured.
            </div>
          ) : (
            userPolicies.map((pol) => (
              <div key={pol.id} className="px-6 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold" style={{ color: 'var(--pr-text)' }}>
                      {pol.name}
                    </span>
                    <span className="font-mono text-[11px]" style={{ color: 'var(--pr-primary)' }}>
                      {pol.toolName} · &quot;{pol.keywordOrResource || '*'}&quot; → {pol.action}
                    </span>
                  </div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--pr-muted)' }}>
                    {pol.reason}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleTogglePolicy(pol.id)}
                    className="px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer"
                    style={{
                      borderColor: 'var(--pr-border)',
                      color: pol.enabled ? 'var(--pr-approved)' : 'var(--pr-muted)',
                    }}
                  >
                    {pol.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePolicy(pol.id)}
                    className="p-1.5 rounded-md border cursor-pointer"
                    style={{ borderColor: 'var(--pr-border)', color: 'var(--pr-muted)' }}
                    aria-label="Delete policy"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
