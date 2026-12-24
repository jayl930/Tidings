/**
 * Our own list is made of copies of Gmail's: the frame its rows stand in
 * and the rows themselves, so that Gmail's own style sheet draws them, to
 * the pixel, as it draws its own (tried on real Gmail, 2026-12-23: a list
 * of such copies stood 0px off Gmail's own). Everything known about
 * Gmail's markup for that is here.
 *
 * A copy is ours alone. It carries nothing Gmail's own code could find it
 * by or act on (no ids, none of its action attributes, no conversation
 * id), so a click on a copy never reaches Gmail as a click on a row of
 * its own, and nothing Gmail looks up by id lands on a copy.
 */
import type { Facts } from '../core/types';

/** What our screen marks on a row, apart from what the conversation is. */
export interface Marks {
  /** The cursor is on it. */
  cursor: boolean;
  /** It is ticked. */
  picked: boolean;
}

/** Our list's frame: the element to put on the page, the one that scrolls, and the one the rows go in. */
export interface Frame {
  root: HTMLElement;
  scroller: HTMLElement;
  body: HTMLElement;
  /** The element whose class makes the rows narrow ones, on three lines. None when Gmail's list has no such element. */
  narrower: HTMLElement | null;
}

/**
 * The class on a list (div.ae4) that draws its rows narrow, on three lines.
 * Gmail's script sets it on its own list, in its split layout, some time
 * after the list is drawn: a copy of the list's frame may or may not have
 * it (seen live, 2026-12-24: ours had it on one day and not on another).
 * So our list has its own word on it: narrow beside an email or an empty
 * pane, on one line when it has the whole width. (Gmail goes by the list's
 * width: its split list was seen narrow at 534px and on one line at 886px.
 * Where it turns is not known yet, so a very wide split list of ours is
 * narrow where Gmail's would not be.)
 */
const NARROW = 'Zs';

export type Part = 'tick' | 'star' | 'action' | 'row';

/** An attribute of Gmail's that a copy keeps: how it looks, what it says to a screen reader, its tooltip. */
const kept = (name: string): boolean => name === 'class' || name === 'style' || name === 'title' || name === 'role' || name === 'email' || name === 'name' || name === 'alt' || name === 'src' || name === 'dir' || name === 'data-tooltip' || name === 'aria-label' || name === 'aria-checked';

function strip(el: Element): void {
  for (const name of el.getAttributeNames()) if (!kept(name)) el.removeAttribute(name);
}

/**
 * The frame of a list of our own, after the one Gmail's list `view` has:
 * the same elements with the same classes from the view down to the table,
 * and nothing else of the view (not its toolbar, not its count). Gmail's
 * sizes are set by its script on its own elements, so ours gets its own:
 * the frame fills the place it is put in, and the list part scrolls.
 * None when the view has no table to go by (an empty list).
 */
export function copyFrame(view: HTMLElement): Frame | null {
  const table = view.querySelector<HTMLElement>('table.F.zt');
  if (!table) return null;
  const doc = view.ownerDocument;
  const chain: HTMLElement[] = [];
  for (let el: HTMLElement | null = table.parentElement; el; el = el.parentElement) {
    chain.unshift(el);
    if (el === view) break;
  }
  if (chain[0] !== view) return null;
  let root: HTMLElement | null = null;
  let scroller: HTMLElement | null = null;
  let narrower: HTMLElement | null = null;
  let last: HTMLElement | null = null;
  for (const el of chain) {
    const copy = doc.createElement('div');
    copy.className = el.className;
    if (el.classList.contains('ae4')) narrower = copy;
    // Above the part that scrolls each element hands its height down; the part itself scrolls.
    if (!scroller) copy.style.cssText = 'display:flex;flex-direction:column;flex:1 1 auto;min-height:0;min-width:0;';
    if (!scroller && el.classList.contains('tf')) {
      scroller = copy;
      copy.style.cssText = 'flex:1 1 auto;min-height:0;min-width:0;height:auto;overflow-y:auto;';
    }
    last?.append(copy);
    root ??= copy;
    last = copy;
  }
  const grid = doc.createElement('table');
  grid.className = table.className;
  const cols = [...table.children].find((c) => c.tagName === 'COLGROUP');
  if (cols) {
    const copy = cols.cloneNode(true) as Element;
    for (const el of [copy, ...copy.querySelectorAll('*')]) strip(el);
    grid.append(copy);
  }
  const body = doc.createElement('tbody');
  grid.append(body);
  last!.append(grid);
  // (Whether Gmail's own list was narrow at the moment of the copy says nothing about ours.)
  narrower?.classList.remove(NARROW);
  return { root: root!, scroller: scroller ?? root!, body, narrower };
}

/** The rows of our list are drawn narrow, on three lines. */
export const isNarrow = (frame: Frame): boolean => !!frame.narrower?.classList.contains(NARROW);

/** The rows of our list are drawn narrow, on three lines, or wide, on one. */
export function narrowFrame(frame: Frame, on: boolean): void {
  frame.narrower?.classList.toggle(NARROW, on);
}

/** How far down in the part of our list that is in sight a row of it stands, px. */
export function placeOf(frame: Frame, row: HTMLElement): number {
  return row.getBoundingClientRect().top - frame.scroller.getBoundingClientRect().top;
}

/**
 * A row of our list is brought into sight whole, by scrolling our list and
 * nothing else, and no further than it takes. (Not the browser's own
 * scrollIntoView: that scrolls whatever can be scrolled around the row,
 * Gmail's page included, seen live 2026-12-24.)
 */
export function reveal(frame: Frame, row: HTMLElement): void {
  const box = frame.scroller.getBoundingClientRect();
  const at = row.getBoundingClientRect();
  const bottom = box.top + frame.scroller.clientHeight;
  if (at.top < box.top) frame.scroller.scrollTop -= box.top - at.top;
  else if (at.bottom > bottom) frame.scroller.scrollTop += Math.min(at.bottom - bottom, at.top - box.top);
}

/**
 * The list is scrolled so that `row` stands `at` px down in the part in
 * sight, as it did before the rows above it changed their height, and is
 * in sight whole.
 */
export function holdPlace(frame: Frame, row: HTMLElement, at: number): void {
  const off = placeOf(frame, row) - at;
  if (off) frame.scroller.scrollTop += off;
  reveal(frame, row);
}

/**
 * Gmail shows its lists with the reading pane beside them (its split
 * layout): the rows are drawn narrow, on three lines. Told by what the
 * table stands in, without going through the rows.
 */
export function isSplit(view: HTMLElement): boolean {
  const table = view.querySelector('table.F.zt');
  if (!table) return !!view.querySelector('.Nr.Nm');
  for (let el = table.parentElement; el && el !== view; el = el.parentElement) if (el.classList.contains('Nr')) return el.classList.contains('Nm');
  return false;
}

/** The names of a row's senders. */
const NAMES = '.yW [email]';

/**
 * What Gmail's own row said when a copy was made of it: whether its
 * conversation was unread, and which of its senders' names were in bold.
 * In an unread conversation Gmail sets in bold only the senders of the
 * mail that is unread (zF), not the ones whose mail was read (yP): seen
 * live, 2026-12-24.
 */
const said = new WeakMap<HTMLElement, { unread: boolean; bold: boolean[] }>();

/** A copy of one of Gmail's rows, for our own list. */
export function copyRow(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  for (const e of [copy, ...copy.querySelectorAll('*')]) strip(e);
  said.set(copy, { unread: copy.classList.contains('zE'), bold: [...copy.querySelectorAll(NAMES)].map((s) => s.classList.contains('zF')) });
  return copy;
}

/**
 * A copy is made to say what the core says of its conversation, and to
 * carry our screen's marks, whatever Gmail's own row said and carried when
 * it was copied.
 *
 * - unread: the row zE (read: yO), its subject bqe, its date bq3, and its
 *   senders zF (read: yP): each name as Gmail's own row had it while the
 *   copy says what that row said, and every name when it is we who say
 *   "unread" (Gmail draws the row anew then, and the new copy has its
 *   names as Gmail set them).
 * - the cursor: the row btb, its first cell PE.
 * - a tick: the row x7, its box T-Jo-Jp and aria-checked.
 */
export function patchRow(copy: HTMLElement, f: Facts, m: Marks): void {
  const row = copy.classList;
  row.toggle('zE', f.unread);
  row.toggle('yO', !f.unread);
  row.toggle('btb', m.cursor);
  row.toggle('x7', m.picked);
  copy.querySelector('td.PF')?.classList.toggle('PE', m.cursor);
  copy.querySelector('.bog > span')?.classList.toggle('bqe', f.unread);
  const was = said.get(copy);
  copy.querySelectorAll(NAMES).forEach((s, i) => {
    const bold = f.unread && (was?.unread ? (was.bold[i] ?? true) : true);
    s.classList.toggle('zF', bold);
    s.classList.toggle('yP', !bold);
  });
  copy.querySelector('td.xW span > span')?.classList.toggle('bq3', f.unread);
  const box = copy.querySelector('.oZ-jc');
  box?.classList.toggle('T-Jo-Jp', m.picked);
  box?.setAttribute('aria-checked', String(m.picked));
}

/** Which part of a row of ours a click on `target` landed on. */
export function partOf(target: Element): Part {
  if (target.closest('td.oZ-x3')) return 'tick';
  if (target.closest('td.apU')) return 'star';
  if (target.closest('td.bq4')) return 'action';
  return 'row';
}
