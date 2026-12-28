/** The label log as a file to keep: a table or JSON. */
import type { LabelChange } from '../app/labelLog';

/** So many entries are kept where nobody set another number. */
export const LOG_MAX = 3000;

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function labelLogCsv(log: readonly LabelChange[]): string {
  const head = ['date', 'from', 'subject', 'before', 'after', 'added', 'removed', 'seen', 'link'];
  const rows = log.map((e) => [e.at, e.from, e.subject, e.before.join('; '), e.after.join('; '), e.added.join('; '), e.removed.join('; '), e.seen, e.link]);
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

export function labelLogJson(log: readonly LabelChange[]): string {
  return JSON.stringify(log, null, 2);
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
