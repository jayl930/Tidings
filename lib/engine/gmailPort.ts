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
 * - Only the first page of the inbox is kept by Gmail, and it is not kept
 *   up to date: while an email or another page is on show it does not
 *   change at all, and a change made elsewhere did not reach it in half a
 *   minute. Gmail's own Refresh button brings it up to date in under a
 *   second, and its "Loading…" notice going away says when. So rows count
 *   as fresh only right after Refresh, or on a page just loaded.
 * - A further page ('inbox/p2') is loaded anew every time, 1-2s.
 * - Gmail's count of the inbox is not always right on a page just loaded:
 *   it is used to find out that something is missing, never as proof.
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
 * - Left for another list right after the press, Gmail makes the change all
 *   the same, and its notice stays with its Undo. Once the rows then stood
 *   in the kept list as before, ticked, though the notice said they were
 *   archived (live 2026-12-24): the notice is what counts, such a row tells
 *   nothing (`behind`), and its tick is taken off.
 * - Taken back with Gmail's Undo while its reader is up, a conversation is
 *   not put back into the kept list until that is on show again: it was
 *   still missing 5s later, and there 163ms after the reader was closed
 *   (live 2026-12-24). That it is missing until then is no news
 *   (`returning`).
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
import { INBOX, type Facts, type ListKey, type Op, type ThreadId } from '../core/types';
import { cleanHash, isList, isTicked, listButton, loadingNotice, mainView, notice, pageHash, pageOf, pagerOf, readerButton, readRows, refreshButton, rowButton, rowEls, showsLoading, systemNames, tickBox, undoLink, where, type ButtonAct, type Row, type Where } from './dom';
import type { Env } from './env';
import { hideNotice, isNewNotice, noticeUp, showNotice, type NoticeUp } from './notice';
import { press, tap } from './press';
import { longId } from './token';

/** How long Gmail gets to show an email asked for by its id (0.15-0.2s, 1.5s the first time) before it counts as not shown. */
export const OPEN_MS = 10_000;
/** How long it gets to bring its list back (0.1-0.4s). */
export const BACK_MS = 5_000;
/** How long it gets to load a further page of the inbox (1-2s). */
export const PAGE_MS = 8_000;
/** How long Refresh gets from the press until Gmail's "Loading…" is gone again (0.6-0.9s). */
export const REFRESH_MS = 6_000;
/** How long Gmail gets to be there at all, before a read of the inbox is given up. */
export const START_MS = 30_000;
/** While a request is with Gmail, it is looked at this often whatever else is noticed. */
export const LOOK_MS = 100;
/** Gmail's count and its rows move a moment apart: a difference between them counts once it has stood this long. */
export const DOUBT_MS = 1_000;
/** How long Gmail's count has to stand before a page that looks like the whole inbox is taken for it, where rows left that page with no telling why: the count moves a moment apart from the rows. Less than DOUBT_MS. */
export const SETTLE_MS = 300;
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
/** How many rows of conversations that left the inbox are kept, for the screen to show one that is brought back. */
export const KEPT_LEFT = 200;

/** A press of Gmail's Refresh on its way. */
interface Fresh {
  done: boolean;
  /** Gmail did not come back in time: the rows are as they were. */
  late: boolean;
  stop(): void;
}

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

/** The first page of the inbox as it was last read. */
interface Home {
  view: HTMLElement;
  rows: Row[];
  /** The stamp of the load the rows are from. 0: Gmail's own, before anything was asked of it. */
  stamp: number;
  /** The page holds the whole inbox. */
  whole: boolean;
}

const facts = (rows: readonly Row[]): Facts[] => rows.map((r) => r.facts);
const ids = (rows: readonly Row[]): ThreadId[] => rows.map((r) => r.id);
const same = (a: Facts, b: Facts): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * What changed between two readings of the first page of the inbox.
 * - news: rows Gmail drew anew: a row of its own that was not there, one
 *   that says something else, one put above rows it stood below.
 * - gone: conversations Gmail took out of the inbox. A row that is no
 *   longer on the page was taken out when a row that stood below it is
 *   still in its place (mail coming in above pushes rows off the end of
 *   the page, never out of its middle).
 * - lost: no longer on the page, and the two readings cannot tell which:
 *   the rows that left the page's end. (A page that holds the whole inbox
 *   tells more: `left`.)
 */
export function diff(was: readonly Row[], now: readonly Row[]): { news: Row[]; gone: ThreadId[]; lost: ThreadId[]; changed: boolean } {
  const before = new Map(was.map((r) => [r.id, r]));
  const at = new Map(now.map((r, i) => [r.id, i]));
  // In place: still Gmail's same row, and not above a row it stood below.
  const inPlace = new Set<ThreadId>();
  let top = -1;
  for (const r of was) {
    const i = at.get(r.id);
    if (i === undefined || now[i]!.el !== r.el || i < top) continue;
    inPlace.add(r.id);
    top = i;
  }
  const news = now.filter((r) => !inPlace.has(r.id) || !same(before.get(r.id)!.facts, r.facts));
  const last = was.reduce((to, r, i) => (inPlace.has(r.id) ? i : to), -1);
  const gone: ThreadId[] = [];
  const lost: ThreadId[] = [];
  was.forEach((r, i) => {
    if (!at.has(r.id)) (i < last ? gone : lost).push(r.id);
  });
  const changed = news.length > 0 || was.length !== now.length || was.some((r, i) => now[i]!.id !== r.id);
  return { news, gone, lost, changed };
}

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
  private home: Home | null = null;
  /** A further page of the inbox on show, as it was last read. */
  private aside: { view: HTMLElement; rows: Row[] } | null = null;
  /** A Refresh of our own on its way, and the stamp its rows will carry. */
  private load: { stamp: number; fresh: Fresh } | null = null;
  /** Conversations that left the first page, pushed off its end or taken out of the inbox: which, the count will tell. */
  private unsure = new Set<ThreadId>();
  /** The count under which the page looked like the whole inbox while some had left it so, and whether it has stood long enough since. */
  private stood: { total: number | null; due: boolean; stop(): void } | null = null;
  /** Every conversation's row as it was last read: its ids, and Gmail's own row for the screen's copy. */
  private store = new Map<ThreadId, Row>();
  /** Conversations that left the inbox whose row is still kept, the first to leave first. */
  private attic = new Set<ThreadId>();
  /** A number for each conversation's row, a new one each time it was seen drawn anew or saying something else. */
  private revs = new Map<ThreadId, number>();
  private drawn = 0;
  /** The words of each row as they were last read: a row can say something else with nothing the core goes by changed (its preview, its date). */
  private words = new Map<ThreadId, string>();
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
  /** The conversations of the inbox, going by the last full read and what Gmail drew since. Null: not known. */
  private inbox: Set<ThreadId> | null = null;
  /** The email the core was last told the reader shows. */
  private shown: ThreadId | null = null;
  /** The first page is to be loaded afresh once Gmail is free: its kept rows are not kept up to date. */
  private want = false;
  /** The inbox is to be read again: a read was cut short, or Gmail was somewhere else for a while. */
  private redo = false;
  private away = false;
  /** Gmail's count differs from the conversations known: waiting to see whether it stays so. */
  private doubt: (() => void) | null = null;
  private doubted = false;
  private staleSaid = false;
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
  /**
   * Rows of conversations Gmail was told to take out of the inbox, as they
   * stood then. Such a row can still stand for a moment, even change what
   * it says (an email read a moment ago turns read in the list), and when
   * Gmail was told through its reader the list was not even on show: back
   * on show it is behind. The row tells nothing until Gmail has taken it
   * out, drawn it anew, or loaded the list afresh.
   */
  private behind = new Map<ThreadId, HTMLElement>();
  /**
   * Conversations Gmail was told to bring back into the inbox, whose row it
   * has not been seen to put back since. The list may have been read last
   * before their rows left it (Gmail's reader came up at that moment), so
   * that they are first missed long after the Undo: that is the change that
   * was taken back, not the conversation leaving. That such a row is missing
   * tells nothing until Gmail has drawn it anew or loaded the list afresh.
   */
  private returning = new Set<ThreadId>();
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
  ) {}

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
    for (const view of [this.home?.view, this.aside?.view]) {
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
    this.undoubt();
    this.retry?.();
    this.retry = null;
    for (const t of this.told.splice(0)) t.stop();
    this.parting?.stop();
    this.parting = null;
    this.offer = null;
    this.behind.clear();
    this.returning.clear();
    this.hideNotice();
    this.stood?.stop();
    this.stood = null;
  }

  // ---- for the screen ----

  /** Gmail's own row of a conversation as it was last read, for the screen's copy of it. */
  row(id: ThreadId): HTMLElement | undefined {
    return this.store.get(id)?.el;
  }

  /** A number that is another one whenever Gmail drew that row anew or made it say something else: a copy made before is old. 0: no such row. */
  rev(id: ThreadId): number {
    return this.revs.get(id) ?? 0;
  }

  /** The view of Gmail's that holds the first page of the inbox, for the frame of the screen's own list. None before it was seen. */
  homeView(): HTMLElement | null {
    return this.home?.view ?? null;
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
    if (this.inbox) this.want = true;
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
    if (!this.dirty && (page === 1 ? this.home?.view : this.aside?.view) === view) return;
    this.dirty = false;
    this.looked = true;
    const rows = readRows(view, systemNames(this.env.doc));
    for (const r of rows) {
      const old = this.store.get(r.id);
      const words = r.el.textContent ?? '';
      if (!old || old.el !== r.el || !same(old.facts, r.facts) || this.words.get(r.id) !== words) this.revs.set(r.id, ++this.drawn);
      this.words.set(r.id, words);
      this.store.set(r.id, r);
    }
    if (page === 1) this.firstPage(view, rows);
    else this.further(view, rows);
  }

  /** The first page as it stands. The very first time: as Gmail has it, on our screen before anything is asked of Gmail. */
  private firstPage(view: HTMLElement, rows: Row[]): void {
    const whole = this.whole(view, rows);
    const home = this.home;
    if (!home) {
      this.home = { view, rows, stamp: 0, whole };
      this.say({ type: 'page', list: INBOX, stamp: 0, rows: facts(rows), complete: whole });
      return;
    }
    // (Which of the rows that left the page's end were taken out is for `left` to say.)
    const d = diff(home.rows, rows);
    const missed = (id: ThreadId): boolean => !this.returning.has(id);
    const gone = this.left(view, rows, whole, { gone: d.gone.filter(missed), lost: d.lost.filter(missed) });
    // A row that still stands as it stood when Gmail was told to take its conversation out is not news, whatever it says.
    const here = new Map(rows.map((r) => [r.id, r.el]));
    for (const [id, el] of this.behind) if (here.get(id) !== el) this.behind.delete(id);
    const news = d.news.filter((r) => !this.behind.has(r.id));
    for (const r of news) this.returning.delete(r.id);
    this.witness(news, gone);
    if (d.changed || (whole && !home.whole)) {
      this.say({ type: 'page', list: INBOX, stamp: home.stamp, rows: facts(rows), complete: whole });
      if (news.length) this.say({ type: 'news', list: INBOX, rows: facts(news) });
    }
    this.home = { view, rows, stamp: home.stamp, whole };
    if (gone.length) this.say({ type: 'gone', ids: gone });
    if (this.inbox) {
      for (const r of news) this.inbox.add(r.id);
      for (const id of gone) this.inbox.delete(id);
    }
    this.count(view);
  }

  /** A further page: the rows Gmail drew since it was last read. On a page that has just come, all of them. */
  private further(view: HTMLElement, rows: Row[]): void {
    const was = new Map((this.aside?.view === view ? this.aside.rows : []).map((r) => [r.id, r]));
    const news = rows.filter((r) => {
      const old = was.get(r.id);
      return (!old || old.el !== r.el || !same(old.facts, r.facts)) && this.behind.get(r.id) !== r.el;
    });
    this.aside = { view, rows };
    if (!news.length) return;
    this.witness(news, []);
    this.say({ type: 'news', list: INBOX, rows: facts(news) });
    if (this.inbox) for (const r of news) this.inbox.add(r.id);
  }

  /** The page holds the whole inbox: Gmail's count says so, and the rows add up to it. */
  private whole(view: HTMLElement, rows: readonly Row[]): boolean {
    const p = pagerOf(view);
    if (!p) return rows.length === 0 && !!view.querySelector('td.TC');
    return p.from === 1 && p.total !== null && p.to === p.total && rows.length === p.total;
  }

  /**
   * The conversations Gmail took out of the inbox, going by a new reading
   * of the first page. Those that left the page with no telling why are
   * kept in mind (also a row Gmail was just told to take out: the press
   * may not have been taken, and mail that came in above may have pushed
   * the row off the page at that very moment). Once the page holds the
   * whole inbox, they were not pushed anywhere. That rests on Gmail's
   * count, which moves a moment apart from its rows: a full page of new
   * rows under the count of before looks like the whole inbox too. So the
   * count is believed once it has stood for a while.
   */
  private left(view: HTMLElement, rows: readonly Row[], whole: boolean, d: { gone: ThreadId[]; lost: ThreadId[] }): ThreadId[] {
    for (const r of rows) this.unsure.delete(r.id);
    for (const id of d.lost) this.unsure.add(id);
    const total = pagerOf(view)?.total ?? null;
    if (this.stood && (!whole || !this.unsure.size || this.stood.total !== total)) {
      this.stood.stop();
      this.stood = null;
    }
    if (!whole || !this.unsure.size) return d.gone;
    if (!this.stood) {
      const stood = {
        total,
        due: false,
        stop: this.env.after(SETTLE_MS, () => {
          stood.due = true;
          // Looked at once more, as things stand then.
          this.dirty = true;
          this.settle();
        }),
      };
      this.stood = stood;
    }
    if (!this.stood.due) return d.gone;
    this.stood = null;
    const gone = [...new Set([...d.gone, ...this.unsure])];
    this.unsure.clear();
    return gone;
  }

  /**
   * Our own account of the inbox against Gmail's count. When they differ
   * and stay so, something happened that the rows on show cannot tell (on
   * another page, or at the page's end): the inbox has to be read again.
   */
  private count(view: HTMLElement): void {
    const total = pagerOf(view)?.total ?? (view.querySelector('td.TC') ? 0 : null);
    const differs = !!this.inbox && total !== null && total !== this.inbox.size;
    // While the inbox is being read anyway, there is nothing to ask for.
    if (!differs || this.staleSaid || this.job?.type === 'read') return this.undoubt();
    if (this.doubted) {
      this.doubted = false;
      this.staleSaid = true;
      return this.say({ type: 'stale' });
    }
    this.doubt ??= this.env.after(DOUBT_MS, () => {
      this.doubt = null;
      this.doubted = true;
      // Counted once more, as things stand then.
      this.dirty = true;
      this.settle();
    });
  }

  private undoubt(): void {
    this.doubt?.();
    this.doubt = null;
    this.doubted = false;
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
    if (!this.home) return;
    if (this.blocked && refreshButton(w.view) && loadingNotice(this.env.doc)) {
      this.blocked = false;
      this.redo = true;
    }
    if (this.redo) {
      this.redo = false;
      this.want = false;
      this.staleSaid = true;
      return this.say({ type: 'stale' });
    }
    if (this.load || !this.want) return;
    // Refresh takes Gmail's notice away, and its Undo with it (live 2026-12-23): while its Undo for the last change
    // is on offer, the list is left as it is. And while Gmail has yet to answer a change: its notice is on its way.
    // (Pressed before the notice was up, Refresh left it alone the one time that was tried: not built on.)
    if (this.told.length || this.offer) return;
    const fresh = this.refresh(w.view);
    // Not there to be pressed right now: it stays wanted, and is pressed at a later look.
    if (!fresh) return;
    this.want = false;
    // The stamp is taken as Gmail is asked: what it is told from here on, these rows do not show.
    this.load = { stamp: this.tick(), fresh };
  }

  // ---- Refresh ----

  /**
   * Press Gmail's Refresh over the list, and know when the list is up to
   * date: when Gmail's "Loading…" notice has gone away again after the
   * press. None when Refresh is not there to be pressed, or the notice is
   * not there to go by.
   */
  private refresh(view: HTMLElement): Fresh | null {
    const button = refreshButton(view);
    const notice = loadingNotice(this.env.doc);
    if (!button || !notice) return null;
    const stops: (() => void)[] = [];
    const fresh: Fresh = {
      done: false,
      late: false,
      stop: () => {
        for (const s of stops.splice(0)) s();
      },
    };
    const end = (late: boolean) => {
      if (fresh.done) return;
      fresh.stop();
      fresh.done = true;
      fresh.late = late;
      this.settle();
    };
    // Gmail is loading something as it is: a press now would be ignored. Ours goes once that is over.
    let pressed = !showsLoading(notice.getAttribute('class'));
    stops.push(
      this.env.attr(notice, 'class', (was) => {
        // Only the notice going away counts: that it comes says nothing.
        if (!showsLoading(was)) return;
        if (pressed) return end(false);
        pressed = true;
        press(button);
      }),
      this.env.after(REFRESH_MS, () => end(true)),
    );
    if (pressed) press(button);
    return fresh;
  }

  /** Our own Refresh came back: the first page is fresh, as of the stamp taken when it was pressed. */
  private landed(): void {
    const { stamp, fresh } = this.load!;
    this.load = null;
    // Gmail did not come back, or has another view on show by now (an email that was opened meanwhile): nothing to go by.
    if (fresh.late || !this.home || this.view() !== this.home.view) return;
    this.home.stamp = stamp;
    this.broken = this.blocked = false;
    // Loaded afresh: every row is as Gmail has it.
    this.behind.clear();
    this.returning.clear();
    this.say({ type: 'rows', list: INBOX, stamp, rows: facts(this.home.rows), complete: this.home.whole, asked: false });
  }

  // ---- open and close ----

  private opening(job: Extract<Job, { type: 'open' }>, w: Where): void {
    if (w.at === 'reader' && w.id === job.id) return this.answerOpen(w, job.sent);
    if (!job.sent) {
      const row = this.store.get(job.id);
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
      const row = this.home?.rows.find((r) => r.id === id);
      if (row && job.op.type === 'archive') this.behind.set(id, row.el);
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
    if (job.op.type === 'archive') this.takenOut([row]);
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
    if (job.op.type === 'archive') this.takenOut(now);
    this.tell(job.cmd, job.op, job.ids, false);
  }

  /** Gmail was told to archive these rows of the list on show. They stand there now: when they are missing from here on, they left for this. */
  private takenOut(rows: readonly Row[]): void {
    for (const r of rows) {
      this.behind.set(r.id, r.el);
      this.returning.delete(r.id);
    }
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
    const rows = this.home?.view === view ? this.home?.rows : this.aside?.view === view ? this.aside?.rows : undefined;
    if (w.at === 'list' && (job?.ticking || this.ticked())) return;
    let left = false;
    for (const r of rows ?? []) {
      if (!this.owed.has(r.id)) continue;
      this.untick(r.el);
      if (isTicked(r.el)) left = true;
      // (A row Gmail has yet to take out, or may still draw anew for an Undo, can come back ticked.)
      else if (!this.behind.has(r.id) && !this.told.some((t) => t.ids.includes(r.id))) this.owed.delete(r.id);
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
    // A conversation Gmail is told to bring back is no longer one that left with no telling why, and its row may be
    // missing from a list that is behind for a moment more.
    if (op.type === 'inbox') {
      for (const id of t.ids) {
        this.unsure.delete(id);
        this.returning.add(id);
      }
    }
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
  private witness(news: readonly Row[], gone: readonly ThreadId[]): void {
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
    switch (job.phase) {
      case 'home':
        return this.toHome(job, w);
      case 'fresh':
      case 'last': {
        if (!job.fresh?.done) return;
        if (w.at !== 'list' || w.page !== 1 || !this.home) {
          // The list is not on show at this very moment: it gets a little time to be.
          if (this.late) return this.cut(job, true);
          if (!this.timer) this.limit(BACK_MS);
          return;
        }
        this.unlimit();
        const late = job.fresh.late;
        job.fresh = null;
        if (!late) {
          this.home.stamp = job.stamp;
          this.broken = this.blocked = false;
          this.behind.clear();
          this.returning.clear();
        } else if (job.phase === 'fresh') {
          // Gmail did not come back from Refresh: nothing on show is known to be fresh. Once more in a while.
          this.retryLater();
          return this.cut(job, false);
        } else job.holes = true;
        return job.phase === 'fresh' ? this.first(job, w.view, this.home) : this.last(job, w.view, this.home);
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
    job.fresh = this.refresh(view);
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
  private first(job: Scan, view: HTMLElement, home: Home): void {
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
    if (w.at === 'list' && w.page === job.n && this.aside?.view === w.view) {
      const p = pagerOf(w.view);
      const rows = this.aside.rows;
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
  private last(job: Scan, view: HTMLElement, home: Home): void {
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
    this.inbox = complete ? new Set(all) : null;
    this.staleSaid = false;
    // Whatever was to be caught up with, this read did.
    this.redo = this.want = this.away = false;
    this.undoubt();
    if (this.inbox) {
      this.unsure.clear();
      this.tries = 0;
      // Rows of mail that is no longer in the inbox are kept for a while, the last ones that left: one that is
      // brought back (z) shows on our screen at once, as its row last was. The older ones are let go.
      for (const id of this.store.keys()) {
        if (this.inbox.has(id)) this.attic.delete(id);
        else if (id !== this.shown) this.attic.add(id);
      }
      for (const id of this.attic) {
        if (this.attic.size <= KEPT_LEFT) break;
        this.attic.delete(id);
        this.store.delete(id);
        this.revs.delete(id);
        this.words.delete(id);
      }
    } else if (!job.capped) this.retryLater();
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
    const rows = all.flatMap((id) => this.store.get(id)?.facts ?? []);
    this.over({ type: 'rows', list: INBOX, stamp: job.stamp, rows, complete: complete && rows.length === all.length, asked: true });
  }
}
