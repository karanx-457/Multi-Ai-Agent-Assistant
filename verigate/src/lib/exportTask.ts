import type { TaskDetailRecord } from '../types/contracts';

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTaskCsv(task: TaskDetailRecord): string {
  const rows: Array<[string, unknown]> = [
    ['Task Code', task.taskCode],
    ['Status', task.status],
    ['Agent Role', task.agentRole],
    ['Created At', task.createdAt],
    ['Prompt', task.prompt],
    ['Final Summary', task.finalSummary ?? ''],
    ['Research Agent Output', task.researchOutput ?? ''],
    ['Analysis Agent Output', task.analysisOutput ?? ''],
    ['Planning Agent Output', task.planningOutput ?? ''],
    ['Verification Agent Output', task.verificationOutput ?? ''],
    ['Proposed Tool', task.actionRequest?.toolName ?? ''],
    ['Target Resource', task.actionRequest?.targetResource ?? ''],
    ['Payload Hash', task.actionRequest?.payloadHash ?? ''],
    ['Gateway Decision', task.securityDecision?.decision ?? ''],
    ['Risk Score', task.securityDecision?.riskScore ?? ''],
    ['Decision Reasons', (task.securityDecision?.decisionReasons ?? []).join(' | ')],
    ['Execution Status', task.executionResult?.status ?? ''],
    ['Sandbox Output', JSON.stringify(task.executionResult?.sandboxOutput ?? {})],
  ];

  const header = ['Field', 'Value'].map(escapeCsvCell).join(',');
  const body = rows.map(([k, v]) => [escapeCsvCell(k), escapeCsvCell(v)].join(','));
  return [header, ...body].join('\r\n');
}

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(line: string, maxChars = 90): string[] {
  const cleaned = line.replace(/\r/g, '').trim();
  if (!cleaned) return [''];
  const words = cleaned.split(/\s+/);
  const out: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      out.push(current);
      current = w;
    }
  }
  if (current) out.push(current);
  return out;
}

export function buildTaskPdfBlob(task: TaskDetailRecord): Blob {
  const cleanMarkdown = (text: string | null | undefined): string[] =>
    (text ?? 'N/A')
      .replace(/^#{1,3}\s+/gm, '')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .split('\n');

  const sandboxResultText = (() => {
    const out = task.executionResult?.sandboxOutput;
    if (!out) return ['No execution output recorded.'];
    const lines: string[] = [];
    if (typeof out['result'] === 'string') lines.push(out['result']);
    if (out['metrics']) lines.push(`Metrics: ${JSON.stringify(out['metrics'])}`);
    if (out['preview']) lines.push(`Preview: ${JSON.stringify(out['preview'])}`);
    if (out['payload_snapshot']) {
      lines.push(`Output Payload: ${JSON.stringify(out['payload_snapshot'])}`);
    }
    if (out['python_backend_result']) {
      lines.push(`Backend Output: ${JSON.stringify(out['python_backend_result'])}`);
    }
    if (lines.length === 0) lines.push(JSON.stringify(out));
    return lines;
  })();

  const rawSections: string[] = [
    `VeriGate Output Report - ${task.taskCode}`,
    `Status: ${task.status} | Role: ${task.agentRole} | Date: ${new Date(task.createdAt).toLocaleString()}`,
    '',
    'REQUEST:',
    ...task.prompt.split('\n'),
    '',
    'FINAL OUTPUT SUMMARY:',
    task.finalSummary ?? 'N/A',
    '',
    'VERIFIED OUTCOME:',
    ...cleanMarkdown(task.verificationOutput),
    '',
    'RESEARCH & ANALYSIS OUTPUT:',
    ...cleanMarkdown(task.researchOutput),
    ...cleanMarkdown(task.analysisOutput),
    '',
    'EXECUTION OUTPUT:',
    ...sandboxResultText,
    '',
    'SECURITY GATEWAY DECISION:',
    `Decision: ${task.securityDecision?.decision ?? 'N/A'} | Risk Score: ${task.securityDecision?.riskScore ?? 'N/A'}/100`,
    ...(task.securityDecision?.decisionReasons ?? []),
  ];

  const wrappedLines = rawSections.flatMap((l) => wrapLine(l, 88));
  const linesPerPage = 48;
  const pages: string[][] = [];
  for (let i = 0; i < wrappedLines.length; i += linesPerPage) {
    pages.push(wrappedLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push(['Empty report']);

  // Build valid PDF-1.4 objects
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Font, then for each page: content stream & page obj
  const pageObjIds: number[] = [];
  let nextObjId = 4;
  const contentEntries: Array<{ contentId: number; pageId: number; stream: string }> = [];

  for (const pageLines of pages) {
    const contentId = nextObjId++;
    const pageId = nextObjId++;
    pageObjIds.push(pageId);

    const cmds: string[] = ['BT', '/F1 10 Tf', '48 756 Td', '14 TL'];
    pageLines.forEach((line, idx) => {
      if (idx === 0) {
        cmds.push(`(${escapePdfText(line)}) Tj`);
      } else {
        cmds.push(`T* (${escapePdfText(line)}) Tj`);
      }
    });
    cmds.push('ET');
    contentEntries.push({ contentId, pageId, stream: cmds.join('\n') });
  }

  objects[1] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`;
  objects[3] = '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n';

  for (const entry of contentEntries) {
    objects[entry.contentId] =
      `${entry.contentId} 0 obj\n<< /Length ${entry.stream.length} >>\nstream\n${entry.stream}\nendstream\nendobj\n`;
    objects[entry.pageId] =
      `${entry.pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${entry.contentId} 0 R >>\nendobj\n`;
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let id = 1; id < nextObjId; id++) {
    offsets[id] = pdf.length;
    pdf += objects[id];
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${nextObjId}\n`;
  pdf += '0000000000 65535 f \n';
  for (let id = 1; id < nextObjId; id++) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${nextObjId} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new Blob([pdf], { type: 'application/pdf' });
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
