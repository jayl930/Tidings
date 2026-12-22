import { q, qa, visibleRows } from './selectors';
import { isSystemName } from './system';

export interface ThreadRow {
  id: string | null;
  unread: boolean;
  important: boolean;
  senders: string[];
  subject: string;
  labels: string[];
  /** Background colour of each label chip, as Gmail draws it. */
  labelColors: Record<string, string>;
  el: HTMLElement;
}

/** Labels Gmail shows as chips but that are not user labels. */
export const SYSTEM_CHIPS = { has: (n: string) => isSystemName(n) };

export function labelName(chip: Element): string {
  const t = (chip.getAttribute('title') || chip.textContent || '').trim();
  return t;
}

/*
 * First non-transparent background on the chip or its wrapper. A chip of the
 * same label drawn the same way has the same colour: asked once. Each read of
 * the list asked for every row's, and the browser had to style the rows
 * hidden under a copy for it, one by one (2026-12-22, Q206).
 */
const chipColors = new Map<string, string>();
function chipColor(chip: Element, name: string): string {
  const chain: Element[] = [];
  for (let n: Element | null = chip; n && chain.length < 3; n = n.parentElement) chain.push(n);
  const key = [name, document.body.classList.contains('gb-dark'), ...chain.map((n) => n.className + '|' + (n.getAttribute('style') ?? ''))].join('\n');
  const known = chipColors.get(key);
  if (known) return known;
  for (const n of chain) {
    const c = getComputedStyle(n).backgroundColor;
    if (!c || c === 'transparent' || /rgba\(.*,\s*0\)$/.test(c)) continue;
    if (chipColors.size > 500) chipColors.clear();
    chipColors.set(key, c);
    return c;
  }
  return '';
}

export function parseRow(el: HTMLElement): ThreadRow {
  const idEl = q('threadId', el);
  const id = idEl?.getAttribute('data-thread-id') ?? idEl?.getAttribute('data-legacy-thread-id') ?? null;
  const senders = qa('sender', el)
    .map((s) => s.getAttribute('name') || s.textContent || '')
    .map((s) => s.trim())
    .filter(Boolean);
  const labelColors: Record<string, string> = {};
  for (const chip of qa('labelChip', el)) {
    const n = labelName(chip);
    if (!n || SYSTEM_CHIPS.has(n) || labelColors[n]) continue;
    labelColors[n] = chipColor(chip, n);
  }
  const labels = Object.keys(labelColors);
  const imp = q('important', el);
  return {
    id,
    unread: el.matches('.zE') || !!el.closest('.zE'),
    important: !!imp && /important/i.test(imp.getAttribute('aria-label') || '') && !/not important/i.test(imp.getAttribute('aria-label') || ''),
    senders: [...new Set(senders)],
    subject: (q('subject', el)?.textContent || '').trim(),
    labels,
    labelColors,
    el,
  };
}

export function readVisibleRows(): ThreadRow[] {
  return visibleRows().map(parseRow);
}
