import { cmp } from './contract';
import type { Architecture } from './config';

export type Severity = 'error' | 'warning' | 'suggestion' | 'info';

export interface Finding {
  /** Stable rule identifier, e.g. LC-A11Y-001. */
  rule: string;
  severity: Severity;
  message: string;
  nodeId?: string;
  nodeName?: string;
  /** Recommended correction. */
  fix: string;
  /** Generation profile (architecture) the finding applies to. */
  profile: Architecture | 'all';
}

export const SEVERITY_ORDER: Record<Severity, number> = {
  error: 0,
  warning: 1,
  suggestion: 2,
  info: 3,
};

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      cmp(a.rule, b.rule) ||
      cmp(a.nodeId ?? '', b.nodeId ?? ''),
  );
}

/** Removes exact duplicates (same rule and node) while preserving first occurrence. */
export function dedupeFindings(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  return findings.filter((f) => {
    const key = `${f.rule}|${f.nodeId ?? ''}|${f.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
