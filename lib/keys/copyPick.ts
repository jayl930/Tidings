import { snapshotUp } from '../gmail-dom/snapshot';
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
 */
export function installCopyPick(keep: (p: Pick) => void): () => void {
  const onClick = (e: MouseEvent) => {
    if (!snapshotUp() || scanning.peek() || !e.isTrusted || e.button !== 0 || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
    const p = pickAt(e);
    if (!p) return;
    keep(p);
    e.preventDefault();
    e.stopPropagation();
    dbg('copy: click on', p.act, p.id, 'kept until the list is in');
  };
  window.addEventListener('click', onClick, true);
  return () => window.removeEventListener('click', onClick, true);
}
