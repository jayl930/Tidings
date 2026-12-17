/*
 * Undo while reading in the right split searches the bundle again, and Gmail
 * empties the pane and rebuilds the split while it searches (~1.5s live). The
 * split then closed and opened again around the email coming back: two big
 * jumps (QA 2026-12-17, E1 re-measure). A still copy of the email on screen
 * stands in for the pane until the email that came back is in it.
 */
import { dbg } from '../debug';
import { shownEmailPane } from './reader';

const ID = 'gb-pane-freeze';
let cover: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Put a still copy of the open email over the split pane. False if there is none to copy. */
export function freezePane(maxMs = 4000): boolean {
  unfreezePane();
  const pane = shownEmailPane();
  const main = pane?.closest<HTMLElement>('div[role="main"]');
  if (!pane || !main) return false;
  const r = pane.getBoundingClientRect();
  if (r.width < 50 || r.height < 50) return false;
  const bg = getComputedStyle(pane).backgroundColor;
  // Gmail's styles for the email hang off its containers: copy their classes, not their contents.
  const wrap = document.createElement('div');
  wrap.id = ID;
  wrap.className = main.className;
  // No role=main and no thread id: nothing that looks for the open email may find the copy.
  wrap.setAttribute('aria-hidden', 'true');
  wrap.inert = true;
  Object.assign(wrap.style, {
    position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
    overflow: 'hidden', zIndex: '3', pointerEvents: 'none', margin: '0', padding: '0',
    background: bg === 'rgba(0, 0, 0, 0)' ? getComputedStyle(document.body).backgroundColor || '#fff' : bg,
  });
  const row = document.createElement('div');
  row.className = pane.parentElement?.className ?? '';
  row.style.cssText = 'display:block;width:100%;height:100%;margin:0;padding:0';
  const copy = pane.cloneNode(true) as HTMLElement;
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) {
    el.removeAttribute('id'); // Gmail looks things up by id: never two
    el.removeAttribute('tabindex');
    el.removeAttribute('data-thread-perm-id');
  }
  copy.style.width = `${r.width}px`;
  copy.style.height = `${r.height}px`;
  row.append(copy);
  wrap.append(row);
  document.body.append(wrap);
  copy.scrollTop = pane.scrollTop; // the pane is its own scroller
  cover = wrap;
  timer = setTimeout(unfreezePane, maxMs);
  dbg('pane frozen');
  return true;
}

export function unfreezePane() {
  clearTimeout(timer);
  if (!cover) return;
  cover.remove();
  cover = null;
  dbg('pane unfrozen');
}

export const paneFrozen = () => !!cover;
