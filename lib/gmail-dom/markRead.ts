/**
 * Mark an email read once it has stayed in the right split pane a moment.
 *
 * In the reading pane Gmail waits about 3 seconds before it marks an email
 * read (measured 2026-12-07: 3.2s), and it forgets if you
 * open another one sooner. Clicking quickly through a bundle left every
 * email unread. We send Gmail's own Shift+I once, when a new unread email
 * has been on screen for DWELL_MS. Not at once: running through a bundle
 * with ↓ (readMotion) opens every email on the way, and the ones only
 * passed by stay unread (Jay 2026-12-16). Full-view emails are left
 * alone: Gmail marks those at once.
 */
import { sendPageKey } from '../probe/observe';
import { splitPane } from './reader';
import { isVisible } from './selectors';

export const DWELL_MS = 300;

let handled: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function shownId(): string | null {
  const pane = splitPane();
  const h = pane ? [...pane.querySelectorAll<HTMLElement>('h2.hP[data-thread-perm-id]')].find(isVisible) : undefined;
  return h ? '#' + h.dataset.threadPermId : null;
}

function markIfStill(id: string) {
  if (shownId() !== id) return; // moved on: stays unread
  // Gmail's Shift+I acts on its cursor row: only send it when that row is this email and still unread.
  const row = document.querySelector<HTMLElement>('div[role="main"] tr.zA.btb');
  if (!row || !isVisible(row) || !row.classList.contains('zE')) return;
  if (row.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') !== id) return;
  const a = document.activeElement as HTMLElement | null;
  if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
  sendPageKey('I', 'KeyI', 73, true);
}

export function markReadOnOpen(enabled: boolean) {
  const id = shownId();
  if (!id) {
    if (!splitPane()) handled = null; // pane closed: a later open counts again
    return;
  }
  if (id === handled) return; // once per open, so Shift+U to keep it unread sticks
  handled = id;
  clearTimeout(timer);
  if (!enabled) return;
  timer = setTimeout(() => markIfStill(id), DWELL_MS);
}
