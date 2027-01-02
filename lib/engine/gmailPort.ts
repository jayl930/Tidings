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
 * This file is the door and the loop: the requests that come in, what the
 * screen asks, an email opened and closed, and what Gmail and its user do
 * with nobody asking. The rest are parts with a file each.
 * They know of the loop what loop.ts says, and none of them imports this
 * file:
 * - inbox.ts: what Gmail's lists of the inbox say;
 * - refresh.ts: one press of Gmail's Refresh;
 * - away.ts: Gmail sent somewhere behind our list, and back;
 * - course.ts: where Gmail is, where it is to be, and by whose word;
 * - strays.ts: an email Gmail was sent on from before it was up, and that
 *   comes up all the same: Gmail is sent on again;
 * - peek.ts: one conversation looked at there, found by its id;
 * - scan.ts: a read of the whole inbox, through its pages, and whole.ts:
 *   when that is made again;
 * - sweep.ts and glance.ts: the same, and what is new, for an inbox that
 *   Gmail splits into tabs or sections (parted.ts);
 * - search.ts: a search of Gmail's, behind our list;
 * - answers.ts: what Gmail was told, and what it answers;
 * - act/: how a change to mail is made. The kinds of change are one table
 *   (act/changes.ts): a new one is a line there;
 * - menu.ts: Gmail's label menu, worked out of sight;
 * - labels.ts: the labels there are, read from that menu;
 * - headStar.ts: the star in the head of the email that is up, steady while
 *   Gmail draws the head again;
 * - ahead.ts: Gmail stands on the list the user looks at, with nothing else to do;
 * - homeAgain.ts: Gmail was told to go to its inbox, and nothing came of it;
 * - visits.ts: emails the user goes to by one of Gmail's own ways;
 * - arrival.ts: a tab opened straight on an email, and the list for it;
 * - ownHead.ts: an email that is up and that no list has shown: what it says
 *   of itself;
 * - rowsDue.ts: mail brought back behind an open email, and its rows;
 * - draft.ts: what is being written under the email that is up, and whether
 *   that email may be left now (`held` and `leaveFor` ask it, and nothing here
 *   takes Gmail from an email without them);
 * - stays.ts: Gmail's address is another one, and it stays with the email all
 *   the same, for what is written there;
 * - draftCaret.ts: the caret Gmail puts in a saved draft as its email comes up,
 *   and that of a reply over a way to Gmail's settings and back.
 * A new kind of request is a part of its own too, a name in `Job` and a
 * line in `step`.
 *
 * What it goes by, looked up on real Gmail (2026-12-23):
 * - Gmail's list stays on the inbox. An email opens by its id through the
 *   address ('inbox/<id>'), in full view, without any list being loaded;
 *   'inbox' brings the list back in 0.1-0.2s.
 * - An email that is not in the inbox (archived, in Trash) opens the same way
 *   under 'all/<id>', in 0.1-1.1s. Gmail goes to its list of all mail from
 *   there, where it goes to the inbox from one of the inbox (2026-12-24):
 *   from the reader's Back, and by itself once it was told to archive or
 *   delete the email. It is brought back to the inbox then (`homeward`).
 * - Gmail keeps the view it had on screen until the next one is in. A list
 *   is the one its address names only when it came on show under it.
 *
 * Read are the inbox, and one conversation by its id. Any other list is
 * answered with no rows.
 */
import type { Said } from '../core/numbers';
import type { Picks, Port, PortEvent } from '../core/port';
import { BY_ID, INBOX, SEARCH, type Facts, type ListKey, type Op, type ThreadId } from '../core/types';
import { acting, grace } from './act/act';
import { Ahead } from './ahead';
import { changeOf, inTheReader } from './act/changes';
import { Ticks } from './act/ticks';
import { Rests } from './act/turns';
import { isFurther } from './act/further';
import { joins } from './act/pair';
import { straightOn } from './act/straight';
import { undoing, type Undo } from './act/undo';
import { refused, type Act, type Tools } from './act/way';
import { Answers } from './answers';
import { Arrival } from './arrival';
import { Away } from './away';
import { setBehind, stageOf } from './column';
import { cleanHash, emailIn, isHome, isList, loadingNotice, mainView, pageOf, pagerOf, readRows, refreshButton, showsLoading, systemNames, where, type Where } from './dom';
import { Draft, onlyWriting } from './draft';
import { DraftCaret } from './draftCaret';
import { DraftMark } from './draftMark';
import { Stays } from './stays';
import type { Course } from './course';
import type { Door, Wheel } from './env';
import { Gmails } from './act/gmails';
import { Glance } from './glance';
import { ByHand } from './hands';
import { HandsOff } from './handsOff';
import { HeadStar } from './headStar';
import { HomeAgain } from './homeAgain';
import { facts, ids, Inbox } from './inbox';
import { KeptRows } from './keptRows';
import { Labels } from './labels';
import { BACK_MS, OPEN_MS, START_MS, type Reader, type Turn, type Upkeep } from './loop';
import { LabelMenu } from './menu';
import { numbersIn } from './numbers';
import { OwnHead } from './ownHead';
import { Hush } from './hush';
import { hideNotice, isNewNotice, noticeUp, showNotice, type NoticeUp } from './notice';
import { isOtherApp } from './otherApp';
import { isCategory, saysEmpty, saysMore } from './parted';
import { lastIn, looking, noteChips, type Look } from './peek';
import { refresh, type Fresh } from './refresh';
import { RowsDue } from './rowsDue';
import { Scans, type Scan } from './scan';
import { Searches, type Search } from './search';
import { SaidAgain } from './saidAgain';
import { Strays } from './strays';
import { Sweeps } from './sweep';
import { longId, nameOf } from './token';
import { UpBehind } from './upBehind';
import { Visits } from './visits';
import { Whole } from './whole';

// (The times and numbers the parts go by, for the tests: each is said where it is used.)
export { TICK_MS } from './act/several';
export { GATHER_MS } from './act/gather';
export { UNTICK_LOOKS } from './act/ticks';
export { KINDS, REST_MS, RESTS } from './act/turns';
export { HEARD_MS, PART_MS, SLOW_MS } from './answers';
export { BLINK_MS, STAYS_MS } from './blink';
export { DOUBT_MS, KEPT_FOUND, KEPT_LEFT, MAX_PAGES, SETTLE_MS } from './inbox';
export { LABEL_MS } from './act/label';
export { READ_MS } from './labels';
export { LATE_MS } from './menu';
export { STRAY_MS } from './away';
export { BACK_MS, OPEN_MS, START_MS } from './loop';
export { REFRESH_MS } from './refresh';
export { HANDS_MS, MAX_RETRIES, PAGE_MS, RETRY_MOST_MS, RETRY_MS } from './scan';
export { SEARCH_MS } from './search';
export { ALL_HASH } from './sweep';
export { COME_MS, FIRST_MS } from './visits';

/** While a request is with Gmail, it is looked at this often whatever else is noticed. */
export const LOOK_MS = 100;

/** The request Gmail is busy with, and how far it is. */
type Job =
  /** `apart`: it is not in the inbox, and Gmail was sent to it under '#all'. `unknown`: Gmail does not know the email, and went to its list of all mail instead. (Or it went there from the email before, and that was said.) `onward`: Gmail is sent on to it from one it had up behind our list (saidAgain.ts). */
  | { type: 'open'; id: ThreadId; sent: boolean; noted: boolean; apart?: true; unknown?: true; onward?: true }
  | { type: 'close'; sent: boolean }
  | Scan
  | Search
  | Act
  | Undo
  | Look
  /** A request nothing here can serve: its answer. */
  | { type: 'answer'; ev: PortEvent };

/** The user waits for something else than this. */
const hastened = (job: Job | null): boolean => !!job && (('hurried' in job && !!job.hurried) || ('due' in job && job.due !== undefined));

export class GmailPort implements Port {
  /** What the engine and the app send Gmail anywhere by. */
  readonly env: Door;
  private course: Course;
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
  private hush: Hush;
  /** The ticks made in Gmail's list. */
  private ticks: Ticks;
  /** What the user changes with Gmail itself. */
  private byHand: ByHand;
  /** What a change is made with. */
  private tools: Tools;
  /** Gmail's label menu, and the labels as it lists them. */
  private menu: LabelMenu;
  readonly labels: Labels;
  /** What Gmail does to conversations chosen in our list that no command of ours stands for: for the screen. */
  readonly gmails: Gmails;
  /** The request that was last taken a step further. */
  private begun: Job | null = null;
  /** The reads of the whole inbox. */
  private scans: Scans;
  /** Gmail behind our list, for what is not at hand. */
  private behind: Away;
  /** What comes up of what Gmail was sent on from. */
  private strays: Strays;
  /** The address of an email that Gmail may have let go by. */
  private saidAgain: SaidAgain;
  /** The same for that of its inbox. */
  private homeAgain: HomeAgain;
  private handsOff: HandsOff;
  private upBehind = new UpBehind();
  /** The searches made there. */
  private searches: Searches;
  /** What is new in an inbox that Gmail splits. */
  private glance: Glance;
  /** Where Gmail stands with nothing else to do. */
  readonly ahead: Ahead;
  /** What is being written under the email that is up. */
  private draft: Draft;
  private stays: Stays;
  private caret: DraftCaret;
  private mark: DraftMark;
  /** The email that is to be left once what is written under it is saved. */
  private waitsIn: ThreadId | null = null;
  /** Somewhere else the user wants Gmail to go, by no request, and the email it is up to then. */
  private going: { go: () => void; from: ThreadId | null } | null = null;

  /** The request Gmail is busy with. */
  private job: Job | null = null;
  /** What Gmail said last over an inbox with no mail in it. */
  private none: string | null = null;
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
  /** At the last look Gmail's address was that of an email that is not in the inbox, opened here. */
  private outside = false;
  /** The view Gmail had on show at the last look, and the email in it. */
  private front: HTMLElement | null = null;
  private sight: ThreadId | null = null;
  /** Since when that email is up. */
  private upAt = 0;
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
  /** Runs after each look, whatever came of it. Set by the screen. */
  onLooked: (() => void) | null = null;
  /** Runs before Gmail is sent somewhere behind our list from a step of the tab's history that is not known to be ours: it may be since a moment ago (away.ts). Set by the screen. */
  onLeave: (() => void) | null = null;
  /** The user still waits for the email of this name, which was asked for. Set by whoever knows. */
  awaited: (id: ThreadId) => boolean = () => true;
  /** The email the core was last told the reader shows. */
  private shown: ThreadId | null = null;
  /** The last message of what was opened behind our list, as far as it said so. */
  private lasts = new Map<ThreadId, string>();
  /** What tells an email the user went to from one on its way out. */
  private visits: Visits;
  /** The email the tab was opened on. */
  private arrival: Arrival;
  /** Mail that was brought back behind an email and has no row yet. */
  private rowsDue: RowsDue;
  /** What an email says of itself that no list has shown. */
  private ownHead: OwnHead;
  /** The first page is to be loaded afresh once Gmail is free: its kept rows are not kept up to date. */
  private want = false;
  /** The inbox is to be read again: a read was cut short, or Gmail was somewhere else for a while. */
  private redo = false;
  /** The user has Gmail at something else than its inbox. */
  private away = false;
  /** Whether the first page will do when it is back. */
  private whole: Whole;
  /** The star in the head of the email that is up. */
  private headStar: HeadStar;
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
  /** What was noted of a conversation the last time the inbox was known. Null: it was not in it, or nobody noted it. Set by whoever has the core. */
  noted: (id: ThreadId) => Facts | null = () => null;
  /** The user is back from an email whose row is on a page of the inbox that was not read yet. Set by whoever has the core. */
  rowless: () => boolean = () => false;
  /** The user is to be told this, in the place of Gmail's notice. Set by the screen. */
  onWords: ((words: string) => void) | null = null;

  /**
   * `emit`: where what Gmail says goes (the runner). `tick`: the core's one
   * counter (Mail.tick), for the stamp of a load the engine makes by itself.
   */
  constructor(
    wheel: Wheel,
    private emit: (ev: PortEvent) => void,
    private tick: () => number,
  ) {
    // (Out of the email it was to change; on a trip of ours, which sees to it; from the first search of a tab to the inbox it has just loaded: search.ts.)
    const expects = (list: string, from: string | null): boolean => this.answers.isParting(from) || this.behind.errand === list || (this.job?.type === 'search' && pageOf(list) === 1);
    this.strays = new Strays(wheel, () => this.view(), (id) => this.say({ type: 'peeked', id, late: true }), () => this.settle(), expects, () => this.behind.beware(), () => this.keysOff());
    this.course = this.strays.course;
    const env = (this.env = this.course.door);
    this.saidAgain = new SaidAgain(this.course, () => showsLoading(loadingNotice(env.doc)?.className ?? null), () => this.settle());
    this.homeAgain = new HomeAgain(this.course, () => this.settle());
    this.handsOff = new HandsOff(env);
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
      coming: (w) => this.visits.coming(w, this.view() !== null),
      outgoing: (w) => this.visits.outgoing(w),
      shown: () => this.shown,
      upSince: () => this.upAt,
      moved: (id) => {
        if (id === null) this.rowsDue.leaves(this.shown);
        this.shown = id;
        this.say({ type: 'opened', id, asked: false });
      },
      freshen: () => {
        this.want = true;
      },
      freshening: () => this.load !== null || this.scans.pressing(),
      again: () => {
        this.redo = true;
      },
      caughtUp: () => {
        this.redo = this.want = this.away = false;
        this.glance.spare();
        if (this.inbox.isKnown()) this.whole.done();
      },
      sound: () => {
        this.blocked = false;
        this.lost(false);
      },
      broken: (blocked) => {
        this.lost(true);
        if (blocked) this.blocked = true;
      },
    };
    this.visits = new Visits(env, this.settle);
    this.rowsDue = new RowsDue(env, (id) => !!this.inbox.row(id) || !this.inbox.home || isFurther(this.inbox.home.view, this.lastMessage(id)), () => this.reload(), this.settle);
    this.arrival = new Arrival({
      course: this.course,
      leaves: () => this.arrives(),
      env,
      settle: this.settle,
      // (An empty Primary has no row to wait for.)
      listed: () => !!this.inbox.home && (this.inbox.home.whole || this.inbox.home.rows.length > 0 || (!!this.inbox.parted && saysEmpty(this.inbox.home.view))),
      free: () => !this.draft.writing,
      opens: (id) => {
        this.inbox.showParts();
        this.shown = id;
        this.enter(id);
        if (this.job?.type === 'read') this.scans.later(this.job);
      },
    });
    this.draft = new Draft(env, this.settle, (ms) => this.answers.aside(ms));
    this.stays = new Stays(env, () => this.draft.writing, (id, view) => this.visits.named({ at: 'reader', id, view }), (to) => this.leaveFor(() => this.env.go('us', to)));
    this.caret = new DraftCaret(env);
    this.mark = new DraftMark(env, (id) => this.inbox.row(id)?.el, () => {
      // (The screen draws our row of it anew at the next look, which is this one or comes right after.)
      this.looked = true;
      this.settle();
    });
    this.headStar = new HeadStar(env);
    this.inbox = new Inbox(loop, () => this.glance.want(), (id) => this.headStar.told(id));
    this.whole = new Whole(env, () => this.inbox.readAt, () => {
      this.redo = true;
      this.settle();
    });
    this.answers = new Answers(loop);
    this.answers.back = (ids) => this.inbox.cameBack(ids);
    this.hush = new Hush(env, (cmd) => this.unasked(cmd));
    this.answers.onTold = (cmd, undone) => this.hush.told(cmd, undone);
    this.ticks = new Ticks(env, this.inbox, this.answers, this.settle);
    this.byHand = new ByHand({ loop, inbox: this.inbox, ticks: this.ticks, answers: this.answers, working: () => this.settling, tick, unknown: () => this.glance.want(), keysOff: () => this.keysOff(), went: (since) => this.strays.went(since) });
    this.menu = new LabelMenu(env, this.settle);
    this.labels = new Labels(env, this.menu, this.ticks, this.inbox, this.settle);
    this.behind = new Away(loop, () => this.inbox.home?.view ?? null, () => this.onLeave?.());
    this.gmails = new Gmails(loop, this.inbox, this.behind, this.ticks, this.byHand, this.menu, (words) => this.onWords?.(words));
    this.tools = { loop, inbox: this.inbox, ticks: this.ticks, answers: this.answers, behind: this.behind, menu: this.menu, inRow: new Set(), saidSo: new Set(), offInRow: new Set(), rests: new Rests(), last: (id) => this.lastMessage(id), keysOff: () => this.keysOff(), taken: (since) => this.strays.taken(since) };
    this.ownHead = new OwnHead(loop, this.tools, tick, () => this.homeView() !== null, (id) => this.noted(id));
    this.glance = new Glance(loop, this.inbox, this.answers, this.behind, tick);
    this.ahead = new Ahead(loop, this.inbox, this.behind, (fresh) => this.isFree(fresh));
    this.scans = new Scans(loop, this.inbox, this.ticks, this.answers, new Sweeps(loop, this.inbox, this.answers, this.behind), () => this.searches.came, () => this.rowless(), (ms) => this.handsOff.left(ms));
    this.searches = new Searches(loop, this.inbox, this.ticks, this.behind);
  }

  /** Begin to look at Gmail. `opened`: the tab was opened just now, and nothing in it was in sight yet. */
  start(opened = false): void {
    if (this.on) return;
    this.on = true;
    if (opened) this.arrival.begin();
    this.strays.start();
    this.headStar.start();
    this.dirty = true;
    this.stops.push(this.env.onHash(this.settle));
    this.menu.start();
    this.gmails.start();
    this.ahead.start();
    this.handsOff.start();
    this.byHand.start();
    this.draft.start();
    this.caret.start();
    this.mark.start();
    this.later();
  }

  /** Leave Gmail alone: nothing is watched and nothing more is said, no tick of ours is left in its list, and no notice of ours on its page. */
  stop(): void {
    this.on = false;
    this.labels.stop();
    this.ahead.stop();
    this.handsOff.stop();
    this.homeAgain.stop();
    this.gmails.stop();
    this.menu.stop();
    this.byHand.stop();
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
    this.waitsIn = this.going = null;
    this.draft.stop();
    this.stays.stop();
    this.caret.stop();
    this.mark.stop();
    this.job = null;
    this.out.length = 0;
    this.inbox.stop();
    this.scans.leave();
    this.visits.stop();
    this.arrival.stop();
    this.rowsDue.stop();
    this.whole.done();
    this.headStar.stop();
    this.hush.stop();
    this.answers.stop();
    this.behind.stop();
    this.strays.stop();
    this.hideNotice();
  }

  // ---- for the screen ----

  /** Gmail's own row of a conversation as it was last read, for the screen's copy of it. (With the mark of a draft put right: draftMark.ts.) */
  row(id: ThreadId): HTMLElement | undefined {
    const el = this.inbox.row(id)?.el;
    return el && this.mark.fit(id, el);
  }

  /** A number that is another one whenever Gmail drew that row anew or made it say something else: a copy made before is old. 0: no such row. */
  rev(id: ThreadId): number {
    const rev = this.inbox.rev(id);
    // (What is known of a draft in it is a number of its own, far from where the other counts.)
    return rev && rev + this.mark.rev(id) * 2 ** 32;
  }

  /** Another word whenever something of what our list is made of here may be another: a row, its number (`rev`), what Gmail says over a search that found nothing. */
  get turn(): string {
    return `${this.inbox.turn}|${this.mark.all}|${this.searches.says}`;
  }

  /** The last message of a conversation, as Gmail's row of it says, or, without one, as Gmail showed it when it was last looked at by its id. Null: nothing tells. */
  lastMessage(id: ThreadId): string | null {
    return this.row(id)?.querySelector('[data-legacy-last-message-id]')?.getAttribute('data-legacy-last-message-id') ?? this.lasts.get(id) ?? null;
  }

  /**
   * The view of Gmail's that holds the first page of the inbox, for the frame
   * of the screen's own list. None before it was seen. (Nor while all that is
   * known of an inbox in tabs is that Primary is empty, or of one with
   * sections in which section a row stands: our list has its turn when there
   * is something to show in it. The search for Home may have found that.)
   */
  homeView(): HTMLElement | null {
    return ((this.inbox.ready || this.searches.came) && this.inbox.home?.view) || null;
  }

  /**
   * What Gmail says over an inbox with no mail in it. It stands in its list also while Gmail is somewhere else behind
   * ours. Null: that has not said so in this tab.
   */
  empty(): string | null {
    return (this.none = this.homeView()?.querySelector('td.TC')?.textContent?.trim() || this.none);
  }

  /** What Gmail says over a search that found nothing. Null: none has in this tab. */
  nothing(): string | null {
    return this.searches.says;
  }

  /**
   * Gmail is on its inbox or an email of it, or on its way somewhere else
   * with the inbox's list still on show (it keeps the view it had until the
   * next one is in), or somewhere behind our list for us (away.ts): our
   * screen can stand in Gmail's place.
   */
  atHome(): boolean {
    if (isHome(this.env.hash(), this.opened())) return true;
    // (Whether another tab is a view of its own is not known. So this does not wait for one.)
    if (this.inbox.parted && isCategory(this.env.hash())) return false;
    const view = this.view();
    if (this.whereIs(view).at === 'behind' || this.behind.isRest(view) || this.strays.is(view)) return true;
    return !!view && isList(view) && pageOf(this.born.get(view) ?? '') !== null;
  }

  /** The address Gmail is at for us alone, behind our list: a tab loaded again just then is not to begin there. */
  get errand(): string | null {
    return this.behind.errand;
  }

  /** The address of ours that this tab may be loaded again at (away.ts). */
  get reloads(): string | null {
    return this.behind.reloads;
  }

  /**
   * The email Gmail's reader has on show, as the page stands at this very
   * moment (not as it was last told: while Gmail is on its way somewhere,
   * what it has on show is nobody's word). None once Gmail was told to go
   * back to its list: the email still there is on its way out. (Not before
   * it was told: `staying`.) Nor is one that was opened behind our list on
   * show to anyone.
   */
  showing(): ThreadId | null {
    if (this.job?.type === 'close' && !this.staying) return null;
    const view = this.view();
    const w = this.whereIs(view);
    return w.at === 'reader' ? w.id : this.stays.held(view);
  }

  /** The inbox's list, while Gmail has it on show and has nothing to do for us. (Nor did we send it anywhere.) */
  resting(): HTMLElement | null {
    const w = this.job || this.load || this.labels.busy ? null : this.where();
    return w?.at === 'list' ? w.view : null;
  }

  /**
   * How many conversations stand on the first page of the inbox in Gmail's
   * own list, while that is on show: every one of them was told already.
   * (The page is read before anything new on it is painted.) Null:
   * something else is on show, or Gmail is on its way.
   */
  listed(): number | null {
    const w = this.whereIs(this.view());
    return w.at === 'list' && w.page === 1 ? (this.inbox.home?.rows.length ?? null) : null;
  }

  /** Gmail splits the inbox, and nothing is known yet of the parts its own list does not have: that list may be empty, and the inbox is not. */
  partly(): boolean {
    return !this.inbox.ready;
  }

  /** What is written under the email Gmail has up is not saved yet: it stays on show until it can be left, whatever was asked for. */
  get staying(): boolean {
    const view = this.view();
    return !!this.stays.held(view) || (this.draft.writing && this.whereIs(view).at === 'reader');
  }

  /** The tab is about to be sent to this address by no request of ours, and is to come back: a reply that is being written has its caret again then. The call it returns says that it does, or that the user has gone somewhere else (draftCaret.ts). */
  wayOut(to: string): (back: boolean) => void {
    return this.caret.leaves(to);
  }

  /**
   * The user asked for our own screen while Gmail shows a view of its own
   * (a click on a bundle in the panel): Gmail goes to its inbox, as by a
   * click on "Inbox" in its menu. Nothing happens when Gmail is there
   * already. That goes by its address: on its way to something else it has
   * the inbox's list on show for a while, and may never get there.
   * `step`: a step of the user's own in the tab's history, so that the
   * browser's Back leads to where they were.
   *
   * So it does from an email that is on its way to them (`toEmail`), though its
   * address counts as our screen's: what they asked for last is a bundle, and
   * the email would come up over it. Its step, where that is one added here,
   * is that of the bundle now, as with an email that is up.
   *
   * What was being read is over with it, and that is said first. An email that
   * was opened as Gmail was on its way to a view of its own is still asked for
   * where something else waited for Gmail before it, and nobody saw it. Gmail
   * set out for it as soon as its address was the inbox's again, by a step of its
   * own, and the browser's Back showed one screen too many (walk 45).
   */
  goHome(step = false): void {
    // (From an email of the inbox Gmail goes to its list by the key itself, g i.)
    this.answers.led();
    this.arrival.drop();
    const view = this.view();
    if (this.on && this.toEmail) return this.home(step && !this.env.mine());
    // (Not by what it has on show: it was somewhere for us as they went to a view of its own, and has that up until the view is in.)
    if (!this.on || isHome(this.env.hash(), this.opened()) || this.whereIs(view).at === 'behind') return;
    this.say({ type: 'left' });
    this.home(step);
  }

  /**
   * The user wants no email (Escape on our list), and one is on its way that
   * they went to by themselves: Gmail goes to its inbox, over the step of that
   * email, as it does once it is up and they close it. False, and nothing
   * done: there is none.
   */
  turnBack(): boolean {
    if (!this.on || !this.toEmail) return false;
    this.home();
    return true;
  }

  /**
   * Gmail is on its way to an email the user went to by themselves: by the
   * browser's Back to its step, or by its address. It is not up, and nobody was
   * told of it (the core knows of none it could close). So it may be to one they
   * asked us for. The core closes that one, and Gmail goes to its inbox either way.
   * (It was left out for as long as one was asked for or closed here. Its address
   * could be that of another one by then, which they had gone to right after
   * that, and it came up over the bundle they clicked: bundleMeanwhile.test.ts.)
   * (The one the tab was opened on has a way of its own: arrival.ts.)
   */
  private get toEmail(): boolean {
    return this.arrival.now === null && this.behind.errand === null && this.visits.isDue(this.whereIs(this.view()));
  }

  /** Gmail goes to its inbox, by our hand and at once: where it goes next is not the user's for that, nor for what they did with it before. */
  private home(step = false): void {
    this.leaveFor(() => {
      this.strays.over();
      // (The list it was on its way to can still come up for a moment, under the inbox's address by then: the user
      // pressed g a, and then a bundle in the panel. Taken for the inbox's, its archived mail was back in the inbox.)
      this.behind.beware();
      this.env.go('us', 'inbox', step, step);
    });
  }

  /** Gmail's own keys are known to be turned off (shortcuts.ts). Set by whoever has found it out. */
  keysOff: () => boolean = () => false;
  /** Nobody pressed a key for the change with this number: Gmail's notice for it is not shown (hush.ts). Set by the app. */
  unasked: (cmd: number) => boolean = () => false;

  /**
   * The user pressed Gmail's own keys for its list of all mail (g a), and
   * Gmail goes there by them, where they are turned on. From an email that
   * is not in the inbox its Back button leads to the same address, and that
   * is taken home (`homeward`): this is not. Nor is it a sign of anything
   * Gmail was told of behind our list.
   */
  allMail(): void {
    this.strays.led('all');
    this.behind.allMail();
  }

  /**
   * `go` takes Gmail somewhere else, by the user's word and by no request of
   * the core's: to a view of its own, to the next email there. It runs now,
   * or as soon as what is written under the email that is up is saved. Never,
   * where Gmail does not save it, or the user has gone on by themselves.
   */
  leaveFor(go: () => void): void {
    if (!this.on) return go();
    const view = this.view();
    this.going = { go, from: view && emailIn(view) };
    this.depart(view);
    if (this.going && !this.settling) this.later();
  }

  /** True: Gmail is on its way there. */
  private depart(view: HTMLElement | null): boolean {
    const { going } = this;
    const may = going && ((view && emailIn(view)) === going.from ? this.draft.may(view) : 'no');
    if (!going || may === 'soon') return false;
    this.going = null;
    if (may !== 'yes') return false;
    this.strays.led();
    going.go();
    return true;
  }

  /**
   * Gmail is at something nobody asked for, and insists on it (strays.ts):
   * it goes back to its inbox, and our list is there again. False, and
   * nothing done: it is where someone wants it, or what it has up stands
   * beside our list.
   */
  comeHome(): boolean {
    const mode = stageOf(this.env.doc);
    if (!this.on || !this.strays.unasked || (mode !== null && mode !== 'native')) return false;
    this.home();
    return true;
  }

  /**
   * The same for a key that changes mail, which Gmail is not to get then: it
   * may be meant for our list, which was there a moment ago. True: it is
   * nobody's. False also where the user has shown that they see what is there
   * (strays.ts).
   */
  withholds(): boolean {
    return this.strays.unsure && this.comeHome();
  }

  /** The email the tab was opened on is still to come up in its place (arrival.ts). */
  get arriving(): 'due' | 'now' | null {
    return this.arrival.now;
  }

  /** That email is up, and Gmail is about to leave it for its list. Whoever draws sets this. */
  arrives: () => void = () => {};

  /** Which one that is, once it was seen. */
  get arrivesOn(): ThreadId | null {
    return this.arrival.on;
  }

  /** The email Gmail has up may be gone from its reader at any moment, for one it was sent on from (strays.ts). */
  get mayLose(): boolean {
    return this.strays.mayCome;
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
    if (this.inbox.isRead()) this.want = true;
    else this.redo = true;
    this.glance.want();
    if (this.on && !this.settling) this.later();
  }

  /** The user asks for the inbox, or is back at the tab: a read of it that comes to nothing is made again soon, however often it did before. */
  anew(): void {
    this.scans.anew();
  }

  /** The newest part of a long inbox is mostly dealt with: it is read again for what comes after it, once Gmail's Undo is not on offer any more. */
  readOn(): void {
    this.redo = true;
    if (this.on && !this.settling) this.later();
  }

  /** The user looks at mail that may not all be there: where the inbox was to be read again in a while, it is now. */
  wants(): void {
    this.scans.now();
    if (this.on && !this.settling) this.later();
  }

  /** The numbers in Gmail's menu. (Of an inbox that it splits the one beside "Inbox" is about a part of it.) */
  get numbers(): Said {
    const said = numbersIn(this.env.doc);
    return this.inbox.parted ? { ...said, inbox: null } : said;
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

  near(list: readonly ThreadId[], op?: Op): boolean {
    const w = this.where();
    // (What has no way of its own in the reader waits for the row in the list. It is not tried there and refused. Nor is
    // anything at hand in an email that is on its way out: the user went to another one, or Gmail leaves it by itself.)
    if (w.at === 'reader') return list.every((id) => id === w.id) && (!op || inTheReader(op)) && !this.answers.isParting() && !this.visits.outgoing(w);
    if (w.at !== 'list') return false;
    const here = new Set(ids(readRows(w.view, systemNames(this.env.doc))));
    return list.every((id) => here.has(id));
  }

  kept(list: readonly ThreadId[]): ThreadId[] {
    // (Not a row Gmail was told to take out, that is about to go, nor one it was told to bring back, that may not be there yet.)
    const rows = new Set(ids(this.inbox.home?.rows ?? []));
    return list.filter((id) => rows.has(id) && !this.inbox.isBehind(id));
  }

  act(cmd: number, op: Op, list: readonly ThreadId[], stamp: number, among?: ListKey): void {
    this.take({ type: 'act', cmd, op, ids: [...list], stamp, sent: false, trip: null, ticking: false, ...(among !== undefined && { among }) });
    this.limit(START_MS);
  }

  onPage(cmd: number, op: Op, list: ListKey, page: number, picks: Picks): void {
    this.take({ type: 'act', cmd, op, ids: [], stamp: 0, sent: false, trip: null, ticking: false, part: { list, page, picks } });
    this.limit(START_MS);
  }

  undo(cmd: number, of: number): void {
    this.take({ type: 'undo', cmd, of });
  }

  read(list: ListKey, stamp: number, page?: number): void {
    if (list.startsWith(SEARCH)) {
      this.take(this.searches.begin(list, stamp, page));
      return this.limit(START_MS);
    }
    const [id, ...more] = list.startsWith(BY_ID) ? list.slice(BY_ID.length).split(',') : [];
    if (list === INBOX) this.take(this.scans.begin(stamp, page === 1));
    else if (id && !more.length) this.take({ type: 'look', id, list, stamp, sent: false, trip: null, hurried: false });
    else return this.take({ type: 'answer', ev: { type: 'rows', list, stamp, rows: [], complete: false, asked: true } });
    this.limit(START_MS);
  }

  hurry(now = false): void {
    // (What the user changed with Gmail itself has nothing but Gmail's Undo to take it back: its notice is waited for, 0.03-0.12s.)
    if (this.job?.type === 'undo' && this.job.of < 0) return;
    if (this.job?.type === 'act' || this.job?.type === 'undo') {
      const ms = now ? 0 : grace(this.job);
      this.job.due = this.env.now() + ms;
      if (ms) this.env.after(ms, this.settle);
      return this.soon();
    }
    if (this.job?.type !== 'read' && this.job?.type !== 'search' && this.job?.type !== 'look') return;
    this.job.hurried = true;
    this.soon();
  }

  open(id: ThreadId, noted = false): void {
    this.caret.opens();
    this.take({ type: 'open', id, sent: false, noted });
  }

  /**
   * From one email of the inbox to another, by the address alone. (Live round
   * 13: an address written 30ms after another one is gone to at once, and an
   * email that was not loaded yet never shows on the way.) Not once the first
   * is up, for that is answered in a moment, nor where the user has sent
   * Gmail somewhere else meanwhile. (Where Gmail was not told anything yet, for
   * it has still to answer a change behind our list, it is told of this one alone.)
   */
  instead(id: ThreadId): boolean {
    const { job } = this;
    if (job?.type !== 'open' || job.unknown || this.late || !this.inbox.holds(id)) return false;
    if (!job.sent) return Object.assign(job, { id, noted: false }), true;
    if (this.behind.on || this.outside) return false;
    const [from, to] = [longId(job.id), longId(id)];
    if (!from || !to || (cleanHash(this.env.hash()) !== 'inbox/' + from && !this.saidAgain.between)) return false;
    const w = this.where();
    if (w.at === 'away' || (w.at === 'reader' && (w.id === job.id || w.id === id))) return false;
    // (That one's row is known, whatever was so of the one before.)
    Object.assign(job, { id, noted: false });
    this.caret.opens();
    this.limit(OPEN_MS);
    if (job.onward) this.saidAgain.sent();
    this.env.go('us', 'inbox/' + to);
    this.soon();
    return true;
  }

  close(): void {
    this.take({ type: 'close', sent: false });
  }

  also(cmd: number, op: Op, id: ThreadId): boolean {
    return joins(this.job?.type === 'act' ? this.job : null, cmd, op, id);
  }

  private take(job: Job): void {
    if (this.job) throw new Error('two requests were with Gmail at once');
    this.job = job;
    this.saidAgain.drop();
    this.unlimit();
    this.soon();
  }

  private soon(): void {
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
      const waits = (this.job && !this.asleep) || this.load || !this.watched || this.out.length || this.answers.pending() || this.answers.isParting() || ((this.want || this.redo) && this.answers.offered()) || this.ticks.going() || this.menu.busy || this.labels.busy || (this.behind.on && !this.ahead.rests) || this.byHand.busy || this.gmails.busy || this.going || this.stays.on;
      if (this.on && !this.poll && (waits || this.ownNotice)) {
        this.poll = this.env.after(LOOK_MS, () => {
          this.poll = null;
          this.settle();
        });
      }
      if (this.on) this.onLooked?.();
    }
  };

  private say(ev: PortEvent): void {
    if (ev.type === 'peeked') {
      if (!this.upBehind.says(this.view(), ev.id)) return;
      const last = lastIn(this.view());
      if (last) this.lasts.set(ev.id, last);
    }
    this.out.push(ev);
  }

  beforeUndo(): void {
    // (What they pressed in Gmail before it may be known here and not said yet: z was about an older change.)
    if (this.on && !this.settling && (this.byHand.admit() || this.out.length)) this.settle();
  }

  /** Gmail's page is as this code knows it, or is not. The screen goes by that, and hears of it in this very look, also when nothing else is said in it: ours stood for 86ms more. */
  private lost(is: boolean): void {
    this.looked ||= is !== this.broken;
    this.broken = is;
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

  /** Where Gmail is, with `view` on show. (An email that is still up from what was done behind our list is on its way out, whatever the address says. And one nobody waits for any more is on its way out as soon as it comes up.) */
  private whereIs(view: HTMLElement | null): Where {
    if (this.strays.is(view)) {
      const out = this.behind.on && (this.strays.named || this.behind.look(null, undefined));
      setBehind(this.env.doc, true);
      return { at: out ? 'behind' : 'none' };
    }
    const first = view ? this.born.get(view) : undefined;
    if (this.behind.look(view, first)) return { at: 'behind' };
    const w = where(view, this.env.hash(), first, this.opened());
    return w.at === 'reader' && this.behind.isRest(view) ? { at: 'none' } : w;
  }

  /** What Gmail's address names was opened here: at a step of our own, which the browser's Forward can come back to, or over a step of Gmail's. (Or Gmail has written it back over and over, for an email we had asked for.) */
  private opened(): boolean {
    return this.env.mine() || this.env.held() || this.course.ours || this.strays.stays;
  }

  /**
   * An email that is not in the inbox was up, and Gmail has left it for its
   * list of all mail. The list the user came from is the inbox's. (Not where
   * they asked for all mail themselves, with Gmail's own keys for it.)
   */
  private homeward(): void {
    const at = cleanHash(this.env.hash());
    if (this.behind.isLeft()) this.behind.fetch();
    if (at === 'all' && this.outside && !this.behind.on && !this.behind.isTheirs()) {
      if (this.job?.type === 'open' && this.job.sent) {
        // (Asked for one of the inbox, Gmail does not come here for that one: the user left the one that was up still, see `lingers`.)
        if (!this.job.apart) this.say({ type: 'left' });
        this.job.unknown = true;
      }
      // The user left it, unless Gmail was told something that makes it leave (`leaves`, in answers.ts).
      else if (!this.job && this.shown !== null && !this.answers.isParting()) this.leave();
      // (Only now: it is no list the user went to any more once Gmail is sent home from it.)
      this.behind.fetch();
    }
    this.outside = !this.behind.on && ((at.startsWith('all/') && this.opened()) || this.lingers(at));
  }

  /**
   * Such an email is up still, with Gmail's address at another email already
   * that is slow to come, or never does. Gmail's Back button is about the one
   * that is up all that while, and leads from there to all mail.
   */
  private lingers(at: string): boolean {
    const view = this.view();
    return this.outside && this.sight !== null && !!view && emailIn(view) === this.sight && at.startsWith('inbox/') && pageOf(at) === null;
  }

  /** The same. The view on show is taken note of the first time it is seen. */
  private where(): Where {
    const view = this.view();
    if (view) this.born.set(view, this.behind.nameOf(view, this.born.get(view)));
    const w = this.whereIs(view);
    // (Our screen shows nothing of what is there: it has not to be told of it.)
    if (w.at === 'behind') return w;
    const sight = w.at === 'reader' ? w.id : null;
    if (view !== this.front || sight !== this.sight) {
      this.front = view;
      this.sight = sight;
      this.upAt = this.env.now();
      this.looked = true;
      if (sight !== null) this.ahead.up(sight);
    }
    return w;
  }

  private step(): void {
    this.asleep = false;
    // (Behind our list nobody writes anything.)
    if (this.stays.tend(this.behind.on ? null : this.view())) return this.draft.tend(this.view());
    // (What the user has Gmail do itself, by a key or a button of ours, may lead it somewhere as theirs would.)
    if (this.gmails.busy) this.strays.led();
    this.strays.look(this.view());
    noteChips(this.view());
    if (this.strays.idles && !this.going) this.comeHome();
    this.homeward();
    const was = this.behind.on;
    let w = this.where();
    if (this.load && !this.load.fresh.done && this.view() !== this.inbox.home?.view) this.load.fresh.left = true;
    const came = this.upBehind.look(this.view(), w.at === 'behind');
    if (came !== null) this.say({ type: 'peeked', id: came });
    this.draft.tend(this.view());
    this.mark.tend(this.view());
    this.caret.tend();
    // (Where it stands after that is for the next look.)
    if (this.depart(this.view())) return void (this.again = true);
    this.visits.seen(w, this.shown);
    this.attach();
    this.look();
    if (this.homeAgain.look(this.notHome())) return;
    this.headStar.look(w);
    this.ownHead.look(w);
    if (this.arrival.step(w, this.job?.type === 'open' || this.job?.type === 'close')) return;
    if (this.load?.fresh.done) this.landed();
    this.heed();
    this.answers.hear();
    this.byHand.look();
    if (was && this.job?.type === 'open' && !this.job.sent) w = this.fromBehind(this.job, w);
    this.glance.step(!!this.job);
    this.ahead.step(w.at === 'list' && w.page === 1);
    if (!this.goesOn(w)) this.behind.tend(!!this.job && !this.behind.isFor(this.job));
    this.behind.box.tend(w);
    this.menu.tend();
    // (Where Gmail was sent for what the user has it do itself, their rows are ticked as over its inbox.)
    this.ticks.tidy(this.gmails.there() ?? w, this.view(), this.labels.holds ?? this.gmails.holds ?? (this.job?.type === 'act' ? this.job : null));
    // Gmail is on its way out of its reader by itself: until it is, nothing else is asked of it.
    if (this.answers.leaves(w)) return;
    // Sent somewhere else by the user it does not get there, and our list stands: it is taken back. (Never from Chat or
    // Meet: those may be on show with the list still in the page, and our screen has given way to them.)
    if (this.visits.stranded(w.at === 'away' && this.atHome() && !isOtherApp(this.env.hash()))) return this.env.go('us', 'inbox');
    // (What the user has just done with Gmail itself is said before anything is pressed: it can be the later word on the very thing.)
    if (this.out.some((ev) => ev.type === 'theirs')) return void (this.again = true);
    const job = this.job;
    // Behind our list it is there for one request, and until it is back nothing else is asked of it. (What has not begun, and is hurried, ends before that.)
    if (w.at === 'behind' && !this.behind.isFor(job) && !this.gmails.out && !hastened(job)) return;
    // The labels are read between two requests, never in the middle of one. (One that waits for Gmail's notice of the
    // change before has not begun.)
    if (this.labels.turn(w, !job || job !== this.begun || !!this.answers.unheard())) return this.meanwhile(w);
    // (What the user has Gmail do itself has its turn there too, and waits for the notice of the change before like a change of ours.)
    if (this.gmails.turn(w, (!job || job !== this.begun) && !this.answers.unheard())) return this.meanwhile(w);
    this.begun = job;
    if (this.held(job, w)) return;
    if (!job) {
      this.track(w);
      this.idle(w);
    } else if (job.type === 'open') this.opening(job, w);
    else if (job.type === 'close') this.closing(job, w);
    else if (job.type === 'read') this.scans.step(job, w);
    else if (job.type === 'search') this.searches.step(job, w);
    else if (job.type === 'act') acting(job, w, this.tools);
    else if (job.type === 'undo') undoing(job, w, this.tools);
    else if (job.type === 'look') looking(job, w, this.tools);
    else this.over(job.ev);
  }

  /** What Gmail has on show in the place of the inbox's list. (Not an email with something written under it: that stays, whatever the address says. Nor where one is asked for: Gmail is told where to go by that.) */
  private notHome(): HTMLElement | null {
    const view = this.view();
    if (!view || view === this.inbox.home?.view || this.job?.type === 'open' || this.stays.on || this.draft.writing) return null;
    return isList(view) && pageOf(this.born.get(view) ?? '') === 1 ? null : view;
  }

  /** The change that is asked for next has Gmail go right on from where it is behind our list, now or in a moment. (What the user has asked Gmail's list for comes before that.) */
  private goesOn(w: Where): boolean {
    const { job } = this;
    return w.at === 'behind' && job?.type === 'act' && !this.gmails.busy && !this.labels.busy && straightOn(job, (id) => this.rowed(id), { ...this.tools, behind: this.behind });
  }

  /** Something the user did is not made yet, though nothing may be asked of Gmail for it this moment (Core.owes). Set by the app. */
  owes: () => boolean = () => false;

  /**
   * Nothing is asked of Gmail, and nothing waits for its inbox's list to be on show. (While its Undo is on offer the
   * list stays as it is.) `past`: nor does that count, or the Refresh that waits for it, once what it is for is seen to
   * be made: mail that was to leave the list has left it. (Nor while Gmail's count of the inbox is another than ours:
   * mail archived elsewhere is asked for when that has stood for a moment, and gone from there nobody would see it.)
   */
  private isFree(past = false): boolean {
    const { answers } = this;
    if (this.owes()) return false;
    const offer = answers.offered();
    if (offer && !(past && (!changeOf(offer.op)?.gone || !ids(this.inbox.home?.rows ?? []).some((id) => offer.ids.includes(id))))) return false;
    if (this.job || this.going || ((this.want || this.redo) && !offer) || this.load || this.blocked || this.broken || this.glance.wants || this.arrival.now || this.inbox.wonders) return false;
    return !this.labels.busy && !this.gmails.busy && !this.byHand.busy && !this.scans.pressing() && !this.ticks.leaving() && !this.stays.on && !answers.pending() && !answers.isParting();
  }

  /** It has a row on the first page of the inbox, or is about to have one there. */
  private rowed(id: ThreadId): boolean {
    const { home } = this.inbox;
    return !home || ids(home.rows).includes(id) || (this.inbox.isBehind(id) && !isFurther(home.view, this.lastMessage(id)));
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
    this.unwatch = KeptRows.in(this.env, box, (changes) => {
      if (onlyWriting(changes)) return;
      this.dirty = true;
      this.settle();
    });
  }

  /** The request in flight is over: this is its answer. */
  private over(ev: PortEvent): void {
    const { job } = this;
    if (ev.type === 'told' && job?.type === 'act' && job.op.type === 'star') this.inbox.starred(ev.ids ?? job.ids, job.op.on);
    if (ev.type === 'told' && job?.type === 'act' && job.op.type === 'inbox' && !job.part) this.rowsDue.told(ev.ids ?? job.ids);
    // Gmail was sent out of its reader for a change that is given up on the way, for the email the user has asked for by
    // now. Said as it is: told as the user's own way back to the list, it closed that email before it was ever up.
    if (ev.type === 'refused' && ev.held && job?.type === 'act' && job.sent && !job.trip && this.shown !== null && pageOf(this.env.hash()) !== null) {
      this.want = true;
      this.shown = null;
      this.say({ type: 'opened', id: null, asked: false });
    }
    this.job = null;
    this.saidAgain.drop();
    this.unlimit();
    this.say(ev);
    // (What was to go in the same step was not told: act/pair.ts.)
    if (job?.type === 'act' && job.also) this.say({ type: 'refused', cmd: job.also.cmd, held: true });
    // Gmail is free: what waited for that gets its turn in the same look.
    this.again = true;
  }

  // ---- what is written under the email that is up ----

  /**
   * The one place where a request that takes Gmail from the email it has up
   * asks whether it can be left. True: not at this look. It waits, or is
   * given up: then the email is the one that is being read again.
   */
  private held(job: Job | null, w: Where): boolean {
    const was = this.waitsIn;
    const may = job && w.at === 'reader' && this.wouldLeave(job, w.id) ? this.draft.may(w.view, job.type === 'undo' ? 'undo' : job.type === 'act' ? 'change' : 'leave') : 'yes';
    this.waitsIn = may === 'soon' && w.at === 'reader' ? w.id : null;
    if (may === 'no') this.giveUp(job!, w as Extract<Where, { at: 'reader' }>);
    else if (may === 'yes') return !!job && was !== null && this.gone(job, w, was);
    return true;
  }

  /** It takes Gmail from this email. (While that is being read the core asks for nothing that does but an Undo: whatever else is asked for comes once the user has left it.) */
  private wouldLeave(job: Job, id: ThreadId): boolean {
    switch (job.type) {
      case 'open':
        return !job.sent && job.id !== id;
      case 'close':
        return !job.sent;
      case 'read':
        return job.phase === 'home' && !job.hurried;
      case 'look':
        return !job.sent && !job.trip && !job.hurried;
      case 'act':
        return !job.sent && !job.trip && (!this.isAbout(job, id) || !!changeOf(job.op)?.parts);
      case 'undo':
        // (Whether Gmail stays where it is as it takes something back is not known.)
        return true;
      default:
        return false;
    }
  }

  /** A change that is made to this email, in Gmail's reader. */
  private isAbout(job: Act, id: ThreadId): boolean {
    return job.ids.length === 1 && job.ids[0] === id && inTheReader(job.op) && !this.tools.inRow.has(job.cmd);
  }

  /** Gmail does not save what is written there, or the user goes on writing: the key is given up, and nothing leaves. */
  private giveUp(job: Job, w: Extract<Where, { at: 'reader' }>): void {
    switch (job.type) {
      case 'open':
      case 'close':
        this.say({ type: 'entered', id: w.id });
        return this.answerOpen(w, false);
      case 'act':
        // (Tried once more, it is refused in the same moment, and so is the read in between: then it has failed.)
        if (this.isAbout(job, w.id)) return this.over({ type: 'refused', cmd: job.cmd, stuck: true });
        // One to other mail waits until this email is left after all.
        this.say({ type: 'entered', id: w.id });
        return this.over({ type: 'refused', cmd: job.cmd, held: true });
      case 'undo':
        // (The opposite is done by the mail's id then, and waits like any other change.)
        return this.over(refused(job));
      case 'read':
      case 'look':
        this.redo = true;
        return this.over({ type: 'rows', list: job.type === 'read' ? INBOX : job.list, stamp: job.stamp, rows: [], complete: false, asked: true });
    }
  }

  /** The email that was waited in is up no more, by the user's own doing: that is the later word. True: the request is over. */
  private gone(job: Job, w: Where, was: ThreadId): boolean {
    if (job.type !== 'open' || (w.at === 'reader' && w.id === was)) return false;
    if (w.at === 'reader') this.enter(w.id);
    // (On its way to a list there is nothing to be seen of it yet.)
    else if (w.at === 'list' || pageOf(this.env.hash()) !== null) this.say({ type: 'left' });
    else return false;
    this.answerOpen(w, false);
    return true;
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
    if (!view || !isList(view)) return this.beside(view);
    const page = pageOf(this.born.get(view) ?? '');
    if (page === null || (this.inbox.parted && isCategory(this.env.hash()))) return;
    if (!this.dirty && (page === 1 ? this.inbox.home : this.inbox.aside)?.view === view) return;
    this.dirty = false;
    this.looked = true;
    const from = this.out.length;
    const drawn = this.inbox.read(view, page, this.job?.type === 'read');
    // (What the user did is told before the rows that show it: else it would have changed nothing.)
    const rows = this.out.splice(from);
    this.byHand.witness(drawn.gone);
    this.out.push(...rows);
    this.answers.witness(drawn);
  }

  /**
   * Should Gmail load its list beside the email a tab was opened on, out of
   * sight (it was not seen to, live 2026-12-25), it is read there: the first
   * page of the inbox, for this tab never had another list. Seen before the
   * inbox ever was, it is what tells that the email is in it.
   */
  private beside(view: HTMLElement | null): void {
    if (!view || this.inbox.home || !this.dirty || !cleanHash(this.env.hash()).startsWith('inbox/')) return;
    this.dirty = false;
    const list = [...(view.parentElement?.children ?? [])].find((el): el is HTMLElement => el !== view && isList(el as HTMLElement) && !this.born.has(el as HTMLElement));
    if (!list || !(pagerOf(list)?.from === 1 || list.querySelector('td.TC'))) return;
    this.born.set(list, 'inbox');
    this.looked = true;
    this.inbox.read(list, 1, false);
  }

  /** A notice of Gmail's own that was not there at the last look: the screen is told. */
  private heed(): void {
    const was = this.noticed;
    this.noticed = noticeUp(this.env.doc);
    this.hush.look();
    // (One that nobody sees is no reason for ours to go.)
    if (isNewNotice(was, this.noticed) && !this.hush.on) this.onNotice?.();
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
      if (this.whole.returned()) this.want = true;
      else this.redo = true;
      this.glance.want();
    }
    const now = w.at === 'reader' ? w.id : null;
    if (now === this.shown || this.visits.passing(w)) return;
    if (now === null) return this.leave();
    if (this.shown !== null) this.byHand.left(this.shown);
    this.shown = now;
    this.enter(now);
  }

  /** The user is on this email, by one of Gmail's own ways. What it says of itself comes first, where nothing else tells whose mail it is. */
  private enter(id: ThreadId): void {
    this.ownHead.tell(id);
    this.say({ type: 'entered', id });
  }

  /** The reader was left with nobody here asking. Back on the list, sooner or later, its kept rows will be behind. */
  private leave(): void {
    const was = this.shown;
    this.shown = null;
    this.want = true;
    // (Gmail left it by itself, for what the user did to it with one of Gmail's own keys: the reading is not over by that.)
    if (was !== null && this.byHand.left(was)) this.say({ type: 'opened', id: null, asked: false });
    else this.say({ type: 'left' });
  }

  /**
   * This look was for the labels, or for something the user has Gmail do
   * itself: those send Gmail nowhere, and a request that is there waits. The
   * user can go somewhere all the same (Gmail's Back, right after the label
   * picker came up), and that is told now, not once they are done. (Not
   * where an email is asked for, or the list: that says itself where Gmail is.)
   */
  private meanwhile(w: Where): void {
    if (this.job?.type !== 'open' && this.job?.type !== 'close') this.track(w);
  }

  private idle(w: Where): void {
    // An address that names no email Gmail knows: Gmail's list stands under it, and is none for all anyone can tell.
    if (this.visits.coming(w, this.view() !== null) === 'never' && w.at === 'none') return this.env.go('us', 'inbox');
    if (w.at !== 'list') return;
    if (w.page !== 1) {
      // Left on a further page by a read that was cut short: Gmail's list stays on the first.
      this.env.go('us', 'inbox');
      return;
    }
    // An email was closed, and its step is left with nothing on it: the browser's Back would change nothing there.
    if (this.env.spare() && this.env.rewind()) return;
    if (!this.inbox.home) return;
    if (this.blocked && refreshButton(w.view) && loadingNotice(this.env.doc)) {
      this.blocked = false;
      this.redo = true;
    }
    // (That begins with a Refresh, and waits for what every Refresh does, below.)
    if (this.redo && !this.answers.pending() && !this.answers.offered()) {
      this.redo = false;
      this.want = false;
      return this.inbox.outdated();
    }
    if (this.load || this.scans.pressing()) return;
    // What is new comes first: that is what the user waits for. (Gmail's notice stays up meanwhile, with its Undo.)
    if (!this.answers.pending() && !this.ticks.leaving() && this.glance.start()) return;
    if (this.rowsDue.late()) this.want = true;
    // (With a Refresh that has to wait, below, it is left for the next bundle all the same.)
    if (!this.want || this.answers.offered()) this.ahead.go();
    if (!this.want) return;
    // Refresh takes Gmail's notice away, and its Undo with it (live 2026-12-23): while its Undo for the last change
    // is on offer, the list is left as it is. And while Gmail has yet to answer a change: its notice is on its way.
    // (Pressed before the notice was up, Refresh left it alone the one time that was tried: not built on.)
    if (this.answers.pending() || this.answers.offered()) return;
    this.reload();
  }

  /** Gmail's Refresh is pressed over its list. False: it is not there to be pressed right now, or its list is not on show. It stays wanted then, and is pressed at a later look. */
  private reload(): boolean {
    const view = this.view();
    if (this.load) return true;
    if (!view || view !== this.inbox.home?.view || this.scans.pressing()) return false;
    const fresh = refresh(this.env, view, this.settle);
    if (!fresh) return false;
    this.want = false;
    // The stamp is taken as Gmail is asked: what it is told from here on, these rows do not show.
    this.load = { stamp: this.tick(), fresh };
    return true;
  }

  /** Our own Refresh came back: the first page is fresh, as of the stamp taken when it was pressed. */
  private landed(): void {
    const { stamp, fresh } = this.load!;
    this.load = null;
    const { home } = this.inbox;
    // (The list was left, for something behind it or by Gmail itself: Refresh is pressed again when that is on show.)
    if (this.behind.on || fresh.left) this.want = true;
    // Gmail did not come back, or has another view on show by now (an email that was opened meanwhile): nothing to go by.
    if (fresh.late || fresh.left || !home || this.view() !== home.view) return;
    this.lost(home.rows.length === 0 && saysMore(home.view));
    this.blocked = false;
    this.inbox.loaded(stamp, fresh.at);
    this.rowsDue.loaded();
    if (this.broken) return;
    // Of an inbox in parts these rows are only some, and say nothing of where they stand in it. But each says how its
    // mail is, also where Gmail drew nothing anew: an email it left unread, say, is not taken for read any longer.
    if (this.inbox.parted) return this.say({ type: 'rows', list: INBOX, stamp, rows: this.inbox.standing(), complete: false, asked: false, apart: true });
    this.say({ type: 'rows', list: INBOX, stamp, rows: facts(home.rows), complete: home.whole, asked: false });
  }

  // ---- open and close ----

  /**
   * An email is asked for, and Gmail was behind our list up to now (away.ts
   * says what may follow what). The very one it has up there stays, and that
   * is said in this very look: it is on show from here on. To another one
   * Gmail goes from there, once it can. Where Gmail is after that.
   */
  private fromBehind(job: Extract<Job, { type: 'open' }>, w: Where): Where {
    if (!this.behind.on) {
      // The user has taken it from there to an email by one of Gmail's own ways: that is the later word (`visited`).
      if (this.visits.coming(w, this.view() !== null) === 'yes') this.underway(job);
      return w;
    }
    const to = 'all/' + nameOf(job.id, this.inbox);
    if (!this.behind.handOver(to, job.id)) {
      // (Its list first, where that is to have a row we have none of yet: it is brought back there as for anything else.)
      const { ofEmail } = this.behind;
      if (this.rowsDue.before(job.id) || !this.behind.goOn(this.view())) return w;
      if (ofEmail) job.onward = true;
      const at = this.where();
      // (At a search, say. It goes on from there, whatever that is.)
      return at.at === 'away' ? { at: 'none' } : at;
    }
    job.apart = this.outside = true;
    this.underway(job);
    const at = this.where();
    if (at.at === 'reader' && at.id === job.id) this.answerOpen(at, true);
    return at;
  }

  /** Gmail is at the email that comes of it, or on its way there: that is waited for from here on. */
  private underway(job: Extract<Job, { type: 'open' }>): void {
    job.sent = true;
    this.limit(OPEN_MS);
  }

  private opening(job: Extract<Job, { type: 'open' }>, w: Where): void {
    if (w.at === 'reader' && w.id === job.id) return this.answerOpen(w, job.sent);
    if (job.sent && this.visited(w)) return;
    const again = job.sent ? this.saidAgain.again(this.awaited(job.id)) : null;
    if (again === 'said') return;
    // (Neither said again nor waited for any longer: the user is at something else, and that is not over by this.)
    if (again === 'over') return this.env.go('us', 'inbox'), this.answerOpen({ at: 'none' }, true);
    if (!job.sent) {
      if (w.at === 'list' && this.rowsDue.waits(job.id)) return;
      const id = nameOf(job.id, this.inbox);
      // Not a conversation Gmail can be asked for, or Gmail is somewhere else altogether: it cannot be shown.
      if (!id || w.at === 'away') return this.answerOpen(w, false);
      job.sent = true;
      this.limit(OPEN_MS);
      // By the id Gmail itself writes there, worked out from the conversation's own. By the row's short one Gmail
      // writes its own over it as a new step, and the browser's Back would open the email again: that is the way
      // only for an id of a make nothing can be worked out for. (What Gmail's address says while an email is on show
      // is never kept for the next time: on the way from one email to another it names the one that is not up yet.)
      const inside = this.inbox.holds(job.id) || this.ownHead.holds(job.id) || (job.noted && this.inbox.has(job.id) === null);
      const to = (inside ? 'inbox/' : 'all/') + id;
      if (!inside) job.apart = true;
      // From one email to the next the step Gmail is on is written over. From the list a step is added, so that
      // the browser's Back comes back to the list, unless the step Gmail is on is one added for an email before:
      // the tab's history grows by one step, however many emails are read.
      // (Where a read that was cut short left Gmail on a further page, the step below is the first page's again. And where
      // it had put a step of its own on ours, on its way to mail behind our list: the browser's Back led to that mail.)
      const page = pageOf(this.env.hash());
      if (w.at !== 'reader' && !this.env.mine() && !this.env.held() && (page === null ? /^all(\/|$)/.test(cleanHash(this.env.hash())) : page > 1)) this.env.go('us', 'inbox');
      if (job.onward) this.saidAgain.sent();
      // (On its way to an email of the user's own choice, not up yet, it is as good as at one: else Back led to that one
      // and not to the list, where the same press a moment later has it lead there.)
      const between = w.at === 'reader' || (page === null && !this.env.held() && cleanHash(this.env.hash()).startsWith('inbox/'));
      return this.env.go('us', to, !between && !this.env.mine());
    }
    if (pageOf(this.env.hash()) !== null) {
      // Someone sent Gmail back to its list meanwhile (its Back button, the browser's): the reading is over, whichever
      // email was asked for, and from the moment Gmail's address says so. Were it said only once the list is in, the
      // asking could run out in between, and its answer alone would have the email that was up asked for again.
      // (Not where Gmail does not know the email: another one may be wanted by now.)
      if (!job.unknown) this.say({ type: 'left' });
      return this.answerOpen(w, true);
    }
    if (!this.late) return;
    // Gmail did not show it. Its address may still name the email while the list is on show: put right.
    if (w.at === 'none' && pageOf(this.env.hash()) === null) this.env.go('us', 'inbox');
    this.answerOpen(w, true);
  }

  /** The user sent Gmail to an email of their own choice while one was being opened or closed here, and that one is up: theirs is the last word. */
  private visited(w: Where): boolean {
    if (w.at !== 'reader' || !this.visits.named(w)) return false;
    this.enter(w.id);
    this.answerOpen(w, true);
    return true;
  }

  /** `moved`: Gmail was sent somewhere for it. */
  private answerOpen(w: Where, moved: boolean): void {
    this.rowsDue.done();
    this.shown = w.at === 'reader' ? w.id : null;
    if (this.shown !== null && this.job?.type === 'open' && this.job.id === this.shown) {
      this.caret.opens();
      if (this.job.noted) this.ownHead.tell(this.shown);
    }
    // Back on the list, sooner or later: its kept rows will be behind.
    if (moved) this.want = true;
    this.over({ type: 'opened', id: this.shown, asked: true });
  }

  private closing(job: Extract<Job, { type: 'close' }>, w: Where): void {
    if (w.at === 'list' || w.at === 'away') return this.answerOpen(w, job.sent);
    if (job.sent && this.visited(w)) return;
    if (!job.sent) {
      job.sent = true;
      this.limit(BACK_MS);
      // The list is written over the step Gmail is on: the tab's history is as long as it was.
      return this.env.go('us', 'inbox');
    }
    if (this.late) this.answerOpen(w, true);
  }
}
