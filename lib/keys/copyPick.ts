import { fillingLabel } from './relabel';
import { hoverSnapshot, snapshotUp } from '../gmail-dom/snapshot';
import { scanning } from '../state';
import { dbg } from '../debug';
import { pickAt, type Pick } from './inboxScan';

/*
 * A click on a row while a copy stands in for Gmail's list (z's search,
 * ~2.5s live; a bundle's list on its way): Gmail's own rows are hidden under
 * it and the click did nothing (live 2026-12-21, Q123: z, then a click on
 * another row opened nothing). The click is kept and made on Gmail's list
 * once it is in, as Refresh does with its own copy (inboxScan onPick), in
 * turn with the keys held meanwhile (controller): a tick, then e, archives
 * the ticked email.
 *
 * leave: a row's own Archive or Delete button, shown on the copy under the
 * mouse (hoverSnapshot). Its Snooze would open Gmail's menu ~2s later, out of
 * nowhere: it does nothing on the copy.
 */
export function installCopyPick(keep: (p: Pick) => void, leave: (id: string, act: 'archive' | 'delete') => void): () => void {
  const onClick = (e: MouseEvent) => {
    // Refresh keeps its own; a label fill doesn't: a click then did nothing, and the e after it took another email (QA 2026-12-22, Q250).
    if (!snapshotUp() || (scanning.peek() && !fillingLabel()) || !e.isTrusted || e.button !== 0 || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
    const p = pickAt(e);
    if (!p) return;
    e.preventDefault();
    e.stopPropagation();
    if ('button' in p) return p.button === 'snooze' ? undefined : leave(p.id, p.button);
    keep(p);
    dbg('copy: click on', p.act, p.id, 'kept until the list is in');
  };
  /*
   * The rest of a press on a row of the copy never reaches the page: the copy
   * takes no pointer, so it all went to the row hidden under it. During
   * Refresh that is a row of another list (the inbox pages, ~3s), and a right
   * click, a drag or Shift+click would have meant that email (live
   * 2026-12-22, Q176).
   */
  const onPress = (e: MouseEvent) => {
    if (!snapshotUp() || !e.isTrusted || !pickAt(e)) return;
    if (e.type === 'click' && e.button === 0 && !(e.shiftKey || e.metaKey || e.ctrlKey || e.altKey)) return; // kept: above, or by Refresh
    e.preventDefault();
    e.stopPropagation();
  };
  const PRESS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu'] as const;
  const onMove = (e: MouseEvent) => hoverSnapshot(e.clientX, e.clientY);
  window.addEventListener('mousemove', onMove, { capture: true, passive: true });
  window.addEventListener('click', onClick, true);
  for (const t of PRESS) window.addEventListener(t, onPress, true);
  return () => {
    window.removeEventListener('mousemove', onMove, true);
    window.removeEventListener('click', onClick, true);
    for (const t of PRESS) window.removeEventListener(t, onPress, true);
  };
}
