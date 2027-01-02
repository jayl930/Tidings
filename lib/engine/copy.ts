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
import type { Facts, Op } from '../core/types';
import { bare } from './bare';
import { fitChips } from './chips';
import { buttonAt, inboxName, isTrashName, starOf, type ButtonAct } from './dom';
import { FIRST, FOOT, GAP, HEAD, rowTops, type Cards } from './places';

/** What our screen marks on a row, apart from what the conversation is. */
export interface Marks {
  /** The cursor is on it. */
  cursor: boolean;
  /** It is ticked. */
  picked: boolean;
  /** It says that its mail is in the inbox, where that is so (Gmail's grey chip, as on the rows of a search). Left out: it does not. */
  inbox?: boolean;
}

/** Our list's frame: the element to put on the page, the one that scrolls, and the one the rows go in. */
export interface Frame {
  root: HTMLElement;
  scroller: HTMLElement;
  body: HTMLElement;
  /** The element whose class makes the rows narrow ones, on three lines. None when Gmail's list has no such element. */
  narrower: HTMLElement | null;
  /** The cards its rows stand in (cards.ts). Null: one plain list. */
  cards: Cards;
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

/** The classes of the table a list has its rows in. */
const LIST = 'F cf zt';

export type Part = 'tick' | 'star' | 'action' | 'row';

/**
 * The frame of a list of our own, after the one Gmail's list `view` has:
 * the same elements with the same classes from the view down to the table,
 * and nothing else of the view (not its toolbar, not its count). Gmail's
 * sizes are set by its script on its own elements, so ours gets its own:
 * the frame fills the place it is put in, and the list part scrolls.
 * An empty list has another table in the same place, with what Gmail says
 * there in a cell: the frame is the same after that one, but for the
 * columns, which nothing goes by (each cell of a row says its own width).
 * So Home can show mail that is not in the inbox in a tab that starts with
 * an empty one.
 */
export function copyFrame(view: HTMLElement): Frame | null {
  const table = view.querySelector<HTMLElement>('table.F.zt') ?? view.querySelector<HTMLElement>('td.TC')?.closest('table');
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
  grid.className = table.matches('.F.zt') ? table.className : LIST;
  const cols = [...table.children].find((c) => c.tagName === 'COLGROUP');
  if (cols) grid.append(bare(cols));
  const body = doc.createElement('tbody');
  grid.append(body);
  last!.append(grid);
  // (Whether Gmail's own list was narrow at the moment of the copy says nothing about ours.)
  narrower?.classList.remove(NARROW);
  return { root: root!, scroller: scroller ?? root!, body, narrower, cards: null };
}

/** The rows of our list are drawn narrow, on three lines. */
export const isNarrow = (frame: Frame): boolean => !!frame.narrower?.classList.contains(NARROW);

/** The rows of our list are drawn narrow, on three lines, or wide, on one. */
export function narrowFrame(frame: Frame, on: boolean): void {
  frame.narrower?.classList.toggle(NARROW, on);
}

/*
 * Which rows of our list are drawn. The ones out of sight are left
 * undrawn (the rules are in look.ts), so that a key costs the rows in sight
 * and not the whole list: 4.5ms of style work a step with every row of an
 * inbox drawn, 1ms so (measured live, 2026-12-24). For nothing of that to
 * show, two things hold:
 *
 * - An undrawn row is exactly as high as a drawn one: `sizeRows`.
 *   (Counted by a guess, as Gmail does it, rows changed their height as
 *   they came into sight.)
 * - A row that comes into sight is drawn in the frame it comes in:
 *   `drawNear`. The browser looks at where a row stands only once a frame
 *   is laid out, and draws the row in the next one. That is in time when
 *   the user scrolls, for it looks one and a half windows ahead. It is not
 *   when a row stands in sight in one go: with the rows above it gone (to
 *   another bundle, say) or the list scrolled a long way, the row was
 *   painted empty for one frame (tried in Chromium, 2026-12-24). So the
 *   rows in sight carry our own word that they are drawn, set in the same
 *   step as whatever brought them there.
 */

/** On the frame of our list once the height of its rows is known. */
export const SIZED = 'tidings-sized';
/** How high a row of our list is inside its padding and border, and how high it is with them. */
export const ROW_INNER = '--tidings-row-inner';
export const ROW_HIGH = '--tidings-row-high';
/** Where in its line a row of our list puts what stands in it (its `vertical-align`): said to its cells outright, look.ts. */
export const ROW_ALIGN = '--tidings-row-align';
/** On a row of our list that is drawn whatever the browser makes of where it stands. */
export const NEAR = 'data-tidings-near';
/** On a row of our list that is gliding to its place (slides.ts): it shows somewhere else than it stands. */
export const GLIDES = 'data-tidings-glides';
/** On the frame of our list while its rows glide apart, having got higher (slides.ts): each has a colour of its own behind it. */
export const GROWS = 'tidings-grows';
/** How many rows beyond the ones in sight are drawn as well, above and below. */
const AROUND = 3;

/** The height of the rows of our list is known: the ones out of sight are counted by it, not drawn. */
export const isSized = (frame: Frame): boolean => frame.root.classList.contains(SIZED);

/**
 * Every row of our list is as high as the next one (40px on one line, 80px
 * in the narrow list beside an email: measured live, 2026-12-24), so the
 * height of the first one is the height of each. Read when the rows change
 * their shape, and until there is a row on show to read it from.
 *
 * That row alone is drawn for the read, and told no height: said on it, as
 * on the rows in sight. The others stay as they are, however many there are.
 * (All of them were drawn for it once, for a row that is left undrawn
 * remembers the height it last had when it was drawn, and goes by that
 * whatever height its content is told to have: rows stood 80px high in a list
 * of 40px ones, tried in Chromium, 2026-12-24. With 150 rows that was a third
 * of the work of an email opened or closed, and it grew with the inbox. So an
 * undrawn row is told its own height as well now, look.ts: that is not gone by
 * what it remembers. 2026-12-26.)
 */
export function sizeRows(frame: Frame): void {
  const root = frame.root;
  const row = frame.body.firstElementChild as HTMLElement | null;
  const view = row?.ownerDocument.defaultView;
  const near = !!row?.hasAttribute(NEAR);
  row?.setAttribute(NEAR, '');
  const high = row?.getBoundingClientRect().height ?? 0;
  // Nothing to go by (our list has no row, or is not on show): every row is drawn.
  if (!row || !view || !(high > 0)) {
    row?.toggleAttribute(NEAR, near);
    root.classList.remove(SIZED);
    return;
  }
  const s = view.getComputedStyle(row);
  const px = (value: string): number => parseFloat(value) || 0;
  // A row left undrawn is as high as it is told its content is, plus its own padding and border.
  const inner = high - px(s.paddingTop) - px(s.paddingBottom) - px(s.borderTopWidth) - px(s.borderBottomWidth);
  root.style.setProperty(ROW_INNER, `${inner}px`);
  root.style.setProperty(ROW_HIGH, `${high}px`);
  root.style.setProperty(ROW_ALIGN, s.verticalAlign);
  root.classList.add(SIZED);
}

/** How high the rows of our list are counted to be. Null: no height was read. */
export const highOf = (frame: Frame): number | null => (isSized(frame) ? parseFloat(frame.root.style.getPropertyValue(ROW_HIGH)) : null);

/** How high the rows that are drawn are now, whatever they are counted to be. Null: none is on show, or they are not all alike. */
export function drawnHigh(frame: Frame): number | null {
  const all = [...frame.body.querySelectorAll(`:scope > [${NEAR}]`)].map((row) => row.getBoundingClientRect().height);
  const [first] = all;
  return first !== undefined && first > 0 && all.every((high) => high === first) ? first : null;
}

/**
 * The rows of our list that stand in sight, and a few above and below
 * them, are drawn: said on each of them, and taken back from the others,
 * which the browser then draws or not by where they stand. Told by
 * counting (places.ts): nothing is asked of a row but the first. Called
 * whenever our rows or the place of our list changed by our doing. A row
 * that is gliding is drawn as well, wherever it stands: it may be in sight
 * on its way out of it.
 */
export function drawNear(frame: Frame): void {
  if (!isSized(frame)) return;
  const rows = frame.body.children;
  const sight = frame.scroller.clientHeight;
  const first = rows[0]?.getBoundingClientRect();
  // Our list is not on show, or has no row: nothing stands in sight.
  if (!first || !(first.height > 0) || !(sight > 0)) return;
  const tops = rowTops(frame.cards, rows.length, first.height);
  // How far down our list the part in sight begins.
  const above = frame.scroller.getBoundingClientRect().top - first.top + glideOf(rows[0]!) + tops[0]!;
  // As many rows end above the part in sight, and as many begin above its end.
  const from = tops.filter((top) => top + first.height <= above).length - AROUND;
  const to = tops.filter((top) => top < above + sight).length + AROUND;
  for (let i = 0; i < rows.length; i++) rows[i]!.toggleAttribute(NEAR, (i >= from && i < to) || rows[i]!.hasAttribute(GLIDES));
}

/** How far down from where it stands a row of ours shows at this moment, px: a row that is gliding. */
function glideOf(row: Element): number {
  const view = row.hasAttribute(GLIDES) ? row.ownerDocument.defaultView : null;
  const at = view && /^matrix\((.*)\)$/.exec(view.getComputedStyle(row).transform);
  return at ? parseFloat(at[1]!.split(',')[5]!) || 0 : 0;
}

/** How our list stands for its rows to be counted: how high a row is, how much is in sight, how far it is scrolled. Null: it is not on show, or has no row. */
export function standing(frame: Frame): { high: number; sight: number; scroll: number } | null {
  const high = frame.body.firstElementChild?.getBoundingClientRect().height ?? 0;
  const sight = frame.scroller.clientHeight;
  return high > 0 && sight > 0 ? { high, sight, scroll: frame.scroller.scrollTop } : null;
}

/** How far down in the part of our list that is in sight a row of it stands, px. (Where it stands, not where it shows while it glides there.) */
export function placeOf(frame: Frame, row: HTMLElement): number {
  return row.getBoundingClientRect().top - glideOf(row) - frame.scroller.getBoundingClientRect().top;
}

/**
 * A row of our list is brought into sight whole, by scrolling our list and
 * nothing else, and no further than it takes. (Not the browser's own
 * scrollIntoView: that scrolls whatever can be scrolled around the row,
 * Gmail's page included, seen live 2026-12-24.) The rows that stand in
 * sight then are drawn at once.
 *
 * The first row of a card comes with the heading above it: when the user
 * goes to it (`heading`), and when it has to be brought into sight anyway.
 * (A row that is in sight and only has to stay where it stands does not
 * move for its heading.) The last row of all comes with the end of its card.
 */
export function reveal(frame: Frame, row: HTMLElement, heading = false): void {
  const box = frame.scroller.getBoundingClientRect();
  const now = row.getBoundingClientRect();
  const glide = glideOf(row);
  const at = { top: now.top - glide, bottom: now.bottom - glide };
  const bottom = box.top + frame.scroller.clientHeight;
  const end = frame.cards && !row.nextElementSibling ? FOOT + GAP : 0;
  if (row.hasAttribute(FIRST) && (heading || at.top < box.top || at.bottom > bottom)) at.top -= HEAD;
  if (at.top < box.top) frame.scroller.scrollTop -= box.top - at.top;
  else if (at.bottom > bottom) frame.scroller.scrollTop += Math.min(at.bottom + end - bottom, at.top - box.top);
  drawNear(frame);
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

/** How a star or a button of a row looks (its class), and what it is called (its label, and its tooltip where it has one). */
interface Look {
  cls: string;
  words: [name: string, value: string][];
}
/** What it is called: each of these that Gmail's own has. */
const WORDS = ['aria-label', 'title', 'data-tooltip'];
const lookOf = (el: Element): Look => ({ cls: el.className, words: WORDS.flatMap((name) => (el.hasAttribute(name) ? [[name, el.getAttribute(name)!] as [string, string]] : [])) });

/** It looks and is called as Gmail had it (`was`), or, where that no longer holds, like `now`. */
function look(el: Element | null, was: Look | null | undefined, now: { cls: string; name: string } | null): void {
  if (!el || !was) return;
  el.className = now ? now.cls : was.cls;
  for (const [attr, value] of was.words) el.setAttribute(attr, now ? now.name : value);
}

/** The class of a star that is on, as one click on Gmail's own puts it there, and of one that is off (live 2026-12-23). */
const ON = { cls: 'T-KT T-KT-Jp', name: 'Starred' };
const OFF = { cls: 'aXw T-KT', name: 'Not starred' };

/** The star of a row as Gmail has it. What it is called follows only some 2s after how it looks (live 2026-12-26): until then it goes by the look. */
function starLook(star: Element): Look {
  const it = lookOf(star);
  const off = star.classList.contains('aXw');
  const late = (name: string): boolean => (off ? name.startsWith(ON.name) : name === OFF.name);
  return { cls: it.cls, words: it.words.map(([attr, name]) => [attr, late(name) ? (off ? OFF : ON).name : name]) };
}

/** The one button of a row that is not always the same: it names what it would do, which is to mark an unread row read, or a read one unread. */
const markOf = (copy: HTMLElement): HTMLElement | null => copy.querySelector<HTMLElement>('ul.bqY > li.bqX.brr, ul.bqY > li.bqX.SHFPQe');
const AS_READ = { cls: 'bqX brr', name: 'Mark as read' };
const AS_UNREAD = { cls: 'bqX SHFPQe', name: 'Mark as unread' };

/** Gmail's class on the row the mouse is on: its buttons show, in the place of its date (live 2026-12-16). */
const UNDER_MOUSE = 'aqw';

/**
 * What Gmail's own row said when a copy was made of it: whether its
 * conversation was unread, which of its senders' names were in bold, its
 * star, and the button that marks it read or unread. In an unread
 * conversation Gmail sets in bold only the senders of the mail that is unread
 * (zF), not the ones whose mail was read (yP): seen live, 2026-12-24.
 */
const said = new WeakMap<HTMLElement, { unread: boolean; bold: boolean[]; starred: boolean; star: Look | null; mark: Look | null }>();

/** A copy of one of Gmail's rows, for our own list. (Where the mouse is on Gmail's own, that says nothing about ours.) */
export function copyRow(el: HTMLElement): HTMLElement {
  const copy = bare(el);
  copy.classList.remove(UNDER_MOUSE);
  const star = starOf(copy);
  const mark = markOf(copy);
  said.set(copy, {
    unread: copy.classList.contains('zE'),
    bold: [...copy.querySelectorAll(NAMES)].map((s) => s.classList.contains('zF')),
    starred: !!star && !star.classList.contains('aXw'),
    star: star && starLook(star),
    mark: mark && lookOf(mark),
  });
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
 * - the star: as Gmail's own row had it (it may be of another kind than the
 *   yellow one) while the copy says what that row said, else the yellow
 *   star, or none.
 * - the button that marks it: "read" on an unread row (brr), "unread" on a
 *   read one (SHFPQe), in Gmail's own words where it had that button.
 * - its labels, and that it is in the inbox: its chips (chips.ts).
 * - the cursor: the row btb, its first cell PE.
 * - a tick: the row x7, its box T-Jo-Jp and aria-checked.
 */
export function patchRow(copy: HTMLElement, f: Facts, m: Marks): void {
  const row = copy.classList;
  row.toggle('zE', f.unread);
  row.toggle('yO', !f.unread);
  copy.querySelector('.bog > span')?.classList.toggle('bqe', f.unread);
  const was = said.get(copy);
  copy.querySelectorAll(NAMES).forEach((s, i) => {
    const bold = f.unread && (was?.unread ? (was.bold[i] ?? true) : true);
    s.classList.toggle('zF', bold);
    s.classList.toggle('yP', !bold);
  });
  copy.querySelector('td.xW span > span')?.classList.toggle('bq3', f.unread);
  look(starOf(copy), was?.star, f.starred === was?.starred ? null : f.starred ? ON : OFF);
  look(markOf(copy), was?.mark, f.unread === was?.unread ? null : f.unread ? AS_READ : AS_UNREAD);
  fitChips(copy, f, !!m.inbox && f.inbox, () => inboxName(copy.ownerDocument), (name) => isTrashName(copy.ownerDocument, name));
  markRow(copy, m);
}

/** The marks of our screen on a copy, and nothing else about it (see patchRow). */
export function markRow(copy: HTMLElement, m: Marks): void {
  const row = copy.classList;
  row.toggle('btb', m.cursor);
  row.toggle('x7', m.picked);
  copy.querySelector('td.PF')?.classList.toggle('PE', m.cursor);
  const box = copy.querySelector('.oZ-jc');
  box?.classList.toggle('T-Jo-Jp', m.picked);
  box?.setAttribute('aria-checked', String(m.picked));
}

/** The mouse is on a row of ours, or no longer: it shows its buttons as Gmail's do, or its date. */
export const showButtons = (copy: HTMLElement, on: boolean): void => void copy.classList.toggle(UNDER_MOUSE, on);

/** Where a button of this row of ours stands while the mouse is on the row, wherever the mouse is. (It is looked up as if the mouse were there, within the step: nobody sees it.) */
export function placeOfButton(copy: HTMLElement, button: HTMLElement): DOMRect {
  const on = copy.classList.contains(UNDER_MOUSE);
  if (!on) copy.classList.add(UNDER_MOUSE);
  const box = button.getBoundingClientRect();
  if (!on) copy.classList.remove(UNDER_MOUSE);
  return box;
}

/** Which part of a row of ours a click on `target` landed on. */
export function partOf(target: Element): Part {
  if (target.closest('td.oZ-x3')) return 'tick';
  if (target.closest('td.apU')) return 'star';
  if (target.closest('td.bq4')) return 'action';
  return 'row';
}

const OPS: Record<ButtonAct, Op> = { archive: { type: 'archive' }, trash: { type: 'trash' }, read: { type: 'read', on: true }, unread: { type: 'read', on: false } };

/** What the button of a row that a click landed on does to its conversation. None: the click was beside them, or on Snooze. */
export function changeAt(target: Element): Op | null {
  const act = buttonAt(target);
  return act && OPS[act];
}
