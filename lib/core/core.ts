/**
 * The one door to the core. The screen reads from it and sends the user's
 * intents in; the runner sends in what Gmail shows. Every change goes
 * through `change`, so the cursor, the ticks and the open email always
 * agree with the list on screen, and the list on screen is one the panel
 * can lead back to.
 */
import { AllMail, type Asking } from './allMail';
import { BundleFirst, bundleSearch, type Wish } from './bundleFirst';
import { inView } from './bundles';
import { adopt, type Theirs } from './byHand';
import { Clearing, newestOf, type LastMessage } from './clearing';
import { Commands } from './commands';
import { Kept } from './kept';
import { Mail } from './mail';
import { isSearch } from './home';
import { InboxCount } from './inboxCount';
import { factsOf, LastInbox, type Noted } from './lastInbox';
import { applyOp } from './ops';
import { OnHome, type Card, type HomeCard } from './onHome';
import { bundlesOf, homeEntry, inboxEntry, keepOrder, nextOf, orderOf, type BundleInfo, type Counted, type PanelSettings } from './panel';
import { Older } from './older';
import type { FoundPage, Short } from './port';
import { Ticks } from './ticks';
import { Trail, type Passage } from './trail';
import { settle, targetsOf, type Then, type View, type Zone } from './view';
import { SENT_MAIL, SentMail } from './sentMail';
import { allView, bundleOf, byId, HOME, INBOX, labelOf, labelView, NO_LABEL, partOf, sentOf, sentView, wideOf, type Command, type Facts, type Labelled, type ListKey, type Op, type Part, type ThreadId, type Total, type ViewKey } from './types';

const READ: Op = { type: 'read', on: true };

export class Core {
  readonly mail: Mail;
  readonly commands: Commands;
  readonly view: View = { key: INBOX, cursor: null, picked: [], open: null, guest: null, zone: 'list' };
  private watchers = new Set<() => void>();
  /**
   * The order the panel keeps its bundles in while the counts change (see
   * keepOrder). None until the inbox was first read for the asking: until
   * then the bundles stand as their counts have them.
   */
  private held: ViewKey[] | null = null;
  /** The panel's order is set by the counts again when the inbox is next read for the asking. */
  private sortDue = true;
  /** What the panel counts for as long as the inbox was not read in this tab: how it was the last time. Null: it was read, or nobody noted it. */
  private last: LastInbox | null = null;
  /** The note of the last time is being read: in a moment the panel lists what is in that, and nothing until then. Set by whoever reads it. */
  noteDue: () => boolean = () => false;
  /** Whether there is such a note is known. Until then nothing is said of an inbox nobody has read. Set by the same. */
  noteSought: () => boolean = () => true;
  /** Steps the user took in the panel before it listed any bundle, first to last (see `step`). */
  private ahead: number[] = [];
  /** The panel's order is that of the last time, and stays when the inbox is read, unless the user asks for a refresh. */
  private lastOrder = false;
  /** All of the inbox was read once, or as much as is ever read of it. */
  private through = false;
  /** The inbox was not read in full: how many of it are not known (null: Gmail does not say), and how many Gmail has on a page. */
  private lacks: { rest: number | null; size: number; most: boolean; read: number } | null = null;
  /** How many conversations it has beside those that are known. (Once it was read in full that is not asked any more.) */
  private count = new InboxCount();
  /** An email that was up before the inbox was ever read, and was closed: the cursor goes on its row when the rows come. */
  private from: ThreadId | null = null;
  /** The row the cursor was on before the tab was loaded anew, as long as it is to come: no row has the cursor meanwhile. */
  private wanted: ThreadId | null = null;
  /** What Gmail's first page has. None before it was seen, and Gmail's count over it. */
  private first: ThreadId[] = [];
  /** The rows of the note of the last time were given their places (`placeNoted`). */
  private placed = false;
  /** An earlier tab has taken this one out of the inbox, and Gmail may not know it yet. Set by whoever knows. */
  takenOut: (id: ThreadId) => boolean = () => false;
  /** The panel's entries as they stand, until the next change. */
  private listed: readonly BundleInfo[] | null = null;
  /** What they are made from, for as long as the mail stays as it is. */
  private sums = new Kept<{ bundles: readonly BundleInfo[]; inbox: BundleInfo }>();
  private atHome = new Kept<BundleInfo>();
  /** The rows of the list on screen. */
  private here = new Kept<ReadonlySet<ThreadId>>();
  /**
   * The list on screen and the panel's keys as they stood after the last
   * change: what the next one is measured against. (Not asked for anew
   * when it begins: a change of the settings has happened by then.)
   */
  private was: readonly ThreadId[] = [];
  private order: ViewKey[] = [HOME];
  private home: OnHome;
  /** What is on the screen "View all" of a bundle. */
  private all: AllMail;
  private wrote: SentMail;
  /** What Gmail is asked for a bundle the user goes to before the inbox was read. */
  private early: BundleFirst;
  /** And before all of it is known, where the inbox is too long to be read to its end. */
  private older: Older;
  /** Where the screen went by itself, and the way back. */
  private trail = new Trail();
  /** The ticks the user's changes used up, for z. */
  private ticks = new Ticks();
  /** The email being read, or, with none, the one the cursor is on, where its place in the inbox is not known (Mail.isAdrift). */
  private lost: ThreadId | null = null;
  /** The email that was being read last. */
  private seen: ThreadId | null = null;
  /** In the change being made: the inbox was read, and there is no more to come of it. */
  private over = false;
  /** The email being read, as long as the user may only be passing by it (see `move`). */
  private by: ThreadId | null = null;
  /**
   * The user went on from the last email of "View all" that was read, or from
   * one whose place in the inbox is not known: so many emails on from `from`
   * is where they want to be (see `onward`). `read`: the inbox was read since.
   */
  private onto: { key: ViewKey; from: ThreadId; by: number; read?: boolean } | null = null;
  /**
   * An email is read as soon as it is up. False: its row goes on saying what
   * Gmail's own list says of it (the user turned "Mark read as soon as an
   * email opens" off). Set by the app.
   */
  readsAtOnce: () => boolean = () => true;
  /**
   * Emails that were unread as they came up for the user, and that the user has
   * not seen yet: whoever draws says when they have (lib/screen/unseen.ts). Null:
   * nobody says, and whatever is up counts as seen.
   */
  unseen: Set<ThreadId> | null = null;
  /** The email being read, archived already and with no row in the list, while it goes on being read (see `readsOn`). */
  private apart: ThreadId | null = null;
  /** Bundles that were cleared before the inbox was read: what the reading brings of them goes as well. */
  private clearings: Clearing[] = [];
  /** The bundle "View all" was opened from, and the row the cursor was on there. */
  private bundleAt: { label: string; cursor: ThreadId | null } | null = null;
  /** The bundle that was cleared by the change being made right now, though it may have had no row yet. */
  private cleared: ViewKey | null = null;

  /**
   * Both as they are at the moment of asking. `settings`: what the user set
   * about the bundles. `goesOn`: after a bundle is emptied the screen goes on
   * to the next one, unless the user turned that off.
   */
  constructor(
    private settings: () => PanelSettings,
    private goesOn: () => boolean = () => true,
  ) {
    this.mail = new Mail((view, f) => inView(view, f, settings()), settings);
    this.commands = new Commands(this.mail);
    this.home = new OnHome(this.mail, settings);
    this.all = new AllMail(this.mail, settings);
    this.wrote = new SentMail(this.mail, settings);
    this.early = new BundleFirst(settings);
    this.older = new Older(settings, this.mail.isPaged);
  }

  /** What a screen with more of a label than its bundle goes by. */
  private wide(key: ViewKey = this.view.key): AllMail | SentMail {
    return sentOf(key) === null ? this.all : this.wrote;
  }

  // ---- what the screen shows ----

  /** The rows of a bundle or of all its label's mail, newest first, or of Home, card by card. The screen we are on when none is named. */
  rows(key: ViewKey = this.view.key): readonly ThreadId[] {
    return key === HOME ? this.home.rows() : wideOf(key) !== null ? this.wide(key).rows(key) : this.mail.list(key);
  }

  /**
   * The rows of the screen on show, and in its place among them the email
   * being read that has no row (`apart`): what the steps to the next email
   * and the cursor go by. (Deleted, it is left like any other.)
   */
  private line(): readonly ThreadId[] {
    const rows = this.rows();
    const { apart } = this;
    if (apart === null || rows.includes(apart) || (apart !== this.view.open && apart !== this.onto?.from) || this.facts(apart)?.trash) return rows;
    const all = this.mail.all();
    const below = all.slice(all.indexOf(apart) + 1).find((id) => rows.includes(id));
    const at = below === undefined ? rows.length : rows.indexOf(below);
    return [...rows.slice(0, at), apart, ...rows.slice(at)];
  }

  /**
   * The rows of the screen as cards, in the order they stand: `rows(key)`
   * is these one after the other. Null: one plain list. (Only Home has
   * cards.)
   */
  groups(key: ViewKey = this.view.key): readonly Card[] | null {
    return key === HOME && this.homeCards ? this.home.cards() : null;
  }

  /** Home stands in cards, by the user's settings, and is not one list. */
  get homeCards(): boolean {
    return this.settings().homeLayout !== 'list';
  }

  facts(id: ThreadId): Facts | undefined {
    return this.mail.shown(id);
  }

  /**
   * The panel's entries: Home, then the bundles, in the order the panel
   * keeps them in. Each one's key is the key of its screen. (Home counts
   * what belongs on it at this moment, not the rows that merely stay there.)
   */
  bundles(): readonly BundleInfo[] {
    if (this.listed) return this.listed;
    const now = this.home.now();
    const home = this.atHome.of([now, this.mail.rev], () => homeEntry(now.map((id) => this.facts(id)!)));
    this.listed = [home, ...keepOrder(this.held, this.summed().bundles).map((b) => (this.isPart(b.key) ? { ...b, part: true, done: b.done && b.total > 0 } : b))];
    return this.listed;
  }

  /** The whole inbox, which the panel does not list. */
  inbox(): BundleInfo {
    return { ...this.summed().inbox, ...(this.isPart(INBOX) && { part: true }) };
  }

  /** The bundles in the order of their counts, and the whole inbox. (By the note of the last time they are made anew: what of that counts goes by more than the mail.) */
  private summed(): { bundles: readonly BundleInfo[]; inbox: BundleInfo } {
    const sum = () => {
      const rows = this.counted();
      return { bundles: bundlesOf(rows, this.settings()), inbox: inboxEntry(rows) };
    };
    return this.last ? sum() : this.sums.of([this.mail.rev, this.settings()], sum);
  }

  /** What the panel's counts are made from. */
  private counted(): readonly Counted[] {
    return this.last?.counted((id) => this.facts(id), (r) => this.clearings.some((c) => c.had(r))) ?? this.rows(INBOX).map((id) => this.facts(id)!);
  }

  /**
   * The inbox as it was the last time (lastInbox.ts): the panel starts with
   * that, its bundles in the order their counts had then. That order stays
   * once the inbox is read: a bundle that is new goes in where it belongs, and
   * none of the others changes its place under the user's hands. A bundle the
   * panel lists already, by rows that were there before the note, stays: the
   * user may have the mouse on it.
   */
  remember(rows: readonly Noted[]): void {
    if (!this.sortDue || this.last || !rows.length) return this.change(() => {});
    this.change(() => {
      const stood = this.bundles();
      this.last = new LastInbox(rows);
      this.lastOrder = true;
      this.held = orderOf(bundlesOf(rows, this.settings()));
      this.listed = null;
      const lists = new Set(this.bundles().map((b) => b.key));
      for (const { key } of stood) if (!lists.has(key)) this.last.settle(this.rows(key));
    });
  }

  /** The panel lists the bundles: by rows of this tab, or by the note of the last time, or because it is known that there are none. */
  get lists(): boolean {
    return !this.noteDue() && (this.last !== null || this.through || this.rows(INBOX).length > 0);
  }

  /** The entry the user has stepped to already with none known yet, by its place below Home (0: Home), if there will be `count` of them. Null: they have not. */
  stepped(count: number): number | null {
    return this.ahead.reduce<number | null>((at, by) => Math.max(0, Math.min(count, (at ?? (this.view.key === INBOX ? -1 : 0)) + by)), null);
  }

  /** What is known of the inbox is all of it, or as much as is ever read of it. (A read that was cut short, for an email that was opened, is neither.) */
  get readThrough(): boolean {
    return this.through;
  }

  /** The panel shows the inbox as it was the last time. */
  get remembers(): boolean {
    return this.last !== null;
  }

  /** This bundle, or the whole inbox, has older mail that is not read: the inbox is too long for that. */
  isPart(key: ViewKey): boolean {
    return !!this.lacks?.most && this.inboxShort() !== null && this.older.rest(key) !== 0 && (key === INBOX || key === NO_LABEL || labelOf(key) !== null);
  }

  /** Of the newest part of a long inbox more than half is dealt with, and there is more after it. */
  get runsLow(): boolean {
    return this.isPart(INBOX) && this.rows(INBOX).length < this.lacks!.read / 2;
  }

  /** All of the inbox is known. */
  private whole(): void {
    this.older.forget();
    // (Gone since: the cursor is on the one that stood below it.)
    if (this.wanted !== null) this.wanted = this.last?.nearest(this.wanted, new Set(this.rows())) ?? this.wanted;
    this.lacks = null;
    this.home.inboxWhole();
    this.last = null;
    this.through = true;
  }

  /** The inbox is known in part only: so many of its conversations, of so many (null: Gmail does not count them). `most`: no more of it is read by itself. Null: nothing says so. */
  inboxShort(): { seen: number; total: number | null; most: boolean } | null {
    if (!this.lacks || (this.lacks.rest !== null && this.lacks.rest <= 0)) return null;
    const { rest, most } = this.lacks;
    const seen = this.rows(INBOX).length;
    return { seen, total: rest === null ? null : seen + rest, most };
  }

  /**
   * How many conversations the screen we are on has beside the rows it has by
   * now, or Gmail's word where it does not count them. Null: nobody can say yet.
   * (An email no list has shown yet has no row.) Of a bundle that is what the
   * panel says of it, for as long as that goes by the note of the last time.
   * (Of "View all": `allCount`.)
   */
  toCome(): number | string | null {
    const { key } = this.view;
    const { rest } = this.count;
    const short = this.inboxShort();
    const rows = this.rows();
    const rowless = rows.filter((id) => this.mail.isAdrift(id)).length;
    if (key === INBOX && short) return short.total === null ? (typeof rest === 'string' ? rest : 'many') : short.total - short.seen + rowless;
    if (this.isPart(key)) return this.older.rest(key) ?? 'many';
    // (All of it was read: Gmail's count may still be off.)
    if (this.through) return 0;
    if (key === INBOX || rest === 0) return typeof rest === 'number' ? rest + rowless : rest;
    return this.last ? Math.max(0, (this.bundles().find((b) => b.key === key)?.total ?? 0) - rows.length + rowless) : null;
  }

  /**
   * The inbox is just being read for the first time, and there is no note of what
   * was in it (yet): what the panel counts is a part of it. Null: it counts all there is.
   */
  inboxSoFar(): { seen: number; total: number | null } | null {
    const { rest } = this.count;
    if (this.through || this.last || rest === null || rest === 0) return null;
    const seen = this.rows(INBOX).length;
    return { seen, total: typeof rest === 'string' ? null : seen + rest };
  }

  /**
   * `take` takes these rows in. Mail in the inbox that nobody had a row of is
   * one of those that were to come. Not on Gmail's first page as it stands
   * (`page`) where it is above one that was there: that is new mail. And one
   * that was thought to be in it, and is not by its own word, was none of them.
   * `of`: Gmail's count over them.
   */
  private counting(rows: readonly Facts[], take: () => void, of?: Total, page = false): void {
    const strange = new Set(rows.filter((f) => !this.mail.has(f.id)));
    const none = rows.filter((f) => !f.inbox && this.mail.isAdrift(f.id) && this.facts(f.id)?.inbox).length;
    take();
    if (of) {
      this.first = rows.map((f) => f.id);
      const here = new Set(rows.map((f) => f.id));
      return this.count.said(of, rows.length, this.rows(INBOX).filter((id) => !here.has(id)).length);
    }
    const last = page ? rows.findLastIndex((f) => !strange.has(f)) : -1;
    const came = rows.filter((f, i) => i > last && f.inbox && strange.has(f)).length - none;
    this.count.came(came);
    // (An inbox that was not read in full is read again by itself: "8 of 13" was said while the missing five of 8 came in.)
    if (this.lacks?.rest) this.lacks.rest = Math.max(0, this.lacks.rest - came);
  }

  /** An email no list has shown is not looked at any more: it is one of those that are to come again. */
  private letGo(id: ThreadId): void {
    const was = this.facts(id)?.inbox;
    this.mail.letGo(id);
    if (was && !this.mail.has(id)) this.count.came(-1);
  }

  /** The search of Gmail's that finds what is on Home. Null: the inbox says it all. */
  homeSearch(): ListKey | null {
    return this.home.search();
  }

  /** There is mail that may belong on Home and that no search could speak for yet (OnHome.unsure). */
  get homeUnsure(): boolean {
    return this.home.unsure();
  }

  /** What Gmail was told up to the number `to` of the counter its server knows of by now, and with it a search (Mail.unheard). Left unsaid: it knows of everything at once. */
  served(to: number): void {
    this.change(() => this.mail.serves(to));
  }

  /** It is not known yet what is on Home, and it shows nothing meanwhile (see `await`). */
  get waiting(): boolean {
    return this.home.waiting;
  }

  /** Home's cards by how much belongs in each. Null: Gmail has not said yet all that is on Home. */
  homeShape(): readonly HomeCard[] | null {
    return this.home.known ? this.home.shape() : null;
  }

  /** The names of Home's cards, whether or not anything is in them. */
  homeNames(): string[] {
    return this.home.names();
  }

  /**
   * The bundle on screen is one that can show more of its label than what is
   * in the inbox (a pinned label's), and what it shows. Null: it is none.
   */
  get viewsAll(): { on: Part } | null {
    const b = this.bundles().find((x) => x.key === bundleOf(this.view.key));
    return b?.kind === 'label' && b.pinned ? { on: partOf(this.view.key) } : null;
  }

  /** How many conversations "View all" or "Sent" has, as Gmail says it. Null: another screen is up, or that is not known yet. */
  allCount(): Total | null {
    return wideOf(this.view.key) === null ? null : this.wide().count();
  }

  /** The last search for "View all" or "Sent" could not be made. */
  get allFailed(): boolean {
    return wideOf(this.view.key) !== null && this.wide().failed;
  }

  /** The last time the screen went from one bundle to another by itself, or back: another object each time. */
  get passage(): Passage | null {
    return this.trail.last;
  }

  /** The commands that could not be done since this was last asked, for the notice. */
  failures(): Command[] {
    return this.commands.failures.splice(0);
  }

  /** The changes of a label that were made since this was last asked, for the label log. */
  labelled(): Labelled[] {
    return this.commands.labelled.splice(0);
  }

  /** `fn` runs after every change. Returns the call that stops it. */
  watch(fn: () => void): () => void {
    this.watchers.add(fn);
    return () => this.watchers.delete(fn);
  }

  private change<T>(fn: () => T): T {
    const key = this.view.key;
    const before = this.was;
    const lost = this.lost ?? this.onto?.from ?? null;
    const out = fn();
    this.listed = null;
    if (this.ahead.length && this.lists) for (const by of this.ahead.splice(0)) this.stepNow(by);
    const { cleared } = this;
    this.cleared = null;
    this.clearings = this.clearings.filter((c) => !this.through && this.commands.isOpen(c.cmd));
    this.last?.settle([...this.commands.open().flatMap((c) => c.ids), ...(this.view.open === null ? [] : [this.view.open])]);
    // (Closed, it keeps the cursor, and gets its row when the page with it is read. Unless that was all there is to read.)
    const under = this.over ? null : this.view.cursor;
    this.over = false;
    const left = lost !== null && ![this.view.open, this.view.guest, this.onto?.from, under].includes(lost) && this.mail.isAdrift(lost);
    if (left) this.letGo(lost);
    this.placeNoted();
    this.takeIn();
    this.home.look(this.view.key === HOME);
    this.all.look(this.view.key);
    let rows = this.line();
    // The bundle on screen had something in it and has nothing left: the screen goes on to the next one (see
    // nextOf), with no email up. Where the user turned that off it stays. (Home stays, and so do the whole inbox and "View all".)
    if (key !== INBOX && key !== HOME && wideOf(key) === null && this.view.key === key && (before.length || cleared === key) && !rows.length) {
      const to = this.goesOn() ? nextOf(this.order, key, this.bundles()) : key;
      Object.assign(this.view, { key: to, cursor: null, picked: [], open: null });
      this.trail.went(key, to);
      rows = this.rows();
    }
    // (Rows of a bundle the panel lists no more, or never did the last time, are on screen: it is listed with them.)
    if (this.last && rows.length && !this.bundles().some((b) => b.key === bundleOf(this.view.key)) && this.view.key !== INBOX) {
      this.last.settle(this.rows());
      this.listed = null;
    }
    this.trail.did();
    // (What stands next to an email whose place nobody knows only the note tells: once it is left, or gone, the cursor
    // is on that row, or else on the first one, and no other email comes up for it.)
    if (lost !== null && this.view.cursor === lost && (left || !rows.includes(lost))) Object.assign(this.view, { open: null, cursor: this.tookPlace(lost, rows) });
    const waits = this.awaitsRow(rows);
    settle(this.view, before, rows, this.here.of([rows], () => new Set(rows)));
    if (waits) this.view.cursor = null;
    this.lost = null;
    this.arrive();
    const on = this.view.open ?? this.view.cursor;
    if (on !== null && this.mail.isAdrift(on)) this.lost = on;
    this.seen = this.view.open ?? this.seen;
    // (The user has gone on from the email they were passing by: it is one like any other from here on.)
    if (this.by !== this.view.open) this.by = null;
    // (It is left, or has its row again.)
    if (this.apart !== null && (!rows.includes(this.apart) || this.rows().includes(this.apart))) this.apart = null;
    this.was = rows;
    this.order = this.bundles().map((b) => b.key);
    for (const w of this.watchers) w();
    return out;
  }

  /**
   * The tab was loaded anew with the cursor on a row, or with an email up, of a
   * further page of Gmail's: what stood below the first page stands there again
   * as it was noted (lastInbox.ts), from the moment that page is there. Once.
   * And one that has no row on its own page, now that this was read, is gone.
   */
  private placeNoted(): void {
    const { last, view: v } = this;
    for (const id of this.mail.strays()) if (this.mail.unplace(id, id === v.open || id === v.guest)) this.count.came(-1);
    if (!last || this.placed || this.through || v.key === HOME || !this.first.length) return;
    const due = [v.open, v.guest, v.cursor].find((id) => id !== null && this.mail.isAdrift(id)) ?? this.wanted;
    if (due === null || due === undefined || !last.facts(due)) return;
    this.placed = true;
    const below = last.below(this.first);
    if (!below) return;
    this.count.came(this.mail.place(below.rows.filter((r) => !this.takenOut(r.id)).map(factsOf), below.after).length);
    if (due === this.wanted) this.wanted = last.nearest(due, new Set(this.rows())) ?? due;
  }

  /** Of these rows the one that took the place of an email that has none, by the inbox as it was noted: the one below it, or, of the last, the one above. Null: it was not in it, or no row from below it is there yet. */
  private tookPlace(id: ThreadId, rows: readonly ThreadId[]): ThreadId | null {
    const { last } = this;
    if (!last) return null;
    const here = new Set(rows);
    return last.beside(id, 1, (x) => here.has(x))?.id ?? (last.beside(id, 1, () => true) ? null : last.nearest(id, here));
  }

  /** The cursor waits for the row it was on (`comeBack`): that is not among these, and may still come in. It gets it as it comes, unless the user has gone to another one. */
  private awaitsRow(rows: readonly ThreadId[]): boolean {
    const { wanted, view: v } = this;
    if (wanted === null) return false;
    const gone = v.cursor !== null || v.open !== null || v.guest !== null;
    if (!gone && v.key === HOME && this.waiting) return true;
    const here = !gone && rows.includes(wanted);
    if (here) v.cursor = wanted;
    // (Of "View all" and Home nobody can say what is still to come: the first rows tell.)
    const over = this.through || ((v.key === HOME || wideOf(v.key) !== null) && rows.length > 0);
    if (!gone && !here && !over) return true;
    this.wanted = null;
    return false;
  }

  /** The row the cursor waits for since the tab was loaded anew. Null: it waits for none. */
  get waitsFor(): ThreadId | null {
    return this.wanted;
  }

  /**
   * The email the user opened by one of Gmail's own ways has a row on the
   * screen we are on, or is in the inbox, or is known to be from now on: it
   * is the email being read, as if it had been opened here, on that screen,
   * else in the whole inbox. Closed before there were any rows, it gives
   * the cursor its row when they come.
   */
  private takeIn(): void {
    const v = this.view;
    if (v.guest === null && this.from === null) return;
    const inbox = this.rows(INBOX);
    const id = v.guest;
    const here = id !== null && this.rows().includes(id);
    if (id !== null && (here || inbox.includes(id))) {
      Object.assign(v, { key: here ? v.key : INBOX, cursor: id, picked: [], open: id, guest: null, zone: 'list' });
      // (The row that says whose mail it is may be from before it came up.)
      if (!this.unseen?.has(id)) this.isUp(id);
    }
    if (this.from === null || !inbox.length || (v.key === HOME && this.waiting)) return;
    if (v.open === null && this.rows().includes(this.from)) v.cursor = this.from;
    this.from = null;
  }

  // ---- the user ----

  /** Another bundle on screen, the cursor on its first row. `zone`: where the keys are from now on (where they were, when left out). */
  show(key: ViewKey, zone: Zone = this.view.zone): void {
    this.change(() => this.come(key, zone));
  }

  /** A tab that was loaded anew is on the screen it was on (lib/app/lastView.ts), and the cursor is on the same mail once there are rows, if that is among them. */
  comeBack(key: ViewKey, cursor: ThreadId | null): void {
    this.change(() => {
      this.come(key);
      this.wanted = cursor;
    });
  }

  /** The user goes to another screen: z does not lead back from there any more. */
  private come(key: ViewKey, zone: Zone = this.view.zone): void {
    this.ahead = [];
    this.trail.forget();
    this.ticks.forget();
    this.wanted = null;
    this.home.anew();
    this.all.come(key);
    this.wrote.come(key);
    this.older.come();
    Object.assign(this.view, { key, cursor: null, picked: [], open: null, guest: null, zone });
  }

  /**
   * The bundle on screen shows this part of its label's mail from now on.
   * Back at what is in the inbox, the cursor is on the row it was on there.
   * False: it is none that can.
   */
  viewPart(part: Part): boolean {
    const label = wideOf(this.view.key) ?? labelOf(this.view.key);
    const now = this.viewsAll;
    if (!now || label === null) return false;
    if (now.on === part) return true;
    const { cursor } = this.view;
    this.change(() => {
      this.come({ inbox: labelView, sent: sentView, all: allView }[part](label));
      if (now.on === 'inbox') this.bundleAt = { label, cursor };
      // (A row that is not in the bundle any more gives the cursor to the next one, as any that leaves: `settle`.)
      else if (part === 'inbox' && this.bundleAt?.label === label) this.view.cursor = this.bundleAt.cursor;
    });
    return true;
  }

  /** The keys: every conversation with the label comes on screen, or the bundle again where it is there already. */
  viewAll(): boolean {
    return this.viewPart(this.viewsAll?.on === 'all' ? 'inbox' : 'all');
  }

  /** The same with those the user has written in. */
  viewSent(): boolean {
    return this.viewPart(this.viewsAll?.on === 'sent' ? 'inbox' : 'sent');
  }

  /** Escape: from "View all" or "Sent" back to the bundle. Not while rows are ticked there. False: another screen is up. */
  leaveAll(): boolean {
    return wideOf(this.view.key) !== null && !this.view.picked.length && this.viewPart('inbox');
  }

  /** The user has come down to the row `i` of the list on screen (from 0): near the end of what was read of "View all", or of a bundle of a long inbox, there is more to read. */
  down(i: number): void {
    const { key } = this.view;
    if (wideOf(key) !== null ? this.wide().down(i) : this.isPart(key) && this.older.down(key, i, this.rows().length)) this.change(() => {});
  }

  /**
   * The panel's entry `by` places down from the one on screen comes on
   * screen (up when negative), the first or the last one at the ends. With
   * the whole inbox on screen no entry is marked, and the first step lands
   * on the first one. From any other screen the panel does not list, the
   * count starts at its first entry. At the start of a tab the panel has no
   * bundles for a moment: the step is made as soon as it has.
   */
  step(by: number): void {
    this.change(() => (this.lists ? this.stepNow(by) : void this.ahead.push(by)));
  }

  private stepNow(by: number): void {
    const list = this.bundles();
    const key = bundleOf(this.view.key);
    const i = list.findIndex((b) => b.key === key);
    const to = list[Math.max(0, Math.min(list.length - 1, (key === INBOX ? i : Math.max(i, 0)) + by))]!;
    if (to.key !== key) this.come(to.key);
  }

  /**
   * The keys go to the panel's bundles, or to the rows of the list. With
   * them in the panel an email being read closes: the keys there change
   * the bundle on screen, and the email would be left up from another one.
   */
  zone(to: Zone): void {
    this.change(() => {
      this.view.zone = to;
      if (to === 'panel') this.view.open = this.view.guest = null;
    });
  }

  /**
   * The cursor `by` rows down (up when negative). While an email is open,
   * the one it lands on opens. `passing`: the user may be on the way to one
   * further on (a key held down, or pressed again and again). It is the
   * email being read all the same, and every key is about it. Only Gmail is
   * not asked for it before `rest`: it marks as read whatever it shows.
   */
  move(by: number, passing = false): void {
    this.change(() => {
      const rows = this.line();
      const v = this.view;
      if (this.onto && Math.abs(by) === 1) return void (this.onto.by += by);
      if (this.lost !== null) return this.goBeside(this.beside(by), passing, v.open !== null);
      v.zone = 'list';
      if (!rows.length) return;
      v.cursor = rows[this.at(by)]!;
      const was = v.open;
      if (v.open !== null) v.open = v.cursor;
      // (At either end it is the same email as before: what was said of that one stays.)
      if (v.open !== was || !passing) this.by = passing ? v.open : null;
    });
  }

  /**
   * The email next to the one being read, where no list has shown yet where
   * that one stands: as the inbox was noted the last time (lastInbox.ts).
   * One that a page has shown since stands above it now, or is gone. Only
   * the last of those is the one before it.
   */
  private beside(by: number): Noted | null {
    if (this.lost === null || !this.last || this.view.key !== INBOX || Math.abs(by) !== 1) return null;
    const last = this.rows(INBOX).findLast((id) => !this.mail.isAdrift(id));
    return this.last.beside(this.lost, by as 1 | -1, (id) => {
      const f = this.facts(id);
      return !f || (f.inbox && (this.mail.isAdrift(id) || (by < 0 && id === last)));
    });
  }

  /** On to that one, and its email with it (`opens`). All that is known of it is what was noted, until it is up and says more itself. */
  private goBeside(to: Noted | null, passing: boolean, opens = true): void {
    if (!to) return;
    const { id } = to;
    if (!this.mail.has(id)) this.mail.observe(byId([id]), this.mail.tick(), [factsOf(to)], false);
    Object.assign(this.view, { cursor: id, open: opens ? id : null, zone: 'list' });
    this.by = passing ? id : null;
  }

  /** What the note of the last time has of an email that is up and that nothing in this tab has told of: it was in the inbox then. Null: nothing. */
  noted(id: ThreadId): Facts | null {
    return this.mail.has(id) ? null : (this.last?.facts(id) ?? null);
  }

  /**
   * The cursor is on an email that no list has shown yet, so it has no row and
   * nobody can say where that goes: 'read', the one the user has just closed,
   * 'next', one that stood beside it the last time and that they have not seen.
   * It gets its row when Gmail's page with it is read. Null: nothing of that.
   */
  get astray(): 'read' | 'next' | null {
    const { open, cursor } = this.view;
    if (open !== null || this.onto || cursor === null || cursor !== this.lost) return null;
    return cursor === this.seen ? 'read' : 'next';
  }

  /** The email the user is back from, or goes on from, whose row is on a page of the inbox that was not read yet: they wait for that. (So they do where it stands there by the note of the last time.) Null: none is waited for. */
  get rowDue(): ThreadId | null {
    if (this.through) return null;
    const { open, cursor } = this.view;
    if (open === null && cursor !== null && this.mail.isNoted(cursor)) return cursor;
    return this.astray ? cursor : this.onto && wideOf(this.onto.key) === null ? this.onto.from : null;
  }

  /** Nobody waits for that row any longer: the cursor is on the first row there is. */
  giveUp(): void {
    if (this.wanted !== null) this.change(() => (this.wanted = null));
    if (this.astray) this.change(() => (this.over = true));
  }

  /** The place of the row that is `by` rows down from the cursor's, or of the last one that way. */
  private at(by: number): number {
    const rows = this.line();
    const i = this.view.cursor === null ? -1 : rows.indexOf(this.view.cursor);
    return Math.max(0, Math.min(rows.length - 1, i + by));
  }

  /** The row the cursor would come to by `move`. Null: it is on the last one that way, or there is none, or nobody knows which. */
  beyond(by: number): ThreadId | null {
    if (this.lost !== null) return this.beside(by)?.id ?? null;
    const id = this.line()[this.at(by)] ?? null;
    return id === this.view.cursor ? null : id;
  }

  /**
   * On from the last row of "View all" while its email is being read, though
   * Gmail has more than was read so far. It is asked for no page while an
   * email is up, for it has one reader and one list and shows one of them. So
   * the email closes, the page is read, and the email the user went on to
   * opens as soon as it is known. Steps they take meanwhile count, and one
   * back brings up the email they came from. Whatever else they do is what
   * they want instead. False: there is nothing more, or this is another screen.
   *
   * The same, either way, from an email whose place in the inbox is not known
   * (a tab was opened on it, and it is on a further page than Gmail's first)
   * and nothing was noted of what is next to it (`beside`): the inbox is read
   * until it is known.
   */
  onward(by: 1 | -1 = 1): boolean {
    const { key, cursor, open } = this.view;
    if (open === null || cursor === null) return false;
    if (this.lost !== null ? this.beside(by) !== null : (by < 0 || wideOf(key) === null || this.beyond(1) !== null || !this.wide().want())) return false;
    this.change(() => {
      this.onto = { key, from: cursor, by };
      this.view.open = null;
    });
    return true;
  }

  /** The user is on the way to an email that nobody has seen yet: no key that changes mail is about the row the cursor is on. */
  get goesOnward(): boolean {
    return this.onto !== null;
  }

  /** After every change: the email they went on to is there, or it is known that there is none. */
  private arrive(): void {
    const { onto, view: v } = this;
    if (!onto) return;
    const same = v.key === onto.key && v.cursor === onto.from && v.zone === 'list' && !v.picked.length && v.open === null && v.guest === null;
    if (wideOf(onto.key) === null) return this.found(onto, same);
    const there = same && onto.by > 0 && this.beyond(1) !== null;
    if (same && !there && onto.by > 0 && this.wide().more) return;
    this.onto = null;
    if (there) v.cursor = this.rows()[this.at(onto.by)]!;
    // (Could Gmail not be asked, the list stays: the email would come up seconds after the key.)
    if (same && !this.wide().failed) v.open = v.cursor;
  }

  /** The same for one whose place in the inbox was not known: it is now, and with it the email they want, or the inbox was read and tells no more. */
  private found(onto: NonNullable<Core['onto']>, same: boolean): void {
    const rows = this.line();
    const by = this.mail.isAdrift(onto.from) ? 0 : onto.by;
    const to = rows.indexOf(onto.from) + by;
    if (same && onto.by !== 0 && !onto.read && (by === 0 || rows[to] === undefined)) return;
    this.onto = null;
    if (same) this.view.open = this.view.cursor = rows[Math.max(0, Math.min(rows.length - 1, to))]!;
  }

  /** The user may only be passing by the email being read: Gmail is not to be asked for it yet. */
  get passing(): boolean {
    return this.by !== null;
  }

  /** The user stays with the email being read: Gmail is asked for it now. */
  rest(): void {
    if (this.passing) this.change(() => (this.by = null));
  }

  /** The cursor on a row (a click). While an email is open, that row's opens, and the ticks go as they do in `open`. */
  point(id: ThreadId): void {
    this.change(() => {
      if (!this.rows().includes(id)) return;
      this.view.zone = 'list';
      this.view.cursor = id;
      if (this.view.open === null) return;
      this.by = null;
      this.view.open = id;
      this.view.picked = [];
      this.ticks.forget();
    });
  }

  /** A row's tick, flipped or set. */
  pick(id: ThreadId, on?: boolean): void {
    this.change(() => {
      const v = this.view;
      if (!this.rows().includes(id)) return;
      v.zone = 'list';
      const has = v.picked.includes(id);
      if ((on ?? !has) === has) return;
      this.ticks.forget();
      v.picked = has ? v.picked.filter((x) => x !== id) : [...v.picked, id];
    });
  }

  /** These rows are ticked, and no others: what the box over the list does, and its menu. */
  pickOnly(ids: readonly ThreadId[]): void {
    this.change(() => {
      const here = new Set(this.rows());
      this.ticks.forget();
      Object.assign(this.view, { picked: ids.filter((id) => here.has(id)), zone: 'list' });
    });
  }

  /** The same for one row that was right-clicked: its tick is there for the menu, and z does not bring it back. */
  pickForMenu(id: ThreadId): void {
    this.pickOnly([id]);
    this.ticks.lend();
  }

  /**
   * Read a row's email: the cursor's when none is named. The ticks go, as
   * they do in Gmail when a click on a row opens its email (live
   * 2026-12-24): a key that changes mail is then about the email that was
   * opened. Rows ticked while it is up stay ticked, also on the way to the
   * next email (`move`).
   */
  open(id: ThreadId | null = this.view.cursor): void {
    this.change(() => {
      if (id === null || !this.rows().includes(id)) return;
      this.view.zone = 'list';
      this.view.cursor = id;
      this.view.open = id;
      this.view.guest = null;
      this.view.picked = [];
      this.ticks.forget();
      this.by = null;
    });
  }

  close(): void {
    this.change(() => {
      const v = this.view;
      if (v.guest !== null && !this.rows(INBOX).length) this.from = v.guest;
      // (Archived in the tab before, and Gmail had it by then: it is no mail of the inbox any more.)
      else if (v.guest !== null) v.cursor ??= this.tookPlace(v.guest, this.rows());
      v.open = v.guest = null;
      this.onto = null;
    });
  }

  /**
   * A change to the mail under the keys right now: the ticked rows, else the
   * email being read, else the cursor's row. The ids are taken here, at the
   * key press, and the command keeps them.
   *
   * `then`: what becomes of the reading when the change takes the email
   * being read out of the list. 'next': the email below it comes up, as in
   * Gmail's split layout, where the list stands beside the email. 'list':
   * the reading is over and the list is back, the cursor on the row below,
   * as in Gmail where an email has the screen to itself.
   */
  act(op: Op, then: Then = 'next'): Command | null {
    return this.actOn(this.targets(), op, then);
  }

  /** The mail under the keys right now. */
  targets(): ThreadId[] {
    return targetsOf(this.view, this.line());
  }

  /**
   * The email being read was archived in the tab before this one, which was
   * loaded anew before Gmail was told (lib/app/owed.ts). It goes on being
   * read, as it did there: it has no row from now on and is not counted,
   * and Gmail is told once it is left. z takes it back like any change.
   */
  readsOn(): Command | null {
    const { open } = this.view;
    if (open === null) return null;
    return this.change(() => {
      const c = this.commands.add({ type: 'archive' }, [open]);
      if (c) this.apart = open;
      return c;
    });
  }

  /** A change that Gmail was not told of is not to be made after all: the mail shows as it was. */
  withdraw(c: Command): void {
    this.change(() => this.commands.withdraw(c));
  }

  /**
   * The same change to these conversations, whatever is under the keys:
   * those the label picker was opened for, a whole bundle, the row a button
   * stands on. The reading and the cursor go as they do for `act`. The
   * ticks of these conversations are used up; a row ticked beside them
   * keeps its tick, the change was not about it. `whole`: see `clear`.
   * `make`: what joins the commands for it.
   */
  actOn(ids: readonly ThreadId[], op: Op, then: Then = 'next', whole = false, make = (): Command | null => this.commands.add(op, ids, undefined, this.view.open)): Command | null {
    return this.change(() => {
      const v = this.view;
      const { lost } = this;
      const next = lost !== null && ids.includes(lost) ? (this.beside(1) ?? this.beside(-1)) : null;
      const c = make();
      if (!c) return c;
      // (What they did with Gmail itself before the last key here may be told only now: z is about that key first, and leads back from what it did.)
      if (this.commands.isNext(c)) this.trail.does(c.id, whole);
      // (What the user did with Gmail itself was about that mail, and not about their ticks here: but for where it is
      // the same mail, as from Gmail's menu for the ticked rows.)
      if ((c.hand === undefined || v.picked.every((id) => ids.includes(id))) && v.picked.some((id) => ids.includes(id))) {
        this.ticks.uses(c.id, { key: v.key, picked: v.picked, cursor: v.cursor });
        v.picked = v.picked.filter((id) => !ids.includes(id));
      }
      // (Where no list has shown yet what stands below it, it is what stood there the last time.)
      if (next && v.cursor === lost && !this.line().includes(lost!)) this.goBeside(next, false, v.open !== null && then === 'next');
      if (v.open === null || !c.ids.includes(v.open)) return c;
      // Marked unread, the email being read closes, as it does in Gmail: left up, it would be read again at once.
      if (op.type === 'read' && !op.on) v.open = null;
      // (On Home and in "View all" an archived row stays: the list is back with the cursor on it.)
      else if (then === 'list' && (((v.key === HOME || wideOf(v.key) !== null) && op.type === 'archive') || !this.line().includes(v.open))) v.open = null;
      return c;
    });
  }

  /** The number of a conversation's last message, by its row in Gmail's list. Set by whoever has the engine. */
  lastMessage: LastMessage = () => null;

  /** Before z takes anything back: what the user has only just done with Gmail itself is told. Set by the runner. */
  beforeUndo: () => void = () => {};

  /** What becomes of the reading when the user takes the email out of the list with one of Gmail's own buttons: as with our own keys. Set by the screen. */
  goes: () => Then = () => 'next';

  /** The user changed mail with Gmail itself (byHand.ts): our screen follows as it does for our own keys. */
  theirs(t: Theirs): void {
    // (Of a bundle that was not known in full their Undo is for the part Gmail was told: they want none of the rest gone either.)
    this.clearings = this.clearings.filter((x) => x.cmd.id !== t.takes);
    const c = (): Command => adopt(this.commands, this.mail, t);
    if (t.takes === undefined) this.actOn(t.ids, t.op, this.goes(), false, c);
    else this.undo(c);
  }

  /**
   * One change to every conversation of the bundle on screen: the whole of it
   * is archived, or deleted. Only a label's bundle and "No label" can be
   * cleared so, no other screen: never the whole inbox. The keys stay where
   * they are, on the bundle the screen goes on to. While all mail of its label
   * is on screen the bundle is what it is in the panel: its mail in the inbox.
   * Before the inbox was read not all of it is known: the rest goes as it
   * comes to be (clearing.ts).
   */
  clear(op: Op): Command | null {
    const key = bundleOf(this.view.key);
    const has = this.rows(key).length > 0 || (this.last !== null && this.bundles().some((b) => b.key === key && b.total > 0));
    if (key !== this.view.key && has) this.show(key);
    if (key !== this.view.key || (labelOf(key) === null && key !== NO_LABEL)) return null;
    const rows = this.rows();
    const newest = this.through || !has ? null : newestOf(this.rows(INBOX), this.lastMessage);
    if (newest === null) return this.actOn(rows, op, 'list', true);
    return this.actOn(rows, op, 'list', true, () => {
      const c = this.commands.begin(op, rows);
      const { hidden, nested } = this.settings();
      this.clearings.push(new Clearing(c, key, { hidden, nested }, this.mail.all(), newest));
      this.cleared = key;
      return c;
    });
  }

  /** Rows of the inbox came in, in its order: what belongs to a bundle that was cleared before they were known goes with it. */
  private takeRest(rows: readonly Facts[]): void {
    for (const c of this.clearings) this.commands.more(c.cmd, c.joins(rows, this.lastMessage));
  }

  /**
   * The change would take one of these conversations out of the list on
   * screen, by the same rule that makes the list. For whoever has to leave
   * the rows where they are for a while (the label picker while it is open).
   * (From Home only what is deleted goes.)
   */
  takesOut(ids: readonly ThreadId[], op: Op): boolean {
    const { key } = this.view;
    const here = (f: Facts): boolean => (key === HOME ? !f.trash : inView(key, f, this.settings()));
    return ids.some((id) => {
      const f = this.facts(id);
      return !!f && here(f) && !here(applyOp(op, f));
    });
  }

  /**
   * z. A row that comes back gets the cursor, unless an email is being read.
   * Was the change about ticked rows, they are ticked again, and the cursor
   * is where it was (ticks.ts). Where the change had emptied the bundle on
   * screen, the screen goes back to that bundle (see `goBack`). `take`: what
   * joins the commands for it, where it is no z.
   */
  undo(take?: () => Command | null): Command | null {
    if (!take) this.beforeUndo();
    return this.change(() => {
      const c = take ? take() : this.commands.undo();
      if (!c) return c;
      const v = this.view;
      const went = this.goBack(c);
      const rows = this.rows();
      const was = this.ticks.back(c.undoes ?? c.id, v.key);
      if (was) v.picked = was.picked.filter((id) => rows.includes(id));
      if (went && !was) return c;
      const back = was?.cursor && rows.includes(was.cursor) ? was.cursor : c.ids.find((id) => rows.includes(id));
      if (back !== undefined && v.open === null) v.cursor = back;
      return c;
    });
  }

  /**
   * The change `c` takes back made the screen go on from a bundle: that
   * bundle is on screen again, the cursor on its first row, or on the row
   * that was its last. Not where the user has gone about something else
   * since (trail.ts), nor from under an email that is up or rows that are
   * ticked: then the screen stays.
   */
  private goBack(c: Command): boolean {
    const v = this.view;
    const way = this.trail.back(c.undoes ?? c.id, v.key);
    const last = way && this.rows(way.from).find((id) => c.ids.includes(id));
    // (A bundle that was cleared before a row of it was known has none to come back.)
    if (!way || (last === undefined && c.ids.length > 0) || (v.open ?? v.guest) !== null || v.picked.length) return false;
    Object.assign(v, { key: way.from, cursor: way.whole ? null : (last ?? null) });
    this.trail.returned(way);
    return true;
  }

  /**
   * The settings that decide what is a bundle changed: every list is as
   * they say from now on, and the cursor, the ticks and the bundle on screen
   * follow as they do when mail leaves a list. An email being read that has
   * no place in its list any more is closed: only what the user does with
   * mail brings up the next one, and marks that read.
   */
  regroup(): void {
    this.change(() => {
      const { open } = this.view;
      if (open !== null && !this.line().includes(open)) this.view.open = null;
    });
  }

  // ---- Gmail, through the runner ----

  /**
   * Gmail has this email up in its reader. It marks what it shows as read, by
   * itself: at once where it is sent to the email by its address (18 of 18,
   * live 2026-12-25), else when the user's own setting in Gmail says so,
   * which may be never. Where the user wants it to be read at once it is so
   * from now on, else as soon as Gmail's list says it.
   */
  isUp(id: ThreadId): void {
    const last = this.lastMessage(id);
    this.mail.byGmail(id, READ, this.readsAtOnce() ? () => this.lastMessage(id) === last : 'perhaps');
  }

  /**
   * And it has come up for the user. They read it: whatever was to make it
   * unread before is off. But not before they have seen it. Until then its row
   * shows it as unread, though Gmail has it as read. Gone on from by then, it
   * is unread again (Commands.passedBy). Where the user does not want mail read
   * by its being up, all of that is Gmail's.
   */
  cameUp(id: ThreadId): void {
    if (this.unseen && this.readsAtOnce() && this.facts(id)?.unread) {
      this.unseen.add(id);
      return this.mail.byGmail(id, READ, 'perhaps');
    }
    this.unseen?.delete(id);
    this.commands.reads(id);
    this.isUp(id);
  }

  /** The user has seen the email that is up. */
  saw(id: ThreadId): void {
    if (!this.unseen?.delete(id)) return;
    this.change(() => {
      this.commands.reads(id);
      this.isUp(id);
    });
  }

  /**
   * The user has this email up in Gmail's reader by one of Gmail's own ways
   * (a tab opened on its address, the browser's Forward, an address typed
   * in). It takes the place of an email being read. Where it is in the
   * inbox it is the email being read itself; else it is a guest: Gmail's own
   * view of it stays on show, until the user leaves it, or until it is
   * known to be in the inbox after all (`takeIn`).
   */
  entered(id: ThreadId): void {
    this.change(() => Object.assign(this.view, { open: null, guest: id }));
  }

  /**
   * One of Gmail's lists, just loaded for the request made with `stamp`
   * (see Mail.observe). `asked`: it is the answer to a read that was asked
   * for. When that was the inbox, and it is due (the first time, and after
   * `resort`), the panel's order is set by the counts as they are now, and
   * kept from there: the counts change as the user reads and archives, and
   * the bundles stay where they are. The answer to a search says what is
   * on Home of the mail that is not in the inbox (onHome.ts), and that to a
   * search of which a `page` was asked for what is in "View all" (allMail.ts).
   * `short`: that is all that is read of the inbox, though it is not all of it.
   * `of`: how many it has by Gmail's count over these rows.
   */
  loaded(list: ListKey, stamp: number, rows: readonly Facts[], complete: boolean, asked = false, page?: FoundPage, short?: Short, of?: Total): void {
    this.change(() => {
      // (Mail with no label is on no "Sent", and there may be many thousands of it.)
      const some = list === SENT_MAIL ? rows.filter((f) => f.labels.length || this.mail.has(f.id)) : rows;
      this.counting(some, () => this.commands.evidence(this.mail.observe(list, stamp, some, complete, true, page && (this.all.after(list, page) ?? this.wrote.after(list, page)))), of);
      if (list === INBOX) this.takeRest(rows);
      if (list === INBOX && complete) this.whole();
      if (list === INBOX && asked && this.onto) this.onto.read = true;
      this.over = list === INBOX && asked && (complete || rows.length > 0);
      // (Each knows its own searches. The user may be on another screen by now.)
      if (page) return this.all.answered(list, stamp, rows, complete, page), this.wrote.answered(list, stamp, rows, complete, page);
      if (isSearch(list)) return this.home.answered(list, stamp, rows, complete);
      if (list === INBOX && asked) this.early.again();
      // (A read that was cut short before it saw a single row, with an email up that the tab was opened on, tells nothing.)
      if (list !== INBOX || !asked || (!complete && !rows.length)) return;
      // (What of it is not known stays as it is while the user archives and mail comes in.)
      if (short) this.last = null;
      this.through ||= !!short;
      if (short) {
        const read = this.rows(INBOX).length;
        this.lacks = { size: short.size, most: !!short.most, read, rest: short.total === null ? null : short.total - read };
        this.older.forget();
      }
      this.home.inboxRead(complete || !!short);
      if (!this.sortDue) return;
      this.sortDue = false;
      this.listed = null;
      if (!this.lastOrder) this.held = orderOf(bundlesOf(this.counted(), this.settings()));
      this.lastOrder = false;
    });
  }

  /**
   * The user asked for a refresh: the panel's order is set by the counts
   * again when the inbox is next read for the asking, and Home is worked
   * out anew, now and as what Gmail says to it comes in. "View all" on
   * screen is read again.
   */
  resort(): void {
    this.change(() => {
      this.sortDue = true;
      this.lastOrder = false;
      this.home.renew();
      if (wideOf(this.view.key) !== null) this.wide().renew(true);
    });
  }

  /** The inbox is brought up to date: "View all" with it, while it is on screen. */
  freshen(): void {
    if (wideOf(this.view.key) !== null) this.change(() => this.wide().renew(false));
  }

  // ---- what is not made yet ----

  /**
   * Something the user did is still to be told, shown or settled, whatever it
   * waits for (Gmail's word, a rest, a read, the next trip), or mail is still
   * to be unread again. For whoever would send Gmail somewhere of its own
   * accord meanwhile (lib/engine/ahead.ts): what is owed goes first.
   */
  owes(): boolean {
    return this.commands.open().length > 0 || this.commands.owes();
  }

  // ---- what Gmail is asked for "View all", for the runner ----

  /** What is due to be asked for. Null: nothing is. */
  allDue(): Asking | null {
    return this.wide().next();
  }

  /** The runner asks Gmail for it now (`cut` false), or that was cut short: it is due once more. */
  allGoes(what: Asking, cut = false): void {
    if (cut) this.all.again(what.list), this.wrote.again(what.list);
    else this.wide().goes(what);
  }

  /** The bundle on screen has mail that no page of Gmail's has shown yet, and Gmail is to be asked for it before the inbox is read (bundleFirst.ts). Null: nothing of that. */
  bundleDue(): Wish | null {
    const { key } = this.view;
    const labels = (): string[] => this.counted().flatMap((r) => r.labels);
    if (this.through) return this.isPart(key) ? this.older.due(key, this.rows(key), this.lacks!.size, labels) : null;
    const total = this.bundles().find((b) => b.key === key)?.total ?? 0;
    // (Those that are there by the note alone are still to be shown by Gmail.)
    return this.early.due(key, this.rows(key).filter((id) => !this.mail.isNoted(id)).length, total, labels);
  }

  /** The bundle on screen has mail by the panel, and none of its rows is there yet: they are on their way. */
  get bundleComes(): boolean {
    const { key } = this.view;
    return !this.through && bundleSearch(key, this.settings(), () => []) !== null && !this.rows(key).length && !!this.bundles().find((b) => b.key === key)?.total;
  }

  /** Gmail was asked for it, and has answered with these. `had`: the rows it had before, `page`: Gmail's numbers over that page, where one was asked for. */
  bundleCame(wish: Wish, rows: readonly Facts[], had: ReadonlySet<ThreadId>, page?: FoundPage): void {
    if (wish.page) return this.change(() => this.older.came(wish.key, rows.map((f) => f.id), had, this.rows(wish.key).length, page));
    const has = new Set(this.rows(wish.key));
    this.early.came(wish, rows.some((f) => has.has(f.id)));
  }

  /**
   * Home shows nothing until it is known what is on it (`on`): its search
   * was answered, or, where the inbox says it all, that was read, or whoever
   * has the clock says that it took long enough (`on` false). A tab starts
   * with it: rows that come in a second later would push the cards down
   * under the user's eyes.
   */
  await(on: boolean): void {
    if (on !== this.home.waiting) this.change(() => (this.home.waiting = on));
  }

  /** That read is still to come. (So it is before the inbox was read for the first time.) */
  get resorting(): boolean {
    return this.sortDue || this.last !== null;
  }

  /** The list Gmail has on show as it stands, loaded with `stamp` a while ago (see Mail.observe). */
  observed(list: ListKey, stamp: number, rows: readonly Facts[], complete: boolean, of?: Total): void {
    this.change(() => {
      this.counting(rows, () => this.commands.evidence(this.mail.observe(list, stamp, rows, complete)), of, true);
      if (list === INBOX) this.takeRest(rows);
      if (list === INBOX && complete) this.whole();
    });
  }

  /** Rows Gmail loaded for a request, that say nothing of each other's places: each is taken in by itself, all in one step. */
  each(list: ListKey, stamp: number, rows: readonly Facts[]): void {
    this.change(() => {
      this.counting(rows, () => rows.forEach((f) => this.commands.evidence(this.mail.observe(list, stamp, [f], false, true))));
    });
  }

  /** Rows Gmail drew just now by itself: they are as of this moment. */
  news(list: ListKey, rows: readonly Facts[]): void {
    this.change(() => {
      this.counting(rows, () => this.commands.evidence(this.mail.observe(list, this.mail.tick(), rows, false)));
      if (list === INBOX) this.takeRest(rows);
    });
  }

  /** Gmail took these conversations out of the inbox it has on show, just now (see Mail.left). */
  left(ids: readonly ThreadId[]): void {
    this.change(() => this.commands.evidence(this.mail.left(ids, this.mail.tick())));
  }

  /** Something about a command changed (told, answered, given up). */
  update(fn: (commands: Commands) => void): void {
    this.change(() => fn(this.commands));
  }
}
