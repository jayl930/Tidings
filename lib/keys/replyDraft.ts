/**
 * Gmail's u while the open email's reply box (div.M9) has typing it has not
 * saved yet opens an empty New Message window and leaves the email open
 * (live 2026-12-19, Q58: r, type, Esc, ← quickly). Once its status line shows
 * "Draft saved" (span.oG, ~2s after the last key), u closes the email as
 * usual. So we note typing in a reply box and, until Gmail says it saved it,
 * hold our close (← / Esc) back for the save.
 */

let dirty = false;
let watch: MutationObserver | null = null;

/** Gmail's draft status line ("Draft saving…", "Draft saved") of the compose that holds this editor. */
function statusOf(editor: HTMLElement): HTMLElement | null {
  for (let n = editor.parentElement, i = 0; n && n !== document.body && i < 12; n = n.parentElement, i++) {
    const s = n.querySelector<HTMLElement>('span.oG');
    if (s) return s;
  }
  return null;
}

const saving = (t: string) => /(\u2026|\.\.\.)$/.test(t);

function onInput(e: Event) {
  const t = e.target;
  if (!(t instanceof HTMLElement) || !t.isContentEditable || !t.closest('.M9')) return;
  const status = statusOf(t);
  if (!status) return;
  dirty = true;
  watch?.disconnect();
  // A save shows as the status line changing to a text that is not "…saving…".
  watch = new MutationObserver(() => {
    const text = status.textContent?.trim() ?? '';
    if (!text || saving(text)) return;
    dirty = false;
    watch?.disconnect();
    watch = null;
  });
  watch.observe(status, { subtree: true, childList: true, characterData: true });
}

export function trackReplyDrafts(): () => void {
  document.addEventListener('input', onInput, true);
  return () => {
    document.removeEventListener('input', onInput, true);
    watch?.disconnect();
    watch = null;
    dirty = false;
  };
}

/** The reply box under the open email has typing Gmail has not saved yet. */
export function replyUnsaved(): boolean {
  if (!dirty) return false;
  if (!document.querySelector('.M9 [contenteditable="true"]')) {
    // The reply box went (sent, discarded, or the email closed): nothing left to save.
    dirty = false;
    watch?.disconnect();
    watch = null;
  }
  return dirty;
}

let waiting: number | undefined;

/**
 * Run `go` now, or once Gmail saved the reply being typed (at most `max` ms).
 * `still()` is asked again before a late run: false drops it (the user moved on).
 */
export function afterReplySaved(go: () => void, still: () => boolean, max = 3500) {
  clearInterval(waiting);
  waiting = undefined;
  if (!replyUnsaved()) return go();
  const until = performance.now() + max;
  waiting = window.setInterval(() => {
    if (replyUnsaved() && performance.now() < until) return;
    clearInterval(waiting);
    waiting = undefined;
    if (still()) go();
  }, 40);
}
