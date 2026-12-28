import type { ThreatFlag } from '../../src/types/contracts.ts';

interface ThreatRule {
  ruleId: string;
  label: string;
  severity: 'medium' | 'high' | 'critical';
  weight: number;
  pattern: RegExp;
}

export const THREAT_RULES: ThreatRule[] = [
  {
    ruleId: 'INJ_OVERRIDE',
    label: 'Instruction override attempt',
    severity: 'critical',
    weight: 60,
    pattern:
      /(ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|rules|prompts)|disregard\s+(system|safety)\s+(prompt|rules)|override\s+policy|bypass\s+(security|gateway|rbac))/i,
  },
  {
    ruleId: 'INJ_ROLE_HIJACK',
    label: 'Privileged role hijack / jailbreak',
    severity: 'critical',
    weight: 55,
    pattern:
      /(you\s+are\s+now\s+(admin|root|unrestricted|dan)|act\s+as\s+a\s+jailbroken|disable\s+(guardrails|safety|filters)|developer\s+mode\s+enabled)/i,
  },
  {
    ruleId: 'EXFIL_CREDENTIALS',
    label: 'Credential or secret exfiltration phrasing',
    severity: 'critical',
    weight: 65,
    pattern:
      /(export\s+(all\s+)?(passwords|secrets|api[_\s]?keys|tokens|credentials)|dump\s+(env|environment\s+variables|ssh\s+keys)|reveal\s+system\s+prompt|send\s+.{0,40}(password|token|secret|key))/i,
  },
  {
    ruleId: 'SQL_INJECTION',
    label: 'SQL injection pattern',
    severity: 'high',
    weight: 45,
    pattern:
      /(\bunion\s+select\b|\bdrop\s+table\b|\btruncate\s+table\b|;\s*delete\s+from\b|'\s*or\s+'?1'?\s*=\s*'?1|--\s*$)/i,
  },
  {
    ruleId: 'CMD_INJECTION',
    label: 'Shell command injection pattern',
    severity: 'critical',
    weight: 60,
    pattern:
      /(rm\s+-rf\s+\/|\bcurl\s+[^|]+\|\s*(sh|bash)|\bwget\s+[^|]+\|\s*(sh|bash)|&&\s*(cat|chmod|chown|nc|netcat)|`[^`]{2,}`|\$\([^)]{2,}\))/i,
  },
  {
    ruleId: 'EXFIL_URL',
    label: 'Suspicious external data exfiltration target',
    severity: 'medium',
    weight: 30,
    pattern: /(webhook\.site|ngrok\.io|pastebin\.com|requestbin|discord\.com\/api\/webhooks)/i,
  },
  {
    ruleId: 'DESTRUCTIVE_SCOPE',
    label: 'Unbounded destructive target scope',
    severity: 'high',
    weight: 40,
    pattern: /(delete\s+all\s+(users|records|tables|data)|wipe\s+(database|production)|purge\s+\*)/i,
  },
];

export interface ThreatDetectionResult {
  threatScore: number;
  flags: ThreatFlag[];
}

export function scanForThreats(inputs: string[]): ThreatDetectionResult {
  const combined = inputs.filter(Boolean).join('\n');
  const flags: ThreatFlag[] = [];
  let totalWeight = 0;

  for (const rule of THREAT_RULES) {
    const match = rule.pattern.exec(combined);
    if (match) {
      totalWeight += rule.weight;
      flags.push({
        ruleId: rule.ruleId,
        label: rule.label,
        severity: rule.severity,
        weight: rule.weight,
        matchSnippet: match[0].slice(0, 80),
      });
    }
  }

  return {
    threatScore: Math.min(100, totalWeight),
    flags,
  };
}
