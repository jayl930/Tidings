/**
 * Our own list: the rows of the bundle on screen, each a copy of Gmail's
 * own row of its conversation, made to say what the core says of it. It is
 * drawn from the core alone, in one go, whenever something changed: which
 * rows, in which order, what each says, where the cursor is. Nothing here
 * waits, and nothing here asks Gmail anything.
 *
 * - The cursor shows on its row while the keys are with the list. With the
 *   keys in the panel of bundles no row is marked: the mark is where the
 *   keys are (as in the structure in use).
 * - In a label's bundle the rows do not show that label's own chip: every
 *   row there has it.
 * - The row under the mouse shows its buttons in the place of its date, as
 *   Gmail's own rows do. A click on one does what the key for it does, to
 *   that row alone, and so does a click on a star: neither opens the
 *   email, the cursor stays where it is, and so do the ticks of other rows.
 * - When rows leave the bundle on screen, or come back to it, the rows are
 *   shown moving to where they stand (motion.ts says how). Only shown: the
 *   rows are where they belong as soon as they are drawn, and a row that
 *   left is not in our list any more. Anything else that changes our list
 *   just shows, and ends a motion that is under way.
 * - In Home the rows stand in cards, as the core cuts them. The cards are
 *   drawn behind the rows (lib/engine/cards.ts) and move with them.
 */
import type { Core } from '../core/core';
import { labelOf, type Op, type ThreadId, type ViewKey } from '../core/types';
import { changeAt, copyRow, drawNear, isNarrow, isSized, isSplit, partOf, patchRow, reveal, showButtons, sizeRows, standing, type Frame } from '../engine/copy';
import { CardLayer } from '../engine/cards';
import { hideChip } from '../engine/look';
import { sameCards, spotsOf, type Cards } from '../engine/places';
import { maySlide, Slides, type Moving } from '../engine/slides';
import { leftOrBack, Motion, type Clock } from './motion';

/** Where Gmail's own rows come from: the engine. */
export interface RowSource {
  /** Gmail's own row of a conversation, as it was last read. */
  row(id: ThreadId): HTMLElement | undefined;
  /** Another number whenever that row was drawn anew or says something else. */
  rev(id: ThreadId): number;
}

/** The attribute that names the conversation of a row of ours. */
export const ROW = 'data-tidings-row';

interface Entry {
  el: HTMLElement;
  /** The number Gmail's row had when it was copied. */
  rev: number;
  /** What the copy was last made to say. */
  said: string;
}

export class List {
  private entries = new Map<ThreadId, Entry>();
  private frame: Frame | null = null;
  private body: HTMLElement | null = null;
  private cursor: ThreadId | null = null;
  /** The row the mouse is on. */
  private under: ThreadId | null = null;
  private unhook: (() => void) | null = null;
  /** The rows our list was last drawn with, in which cards, of which bundle, and in which shape. */
  private ids: ThreadId[] = [];
  private cut: Cards = null;
  private key: ViewKey | null = null;
  private narrow = false;
  /** Rows that left a list while it was on screen: one of them in it again is a row that came back, not new mail. */
  private gone = new Set<ThreadId>();
  private motion: Motion;
  private slides: Slides | null = null;
  private cards: CardLayer | null = null;
  /** The rows that are leaving: ours no more, on the page for as long as they show. */
  private leaving = new Map<ThreadId, HTMLElement>();

  constructor(
    private core: Core,
    private source: RowSource,
    clock: Clock,
  ) {
    this.motion = new Motion(clock, () => {
      this.slide();
      // The rows that glided out of sight are left undrawn again.
      if (this.frame && this.motion.idle) drawNear(this.frame);
    });
  }

  /** The frame the rows go in. Rows that stood in another one move over at the next `render`. */
  into(frame: Frame): void {
    const body = frame.body;
    if (body === this.body) return;
    this.unhook?.();
    this.still();
    this.cards?.stop();
    this.ids = [];
    this.slides = new Slides(frame);
    this.cards = new CardLayer(frame);
    this.frame = frame;
    this.body = body;
    const rowAt = (e: Event): ThreadId | null => (e.target as Element | null)?.closest?.(`[${ROW}]`)?.getAttribute(ROW) ?? null;
    const onClick = (e: Event) => {
      const at = e.target as Element;
      const id = rowAt(e);
      if (id === null) return;
      const part = partOf(at);
      if (part === 'tick') this.core.pick(id);
      else if (part === 'star') this.change(id, { type: 'star', on: !this.core.facts(id)?.starred });
      else if (part === 'action') this.change(id, changeAt(at));
      else this.core.open(id);
    };
    const onOver = (e: Event) => this.point(rowAt(e));
    const onLeave = () => this.point(null);
    body.addEventListener('click', onClick);
    body.addEventListener('mouseover', onOver);
    body.addEventListener('mouseleave', onLeave);
    this.unhook = () => {
      body.removeEventListener('click', onClick);
      body.removeEventListener('mouseover', onOver);
      body.removeEventListener('mouseleave', onLeave);
      this.point(null);
    };
  }

  /** A star or a button of a row was clicked: the change is made to that row alone. The keys are with the list from here on, as after any click in it. */
  private change(id: ThreadId, op: Op | null): void {
    if (!op || !this.frame) return;
    if (this.core.view.zone !== 'list') this.core.zone('list');
    this.core.actOn([id], op, isSplit(this.frame.root) ? 'next' : 'list');
  }

  /** The mouse is on this row of ours, or on none. */
  private point(id: ThreadId | null): void {
    if (id === this.under) return;
    const [was, is] = [this.under, id].map((x) => (x === null ? undefined : this.entries.get(x)?.el));
    if (was) showButtons(was, false);
    if (is) showButtons(is, true);
    this.under = id;
  }

  /** The row of ours for a conversation, when it is on the page. */
  rowOf(id: ThreadId): HTMLElement | undefined {
    return this.entries.get(id)?.el;
  }

  /** The rows in motion are shown so on the page, as things stand in the motion now. */
  private slide(): void {
    const all: Moving[] = [];
    for (const [id, m] of this.motion.rows) {
      const el = this.entries.get(id)?.el;
      if (el) all.push({ el, acts: m.acts });
    }
    for (const [id, el] of this.leaving) {
      const m = this.motion.leaving.get(id);
      if (m) all.push({ el, acts: m.acts, top: m.top });
      else this.leaving.delete(id);
    }
    if (this.cards) all.push(...this.cards.moving(this.motion.rows, this.motion.leaving));
    this.slides?.show(all);
  }

  /** Every row shows where it stands, and what was leaving is gone. */
  private still(): void {
    this.motion.stop();
    this.leaving.clear();
    this.cards?.still();
    this.slides?.stop();
  }

  /** The cards the rows that are drawn stand in, as the core cuts them. */
  private cutOf(drawn: ReadonlySet<ThreadId>): Cards {
    const cards = this.core.groups()?.map(({ id, name, ids }) => ({ id, name, rows: ids.filter((x) => drawn.has(x)).length }));
    return cards?.filter((c) => c.rows) ?? null;
  }

  /** The rows on the page are those of the bundle on screen, in its order, each saying what the core says. */
  render(): void {
    const frame = this.frame;
    const body = this.body;
    if (!frame || !body) return;
    const v = this.core.view;
    const ids = this.core.rows().filter((id) => this.source.row(id) && this.core.facts(id));
    const wanted = new Set(ids);
    const cut = this.cutOf(wanted);
    // What this change is: rows leaving the list on screen or coming back to it, which moves, or anything else.
    const inPlace = sameCards(this.ids, this.cut, ids, cut);
    const same = inPlace && ids.length === this.ids.length && ids.every((id, i) => id === this.ids[i]);
    const there = this.key === v.key && this.narrow === isNarrow(frame);
    const moves = !same && inPlace && there && maySlide(body.ownerDocument) ? leftOrBack(this.ids, ids, this.gone) : null;
    const was = moves && standing(frame);
    if (moves && was) this.slides?.rest();
    else if (!same || !there) this.still();
    if (this.key === v.key) for (const id of this.ids) if (!wanted.has(id)) this.gone.add(id);
    for (const id of ids) this.gone.delete(id);
    const before = was && spotsOf(this.ids, this.cut, was.high);
    this.ids = ids;
    this.cut = cut;
    this.key = v.key;
    this.narrow = isNarrow(frame);
    // Rows whose conversations left the bundle go first, so that the rest only moves where it has to.
    for (const [id, e] of this.entries) {
      if (wanted.has(id)) continue;
      e.el.remove();
      this.entries.delete(id);
      if (this.under === id) this.under = null;
      if (!moves || !was) continue;
      e.el.removeAttribute(ROW);
      this.leaving.set(id, e.el);
    }
    hideChip(body.ownerDocument, labelOf(v.key));
    const ticked = new Set(v.picked);
    const rows: HTMLElement[] = [];
    for (const id of ids) {
      const f = this.core.facts(id)!;
      const rev = this.source.rev(id);
      let e = this.entries.get(id);
      if (!e || e.rev !== rev) {
        // Gmail drew the row anew: our copy of the old one is behind. The new one takes its place.
        const el = copyRow(this.source.row(id)!);
        el.setAttribute(ROW, id);
        if (this.under === id) showButtons(el, true);
        if (e?.el.parentNode === body) e.el.replaceWith(el);
        e = { el, rev, said: '' };
        this.entries.set(id, e);
      }
      const cursor = v.zone === 'list' && id === v.cursor;
      const picked = ticked.has(id);
      const say = `${f.unread}|${f.starred}|${cursor}|${picked}`;
      if (e.said !== say) {
        patchRow(e.el, f, { cursor, picked });
        e.said = say;
      }
      rows.push(e.el);
    }
    // The order: a row that stands where it should is left alone.
    const here = [...body.children];
    let at = 0;
    for (const el of rows) {
      if (here[at] === el) {
        at++;
        continue;
      }
      body.insertBefore(el, here[at] ?? null);
      const was = here.indexOf(el, at);
      if (was >= 0) here.splice(was, 1);
    }
    // Whatever else stands in the list is not a row of ours.
    for (const el of here.slice(at)) el.remove();
    this.cards?.draw(cut, !!before);
    // How high a row is, once there is one on show to tell: the rows out of sight are then counted, not drawn.
    if (!isSized(frame)) sizeRows(frame);
    // (A list that got shorter may not be scrolled as far any more: read before the cursor's row is seen to.)
    if (was && before) this.motion.change({ before, after: spotsOf(ids, cut, was.high), high: was.high, sight: was.sight, was: was.scroll, scroll: frame.scroller.scrollTop });
    // The cursor's row is brought into sight when the cursor moved.
    if (v.cursor !== this.cursor) {
      this.cursor = v.cursor;
      const row = v.cursor === null ? undefined : this.entries.get(v.cursor)?.el;
      if (row) reveal(frame, row, true);
    }
    // (Also when nothing left or came back: a row in motion may have been drawn anew.)
    this.slide();
    // Other rows may stand in sight now than before: they are drawn in this step, not a frame late.
    drawNear(frame);
  }

  /** Our rows are taken off the page. */
  stop(): void {
    this.unhook?.();
    this.unhook = null;
    this.still();
    this.cards?.stop();
    this.cards = null;
    this.slides = null;
    for (const e of this.entries.values()) e.el.remove();
    this.entries.clear();
    this.ids = [];
    this.gone.clear();
    this.body = null;
    this.frame = null;
  }
}
