import { emailOpen } from '../gmail-dom/reader';
import { listScroller } from '../gmail-dom/snapshot';
import { dbg } from '../debug';

/*
 * Gmail remembers the last email opened in the list as its "current" one,
 * also once we have closed it (Esc, ←) and Gmail's cursor has moved on. When
 * the last ticked row is unticked (x, or the label picker letting go of its
 * row), Gmail puts focus back on that old row: the list jumped to it,
 * far from the cursor, and the next l labelled it instead of the row under
 * the cursor (QA Q138, live 2026-12-21).
 *
 * Gmail's own j/k focus a row a moment before they move the cursor there,
 * in the same task: so look once Gmail's code is done (a microtask). A row
 * focused then that is not the cursor row, with no click on it, is that
 * old row: the cursor row gets focus back and the list stays where it was.
 * The browser has scrolled to the row before focusin; its scroll event
 * comes a frame later: so where the list was is the last scroll event's.
 */
export function installStaleFocusGuard(): () => void {
  let pointerAt = 0;
  // Once, then hands off: something set on focusing that row (a test's
  // stand-in for Gmail, say) must not get into a tug of war with us.
  let actedAt = -1e9;
  const onPointer = () => {
    pointerAt = performance.now();
  };
  const seen = new WeakMap<Element, number>();
  const onScroll = (e: Event) => {
    if (e.target instanceof Element) seen.set(e.target, e.target.scrollTop);
  };
  // Once per task: the keys we send Gmail for one key of the user's (x and e)
  // came through here too, and each read after the row had started to leave
  // laid the page out again (Q200).
  let fresh = false;
  const onKey = () => {
    if (fresh) return;
    fresh = true;
    setTimeout(() => (fresh = false));
    const sc = listScroller();
    if (sc) seen.set(sc, sc.scrollTop);
  };
  const onFocusIn = (e: FocusEvent) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const row = t.closest<HTMLElement>('div[role="main"]:not(#gb-snap) tr.zA');
    if (!row || row.classList.contains('btb')) return;
    if (performance.now() - pointerAt < 600 || performance.now() - actedAt < 500) return;
    const sc = listScroller();
    const top = sc ? (seen.get(sc) ?? sc.scrollTop) : 0;
    queueMicrotask(() => {
      if (document.activeElement !== t && !row.contains(document.activeElement)) return;
      if (row.classList.contains('btb') || emailOpen()) return;
      const cursor = [...(row.parentElement?.children ?? [])].find(
        (r): r is HTMLElement => r instanceof HTMLElement && r.matches('tr.zA.btb') && !!r.offsetParent,
      );
      if (!cursor) return;
      actedAt = performance.now();
      cursor.focus({ preventScroll: true });
      if (sc && sc.scrollTop !== top) sc.scrollTop = top;
      dbg('focus: Gmail went back to an old row, kept on the cursor row');
    });
  };
  window.addEventListener('pointerdown', onPointer, true);
  document.addEventListener('focusin', onFocusIn, true);
  document.addEventListener('scroll', onScroll, true);
  window.addEventListener('keydown', onKey, true);
  return () => {
    document.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('pointerdown', onPointer, true);
    document.removeEventListener('focusin', onFocusIn, true);
  };
}
