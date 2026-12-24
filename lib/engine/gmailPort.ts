/**
 * The engine: the only code that makes Gmail do something, and the only
 * code that reads Gmail's page. It speaks the Port (lib/core/port.ts) to
 * the runner, and Gmail is spoken to the way a person would: its address,
 * and its own buttons.
 *
 * It never waits in a loop and never assumes. Whenever something changed
 * (Gmail drew, its address moved, time passed) it looks at how things
 * stand now (`step`): it reads whatever Gmail drew in the list it has on
 * show, takes the request in flight one step further when Gmail is ready
 * for it, and otherwise tells the core what Gmail did by itself. Looking
 * twice changes nothing.
 *
 * What it goes by, all of it looked up on real Gmail (2026-12-23):
 * - Gmail's list stays on the inbox. An email opens by its id through the
 *   address ('inbox/<id>'), in full view, without any list being loaded;
 *   'inbox' brings the list back in 0.1-0.2s.
 * - A further page ('inbox/p2') is loaded anew every time, 1-2s.
 * - Gmail keeps the view it had on screen until the next one is in. A list
 *   is the one its address names only when it came on show under it.
 *
 * - A change is made with Gmail's own buttons: the ones each row of its
 *   list carries (a click alone), or, for the email its reader has up,
 *   the reader's toolbar (the mouse going down and up). The row then
 *   leaves or changes in 0.05-0.3s, and Gmail's notice comes 0.13-0.4s
 *   after the press, offering Undo for that one change (live 2026-12-23).
 *   Each offer is an element of its own. Gmail's Refresh takes the notice
 *   on show away.
 * - The notice does not say which change its Undo is for, and of two
 *   changes made within a moment only one may get a notice. So Gmail is
 *   told one change at a time: the next one is told only when the notice
 *   for the one before is up, or when the time for that notice is over
 *   (HEARD_MS). An Undo that comes on offer is then for the one change
 *   that waits for a notice, however fast the user pressed the keys. An
 *   Undo that was pressed holds nothing up: the notice that answers it
 *   offers no Undo.
 * - Told to archive the email in its reader, or to mark it unread, Gmail
 *   leaves the reader for its list by itself, 0.13s later.
 *
 * - Several conversations are changed at once the way a user would: their
 *   rows are ticked (a click on each box, which shows at once) and the
 *   list's toolbar button is pressed once (the mouse going down and up).
 *   All rows leave or change 0.1-0.3s later, and one notice offers one
 *   Undo for all of them (live 2026-12-24, also while the list is hidden).
 *   After read and unread the rows stay ticked, also when an Undo takes
 *   that back. Rows an Undo of archive brings back came back ticked once
 *   (live 2026-12-20) and not ticked another time (live 2026-12-24). While
 *   any row is ticked Gmail has no Refresh. So the ticks made here are
 *   always taken off again (`tidy`).
 * - Of the toolbar's "Mark as read" and "Mark as unread" only the one that
 *   applies to the ticked rows is on show, some 50ms after the ticks
 *   changed (live 2026-12-24). A button is pressed only while it is on
 *   show, so a change to several is looked at again until it is.
 * - While Gmail's reader is up, a click on a row's own button in the list
 *   Gmail keeps does nothing (live 2026-12-24). Rows are ticked, and their
 *   buttons pressed, only in the list that is on show (`acting`).
 * - Such a change is one change like any other: it waits for its turn with
 *   nothing ticked yet, and the next one waits for its one notice. Its
 *   ticks do not wait for that: they go as soon as its rows have shown it.
 *   Whether a row's own button leaves the other ticked rows alone was not
 *   looked up, so none is pressed while a tick made here still stands.
 *
 * For now a change is made only to conversations that are at hand: rows of
 * the list on show, or the email in the reader. A conversation on a page
 * Gmail does not have on show, one that left the inbox, and looking a
 * conversation up by its id come next: until then those requests are
 * answered "could not".
 */
import { inverse, verdict } from '../core/ops';
import type { Port, PortEvent } from '../core/port';
import { INBOX, type ListKey, type Op, type ThreadId } from '../core/types';
import { cleanHash, isList, isTicked, listButton, loadingNotice, mainView, notice, pageHash, pageOf, pagerOf, readerButton, readRows, refreshButton, rowButton, rowEls, systemNames, tickBox, undoLink, where, type ButtonAct, type Row, type Where } from './dom';
import type { Env } from './env';
import { diff, facts, ids, Inbox, type Drawn, type Home } from './inbox';
import { BACK_MS, START_MS, type Reader, type Turn, type Upkeep } from './loop';
import { hideNotice, isNewNotice, noticeUp, showNotice, type NoticeUp } from './notice';
import { press, tap } from './press';
import { refresh, type Fresh } from './refresh';
import { longId } from './token';

export { DOUBT_MS, KEPT_LEFT, SETTLE_MS } from './inbox';
export { BACK_MS, START_MS } from './loop';
export { REFRESH_MS } from './refresh';

/** How long Gmail gets to show an email asked for by its id (0.15-0.2s, 1.5s the first time) before it counts as not shown. */
export const OPEN_MS = 10_000;
/** How long it gets to load a further page of the inbox (1-2s). */
export const PAGE_MS = 8_000;
/** While a request is with Gmail, it is looked at this often whatever else is noticed. */
export const LOOK_MS = 100;
/** A longer inbox is not gone through to its end: it counts as not read in full. */
export const MAX_PAGES = 20;
/** A read that could not tell the whole inbox is made again by itself after this long, and after twice as long each further time. */
export const RETRY_MS = 5_000;
/** How many times in a row, before it is left to the next Refresh. */
export const MAX_RETRIES = 3;
/** How long Gmail gets to show that it made a change it was told of: the row itself (0.05-0.3s), its notice (0.13-0.4s). */
export const HEARD_MS = 4_000;
/** How long Gmail gets to leave its reader once it was told to archive the email in it, or to mark it unread (0.13s). */
export const PART_MS = 2_000;
/** How long Gmail gets to have exactly the rows of a change ticked and its button there (at once), before the change is given up. */
export const TICK_MS = 2_000;
/** How many looks in a row a tick is taken off again, where Gmail does not take the click, before it is left until something else happens. */
export const UNTICK_LOOKS = 20;
interface Scan {
  type: 'read';
  stamp: number;
  phase: 'home' | 'fresh' | 'page' | 'back' | 'last';
  fresh: Fresh | null;
  /** The page being loaded (from 2). */
  n: number;
  /** The number of the last row of the page read before it. */
  to: number;
  /** The first page as it was read when the further pages were begun, and Gmail's count of the inbox then. */
  first: Row[];
  total: number | null;
  /** The conversations of the further pages, in Gmail's order. */
  more: ThreadId[];
  /** A page did not come, or Refresh did not come back: the inbox was not read in full. */
  holes: boolean;
  /** There are more pages than are gone through. */
  capped: boolean;
  /** How many times the further pages were gone through. */
  rounds: number;
  /** Where this read last sent Gmail. Anywhere else, someone else sent it. */
  expect: string | null;
}

/**
 * A change to make. `sent`: Gmail was sent to its list for it, away from an
 * email nobody is reading any more. `ticking`: rows of Gmail's list are
 * being ticked for it.
 */
interface Act {
  type: 'act';
  cmd: number;
  op: Op;
  ids: ThreadId[];
  sent: boolean;
  ticking: boolean;
}

type Job =
  | { type: 'open'; id: ThreadId; sent: boolean }
  | { type: 'close'; sent: boolean }
  | Scan
  | Act
  | { type: 'undo'; cmd: number; of: number }
  /** A request this part cannot serve yet: its answer. */
  | { type: 'answer'; ev: PortEvent };

/** A change Gmail was told of, until Gmail has answered or its time for that is up. */
interface Told {
  cmd: number;
  op: Op;
  ids: ThreadId[];
  /**
   * Those of its conversations Gmail has shown the change of since it was
   * told: a row it drew anew says so, or the list told that the
   * conversation was taken out of the inbox. (What a row said before does
   * not count, and neither does a row that is merely no longer on the
   * page: a kept list is behind, and mail coming in pushes rows off a
   * page.)
   */
  seen: Set<ThreadId>;
  /** Told by Gmail's own Undo: Gmail's notice then says so, and offers no Undo for it. */
  undone: boolean;
  /** Gmail has shown that it made the change, and that was said. */
  said: boolean;
  stop(): void;
}

/** Gmail's Undo on offer, known to be for one command: the change it takes back. */
interface Offer {
  cmd: number;
  op: Op;
  ids: ThreadId[];
  link: HTMLElement;
}

/** The button of Gmail's that makes a change. None: no button of Gmail's that is known here does. */
const buttonFor = (op: Op): ButtonAct | null => (op.type === 'archive' ? 'archive' : op.type === 'read' ? (op.on ? 'read' : 'unread') : null);
/** Gmail leaves its reader by itself when the email in it is changed this way. */
const parts = (op: Op): boolean => op.type === 'archive' || op.type === 'trash' || (op.type === 'read' && !op.on);

export class GmailPort implements Port {
  private on = false;
  private stops: (() => void)[] = [];
  /** The container of Gmail's views (the whole page until it is there), watched for anything that changes in it. */
  private watched: HTMLElement | null = null;
  private unwatch: (() => void) | null = null;
  private poll: (() => void) | null = null;

  private settling = false;
  private again = false;
  private out: PortEvent[] = [];

  /** What Gmail's lists of the inbox say. */
  private inbox: Inbox;

  /** The request Gmail is busy with. */
  private job: Job | null = null;
  /** Its time limit, and whether it ran out. */
  private timer: (() => void) | null = null;
  private late = false;
  /** It can only go on once Gmail's address changes, which tells itself: no need to keep looking. */
  private asleep = false;

  /** The address under which each of Gmail's views was first seen on show: which list a list is. */
  private born = new WeakMap<HTMLElement, string>();
  /** Something changed under Gmail's views since the list on show was last read. */
  private dirty = true;
  /** A Refresh of our own on its way, and the stamp its rows will carry. */
  private load: { stamp: number; fresh: Fresh } | null = null;
  /** The view Gmail had on show at the last look, and the email in it. */
  private front: HTMLElement | null = null;
  private sight: ThreadId | null = null;
  /** Gmail has another view or another email on show, or its list on show was read anew, since the screen was last told. */
  private looked = false;
  /**
   * Runs after each look in which Gmail was seen with another view or
   * another email on show, or its list on show was read anew, once
   * everything there was to say about it has been said: what the screen
   * made of Gmail's page (what is on show, its copies of the rows, its
   * frame) may be old, also when nothing was said. Set by the screen.
   */
  onLook: (() => void) | null = null;
  /** The email the core was last told the reader shows. */
  private shown: ThreadId | null = null;
  /** The first page is to be loaded afresh once Gmail is free: its kept rows are not kept up to date. */
  private want = false;
  /** The inbox is to be read again: a read was cut short, or Gmail was somewhere else for a while. */
  private redo = false;
  private away = false;
  /** A read that came out incomplete is made again later: the wait, and how many times in a row it was. */
  private retry: (() => void) | null = null;
  private tries = 0;
  /**
   * Gmail's page is not as this code knows it: its inbox did not come, or
   * its Refresh could not be pressed or followed. Until a page comes back
   * fresh again, nothing read here is to be gone by.
   */
  broken = false;
  /** Refresh was not there to be pressed when a read needed it (it is not while rows are ticked): the inbox is read once it is. */
  private blocked = false;

  /** The changes Gmail was told of and has not answered yet, oldest first. */
  private told: Told[] = [];
  /** Gmail's Undo as it was on show at the last look: an offer is one that was not. */
  private link: HTMLElement | null = null;
  /** Gmail's Undo on show, when it is known whose it is. */
  private offer: Offer | null = null;
  /** Conversations whose row in Gmail's list may carry a tick of our making, now or once an Undo brings it back. */
  private owed = new Set<ThreadId>();
  /** Such a tick stands and is to go: how many looks in a row it was taken off without Gmail taking the click. 0: none does. */
  private unticks = 0;
  /** Gmail is leaving its reader by itself, because of what it was told about the email in it. */
  private parting: { id: ThreadId; told: Told; late: boolean; stop(): void } | null = null;

  /** Our own notice is on show: Gmail's is looked for meanwhile, for ours gives way to it. */
  private ownNotice = false;
  /** Gmail's own notice as it was on show at the last look. */
  private noticed: NoticeUp | null = null;
  /** Runs when a notice of Gmail's own is seen to have come on show, before anything else that look finds is said. Set by the screen. */
  onNotice: (() => void) | null = null;

  /**
   * `emit`: where what Gmail says goes (the runner). `tick`: the core's one
   * counter (Mail.tick), for the stamp of a load the engine makes by itself.
   */
  constructor(
    private env: Env,
    private emit: (ev: PortEvent) => void,
    private tick: () => number,
  ) {
    // What the parts know of all this.
    const loop: Turn & Reader & Upkeep = {
      env,
      say: (ev) => this.say(ev),
      settle: this.settle,
      reread: () => {
        this.dirty = true;
        this.settle();
      },
      view: () => this.view(),
      over: (ev) => this.over(ev),
      limit: (ms) => this.limit(ms),
      unlimit: () => this.unlimit(),
      limited: () => this.timer !== null,
      late: () => this.late,
      sleep: () => {
        this.asleep = true;
      },
      track: (w) => this.track(w),
      shown: () => this.shown,
      moved: (id) => {
        this.shown = id;
        this.say({ type: 'opened', id, asked: false });
      },
      freshen: () => {
        this.want = true;
      },
      freshening: () => this.load !== null,
      again: () => {
        this.redo = true;
      },
      caughtUp: () => {
        this.redo = this.want = this.away = false;
      },
      sound: () => {
        this.broken = this.blocked = false;
      },
      broken: (blocked) => {
        this.broken = true;
        if (blocked) this.blocked = true;
      },
    };
    this.inbox = new Inbox(loop);
  }

  /** Begin to look at Gmail. */
  start(): void {
    if (this.on) return;
    this.on = true;
    this.dirty = true;
    this.stops.push(this.env.onHash(this.settle));
    this.later();
  }

  /** Leave Gmail alone: nothing is watched and nothing more is said, no tick of ours is left in its list, and no notice of ours on its page. */
  stop(): void {
    this.on = false;
    for (const view of [this.inbox.home?.view, this.inbox.aside?.view]) {
      if (view && this.owed.size) for (const r of readRows(view, new Set())) if (this.owed.has(r.id)) this.untick(r.el);
    }
    this.owed.clear();
    this.unticks = 0;
    for (const s of this.stops.splice(0)) s();
    this.unwatch?.();
    this.unwatch = this.watched = null;
    this.poll?.();
    this.poll = null;
    this.unlimit();
    this.load?.fresh.stop();
    this.load = null;
    if (this.job?.type === 'read') this.job.fresh?.stop();
    this.job = null;
    this.out.length = 0;
    this.inbox.stop();
    this.retry?.();
    this.retry = null;
    for (const t of this.told.splice(0)) t.stop();
    this.parting?.stop();
    this.parting = null;
    this.offer = null;
    this.hideNotice();
  }

  // ---- for the screen ----

  /** Gmail's own row of a conversation as it was last read, for the screen's copy of it. */
  row(id: ThreadId): HTMLElement | undefined {
    return this.inbox.row(id)?.el;
  }

  /** A number that is another one whenever Gmail drew that row anew or made it say something else: a copy made before is old. 0: no such row. */
  rev(id: ThreadId): number {
    return this.inbox.rev(id);
  }

  /** The view of Gmail's that holds the first page of the inbox, for the frame of the screen's own list. None before it was seen. */
  homeView(): HTMLElement | null {
    return this.inbox.home?.view ?? null;
  }

  /**
   * Gmail is on its inbox or an email of it, or on its way somewhere else
   * with the inbox's list still on show (it keeps the view it had until the
   * next one is in): our screen can stand in Gmail's place.
   */
  atHome(): boolean {
    const h = cleanHash(this.env.hash());
    if (h === 'inbox' || h.startsWith('inbox/')) return true;
    const view = this.view();
    return !!view && isList(view) && pageOf(this.born.get(view) ?? '') !== null;
  }

  /**
   * The email Gmail's reader has on show, as the page stands at this very
   * moment (not as it was last told: while Gmail is on its way somewhere,
   * what it has on show is nobody's word). None once Gmail was told to go
   * back to its list: the email still there is on its way out.
   */
  showing(): ThreadId | null {
    if (this.job?.type === 'close') return null;
    const view = this.view();
    const w = where(view, this.env.hash(), view ? this.born.get(view) : undefined);
    return w.at === 'reader' ? w.id : null;
  }

  /**
   * The user asked for our own screen while Gmail shows a view of its own
   * (a click on a bundle in the panel): Gmail goes to its inbox, as by a
   * click on "Inbox" in its menu. Nothing happens when Gmail is there
   * already.
   */
  goHome(): void {
    if (this.on && !this.atHome()) this.env.go('inbox');
  }

  /** Gmail is being sent to an email or back to its list: what its reader shows is about to change, and a key of Gmail's would act on one email or the other. */
  get moving(): boolean {
    return this.job?.type === 'open' || this.job?.type === 'close';
  }

  /**
   * Bring the inbox up to date when Gmail is next free (the tab is looked
   * at again, some time has passed): Gmail does not keep its list up to
   * date by itself. The first page is loaded afresh, and Gmail's count
   * tells whether more has to be read; when the last read could not tell
   * the whole inbox, all of it is read again.
   */
  freshen(): void {
    if (this.inbox.isKnown()) this.want = true;
    else this.redo = true;
    if (this.on && !this.settling) this.later();
  }

  /** Our own notice says `words`, where Gmail's own stands. What Gmail has up at this moment came before it. */
  showNotice(words: string): void {
    showNotice(this.env.doc, words);
    this.noticed = noticeUp(this.env.doc);
    this.ownNotice = true;
    if (this.on && !this.settling) this.later();
  }

  /** Our own notice goes. */
  hideNotice(): void {
    this.ownNotice = false;
    hideNotice(this.env.doc);
  }

  // ---- the port ----

  near(list: readonly ThreadId[]): boolean {
    const w = this.where();
    if (w.at === 'reader') return list.every((id) => id === w.id);
    if (w.at !== 'list') return false;
    const here = new Set(ids(readRows(w.view, systemNames(this.env.doc))));
    return list.every((id) => here.has(id));
  }

  act(cmd: number, op: Op, list: readonly ThreadId[], _stamp: number): void {
    this.take({ type: 'act', cmd, op, ids: [...list], sent: false, ticking: false });
    this.limit(START_MS);
  }

  undo(cmd: number, of: number): void {
    this.take({ type: 'undo', cmd, of });
  }

  read(list: ListKey, stamp: number): void {
    if (list !== INBOX) return this.take({ type: 'answer', ev: { type: 'rows', list, stamp, rows: [], complete: false, asked: true } });
    this.retry?.();
    this.retry = null;
    this.take({ type: 'read', stamp, phase: 'home', fresh: null, n: 1, to: 0, first: [], total: null, more: [], holes: false, capped: false, rounds: 0, expect: null });
    this.limit(START_MS);
  }

  open(id: ThreadId): void {
    this.take({ type: 'open', id, sent: false });
  }

  close(): void {
    this.take({ type: 'close', sent: false });
  }

  private take(job: Job): void {
    if (this.job) throw new Error('two requests were with Gmail at once');
    this.job = job;
    this.unlimit();
    // Never answered from inside the call itself.
    if (this.settling) this.again = true;
    else this.later();
  }

  // ---- looking ----

  private later(): void {
    this.poll?.();
    this.poll = this.env.after(0, () => {
      this.poll = null;
      this.settle();
    });
  }

  private settle = (): void => {
    if (!this.on) return;
    if (this.settling) {
      this.again = true;
      return;
    }
    this.settling = true;
    try {
      do {
        this.again = false;
        this.step();
        // What there is to say is said once the look is over: whatever it leads the core to ask comes in between two looks.
        while (this.on && this.out.length) this.emit(this.out.shift()!);
        if (this.looked && this.on) {
          this.looked = false;
          this.onLook?.();
        }
      } while (this.again && this.on);
    } finally {
      this.settling = false;
      // Something is on its way, or Gmail is not there yet: look again soon, whatever is noticed meanwhile. (Also
      // when whoever listens failed on something said: the rest is still said, and Gmail is still looked at.)
      // (Gmail's notice is not among its views: nothing tells when it comes or goes. And a Refresh held back for an
      // Undo on offer is pressed once that is gone.)
      const waits = (this.job && !this.asleep) || this.load || !this.watched || this.out.length || this.told.length || this.parting || (this.want && this.offer) || (this.unticks > 0 && this.unticks < UNTICK_LOOKS);
      if (this.on && !this.poll && (waits || this.ownNotice)) {
        this.poll = this.env.after(LOOK_MS, () => {
          this.poll = null;
          this.settle();
        });
      }
    }
  };

  private say(ev: PortEvent): void {
    this.out.push(ev);
  }

  private limit(ms: number): void {
    this.unlimit();
    this.timer = this.env.after(ms, () => {
      this.timer = null;
      this.late = true;
      this.settle();
    });
  }

  private unlimit(): void {
    this.timer?.();
    this.timer = null;
    this.late = false;
  }

  /**
   * The view Gmail has on show. Its views are siblings in one container:
   * once that is the one being watched, the view is looked for among them,
   * and in the whole page only when none of them is on show.
   */
  private view(): HTMLElement | null {
    const box = this.watched;
    if (box && box !== this.env.doc.body && box.isConnected) {
      for (const el of box.children) if (el.getAttribute('role') === 'main') return el as HTMLElement;
    }
    return mainView(this.env.doc);
  }

  /** Where Gmail is. The view on show is taken note of the first time it is seen. */
  private where(): Where {
    const view = this.view();
    const hash = this.env.hash();
    if (view && !this.born.has(view)) this.born.set(view, cleanHash(hash));
    const w = where(view, hash, view ? this.born.get(view) : undefined);
    const sight = w.at === 'reader' ? w.id : null;
    if (view !== this.front || sight !== this.sight) {
      this.front = view;
      this.sight = sight;
      this.looked = true;
    }
    return w;
  }

  private step(): void {
    this.asleep = false;
    const w = this.where();
    this.attach();
    this.look();
    if (this.load?.fresh.done) this.landed();
    this.hear();
    this.tidy(w);
    // Gmail is on its way out of its reader by itself: until it is, nothing else is asked of it.
    if (this.leaves(w)) return;
    const job = this.job;
    if (!job) {
      this.track(w);
      this.idle(w);
    } else if (job.type === 'open') this.opening(job, w);
    else if (job.type === 'close') this.closing(job, w);
    else if (job.type === 'read') this.reading(job, w);
    else if (job.type === 'act') this.acting(job, w);
    else if (job.type === 'undo') this.undoing(job, w);
    else this.over(job.ev);
  }

  /**
   * The container of Gmail's views is watched, and until it is there the
   * whole page: a view has to be seen the moment it comes on show, because
   * the address it came under is what tells which list it is.
   */
  private attach(): void {
    const doc = this.env.doc;
    const lost = !!this.watched && !doc.contains(this.watched);
    const box = this.view()?.parentElement ?? (this.watched && !lost ? null : doc.body);
    if (!box || box === this.watched) return;
    this.unwatch?.();
    this.watched = box;
    this.dirty = true;
    this.unwatch = this.env.watch(box, () => {
      this.dirty = true;
      this.settle();
    });
  }

  /** The request in flight is over: this is its answer. */
  private over(ev: PortEvent): void {
    this.job = null;
    this.unlimit();
    this.say(ev);
    // Gmail is free: what waited for that gets its turn in the same look.
    this.again = true;
  }

  // ---- what Gmail draws ----

  /**
   * Whatever page of the inbox Gmail has on show is read whenever something
   * changed in it, whichever request is in flight: every row Gmail draws
   * is told the core once, as it is drawn. The list is known by the
   * address it first came on show under, so it is read as the inbox's also
   * while Gmail's address is already somewhere else.
   */
  private look(): void {
    const view = this.view();
    if (!view || !isList(view)) return;
    const page = pageOf(this.born.get(view) ?? '');
    if (page === null) return;
    if (!this.dirty && (page === 1 ? this.inbox.home : this.inbox.aside)?.view === view) return;
    this.dirty = false;
    this.looked = true;
    this.witness(this.inbox.read(view, page, this.job?.type === 'read'));
  }

  // ---- Gmail by itself ----

  /** What the reader shows changed with nobody asking: the user's doing, with Gmail's own controls. */
  private track(w: Where): void {
    if (w.at === 'none') {
      // Gmail's address is a list's again with the email still up: it is on its way out (Gmail's own Back button,
      // the browser's). The reading is over now, not when the list is in.
      if (this.shown !== null && pageOf(this.env.hash()) !== null) this.leave();
      return;
    }
    if (w.at === 'away') this.away = true;
    else if (this.away) {
      this.away = false;
      // Whatever happened to the inbox meanwhile was not seen.
      this.redo = true;
    }
    const now = w.at === 'reader' ? w.id : null;
    if (now === this.shown) return;
    this.shown = now;
    if (now !== null) return this.say({ type: 'opened', id: now, asked: false });
    this.leave();
  }

  /** The reader was left with nobody here asking. Back on the list, sooner or later, its kept rows will be behind. */
  private leave(): void {
    this.shown = null;
    this.want = true;
    this.say({ type: 'left' });
  }

  private idle(w: Where): void {
    if (w.at !== 'list') return;
    if (w.page !== 1) {
      // Left on a further page by a read that was cut short: Gmail's list stays on the first.
      this.env.go('inbox');
      return;
    }
    if (!this.inbox.home) return;
    if (this.blocked && refreshButton(w.view) && loadingNotice(this.env.doc)) {
      this.blocked = false;
      this.redo = true;
    }
    if (this.redo) {
      this.redo = false;
      this.want = false;
      return this.inbox.outdated();
    }
    if (this.load || !this.want) return;
    // Refresh takes Gmail's notice away, and its Undo with it (live 2026-12-23): while its Undo for the last change
    // is on offer, the list is left as it is. And while Gmail has yet to answer a change: its notice is on its way.
    // (Pressed before the notice was up, Refresh left it alone the one time that was tried: not built on.)
    if (this.told.length || this.offer) return;
    const fresh = refresh(this.env, w.view, this.settle);
    // Not there to be pressed right now: it stays wanted, and is pressed at a later look.
    if (!fresh) return;
    this.want = false;
    // The stamp is taken as Gmail is asked: what it is told from here on, these rows do not show.
    this.load = { stamp: this.tick(), fresh };
  }

  /** Our own Refresh came back: the first page is fresh, as of the stamp taken when it was pressed. */
  private landed(): void {
    const { stamp, fresh } = this.load!;
    this.load = null;
    // Gmail did not come back, or has another view on show by now (an email that was opened meanwhile): nothing to go by.
    const { home } = this.inbox;
    if (fresh.late || !home || this.view() !== home.view) return;
    this.broken = this.blocked = false;
    this.inbox.loaded(stamp);
    this.say({ type: 'rows', list: INBOX, stamp, rows: facts(home.rows), complete: home.whole, asked: false });
  }

  // ---- open and close ----

  private opening(job: Extract<Job, { type: 'open' }>, w: Where): void {
    if (w.at === 'reader' && w.id === job.id) return this.answerOpen(w, job.sent);
    if (!job.sent) {
      const row = this.inbox.row(job.id);
      // Not a conversation whose row was ever read, or Gmail is somewhere else altogether: it cannot be shown.
      if (!row || w.at === 'away') return this.answerOpen(w, false);
      job.sent = true;
      this.limit(OPEN_MS);
      // By the id Gmail itself writes there, worked out from the conversation's own. By the row's short one Gmail
      // writes its own over it as a new step, and the browser's Back would open the email again: that is the way
      // only for an id of a make nothing can be worked out for. (What Gmail's address says while an email is on show
      // is never kept for the next time: on the way from one email to another it names the one that is not up yet.)
      const to = 'inbox/' + (longId(job.id) ?? row.legacy);
      // From one email to the next the step Gmail is on is written over. From the list a step is added, so that
      // the browser's Back comes back to the list, unless the step Gmail is on is one added for an email before:
      // the tab's history grows by one step, however many emails are read.
      return this.env.go(to, w.at !== 'reader' && !this.env.mine());
    }
    if (pageOf(this.env.hash()) !== null) {
      // Someone sent Gmail back to its list meanwhile (its Back button, the browser's): the reading is over, whichever
      // email was asked for, and from the moment Gmail's address says so. Were it said only once the list is in, the
      // asking could run out in between, and its answer alone would have the email that was up asked for again.
      this.say({ type: 'left' });
      return this.answerOpen(w, true);
    }
    if (!this.late) return;
    // Gmail did not show it. Its address may still name the email while the list is on show: put right.
    if (w.at === 'none' && pageOf(this.env.hash()) === null) this.env.go('inbox');
    this.answerOpen(w, true);
  }

  /** `moved`: Gmail was sent somewhere for it. */
  private answerOpen(w: Where, moved: boolean): void {
    this.shown = w.at === 'reader' ? w.id : null;
    // Back on the list, sooner or later: its kept rows will be behind.
    if (moved) this.want = true;
    this.over({ type: 'opened', id: this.shown, asked: true });
  }

  private closing(job: Extract<Job, { type: 'close' }>, w: Where): void {
    if (w.at === 'list' || w.at === 'away') return this.answerOpen(w, job.sent);
    if (!job.sent) {
      job.sent = true;
      this.limit(BACK_MS);
      // The list is written over the step Gmail is on: the tab's history is as long as it was.
      return this.env.go('inbox');
    }
    if (this.late) this.answerOpen(w, true);
  }

  // ---- changing mail ----

  /**
   * Gmail is told of a change with its own buttons, to the one conversation
   * that is at hand: its row in the list on show, or the email in the
   * reader. The row is looked up by the conversation's id at this very
   * moment, and the button is the one that sets the state asked for: a
   * button that is not there is not pressed (an email that is unread has
   * no "Mark as unread").
   *
   * Nothing is pressed while Gmail's notice for the change before is still
   * to come: were two on their way at once, there would be no telling which
   * change the Undo that comes is for. The wait ends in the very look that
   * finds the notice up, or when its time is over (the change before is
   * then no longer among those told). Where the user takes Gmail meanwhile
   * is told as ever.
   */
  private acting(job: Act, w: Where): void {
    if (this.unheard()) return this.track(w);
    const refuse = (): void => this.over({ type: 'refused', cmd: job.cmd });
    if (w.at === 'away') {
      // Gmail shows something else, and is left there: it is told when the inbox is back.
      if (this.late || !this.timer) this.limit(START_MS);
      this.asleep = true;
      return;
    }
    if (w.at === 'none') {
      if (this.late) refuse();
      return;
    }
    const button = buttonFor(job.op);
    const [id] = job.ids;
    if (!button || id === undefined) return refuse();
    // (Several are rows of the list, whichever email is up.)
    const several = job.ids.length > 1;
    if (w.at === 'reader') {
      if (several || w.id !== id) {
        // An email is still up in Gmail's reader that nobody is reading any more (or this would not be asked): the
        // row is in the list.
        if (this.late) return refuse();
        if (job.sent) return;
        job.sent = true;
        this.limit(BACK_MS);
        return this.env.go('inbox');
      }
      const b = readerButton(this.env.doc, button);
      if (!b) return refuse();
      press(b);
      if (job.op.type === 'archive') this.inbox.takenOutUnseen(id);
      const t = this.tell(job.cmd, job.op, job.ids, false);
      if (parts(job.op)) this.part(id, t);
      return;
    }
    if (this.shown !== null) {
      // Gmail's reader was left for the list: said as it is, not as the user's doing.
      this.shown = null;
      this.want = true;
      this.say({ type: 'opened', id: null, asked: false });
    }
    if (several) return this.actingOnSeveral(job, w.view, button);
    // Ticks of a change before that Gmail does not take off (`tidy` tries at every look): rather not made at all than
    // made to those rows too.
    if (this.standing(w.view)) {
      if (this.unticks >= UNTICK_LOOKS) refuse();
      return;
    }
    const row = readRows(w.view, systemNames(this.env.doc)).find((r) => r.id === id);
    const b = row && rowButton(row.el, button);
    if (!b) return refuse();
    tap(b);
    if (job.op.type === 'archive') this.inbox.takenOut([row]);
    this.tell(job.cmd, job.op, job.ids, false);
  }

  /**
   * A change to several conversations goes the way a user of Gmail's would
   * make it, so that Gmail has one notice with one Undo for all of them:
   * exactly their rows are ticked in the list on show, and the toolbar's
   * button is pressed once. Every one of them has to be a row of that
   * list, one that does not say so already (as with a row's own button):
   * else nothing is ticked at all. Ticks that are not for this change go
   * first. The button is pressed in the very look that found the ticks
   * right and the button there. Until then it is all looked at again.
   */
  private actingOnSeveral(job: Act, view: HTMLElement, button: ButtonAct): void {
    const wanted = new Set(job.ids);
    const targets = (): Row[] => readRows(view, systemNames(this.env.doc)).filter((r) => wanted.has(r.id));
    const rows = targets();
    if (rows.length !== wanted.size || rows.some((r) => !rowButton(r.el, button))) return this.over({ type: 'refused', cmd: job.cmd });
    if (!job.ticking) {
      job.ticking = true;
      this.limit(TICK_MS);
    }
    const strays = (els: ReadonlySet<HTMLElement>): HTMLElement[] => rowEls(view).filter((el) => !els.has(el) && isTicked(el));
    const mine = new Set(rows.map((r) => r.el));
    for (const el of strays(mine)) this.untick(el);
    for (const r of rows) {
      this.owed.add(r.id);
      const box = isTicked(r.el) ? null : tickBox(r.el);
      if (box) tap(box);
    }
    // As Gmail has it now: its rows may be other ones by the time it has taken the clicks.
    const now = targets();
    const right = now.length === wanted.size && now.every((r) => isTicked(r.el)) && !strays(new Set(now.map((r) => r.el))).length;
    const b = right ? listButton(view, button) : null;
    if (!b) {
      if (this.late) this.over({ type: 'refused', cmd: job.cmd });
      return;
    }
    press(b);
    if (job.op.type === 'archive') this.inbox.takenOut(now);
    this.tell(job.cmd, job.op, job.ids, false);
  }

  private untick(el: HTMLElement): void {
    const box = isTicked(el) ? tickBox(el) : null;
    if (box) tap(box);
  }

  /**
   * No tick of ours stays in Gmail's list: it would take Refresh away, and
   * be part of whatever is done to ticked rows next. The ticks stand while
   * a change is being made with them, and until Gmail has shown that it
   * made it (or its time for that is up). They go before that when the
   * list is being left: that is the last there is to see of it. A
   * conversation that is not on the page is kept in mind: Gmail's Undo
   * brings its row back ticked, also when the user presses it.
   */
  private tidy(w: Where): void {
    const job = this.job?.type === 'act' ? this.job : null;
    if (w.at !== 'list' && job) job.ticking = false;
    if (!this.owed.size) return;
    const view = this.view();
    const { home, aside } = this.inbox;
    const rows = home?.view === view ? home?.rows : aside?.view === view ? aside?.rows : undefined;
    if (w.at === 'list' && (job?.ticking || this.ticked())) return;
    let left = false;
    for (const r of rows ?? []) {
      if (!this.owed.has(r.id)) continue;
      this.untick(r.el);
      if (isTicked(r.el)) left = true;
      // (A row Gmail has yet to take out, or may still draw anew for an Undo, can come back ticked.)
      else if (!this.inbox.isBehind(r.id) && !this.told.some((t) => t.ids.includes(r.id))) this.owed.delete(r.id);
    }
    this.unticks = left ? this.unticks + 1 : 0;
  }

  /** A tick of our making stands on a row of this list. */
  private standing(view: HTMLElement): boolean {
    return this.owed.size > 0 && readRows(view, systemNames(this.env.doc)).some((r) => this.owed.has(r.id) && isTicked(r.el));
  }

  /** A change of several was told, and Gmail has yet to show that it made it: the ticks it was told with stand. */
  private ticked(): boolean {
    return this.told.some((t) => t.ids.length > 1 && !t.said);
  }

  /**
   * Gmail's own Undo is pressed for the command `of`: only the one offer
   * that was seen to come for that command. (An offer is known only while
   * it is on show and nothing else was told Gmail since: `hear`, at this
   * very look, and `tell`.) Asked for before Gmail's notice for that
   * command is up, it is waited for, for as long as that notice may still
   * come.
   */
  private undoing(job: Extract<Job, { type: 'undo' }>, w: Where): void {
    const o = this.offer;
    if (!o || o.cmd !== job.of) {
      // Gmail's notice for that change may still be on its way, and its Undo with it (z is often pressed before
      // the notice is up): it is waited for. Once the time for it is up the change is no longer among those
      // told, and that is looked at here again. Where the user takes Gmail meanwhile is told as ever.
      if (this.unheard()?.cmd === job.of) return this.track(w);
      return this.over({ type: 'refused', cmd: job.cmd });
    }
    tap(o.link);
    if (o.ids.length > 1) for (const id of o.ids) this.owed.add(id);
    this.tell(job.cmd, inverse(o.op), o.ids, true);
  }

  /** Gmail was told, at this very moment: said before anything that shows what the change did. */
  private tell(cmd: number, op: Op, list: readonly ThreadId[], undone: boolean): Told {
    const t: Told = { cmd, op, ids: [...list], seen: new Set(), undone, said: false, stop: () => {} };
    t.stop = this.env.after(HEARD_MS, () => {
      // Its time is up: nothing showed that Gmail made the change.
      this.told = this.told.filter((x) => x !== t);
      if (!t.said) this.say({ type: 'silent', cmd });
      this.settle();
    });
    this.told.push(t);
    // Gmail's Undo is for the last thing it was told: the offer that was known is no longer one to press.
    this.offer = null;
    if (op.type === 'inbox') this.inbox.comingBack(t.ids);
    this.over({ type: 'told', cmd });
    return t;
  }

  /** The change whose notice, with Gmail's Undo for it, is still to come. There is one at most: the next is not told before (`acting`). */
  private unheard(): Told | undefined {
    return this.told.find((t) => !t.undone);
  }

  /**
   * What Gmail answers to the changes it was told of: its notice, and what
   * its rows have shown since. An Undo that comes on offer is for the one
   * change that waits for it. When none does, it is for nothing told here.
   */
  private hear(): void {
    this.heed();
    const link = undoLink(this.env.doc);
    if (this.offer && this.offer.link !== link) this.offer = null;
    if (link !== this.link) {
      this.link = link;
      const t = this.unheard();
      if (link && t) {
        this.offer = { cmd: t.cmd, op: t.op, ids: t.ids, link };
        this.forget(t);
        this.say({ type: 'acked', cmd: t.cmd, undo: true });
      }
    }
    // Gmail's notice with no Undo in it, after its Undo was pressed: "Action undone." It is for the last Undo that was
    // pressed: one pressed before that was answered before the change in between had its notice, or not at all.
    const plain = !link && !!notice(this.env.doc);
    const last = this.told.filter((t) => t.undone).pop();
    for (const t of this.told) {
      if (t.said || !(t.ids.every((id) => t.seen.has(id)) || (t === last && plain))) continue;
      t.said = true;
      this.say({ type: 'acked', cmd: t.cmd, undo: false });
    }
  }

  /** A notice of Gmail's own that was not there at the last look: the screen is told. */
  private heed(): void {
    const was = this.noticed;
    this.noticed = noticeUp(this.env.doc);
    if (isNewNotice(was, this.noticed)) this.onNotice?.();
  }

  /**
   * Rows Gmail drew anew, and conversations it took out of the inbox: what
   * they show of the changes Gmail was told of.
   */
  private witness({ news, gone }: Drawn): void {
    for (const t of this.told) {
      if (t.said) continue;
      for (const r of news) if (t.ids.includes(r.id) && verdict(t.op, r.facts) === true) t.seen.add(r.id);
      // Taken out of the inbox: that says "archived", and nothing more.
      if (t.op.type === 'archive') for (const id of gone) if (t.ids.includes(id)) t.seen.add(id);
    }
  }

  private forget(t: Told): void {
    t.stop();
    this.told = this.told.filter((x) => x !== t);
  }

  /** Gmail was told to archive the email in its reader, or to mark it unread: it will leave the reader by itself. */
  private part(id: ThreadId, told: Told): void {
    this.parting?.stop();
    const p = {
      id,
      told,
      late: false,
      stop: this.env.after(PART_MS, () => {
        p.late = true;
        this.settle();
      }),
    };
    this.parting = p;
  }

  /**
   * Gmail is still on its way out of its reader, where it goes by itself
   * after a change to the email in it (to its list, or to the next email
   * where the user has set it so). Its own step and one of ours would
   * cross: nothing is asked of it until it is there. That it left is said
   * as Gmail's own doing, not as the user's: the reading is not over.
   */
  private leaves(w: Where): boolean {
    const p = this.parting;
    if (!p) return false;
    const left = w.at === 'list' || w.at === 'away' || (w.at === 'reader' && w.id !== p.id);
    if (!left && !p.late) return true;
    p.stop();
    this.parting = null;
    if (!left) return false;
    // Gmail leaves the email by itself only when it took the press. (Somewhere else altogether: that was the user.)
    if (w.at !== 'away' && !p.told.said && this.told.includes(p.told)) {
      p.told.said = true;
      this.say({ type: 'acked', cmd: p.told.cmd, undo: false });
    }
    if (this.shown !== p.id) return false;
    this.shown = w.at === 'reader' ? w.id : null;
    // Back on the list, sooner or later: its kept rows will be behind.
    this.want = true;
    this.say({ type: 'opened', id: this.shown, asked: false });
    return false;
  }

  // ---- reading the inbox ----

  private reading(job: Scan, w: Where): void {
    // Sent somewhere by someone else while the pages were gone through: the read ends with what it has.
    if (job.expect !== null && cleanHash(this.env.hash()) !== job.expect) return this.cut(job, true);
    const { home } = this.inbox;
    switch (job.phase) {
      case 'home':
        return this.toHome(job, w);
      case 'fresh':
      case 'last': {
        if (!job.fresh?.done) return;
        if (w.at !== 'list' || w.page !== 1 || !home) {
          // The list is not on show at this very moment: it gets a little time to be.
          if (this.late) return this.cut(job, true);
          if (!this.timer) this.limit(BACK_MS);
          return;
        }
        this.unlimit();
        const late = job.fresh.late;
        job.fresh = null;
        if (!late) {
          this.inbox.loaded(job.stamp);
          this.broken = this.blocked = false;
        } else if (job.phase === 'fresh') {
          // Gmail did not come back from Refresh: nothing on show is known to be fresh. Once more in a while.
          this.retryLater();
          return this.cut(job, false);
        } else job.holes = true;
        return job.phase === 'fresh' ? this.first(job, w.view, home) : this.last(job, w.view, home);
      }
      case 'page':
        return this.onPage(job, w);
      case 'back':
        if (w.at === 'list' && w.page === 1) return this.press(job, w.view, 'last');
        if (this.late) this.cut(job, true);
        return;
    }
  }

  /** Before anything: Gmail's first page of the inbox on show, the reader left. */
  private toHome(job: Scan, w: Where): void {
    // A Refresh of our own comes to its end first: its rows are not this read's.
    if (this.load) return;
    // Gmail has no Refresh while rows are ticked: the ticks of a change just told go first.
    if (w.at === 'list' && this.owed.size && !this.late && (this.ticked() || (this.unticks > 0 && this.unticks < UNTICK_LOOKS))) return;
    if (w.at === 'away') {
      // Gmail shows something else, and is left there: the read goes on when the inbox is back.
      if (this.late || !this.timer) this.limit(START_MS);
      this.asleep = true;
      return;
    }
    if (w.at === 'list' && w.page === 1) {
      if (this.shown !== null) {
        // Gmail's reader is left for the list: said as it is, not as the user's doing.
        this.shown = null;
        this.say({ type: 'opened', id: null, asked: false });
      }
      return this.press(job, w.view, 'fresh');
    }
    if (this.late) {
      // Gmail's inbox did not come. When it does, it is read.
      this.broken = true;
      return this.cut(job, true);
    }
    if (this.view()) this.env.go('inbox');
  }

  private press(job: Scan, view: HTMLElement, phase: 'fresh' | 'last'): void {
    this.unlimit();
    job.fresh = refresh(this.env, view, this.settle);
    job.phase = phase;
    job.expect = 'inbox';
    if (job.fresh) return;
    // No Refresh to press, or no way to tell when it is done: nothing fresh can be had from this page. Once more
    // when Refresh is there again, and in a while.
    this.broken = this.blocked = true;
    this.retryLater();
    this.cut(job, false);
  }

  /** The first page, fresh. */
  private first(job: Scan, view: HTMLElement, home: Readonly<Home>): void {
    const p = pagerOf(view);
    if (p?.total == null || p.to >= p.total) return this.finish(job, ids(home.rows), !job.holes && home.whole);
    // More pages follow: this one goes to the screen already.
    this.say({ type: 'rows', list: INBOX, stamp: job.stamp, rows: facts(home.rows), complete: false, asked: false });
    this.round(job, home.rows, p.total, p.to);
  }

  /** The further pages are gone through, from the second. */
  private round(job: Scan, first: Row[], total: number, to: number): void {
    job.first = first;
    job.total = total;
    job.more = [];
    job.rounds++;
    this.toPage(job, 2, to);
  }

  private toPage(job: Scan, n: number, to: number): void {
    job.phase = 'page';
    job.n = n;
    job.to = to;
    job.expect = pageHash(n);
    this.limit(PAGE_MS);
    this.env.go(job.expect);
  }

  private onPage(job: Scan, w: Where): void {
    const { aside } = this.inbox;
    if (w.at === 'list' && w.page === job.n && aside?.view === w.view) {
      const p = pagerOf(w.view);
      const rows = aside.rows;
      // The page is in when its rows go on where the last page ended, or when it says that nothing is on it.
      if (p ? p.from > job.to && rows.length > 0 : rows.length === 0 && !!w.view.querySelector('td.TC')) {
        job.more.push(...ids(rows));
        // A page with fewer rows than the first has is the last. After a full one Gmail's count says whether more
        // follow, and on a page just loaded that count may be an old one: the larger of it and the first page's decides.
        if (p && rows.length >= job.first.length && p.to < Math.max(p.total ?? 0, job.total ?? 0)) {
          if (job.n < MAX_PAGES) return this.toPage(job, job.n + 1, p.to);
          job.holes = job.capped = true;
        }
        return this.toBack(job);
      }
    }
    if (!this.late) return;
    job.holes = true;
    this.toBack(job);
  }

  private toBack(job: Scan): void {
    job.phase = 'back';
    job.expect = 'inbox';
    this.limit(BACK_MS);
    this.env.go('inbox');
  }

  /**
   * Back on the first page, fresh again. While the further pages were read
   * mail may have come in or gone out. Mail coming in only pushes rows
   * down: a row is then read twice, never missed. Mail going out pulls
   * rows up, from a page not read yet into one that was: that row is
   * missed. So the pages tell the whole inbox only when nothing came into
   * the first page or left it meanwhile, Gmail counts as many as before,
   * and the pages add up to that count. Otherwise they are gone through
   * once more.
   */
  private last(job: Scan, view: HTMLElement, home: Readonly<Home>): void {
    const rows = home.rows;
    // The inbox fits on one page by now: that page is all of it.
    if (!job.holes && home.whole) return this.finish(job, ids(rows), true);
    const p = pagerOf(view);
    const still = p?.total != null && p.total === job.total && rows.length === job.first.length && rows.every((r, i) => r.id === job.first[i]!.id);
    // No longer on the first page and not taken out of its middle: pushed to the next page, as far as anyone can tell.
    const out = new Set(diff(job.first, rows).gone);
    const all = [...new Set([...ids(rows), ...ids(job.first), ...job.more])].filter((id) => !out.has(id));
    const complete = !job.holes && still && all.length === p!.total;
    if (!complete && !job.holes && job.rounds < 2 && p?.total != null && p.to < p.total) return this.round(job, rows, p.total, p.to);
    this.finish(job, all, complete);
  }

  private finish(job: Scan, all: ThreadId[], complete: boolean): void {
    this.inbox.known(complete ? all : null, this.shown);
    // Whatever was to be caught up with, this read did.
    this.redo = this.want = this.away = false;
    if (complete) this.tries = 0;
    else if (!job.capped) this.retryLater();
    this.answer(job, all, complete);
  }

  /** Not the whole inbox, for now: it is read once more in a while. */
  private retryLater(): void {
    if (this.tries >= MAX_RETRIES) return;
    this.retry?.();
    this.retry = this.env.after(RETRY_MS << this.tries++, () => {
      this.retry = null;
      this.redo = true;
      this.settle();
    });
  }

  /**
   * The read ends early, with the rows it has. `redo`: it was only cut
   * short, and the inbox is read again when Gmail is back on it.
   */
  private cut(job: Scan, redo: boolean): void {
    job.fresh?.stop();
    if (redo && this.tries++ < MAX_RETRIES) this.redo = true;
    this.answer(job, [...new Set([...ids(job.first), ...job.more])], false);
  }

  /** Each conversation as it was last read, wherever that was. */
  private answer(job: Scan, all: readonly ThreadId[], complete: boolean): void {
    const rows = this.inbox.facts(all);
    this.over({ type: 'rows', list: INBOX, stamp: job.stamp, rows, complete: complete && rows.length === all.length, asked: true });
  }
}
