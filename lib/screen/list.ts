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
 *   row there has it. On Home and in "View all", where mail that is in the
 *   inbox stands beside mail that is not, a row carries Gmail's own chip
 *   "Inbox", as on the rows of a search. "View all" shows it, and it goes as
 *   the mail is archived; Home does not show it (lib/engine/look.ts).
 * - The row under the mouse shows its buttons in the place of its date, as
 *   Gmail's own rows do. A click on one does what the key for it does, to
 *   that row alone, and so does a click on a star: neither opens the
 *   email, the cursor stays where it is, and so do the ticks of other rows.
 * - A right click on a row brings Gmail's own menu for it (toolbar.ts), and
 *   never the browser's.
 * - When rows leave the bundle on screen, or come back to it, the rows are
 *   shown moving to where they stand (motion.ts says how). Only shown: the
 *   rows are where they belong as soon as they are drawn, and a row that
 *   left is not in our list any more. Where the bundle on screen was
 *   emptied and the screen went on to the next one by itself, that shows as
 *   a motion of its own (clear.ts). When an email folds the panel, the rows
 *   take another shape in the same step and glide to their new places with
 *   the page (lib/engine/glide.ts). Anything else that changes our list
 *   just shows, and ends a motion that is under way.
 * - Our list scrolls for the cursor: after a key that goes from row to row as
 *   Gmail's own does (lib/engine/listScroll.ts), after anything else no
 *   further than it takes. On the way to the next email the cursor is shown
 *   gliding to its new row (lib/engine/cursorGlide.ts).
 * - Rows that come in while the inbox is read never move what the user looks
 *   at (still.ts). The row of the email they have just closed is brought into
 *   sight as it comes, seconds later where the tab was loaded anew on an email of
 *   a further page: the cursor is on it, and it was 6700 px below, out of sight
 *   for good (live round 24, C3). Not where they have scrolled our list since:
 *   what they look at stays, and our list goes there with the next key that
 *   moves the cursor.
 * - The mail that was last in a list scrolled to its end is back: the list
 *   stands at its end again, as before that mail left it. (Said by us: once
 *   its last row had left it the browser went back there by itself one time,
 *   and 24px short of it another. Chromium, 2026-12-25.)
 * - In Home the rows stand in cards, as the core cuts them. The cards are
 *   drawn behind the rows (lib/engine/cards.ts) and move with them.
 * - A row that is still to come in cannot be seen, so a click where it
 *   stands is not about it.
 */
import type { Core } from '../core/core';
import { allOf, HOME, INBOX, labelOf, type Op, type ThreadId, type ViewKey } from '../core/types';
import { changeAt, copyRow, drawNear, holdPlace, isNarrow, isSized, isSplit, partOf, patchRow, placeOf, reveal, showButtons, sizeRows, standing, type Frame } from '../engine/copy';
import { CardLayer } from '../engine/cards';
import { stageOf } from '../engine/column';
import { CursorGlide } from '../engine/cursorGlide';
import type { Env } from '../engine/env';
import { snoozeAt } from '../engine/dom';
import { FOLD } from '../engine/glide';
import { ListScroll } from '../engine/listScroll';
import { hideChip, keepChips } from '../engine/look';
import { longIs, rowTops, sameCards, spotsOf, type Cards } from '../engine/places';
import { watchHigh } from '../engine/rowHigh';
import { maySlide, Slides, type Moving } from '../engine/slides';
import { inSight, reckon, Turns, type Going } from './clear';
import { leftOrBack, Motion, shown } from './motion';
import { NoRows, SAYS } from '../engine/noRows';
import { asBefore, heldBy, type Drawn } from './still';
import type { Stood } from './stage';

/** Where Gmail's own rows come from: the engine. */
export interface RowSource {
  /** Gmail's own row of a conversation, as it was last read. */
  row(id: ThreadId): HTMLElement | undefined;
  /** Another number whenever that row was drawn anew or says something else. */
  rev(id: ThreadId): number;
  /** What Gmail says over a search that found nothing. Null: it has not said it yet. */
  nothing(): string | null;
  /** What Gmail says over an inbox with no mail in it. Null: it has not in this tab. */
  empty(): string | null;
}

/** The attribute that names the conversation of a row of ours. */
export const ROW = 'data-tidings-row';

/** The mouse went so far with its button down, px: that is a drag. */
const DRAG = 5;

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
  /** The cursor is on this one, of which no list has shown a row yet, and since when our list has been in sight without it. */
  private rowless: { id: ThreadId; top: number; scrolled: boolean } | null = null;
  /** The row the mouse is on. */
  private under: ThreadId | null = null;
  /** The row whose box was clicked last. */
  private boxed: ThreadId | null = null;
  private unhook: (() => void) | null = null;
  /** The rows our list was last drawn with, in which cards, of which bundle, and in which shape. */
  private ids: ThreadId[] = [];
  private cut: Cards = null;
  private key: ViewKey | null = null;
  private narrow = false;
  /** What was on show when our list was last drawn. */
  private wasOn: string | null = null;
  /** Rows that left a list while it was on screen: one of them in it again is a row that came back, not new mail. */
  private gone = new Set<ThreadId>();
  private motion: Motion;
  private slides: Slides | null = null;
  private cards: CardLayer | null = null;
  /** The rows that are leaving: ours no more, on the page for as long as they show. `card`: the one the row leaves. */
  private leaving = new Map<ThreadId, { el: HTMLElement; card?: string }>();
  private turns: Turns;
  private noRows = new NoRows();
  /** The inbox was read once: a bundle with no rows has no mail. */
  private known = false;
  /** Everything that moved in our list has come to rest. */
  onRest: (() => void) | null = null;
  /** The Snooze button of a row was clicked: `at`. */
  onSnooze: ((id: ThreadId, at: HTMLElement) => void) | null = null;
  /** A row was right-clicked, at this point of the window. */
  onMenu: ((id: ThreadId, at: { x: number; y: number }) => void) | null = null;
  /** The tab was loaded anew: this row stood so far down then (`down`), and stands there again as soon as it has the cursor. */
  stood: { id: ThreadId; down: number } | null = null;
  /** The keys are taking the cursor to another row right now (see `step`), and it is shown gliding there. */
  private stepping: { glides: boolean } | null = null;
  private scroll: ListScroll | null = null;
  /** How our list stood before the email being read, and with which bundle. */
  private then: (Drawn & { key: ViewKey | null }) | null = null;
  private glide: CursorGlide | null = null;
  private unwatch: (() => void) | null = null;

  constructor(
    private core: Core,
    private source: RowSource,
    private clock: Pick<Env, 'now' | 'after' | 'frame' | 'sizes'>,
  ) {
    this.turns = new Turns(core, clock);
    this.motion = new Motion(clock, () => {
      this.slide();
      // The rows that glided out of sight are left undrawn again.
      if (this.frame && this.motion.idle) drawNear(this.frame);
      if (!this.motion.idle) return;
      this.say();
      this.onRest?.();
    }, (painted) => this.slides?.began(painted));
  }

  /**
   * Nothing of it waits for its next draw: drawn once more from the same, it
   * would be as it is. (Not while rows move, or with the cursor on a row that
   * is still to come.)
   */
  get stands(): boolean {
    return this.motion.idle && !this.rowless && this.cursor === this.core.view.cursor;
  }

  /** Gmail was looked at, and our list was not drawn for it. How high a row is may still be to be found out: there was none on show to tell. */
  looked(): void {
    if (!this.frame || isSized(this.frame)) return;
    sizeRows(this.frame);
    drawNear(this.frame);
  }

  /**
   * Gmail draws rows at another height than ours were read at, `was` (rowHigh.ts). They are counted by the new one, and
   * what the user looks at stays where it stood: the row of the cursor, or the first one in sight where that is not.
   */
  private otherHigh(was: number): void {
    const { frame } = this;
    if (!frame) return;
    this.still();
    this.scroll?.stop();
    this.then = null;
    const { scrollTop, clientHeight } = frame.scroller;
    const tops = rowTops(this.cut, this.ids.length, was);
    const seen = (i: number): boolean => i >= 0 && tops[i]! + was > scrollTop && tops[i]! < scrollTop + clientHeight;
    const cursor = this.cursor === null ? -1 : this.ids.indexOf(this.cursor);
    const at = seen(cursor) ? cursor : tops.findIndex((_, i) => seen(i));
    sizeRows(frame);
    if (at >= 0 && scrollTop > 0) holdPlace(frame, this.entries.get(this.ids[at]!)!.el, tops[at]! - scrollTop);
    else drawNear(frame);
  }

  /** The frame the rows go in. Rows that stood in another one move over at the next `render`. */
  into(frame: Frame): void {
    const body = frame.body;
    if (body === this.body) return;
    this.unhook?.();
    this.still();
    this.cards?.stop();
    this.scroll?.stop();
    this.glide?.stop();
    this.ids = [];
    this.then = null;
    this.slides = new Slides(frame);
    this.cards = new CardLayer(frame);
    this.scroll = new ListScroll(frame, this.clock);
    this.glide = new CursorGlide(frame, this.clock);
    this.unwatch?.();
    this.unwatch = watchHigh(frame, this.clock, (was) => this.otherHigh(was));
    this.frame = frame;
    this.body = body;
    const rowAt = (e: Event): ThreadId | null => (e.target as Element | null)?.closest?.(`[${ROW}]`)?.getAttribute(ROW) ?? null;
    // Where the button of the mouse went down, and on what of which row. A drag over a row ends in a click too, and
    // asks for no email.
    let down: { x: number; y: number; at: Element; id: ThreadId | null } | null = null;
    const onDown = (e: MouseEvent) => {
      const on = rowAt(e) === null ? this.standsAt(e) : null;
      down = e.button === 0 ? { x: e.clientX, y: e.clientY, at: on?.at ?? (e.target as Element), id: on?.id ?? rowAt(e) } : null;
    };
    const far = (e: MouseEvent, from: { x: number; y: number }): boolean => Math.hypot(e.clientX - from.x, e.clientY - from.y) > DRAG;
    // What was under the pointer as the button went down is what the click is about. While rows move, come or go,
    // or are drawn anew, another one can be there as it goes up a moment later: the browser's click is on neither row
    // then, but on what holds them both, or it sends none at all. (The user aimed at a row, and saw nothing happen.)
    const onClick = (e: MouseEvent) => {
      const from = down;
      down = null;
      const id = rowAt(e);
      if (!from) clicked(id, e.target as Element, e);
      else if (!far(e, from)) clicked(from.id, from.at, e);
      else if (id === from.id) clicked(id, e.target as Element, e, true);
    };
    const onUp = (e: MouseEvent) => {
      const from = down;
      if (!from || e.button !== 0) return;
      // (The browser's own click comes right after this, if it comes.)
      this.clock.after(0, () => {
        if (down !== from) return;
        down = null;
        if (!far(e, from)) clicked(from.id, from.at, e);
      });
    };
    const clicked = (id: ThreadId | null, at: Element, e: MouseEvent, dragged = false) => {
      if (id === null || !this.entries.has(id)) return;
      const seen = this.motion.rows.get(id)?.acts.find((a) => a.what === 'seen');
      if (seen && !shown(seen, this.clock.now())) return;
      const part = partOf(at);
      if (part === 'tick') this.tick(id, e.shiftKey);
      else if (part === 'star') this.change(id, { type: 'star', on: !this.core.facts(id)?.starred });
      else if (part === 'action') {
        const snooze = snoozeAt(at);
        if (snooze) this.onSnooze?.(id, snooze);
        else this.change(id, changeAt(at));
      }
      else if (!dragged) this.core.open(id);
    };
    const onMenu = (e: MouseEvent) => {
      const id = rowAt(e);
      if (id === null) return;
      e.preventDefault();
      const comes = this.motion.rows.get(id)?.acts.find((a) => a.what === 'seen');
      if (!comes || shown(comes, this.clock.now())) this.onMenu?.(id, { x: e.clientX, y: e.clientY });
    };
    const onOver = (e: Event) => this.point(rowAt(e));
    const onLeave = () => this.point(null);
    const win = body.ownerDocument.defaultView;
    body.addEventListener('mousedown', onDown);
    win?.addEventListener('mouseup', onUp, true);
    body.addEventListener('click', onClick);
    body.addEventListener('contextmenu', onMenu);
    body.addEventListener('mouseover', onOver);
    body.addEventListener('mouseleave', onLeave);
    this.unhook = () => {
      body.removeEventListener('mousedown', onDown);
      win?.removeEventListener('mouseup', onUp, true);
      down = null;
      body.removeEventListener('click', onClick);
      body.removeEventListener('contextmenu', onMenu);
      body.removeEventListener('mouseover', onOver);
      body.removeEventListener('mouseleave', onLeave);
      this.point(null);
    };
  }

  /**
   * A star or a button of a row was clicked: the change is made to that row alone. The keys are with the list from here
   * on, as after any click in it. (Not while the rows are still coming in: the second click of two on a bundle's last
   * row is not about the row that comes up under it.)
   */
  private change(id: ThreadId, op: Op | null): void {
    if (!op || !this.frame || this.turns.unseen) return;
    if (this.core.view.zone !== 'list') this.core.zone('list');
    this.core.actOn([id], op, isSplit(this.frame.root) ? 'next' : 'list');
  }

  /** The box of a row was clicked. With Shift all rows from the one clicked before it on become what this one becomes, as in Gmail. */
  private tick(id: ThreadId, all: boolean): void {
    const rows = this.core.rows();
    const { picked } = this.core.view;
    const from = all && this.boxed !== null ? rows.indexOf(this.boxed) : -1;
    const to = rows.indexOf(id);
    this.boxed = id;
    if (from < 0 || to < 0) return this.core.pick(id);
    const those = new Set(rows.slice(Math.min(from, to), Math.max(from, to) + 1));
    const on = !picked.includes(id);
    this.core.pickOnly(rows.filter((x) => (those.has(x) ? on : picked.includes(x))));
  }

  /**
   * The row that has its place there, though the mouse is on none: a row that comes in rises the last few px into its
   * place, and until it is there the mouse can be on the bare strip above it. (Seen in Chromium: one click in five on
   * a list that had just come in was about nothing.) `at`: the cell of it.
   */
  private standsAt({ clientX: x, clientY: y }: MouseEvent): { id: ThreadId; at: Element } | null {
    const now = this.clock.now();
    for (const [id, { acts }] of this.motion.rows) {
      const el = this.entries.get(id)?.el;
      const rises = acts.some((a) => a.what === 'seen') && acts.find((a) => a.what === 'down');
      if (!el || !rises) continue;
      const box = el.getBoundingClientRect();
      if (y >= box.top || y < box.top - shown(rises, now)) continue;
      return { id, at: [...el.children].find((c) => ((b) => x >= b.left && x < b.right)(c.getBoundingClientRect())) ?? el };
    }
    return null;
  }

  /** The mouse is on this row of ours, or on none. */
  private point(id: ThreadId | null): void {
    if (id === this.under) return;
    const [was, is] = [this.under, id].map((x) => (x === null ? undefined : this.entries.get(x)?.el));
    if (was) showButtons(was, false);
    if (is) showButtons(is, true);
    this.under = id;
  }

  /** Rows that are not in our list any more are still seen leaving it. */
  get leaves(): boolean {
    return this.motion.leaving.size > 0;
  }

  /**
   * The user goes from row to row by the keys: `go` moves the cursor. `glides`: it is shown gliding to its new row.
   * At the first or the last row it stays where it is: scrolled away from (by the wheel, or by Space), that row is
   * brought back into sight, or nothing would be seen of any key that way.
   */
  step(go: () => void, glides: boolean): void {
    const { cursor } = this;
    this.stepping = { glides };
    try {
      go();
    } finally {
      this.stepping = null;
    }
    if (cursor !== null && this.core.view.cursor === cursor && this.core.view.zone === 'list') this.reveal(true);
  }

  /** The screen went on to another bundle by itself, and its rows have not come in yet. */
  get unseen(): boolean {
    return this.turns.unseen;
  }

  /** An email is about to take the place of our list, or part of its width: how the list stands now is noted. */
  note(): void {
    const now = this.frame && !isNarrow(this.frame) ? standing(this.frame) : null;
    if (now) this.then = { ...now, scroll: this.scroll?.goal ?? now.scroll, ids: this.ids, cut: this.cut, key: this.key };
  }

  /** No email is up any more: so far our list was scrolled before one was, px (still.ts). Null: that says nothing about how it is to stand now. */
  before(): number | null {
    const { then } = this;
    this.then = null;
    return then && then.key === this.core.view.key ? asBefore(then, this.ids, this.cut, this.core.view.cursor) : null;
  }

  /** The row under the cursor is brought into sight, wherever the user has scrolled our list to. `asStep`: as after a key that goes from row to row. */
  reveal(asStep = false): void {
    const row = this.core.view.cursor === null ? undefined : this.entries.get(this.core.view.cursor)?.el;
    if (!row || !this.frame) return;
    if (asStep) return this.scroll?.follow(row);
    this.scroll?.stop();
    reveal(this.frame, row, true);
  }

  /** So far below the upper end of what is in sight the row of the cursor stands, px. Null: it has none, or our list is not on show. */
  down(): number | null {
    const row = this.cursor === null ? undefined : this.entries.get(this.cursor)?.el;
    return row && this.frame && standing(this.frame) ? Math.round(placeOf(this.frame, row)) : null;
  }

  /** Our list stands as it did before the tab was loaded anew, once it is on show with the cursor on the same row. */
  private standAgain(frame: Frame): void {
    const { stood, cursor } = this;
    if (!stood || cursor === null) return;
    const row = cursor === stood.id ? this.entries.get(cursor)?.el : undefined;
    if (row && !standing(frame)) return;
    this.stood = null;
    if (!row) return;
    frame.scroller.scrollTop += placeOf(frame, row) - stood.down;
    drawNear(frame);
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
    for (const [id, { el, card }] of this.leaving) {
      const m = this.motion.leaving.get(id);
      if (m) all.push({ el, acts: m.acts, top: m.top, front: card === undefined ? undefined : this.cards?.front(card) });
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

  /** Some of this row is in sight, or will be once our list has scrolled to where it is on its way to. */
  private sees(id: ThreadId, frame: Frame): boolean {
    const now = standing(frame);
    const at = now && spotsOf(this.ids, this.cut, now.high).get(id)?.at;
    if (!now || at === undefined || at === null) return false;
    const scroll = this.scroll?.goal ?? now.scroll;
    return at + now.high > scroll && at < scroll + now.sight;
  }

  /** The cards the rows that are drawn stand in, as the core cuts them. */
  private cutOf(drawn: ReadonlySet<ThreadId>): Cards {
    const cards = this.core.groups()?.map(({ id, name, ids }) => ({ id, name, rows: ids.filter((x) => drawn.has(x)).length }));
    return cards?.filter((c) => c.rows) ?? null;
  }

  /**
   * The rows on the page are those of the bundle on screen, in its order,
   * each saying what the core says. `shape`: how our list stood before the
   * rows took another shape just now, for them to glide from there.
   */
  render(shape: Stood | null = null): void {
    const frame = this.frame;
    const body = this.body;
    if (!frame || !body) return;
    const v = this.core.view;
    const ids = this.core.rows().filter((id) => this.source.row(id) && this.core.facts(id));
    const wanted = new Set(ids);
    const cut = this.cutOf(wanted);
    // What this change is: rows leaving the list on screen or coming back to it, or the screen going to another
    // bundle by itself, which moves, or anything else.
    const inPlace = sameCards(this.ids, this.cut, ids, cut);
    const same = inPlace && ids.length === this.ids.length && ids.every((id, i) => id === this.ids[i]);
    const flat = this.narrow === isNarrow(frame);
    const there = this.key === v.key && flat;
    const turn = this.turns.news(this.key, v.key);
    const may = !same && ((inPlace && there) || !!turn) && maySlide(body.ownerDocument);
    // (A bundle's last row comes back as any row does, into a list that had none. All else about a turn is told in clear.ts.)
    const few = same || turn ? null : leftOrBack(this.ids, ids, this.gone);
    const moves = !may ? null : !turn ? few : turn.back && !turn.whole ? { out: [], back: ids } : null;
    const was = may ? standing(frame) : null;
    // Rows come in, go elsewhere, or leave in great number: what the user looks at stays where it is. (A few that
    // leave or come back make room as they do when they are seen doing so, also for whoever wants no motion.)
    // (While it scrolls after the cursor, where it is on its way to.)
    const place = there && !same && !few ? standing(frame) : null;
    const top = this.rowless && frame.scroller.scrollTop;
    const by = place && heldBy({ ...place, scroll: this.scroll?.goal ?? place.scroll, ids: this.ids, cut: this.cut }, ids, cut, v.cursor);
    const keeps = !!few?.back.length && v.cursor !== null && v.cursor === this.cursor && this.sees(v.cursor, frame);
    const full = there && inPlace && this.lastBack(ids) ? (was ?? standing(frame)) : null;
    const atEnd = full && full.scroll > 0 && full.scroll + full.sight >= longIs(this.cut, this.ids.length, full.high) - 1;
    // (With a row leaving at that moment it is another list: that ends, and the rest glides.)
    const from = same && !flat && this.key === v.key && maySlide(body.ownerDocument) ? shape : null;
    if (from && !this.leaving.size) this.slides?.rest();
    else if (moves && (was || turn)) this.slides?.rest();
    else if (!same || !there) this.still();
    if (turn) this.motion.rows.clear();
    const out = may && turn && !moves && was && flat ? this.turns.out(this.ids, turn) : [];
    if (was && out.length) this.leave(inSight(out, was), wanted);
    if (this.key === v.key) for (const id of this.ids) if (!wanted.has(id)) this.gone.add(id);
    for (const id of ids) this.gone.delete(id);
    const before = moves && was && !turn ? spotsOf(this.ids, this.cut, was.high) : null;
    const stoodIn = new Map(moves?.out.map((id) => [id, this.cardOf(id)]));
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
      if (!moves?.out.length || !was) continue;
      e.el.removeAttribute(ROW);
      this.leaving.set(id, { el: e.el, card: stoodIn.get(id) });
    }
    const all = allOf(v.key);
    hideChip(body.ownerDocument, all ?? labelOf(v.key), all !== null);
    const ticked = new Set(v.picked);
    const inbox = v.key === HOME || all !== null;
    const rows: HTMLElement[] = [];
    let anew = false;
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
        anew = true;
      }
      const cursor = v.zone === 'list' && id === v.cursor;
      const picked = ticked.has(id);
      const say = `${f.unread}|${f.starred}|${cursor}|${picked}|${inbox && f.inbox}|${f.labels.join('\n')}`;
      if (e.said !== say) {
        patchRow(e.el, f, { cursor, picked, inbox });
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
    this.cards?.draw(cut, !!before || !!from);
    // How high a row is, once there is one on show to tell: the rows out of sight are then counted, not drawn.
    const sized = isSized(frame);
    if (!sized) sizeRows(frame);
    if (place && by !== null) this.scroll?.shift(place.scroll, by);
    if (atEnd) frame.scroller.scrollTop = longIs(cut, ids.length, full.high) - full.sight;
    // (Mail brought back over the row of the email that is up pushes it down: the last one in sight would be out of it.)
    if (keeps) this.scroll?.stop(), reveal(frame, this.entries.get(v.cursor!)!.el);
    // (A list that got shorter may not be scrolled as far any more: read before the cursor's row is seen to.)
    const stood = was ?? (may && turn ? standing(frame) : null);
    if (moves && stood && (before || turn)) this.motion.change({ before: before ?? new Map(), after: spotsOf(ids, cut, stood.high), high: stood.high, sight: stood.sight, was: stood.scroll, scroll: frame.scroller.scrollTop });
    else if (moves && turn) this.still();
    const now = from && standing(frame);
    if (now) {
      this.slides?.reshape(now.high > from.high);
      this.motion.change({ before: spotsOf(ids, cut, from.high), after: spotsOf(ids, cut, now.high), high: now.high, sight: now.sight, was: from.scroll, scroll: now.scroll, how: FOLD });
    } else if (from) this.still();
    const { cursor } = this;
    // The cursor's row is brought into sight when the cursor moved.
    if (v.cursor !== this.cursor && this.cameLate(v.cursor, frame, top)) this.cursor = v.cursor;
    if (v.cursor !== this.cursor) {
      const [from, row] = [this.cursor, v.cursor].map((id) => (id === null ? undefined : this.entries.get(id)?.el));
      // (Its row may still be to come: it is brought into sight then.)
      this.cursor = row ? v.cursor : null;
      if (from && row && this.stepping?.glides) this.glide?.go(from, row);
      else this.glide?.leave();
      if (row && this.stepping) this.scroll?.follow(row);
      else if (row) {
        this.scroll?.stop();
        reveal(frame, row, true);
      }
    }
    this.standAgain(frame);
    if (stood && turn && !moves) this.comeIn({ out, into: ids, whole: turn.whole, high: stood.high, sight: stood.sight, was: stood.scroll, scroll: frame.scroller.scrollTop });
    // (Also when nothing left or came back: a row in motion may have been drawn anew.)
    this.slide();
    // Other rows may stand in sight now than before: they are drawn in this step, not a frame late. (Where no row
    // changed its place nothing is asked: the whole page, Gmail's part too, would be laid out for the answer, once for
    // each word of Gmail's while an email comes or goes.)
    const on = stageOf(body.ownerDocument);
    if (!same || !there || anew || !sized || cursor !== v.cursor || on !== this.wasOn || !this.motion.idle) drawNear(frame);
    this.wasOn = on;
    this.say();
  }

  /** The row the cursor is on has come in only now, and the user has scrolled our list while it was not there. `top`: how far that was scrolled before this change. */
  private cameLate(cursor: ThreadId | null, frame: Frame, top: number | null): boolean {
    const was = this.rowless?.id === cursor ? this.rowless : null;
    const scrolled = !!was && (was.scrolled || was.top !== top);
    if (cursor !== null && !this.entries.has(cursor) && this.core.mail.isAdrift(cursor)) {
      this.rowless = was || standing(frame) ? { id: cursor, top: frame.scroller.scrollTop, scrolled } : null;
      return false;
    }
    this.rowless = null;
    return scrolled;
  }

  /**
   * A bundle with no mail says so, once its last row has left. (Home has its cards.) An empty inbox is Gmail's own
   * page, whichever bundle is on screen (stage.ts). While Gmail is on its way back to that ours stands, and says what
   * is about to stand there.
   */
  private say(): void {
    const { key, body, core } = this;
    this.known ||= !core.resorting;
    const none = this.known && key !== null && key !== HOME && !this.ids.length && !this.leaving.size;
    if (!body) return;
    if (!none) return this.noRows.show(body, null);
    const empty = allOf(key) === null && !core.rows(INBOX).length ? this.source.empty() : null;
    this.noRows.show(body, empty ?? (key === INBOX ? null : (this.source.nothing() ?? SAYS)));
  }

  /** The last of these rows was in our list before, left it, and is back. */
  private lastBack(ids: readonly ThreadId[]): boolean {
    const last = ids.at(-1);
    return last !== undefined && last !== this.ids.at(-1) && this.gone.has(last);
  }

  /** The card a row stands in, as our list was last drawn. */
  private cardOf(id: ThreadId): string | undefined {
    let at = this.ids.indexOf(id);
    return this.cut?.find((c) => (at -= c.rows) < 0)?.id;
  }

  /** These rows of a bundle that was emptied leave, each looking as it did there. */
  private leave(out: readonly [ThreadId, number][], wanted: ReadonlySet<ThreadId>): void {
    if (out.length) this.slides?.hold();
    for (const [id] of out) {
      const { el } = this.entries.get(id)!;
      keepChips(el);
      el.removeAttribute(ROW);
      this.leaving.set(id, { el });
      // (One that is in the next bundle too stands there as another copy.)
      if (!wanted.has(id)) continue;
      el.remove();
      this.entries.delete(id);
    }
  }

  /** The rows of the bundle on screen now come in, once those of the one before have left (clear.ts). */
  private comeIn(how: Going): void {
    const { rows, leaving, after } = reckon(how);
    for (const [id, m] of rows) this.motion.rows.set(id, m);
    for (const [id, l] of leaving) this.motion.leaving.set(id, l);
    this.motion.wait();
    if (this.turns.unseen) this.turns.hide(after);
  }

  /** Our rows are taken off the page. */
  stop(): void {
    this.noRows.stop();
    this.unhook?.();
    this.unhook = null;
    this.unwatch?.();
    this.unwatch = null;
    this.still();
    this.turns.shows();
    this.cards?.stop();
    this.scroll?.stop();
    this.glide?.stop();
    this.cards = null;
    this.slides = null;
    this.scroll = null;
    this.glide = null;
    for (const e of this.entries.values()) e.el.remove();
    this.entries.clear();
    this.ids = [];
    this.gone.clear();
    this.body = null;
    this.frame = null;
  }
}
