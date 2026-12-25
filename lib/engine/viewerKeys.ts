/**
 * Four keys in Gmail's viewer for attachments that its list behind it
 * would take as well. In the split layout the next email opened under the
 * viewer then, and was marked as read (live 2026-12-19, in the structure in
 * use: lib/keys/viewerKeys.ts, lib/keys/controller.ts).
 *
 * - j and k: the viewer does nothing with them. Gmail listens for them on
 *   the window from its first script on, and acts on what the key types,
 *   not on its going down: so this has to be there before any script of
 *   Gmail's is, and all three events of the key are stopped.
 * - The arrows down and up scroll the viewer. They are stopped on their
 *   way back up from it, after it had them.
 * Every other key is left as it is.
 */
const VIEWER = '[role="dialog"].aLF-aPX';

export function keepInViewer(win: Window): void {
  /** The viewers whose arrows are stopped already. (Gmail keeps its viewer in the page.) */
  const known = new WeakSet<Element>();
  const heard = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || !/[?&]projector=1/.test(win.location.hash)) return;
    const viewer = (e.composedPath()[0] as Element | undefined)?.closest?.(VIEWER);
    if (!viewer) return;
    if (e.key === 'j' || e.key === 'k') return e.stopImmediatePropagation();
    if (known.has(viewer)) return;
    known.add(viewer);
    viewer.addEventListener('keydown', (at) => {
      if (['ArrowDown', 'ArrowUp'].includes((at as KeyboardEvent).key)) at.stopPropagation();
    });
  };
  for (const type of ['keydown', 'keypress', 'keyup'] as const) win.addEventListener(type, heard, true);
}
