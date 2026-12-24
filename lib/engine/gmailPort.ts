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
 * For now only the inbox is read. Looking a conversation up by its id comes
 * next: until then such a request is answered with no rows.
 */
import type { Port, PortEvent } from '../core/port';
import { INBOX, type ListKey, type Op, type ThreadId } from '../core/types';
import { acting } from './act/act';
import { Ticks } from './act/ticks';
import { undoing, type Undo } from './act/undo';
import type { Act, Tools } from './act/way';
import { Answers } from './answers';
import { cleanHash, isList, loadingNotice, mainView, pageHash, pageOf, pagerOf, readRows, refreshButton, systemNames, where, type Row, type Where } from './dom';
import type { Env } from './env';
import { diff, facts, ids, Inbox, type Home } from './inbox';
import { BACK_MS, START_MS, type Reader, type Turn, type Upkeep } from './loop';
import { hideNotice, isNewNotice, noticeUp, showNotice, type NoticeUp } from './notice';
import { refresh, type Fresh } from './refresh';
import { longId } from './token';

export { TICK_MS } from './act/several';
export { UNTICK_LOOKS } from './act/ticks';
export { HEARD_MS, PART_MS } from './answers';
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

type Job =
  | { type: 'open'; id: ThreadId; sent: boolean }
  | { type: 'close'; sent: boolean }
  | Scan
  | Act
  | Undo
  /** A request this part cannot serve yet: its answer. */
  | { type: 'answer'; ev: PortEvent };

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
  /** What Gmail was told, and what it answered. */
  private answers: Answers;
  /** The ticks made in Gmail's list. */
  private ticks: Ticks;
  /** What a change is made with. */
  private tools: Tools;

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
    this.answers = new Answers(loop);
    this.ticks = new Ticks(env, this.inbox, this.answers);
    this.tools = { loop, inbox: this.inbox, ticks: this.ticks, answers: this.answers };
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
    this.ticks.stop();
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
    this.answers.stop();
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
      const waits = (this.job && !this.asleep) || this.load || !this.watched || this.out.length || this.answers.pending() || this.answers.isParting() || (this.want && this.answers.offered()) || this.ticks.going();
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
    this.heed();
    this.answers.hear();
    this.ticks.tidy(w, this.view(), this.job?.type === 'act' ? this.job : null);
    // Gmail is on its way out of its reader by itself: until it is, nothing else is asked of it.
    if (this.answers.leaves(w)) return;
    const job = this.job;
    if (!job) {
      this.track(w);
      this.idle(w);
    } else if (job.type === 'open') this.opening(job, w);
    else if (job.type === 'close') this.closing(job, w);
    else if (job.type === 'read') this.reading(job, w);
    else if (job.type === 'act') acting(job, w, this.tools);
    else if (job.type === 'undo') undoing(job, w, this.tools);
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
    this.answers.witness(this.inbox.read(view, page, this.job?.type === 'read'));
  }

  /** A notice of Gmail's own that was not there at the last look: the screen is told. */
  private heed(): void {
    const was = this.noticed;
    this.noticed = noticeUp(this.env.doc);
    if (isNewNotice(was, this.noticed)) this.onNotice?.();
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
    if (this.answers.pending() || this.answers.offered()) return;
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
    if (w.at === 'list' && !this.late && this.ticks.leaving()) return;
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
