/**
 * The browser's focus is on no row of Gmail's own list while that stands out
 * of sight behind ours. Gmail gives it to such a row by itself: as its list
 * is drawn, after a change (18 to 41ms later, live 2026-12-25), and as a
 * menu of its closes; and whoever puts the focus back where it was before
 * them (the label picker, a menu of our toolbar) puts it there again. A
 * screen reader then reads that row, and Gmail's own keys go by it, while
 * the user looks at another one.
 *
 * Our list keeps the focus nowhere: its keys are heard at the window, and its
 * cursor is the core's. So a row of Gmail's that gets it there loses it in
 * the same step, and the focus is on the page itself, as it is when nobody
 * has it.
 *
 * But for one who is typing. They pressed e and went on into Gmail's search
 * box, a message or the box of our picker, and Gmail takes the focus from
 * there: with the caret gone their next letters would be keys of our list,
 * and an "e" among them archives. So where it comes from a field someone
 * types in, with no hand of the user's behind it, the field has it back in
 * the same event (caret.ts), and that goes for all the time our list is on
 * show.
 *
 * Only rows. An email that comes up is given the focus while our list is
 * still on show for a frame or two, and keeps it: the arrows scroll it. What
 * the engine lends the focus to for one step is left alone (press.ts), and so
 * is what the user goes to with Tab: they would never get past it.
 */
import { holdCaret } from './caret';
import { stageOf } from './column';
import type { Env } from './env';
import { isLent } from './press';

/** From now on, until the call it returns. */
export function offHidden(env: Env): () => void {
  const { doc } = env;
  let tab = false;
  let letting = false;
  /** The row of Gmail's list that this is in, where nobody sees it. */
  const rowOf = (el: Element | null): HTMLElement | null => {
    const stage = stageOf(doc);
    return stage === 'list' || stage === 'list-split' ? (el?.closest?.<HTMLElement>('div[role="main"] tr.zA') ?? null) : null;
  };
  const free = holdCaret(env, (to) => rowOf(to as Element | null) !== null);
  const look = (el: Element | null): void => {
    const row = rowOf(el);
    if (letting || tab || !row || isLent()) return;
    // (Whoever heard of it before us may have put it back where the user is typing by now: caret.ts.)
    const has = doc.activeElement as HTMLElement | null;
    if (!has || !row.contains(has)) return;
    letting = true;
    has.blur();
    letting = false;
  };
  const into = (e: Event): void => look(e.target as Element | null);
  const key = (e: Event): void => {
    if ((e as KeyboardEvent).key !== 'Tab') return;
    tab = true;
    env.after(0, () => (tab = false));
  };
  doc.addEventListener('focusin', into, true);
  doc.addEventListener('keydown', key, true);
  return () => {
    free();
    doc.removeEventListener('focusin', into, true);
    doc.removeEventListener('keydown', key, true);
  };
}
