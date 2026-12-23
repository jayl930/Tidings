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
import { noteOwnUndo, undoAskedAt, undoOnItsWay } from './undoOffer';

export const DWELL_MS = 300;

let handled: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function shownId(): string | null {
  const pane = splitPane();
  const h = pane ? [...pane.querySelectorAll<HTMLElement>('h2.hP[data-thread-perm-id]')].find(isVisible) : undefined;
  return h ? '#' + h.dataset.threadPermId : null;
}

/*
 * Gmail's Shift+I shows its own toast ("Conversation marked as read"), in
 * place of the one on screen. After e on an open email the next one opens
 * unread, and its mark took the "Conversation archived · Undo" toast away:
 * z then undid the read, not the archive (QA 2026-12-18, Q19). While
 * another action's Undo is offered, wait (Gmail marks it read itself ~3s in).
 * And while it is still to come: Gmail offers it 0.8-1.8s after e, the mark
 * went out at 0.3s, and a z took the mark's Undo for it (2026-12-22, Q193).
 */
let ownToast = '';
let markedAt = 0;
/** Gmail's toast that came in the last `ms` is for our mark: nothing left the inbox. */
export const toastIsOurMark = (ms: number) => Date.now() - markedAt < ms && undoAskedAt() < markedAt;
const WAIT_MAX = 10_000;
function undoOffered(): string {
  const l = document.getElementById('link_undo');
  if (!l || l.offsetParent === null) return '';
  return (l.closest('[role="alert"]') ?? l.parentElement)?.textContent ?? 'undo';
}

function markIfStill(id: string, since = performance.now()) {
  if (shownId() !== id) return; // moved on: stays unread
  const t = undoOffered();
  if (((t && t !== ownToast) || undoOnItsWay()) && performance.now() - since < WAIT_MAX) {
    timer = setTimeout(() => markIfStill(id, since), 400);
    return;
  }
  // Gmail's Shift+I acts on its cursor row: only send it when that row is this email and still unread.
  const row = document.querySelector<HTMLElement>('div[role="main"] tr.zA.btb');
  if (!row || !isVisible(row) || !row.classList.contains('zE')) return;
  if (row.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') !== id) return;
  const a = document.activeElement as HTMLElement | null;
  if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
  noteOwnUndo();
  const at = (markedAt = Date.now());
  sendPageKey('I', 'KeyI', 73, true);
  // Our own mark's toast: no reason to hold the next email's mark for it.
  setTimeout(() => {
    if (undoAskedAt() < at) ownToast = undoOffered() || ownToast;
  }, 500);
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
