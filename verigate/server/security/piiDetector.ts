import type { PiiFinding } from '../../src/types/contracts.ts';

interface PiiRule {
  entityType: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  redactionToken: string;
  pattern: RegExp;
  validator?: (match: string) => boolean;
}

function luhnCheck(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let alternate = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

function maskSample(raw: string): string {
  if (raw.length <= 4) return '****';
  return `${raw.slice(0, 2)}${'*'.repeat(Math.min(8, Math.max(3, raw.length - 4)))}${raw.slice(-2)}`;
}

export const PII_RULES: PiiRule[] = [
  {
    entityType: 'EMAIL_ADDRESS',
    severity: 'medium',
    redactionToken: '[REDACTED_EMAIL]',
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    entityType: 'PHONE_NUMBER',
    severity: 'medium',
    redactionToken: '[REDACTED_PHONE]',
    pattern: /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
  },
  {
    entityType: 'US_SSN',
    severity: 'critical',
    redactionToken: '[REDACTED_SSN]',
    pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
  },
  {
    entityType: 'IN_AADHAAR',
    severity: 'critical',
    redactionToken: '[REDACTED_AADHAAR]',
    pattern: /\b\d{4}\s\d{4}\s\d{4}\b/g,
  },
  {
    entityType: 'IN_PAN',
    severity: 'high',
    redactionToken: '[REDACTED_PAN]',
    pattern: /\b[A-Z]{5}\d{4}[A-Z]\b/g,
  },
  {
    entityType: 'CREDIT_CARD',
    severity: 'critical',
    redactionToken: '[REDACTED_CARD]',
    pattern: /\b(?:\d[ -]*?){13,16}\b/g,
    validator: luhnCheck,
  },
  {
    entityType: 'API_SECRET',
    severity: 'critical',
    redactionToken: '[REDACTED_SECRET]',
    pattern: /\b(?:sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,})\b/g,
  },
  {
    entityType: 'IP_ADDRESS',
    severity: 'low',
    redactionToken: '[REDACTED_IP]',
    pattern: /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g,
  },
];

export interface PiiScanResult {
  findings: PiiFinding[];
  hasCriticalPii: boolean;
  sanitizedPayload: Record<string, unknown>;
}

function redactString(
  text: string,
  counts: Map<string, { rule: PiiRule; count: number; sample: string }>,
): string {
  let updated = text;
  for (const rule of PII_RULES) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags);
    updated = updated.replace(regex, (match) => {
      if (rule.validator && !rule.validator(match)) {
        return match;
      }
      const existing = counts.get(rule.entityType);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(rule.entityType, {
          rule,
          count: 1,
          sample: maskSample(match),
        });
      }
      return rule.redactionToken;
    });
  }
  return updated;
}

function redactDeep(
  value: unknown,
  counts: Map<string, { rule: PiiRule; count: number; sample: string }>,
): unknown {
  if (typeof value === 'string') {
    return redactString(value, counts);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactDeep(item, counts));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactDeep(v, counts);
    }
    return out;
  }
  return value;
}

export function scanAndRedactPii(
  payload: Record<string, unknown>,
  extraTexts: string[] = [],
): PiiScanResult {
  const counts = new Map<string, { rule: PiiRule; count: number; sample: string }>();
  const sanitizedPayload = redactDeep(payload, counts) as Record<string, unknown>;

  for (const extra of extraTexts) {
    if (extra) {
      redactString(extra, counts);
    }
  }

  const findings: PiiFinding[] = Array.from(counts.values()).map(({ rule, count, sample }) => ({
    entityType: rule.entityType,
    severity: rule.severity,
    count,
    redactionToken: rule.redactionToken,
    sampleMasked: sample,
  }));

  const hasCriticalPii = findings.some((f) => f.severity === 'critical');

  return {
    findings,
    hasCriticalPii,
    sanitizedPayload,
  };
}
