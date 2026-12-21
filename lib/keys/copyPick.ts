import { onSwap, snapshotUp } from '../gmail-dom/snapshot';
import { scanning } from '../state';
import { dbg } from '../debug';
import { pickAt, replayPick, type Pick } from './inboxScan';

/*
 * A click on a row while a copy stands in for Gmail's list (z's search,
 * ~2.5s live; a bundle's list on its way): Gmail's own rows are hidden under
 * it and the click did nothing (live 2026-12-21, Q123: z, then a click on
 * another row opened nothing). The click is kept and made on Gmail's list
 * once it is in, as Refresh does with its own copy (inboxScan onPick).
 */
export function installCopyPick(): () => void {
  let pick: Pick | null = null;
  const onClick = (e: MouseEvent) => {
    if (!snapshotUp() || scanning.peek() || !e.isTrusted || e.button !== 0 || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
    const p = pickAt(e);
    if (!p) return;
    pick = p;
    e.preventDefault();
    e.stopPropagation();
    dbg('copy: click on', p.act, p.id, 'kept until the list is in');
  };
  const off = onSwap(() => {
    const p = pick;
    pick = null;
    // After the keys held meanwhile (controller replay, also a task after the swap).
    if (p) setTimeout(() => void replayPick(p), 0);
  });
  window.addEventListener('click', onClick, true);
  return () => {
    off();
    window.removeEventListener('click', onClick, true);
  };
}
