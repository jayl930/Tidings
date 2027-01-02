/**
 * The mark a row has while there is a draft in its conversation ("Draft",
 * after the names). Gmail's own row says it as it is drawn. After a draft
 * was thrown away in the email that is up, the row of the list Gmail keeps
 * for us was not drawn again for a good while: ours had the mark until the
 * tab was loaded anew (live 2026-12-25, 2 of 3). So what the user is seen to
 * do in the email counts until Gmail draws those names anew:
 *
 * - A reply under the email is saved (the line under its box says so): the
 *   row has the mark.
 * - Discard is pressed, by the button of the box or by its key, and the box
 *   goes, with no other left: it has none. A box that stays after all is a
 *   draft still.
 * - Gmail's Undo for that, by its notice or by its key: it has the mark
 *   again.
 *
 * From the moment Gmail's row has other names or another mark than it had
 * then, it is right again by itself, and what is known here is dropped. A
 * draft that is written in a window of its own is not seen here: which
 * conversation it is for the window does not say.
 *
 * What the mark looks like is learnt from a row of Gmail's that has one: it
 * is what stands among the names, in letters, and is no name (those have an
 * address: [email]) and no number. As long as no row was seen with it, it is
 * made as Gmail makes it (span.boq: known from before, not looked up again).
 *
 * Gmail's row is never touched: the screen gets a copy that says the right
 * thing (`fit`).
 */
import type { ThreadId } from '../core/types';
import { draftWord, emailIn, undoLink } from './dom';
import { boxesIn, boxOf, DISCARD, lineOf, SAVING } from './draft';
import type { Env } from './env';
import { isOurs, letterOf } from './press';

/** A box that was discarded is gone by then, and Gmail's notice of it is up (31ms and 52 to 72ms after the press, live round 14). */
const GOES_MS = 1_000;
/** So long after the box went no notice about it comes any more. */
const NOTED_MS = 400;

interface Known {
  has: boolean;
  /** What Gmail's row said among its names at that moment. */
  said: string;
}

const names = (row: Element): Element | null => row.querySelector('.yW');

/** The mark in a row. */
export function markIn(row: Element): HTMLElement | null {
  const all = [...(names(row)?.querySelectorAll<HTMLElement>('*') ?? [])];
  return all.find((el) => !el.firstElementChild && !el.closest('[email]') && !el.querySelector('[email]') && /\p{L}/u.test(el.textContent ?? '')) ?? null;
}

export class DraftMark {
  private known = new Map<ThreadId, Known>();
  /** How often what is known of a conversation became another thing. */
  private turns = new Map<ThreadId, number>();
  /** The email that is up. */
  private id: ThreadId | null = null;
  private view: HTMLElement | null = null;
  /** Discard was pressed: in this email, on this box. */
  private pressed: { id: ThreadId; box: HTMLElement; at: number; offer: Element | null } | null = null;
  /** The draft that was thrown away last, and Gmail's Undo for it once that is known. */
  private gone: { id: ThreadId; at: number; before: Element | null; link: Element | null } | null = null;
  private stops: (() => void)[] = [];

  /** `row`: Gmail's row of a conversation. `changed`: our row of one is to be drawn again. */
  constructor(
    private env: Env,
    private row: (id: ThreadId) => HTMLElement | undefined,
    private changed: () => void,
  ) {}

  start(): void {
    const { doc } = this.env;
    const win = doc.defaultView;
    if (!win) return;
    const click = (e: Event): void => this.onClick(e);
    const key = (e: Event): void => this.key(e as KeyboardEvent);
    // (Only what gets through to Gmail is its Undo: a z of ours is taken before.)
    const late = (e: Event): void => this.undoKey(e as KeyboardEvent);
    win.addEventListener('click', click, true);
    win.addEventListener('keydown', key, true);
    doc.addEventListener('keydown', late);
    this.stops.push(() => {
      win.removeEventListener('click', click, true);
      win.removeEventListener('keydown', key, true);
      doc.removeEventListener('keydown', late);
    });
  }

  stop(): void {
    for (const s of this.stops.splice(0)) s();
    this.pressed = this.gone = this.view = this.id = null;
    this.known.clear();
  }

  /** At every look: what the boxes under the email in this view say. */
  tend(view: HTMLElement | null): void {
    this.view = view;
    this.id = view && emailIn(view);
    const boxes = view && this.id !== null ? boxesIn(view) : [];
    const { pressed } = this;
    if (pressed && !pressed.box.isConnected) {
      this.pressed = null;
      // (The email may have been left instead, which throws nothing away.)
      if (this.id === pressed.id && !boxes.length) this.away(pressed.id, pressed.offer);
    }
    if (this.gone && !this.gone.link) this.gone.link = this.noted(this.gone);
    const saved = boxes.some((box) => {
      const { says } = lineOf(box);
      return !!says && !SAVING.test(says);
    });
    if (saved && !this.pressed) this.set(this.id!, true);
  }

  // ---- for the screen ----

  /** Gmail's row, or, where that says something else than is known, a copy of it that says the right thing. */
  fit(id: ThreadId, row: HTMLElement): HTMLElement {
    const known = this.known.size ? this.of(id, row) : undefined;
    if (!known || known.has === !!markIn(row)) return row;
    const copy = row.cloneNode(true) as HTMLElement;
    if (known.has) this.put(copy);
    else this.take(copy);
    return copy;
  }

  /** Another number whenever what is known of a conversation is another thing. */
  rev(id: ThreadId): number {
    const row = this.known.has(id) ? this.row(id) : undefined;
    if (row) this.of(id, row);
    return this.turns.get(id) ?? 0;
  }

  /** What is known of it, for as long as Gmail has not drawn its names anew. */
  private of(id: ThreadId, row: HTMLElement): Known | undefined {
    const known = this.known.get(id);
    if (!known || known.said === (names(row)?.textContent ?? '')) return known;
    this.known.delete(id);
    this.turn(id);
    return undefined;
  }

  private set(id: ThreadId, has: boolean): void {
    const row = this.row(id);
    if (!row) return;
    const known = this.of(id, row);
    if ((known ? known.has : !!markIn(row)) === has) return;
    this.known.set(id, { has, said: names(row)?.textContent ?? '' });
    this.turn(id);
    this.changed();
  }

  /** How often that was, of all of them. */
  all = 0;

  private turn(id: ThreadId): void {
    this.all++;
    this.turns.set(id, (this.turns.get(id) ?? 0) + 1);
  }

  /** The mark goes in after the names. */
  private put(row: HTMLElement): void {
    const all = [...(names(row)?.querySelectorAll('[email]') ?? [])];
    const last = all.at(-1);
    if (!last) return;
    const { doc } = this.env;
    let mark: HTMLElement | null = null;
    for (const other of doc.querySelectorAll('div[role="main"] tr.zA')) mark ??= markIn(other);
    if (mark) mark = mark.cloneNode(true) as HTMLElement;
    else {
      mark = doc.createElement('span');
      mark.className = 'boq';
      mark.textContent = draftWord(doc);
    }
    last.after(', ', mark);
  }

  /** The mark goes, and what stood between it and the names. */
  private take(row: HTMLElement): void {
    const mark = markIn(row)!;
    const before = mark.previousSibling;
    if (before?.nodeType === 3) before.textContent = before.textContent!.replace(/[\s,]+$/, '');
    mark.remove();
  }

  // ---- the user's hands ----

  private onClick(e: Event): void {
    const at = e.target as Element | null;
    const offer = undoLink(this.env.doc);
    // (Gmail's Undo is pressed for the user by z too: whoever it was, Gmail brings the draft back.)
    if (offer?.contains(at)) return this.undone(offer);
    if (!isOurs(e) && at?.closest?.(DISCARD)) this.discard(boxOf(at));
  }

  private key(e: KeyboardEvent): void {
    if (isOurs(e)) return;
    const at = e.target as Element | null;
    const button = !!at?.closest?.(DISCARD) && (e.key === 'Enter' || e.key === ' ');
    if (button || ((e.ctrlKey || e.metaKey) && e.shiftKey && letterOf(e) === 'd')) this.discard(boxOf(at));
  }

  private undoKey(e: KeyboardEvent): void {
    const at = e.target as Element | null;
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || letterOf(e) !== 'z' || at?.closest?.('input, textarea, [contenteditable="true"]')) return;
    const offer = undoLink(this.env.doc);
    if (offer) this.undone(offer);
  }

  private discard(box: HTMLElement | null): void {
    if (!box || this.id === null || !this.view?.contains(box)) return;
    const pressed = (this.pressed = { id: this.id, box, at: this.env.now(), offer: undoLink(this.env.doc) });
    this.env.after(GOES_MS, () => {
      if (this.pressed === pressed) this.pressed = null;
    });
  }

  private away(id: ThreadId, before: Element | null): void {
    this.set(id, false);
    const gone = (this.gone = { id, at: this.env.now(), before, link: null as Element | null });
    this.env.after(NOTED_MS, () => {
      if (!gone.link && this.gone === gone) this.gone = null;
    });
  }

  /** The first Undo that comes on offer once the box went is the one for it. (The one of a change made right after that came next.) */
  private noted({ before }: { before: Element | null }): Element | null {
    const link = undoLink(this.env.doc);
    return link === before ? null : link;
  }

  /** This Undo of Gmail's was pressed. */
  private undone(offer: Element): void {
    const { gone } = this;
    if (!gone || offer === gone.before || (gone.link && offer !== gone.link)) return;
    this.gone = null;
    this.set(gone.id, true);
  }
}
