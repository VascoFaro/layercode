import type { GenerationResult } from './generate';
import { SEVERITY_ORDER, type Finding } from './findings';

export function qualityReportJson(result: GenerationResult): string {
  const counts: Record<string, number> = { error: 0, warning: 0, suggestion: 0, info: 0 };
  for (const f of result.findings) counts[f.severity] = (counts[f.severity] ?? 0) + 1;
  return `${JSON.stringify(
    {
      component: result.names.block,
      mode: result.mode,
      note: 'Static analysis only. This report does not represent an Angular compiler run.',
      counts,
      findings: result.findings,
    },
    null,
    2,
  )}\n`;
}

const label = (f: Finding): string => `${f.severity.toUpperCase()} ${f.rule}`;

export function qualityReportMarkdown(result: GenerationResult): string {
  const lines = [
    `# Quality report: ${result.names.block}`,
    '',
    'Static analysis only. This report does not represent an Angular compiler run.',
    '',
  ];
  if (result.findings.length === 0) lines.push('No findings.');
  const sorted = [...result.findings].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity],
  );
  for (const f of sorted) {
    lines.push(`## ${label(f)}`, '', f.message, '');
    if (f.nodeName) lines.push(`- Element: ${f.nodeName}`);
    lines.push(`- Fix: ${f.fix}`, `- Profile: ${f.profile}`, '');
  }
  return `${lines.join('\n')}\n`;
}
