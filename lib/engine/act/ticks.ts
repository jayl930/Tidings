/**
 * The ticks made in Gmail's list, for a change to several conversations at
 * once. No tick made here stays: it would take Refresh away, and be part of
 * whatever is done to ticked rows next.
 *
 * What it goes by, looked up on real Gmail: after read and unread the rows
 * stay ticked, also when an Undo takes that back. Rows an Undo of archive
 * brings back came back ticked once (live 2026-12-20) and not ticked
 * another time (live 2026-12-24). While any row is ticked Gmail has no
 * Refresh. So the ticks made here are always taken off again (`tidy`).
 */
import type { ThreadId } from '../../core/types';
import type { Answers } from '../answers';
import { isTicked, readRows, rowEls, systemNames, tickBox, type Row, type Where } from '../dom';
import type { Env } from '../env';
import type { Asked, Pages } from '../inbox';
import { tap } from '../press';
import { Ready } from './ready';

/** How many looks in a row a tick is taken off again, where Gmail does not take the click, before it is left until something else happens. */
export const UNTICK_LOOKS = 20;
/** How long Gmail gets to see to its toolbar after a row was ticked, before a button in it is pressed: a frame. */
export const TOOLBAR_MS = 10;
/**
 * The same before a button that opens a menu is pressed, where several rows were ticked and the button does not say by
 * itself when it can be (ready.ts). For two rows Snooze's menu came 727 and 743ms after the key, for one 123 and 339 (live
 * 2026-12-26): so long the first press was lost, and the second one, 600ms later, brought it.
 */
export const SEVERAL_MS = 65;

export class Ticks {
  /** Conversations whose row in Gmail's list may carry a tick of our making, now or once an Undo brings it back. */
  private owed = new Set<ThreadId>();
  /** Such a tick stands and is to go: how many looks in a row it was taken off without Gmail taking the click. 0: none does. */
  private unticks = 0;
  /** When a row was last ticked or unticked for a change. */
  private clicked = -Infinity;
  private ready: Ready;
  /** The end of waiting for its toolbar. */
  private rest: (() => void) | null = null;

  constructor(
    private env: Env,
    private inbox: Pick<Pages, 'home' | 'aside'> & Pick<Asked, 'isBehind'>,
    private answers: Pick<Answers, 'ticked' | 'pending'>,
    private look: () => void,
  ) {
    this.ready = new Ready(env, look);
  }

  /** No tick of ours is left in Gmail's list. */
  stop(): void {
    this.ready.stop();
    this.rest?.();
    for (const view of [this.inbox.home?.view, this.inbox.aside?.view]) {
      if (view && this.owed.size) for (const r of readRows(view, new Set())) if (this.owed.has(r.id)) this.untick(r.el);
    }
    this.owed.clear();
    this.unticks = 0;
  }

  /** The rows of these conversations may carry a tick of our making from here on. */
  owe(list: readonly ThreadId[]): void {
    for (const id of list) this.owed.add(id);
  }

  /**
   * Exactly these rows of the list on show are ticked, and Gmail has had a
   * moment to see to its toolbar since. (A look comes right behind the tick
   * itself, with the news that the row changed: that is too soon.)
   */
  stand(view: HTMLElement, rows: readonly Row[]): boolean {
    if (this.rests()) return false;
    const mine = new Set(rows.map((r) => r.el));
    return rowEls(view).every((el) => isTicked(el) === mine.has(el));
  }

  /** A row was ticked or unticked only now, and Gmail sees to its toolbar. It is looked at again when that is over. */
  private rests(): boolean {
    const left = this.clicked + TOOLBAR_MS - this.env.now();
    if (left > 0) {
      this.rest?.();
      this.rest = this.env.after(left, this.look);
    }
    return left > 0;
  }

  /**
   * This button of the toolbar over the ticked rows can be pressed, in this very look: it does not say otherwise (ready.ts).
   * To be asked from the ticks on: whoever does gets to look as soon as it can be. `several`: it is to open a menu for so many.
   */
  can(button: HTMLElement, several = 1): boolean {
    return this.ready.can(button, this.clicked, several > 1 ? SEVERAL_MS : 0);
  }

  /** These conversations are the ticked ones of the list on show, and no other is. */
  only(view: HTMLElement, ids: readonly ThreadId[]): boolean {
    const ticked = readRows(view, systemNames(this.env.doc)).filter((r) => isTicked(r.el));
    return ticked.length === ids.length && ticked.every((r) => ids.includes(r.id));
  }

  /**
   * A menu of Gmail's is up that is for these conversations. Gmail draws its
   * list anew 0.9s after a label, and the ticks can go with that (Q262): what is
   * picked then would be for nothing. So they are made again. False: they are
   * not right yet. (One that has left the list by now is not among them.)
   */
  keep(view: HTMLElement, ids: readonly ThreadId[]): boolean {
    if (this.only(view, ids)) return true;
    // (Once in a frame at the most. Were Gmail to take them off as fast as they are made, each tick would bring the next
    // look at its page within the same moment, and nothing else would ever have its turn in the tab.)
    if (this.rests()) return false;
    const rows = readRows(view, systemNames(this.env.doc)).filter((r) => ids.includes(r.id));
    return !rows.length || this.exactly(view, rows) !== null;
  }

  /**
   * Exactly these rows of the list on show are to be ticked: the others are
   * unticked, and each of these is ticked. The answer: the rows as Gmail
   * has them now, once the ticks are right. None: they are not (yet).
   */
  exactly(view: HTMLElement, rows: readonly Row[]): Row[] | null {
    const strays = (els: ReadonlySet<HTMLElement>): HTMLElement[] => rowEls(view).filter((el) => !els.has(el) && isTicked(el));
    const mine = new Set(rows.map((r) => r.el));
    for (const r of rows) this.owed.add(r.id);
    const wrong = [...strays(mine), ...rows.filter((r) => !isTicked(r.el)).map((r) => r.el)].map(tickBox).filter((box) => box !== null);
    if (wrong.length) this.clicked = this.env.now();
    tap(...wrong);
    this.rests();
    // As Gmail has it now: its rows may be other ones by the time it has taken the clicks.
    const wanted = new Set(rows.map((r) => r.id));
    const now = readRows(view, systemNames(this.env.doc)).filter((r) => wanted.has(r.id));
    const right = now.length === wanted.size && now.every((r) => isTicked(r.el)) && !strays(new Set(now.map((r) => r.el))).length;
    return right ? now : null;
  }

  private untick(el: HTMLElement): void {
    const box = isTicked(el) ? tickBox(el) : null;
    if (box) tap(box);
  }

  /**
   * The ticks stand while a change is being made with them (`job`), and
   * until Gmail has shown that it made it (or its time for that is up).
   * They go before that when the list is being left: that is the last there
   * is to see of it. A conversation that is not on the page is kept in
   * mind: Gmail's Undo brings its row back ticked, also when the user
   * presses it. `view`: the one Gmail has on show.
   */
  tidy(w: Where, view: HTMLElement | null, job: { ticking: boolean } | null): void {
    if (w.at !== 'list' && job) job.ticking = false;
    if (!this.owed.size) return;
    const { home, aside } = this.inbox;
    const rows = home?.view === view ? home?.rows : aside?.view === view ? aside?.rows : undefined;
    if (w.at === 'list' && (job?.ticking || this.answers.ticked())) return;
    let left = false;
    for (const r of rows ?? []) {
      if (!this.owed.has(r.id)) continue;
      this.untick(r.el);
      if (isTicked(r.el)) left = true;
      // (A row Gmail has yet to take out, or may still draw anew for an Undo, can come back ticked.)
      else if (!this.inbox.isBehind(r.id) && !this.answers.pending(r.id)) this.owed.delete(r.id);
    }
    this.unticks = left ? this.unticks + 1 : 0;
  }

  /** A tick of our making stands on a row of this list. */
  standing(view: HTMLElement): boolean {
    return this.owed.size > 0 && readRows(view, systemNames(this.env.doc)).some((r) => this.owed.has(r.id) && isTicked(r.el));
  }

  /** Such a tick is being taken off, look by look. */
  going(): boolean {
    return this.unticks > 0 && this.unticks < UNTICK_LOOKS;
  }

  /** Gmail does not take the clicks that would take it off: it is left for now. */
  stuck(): boolean {
    return this.unticks >= UNTICK_LOOKS;
  }

  /** Ticks of ours stand in the list on show, or did a moment ago, and are to go very soon. */
  leaving(): boolean {
    return this.owed.size > 0 && (this.answers.ticked() || this.going());
  }
}
