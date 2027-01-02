/**
 * What Gmail's lists of the inbox say: its pages as they were last read,
 * what changed in them since, which conversations are in the inbox by now,
 * and each conversation's row for the screen to copy. It says what it finds
 * ("page", "news", "gone", "stale") and asks nothing of Gmail.
 *
 * It is told what Gmail was asked to do, for the rows on show are often
 * behind that: which conversations were to be taken out of the inbox or
 * brought back into it, and when the list was loaded afresh.
 *
 * What it goes by, looked up on real Gmail:
 * - Gmail's count of the inbox is not always right on a page just loaded:
 *   it is used to find out that something is missing, never as proof
 *   (2026-12-23).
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
 *
 * Not looked up: what stands on the first page of several for a moment once
 * all of its rows have left it in one go. An empty page there is not taken
 * for an empty inbox before it was loaded afresh (`emptied`).
 *
 * An inbox that Gmail splits (parted.ts) has only a part of itself in that
 * list, and nothing there tells of the rest: neither the count, nor where a
 * new row stands among all of the mail, nor what became of one that is
 * missing. So there the list is read for what it does tell (what a row says
 * of its conversation, that a row went which Gmail was told to take out),
 * and the search that has all of the inbox for everything else (`Parts`).
 * Of a conversation with a row in the list that row is the one to copy. Where
 * that search has to wait for the user, the list is shown for what it has
 * (`showParts`).
 */
import { INBOX, type Facts, type ThreadId } from '../core/types';
import { Blinks } from './blink';
import { countOver, pagerOf, readRows, systemNames, wordsOf, type Row } from './dom';
import type { Loop } from './loop';
import { asOne, partedIn, type Parted } from './parted';

/**
 * A longer inbox is not gone through to its end: its newest conversations are
 * read, up to the page that has this one, and a bundle's older ones when the
 * user comes to it (lib/core/older.ts). Read to its end one of 5,000 takes
 * minutes, each time.
 */
export const MOST_READ = 500;
/** Nor for more pages than this, where Gmail has few on each. */
export const MAX_PAGES = 20;

/** Gmail's count and its rows move a moment apart: a difference between them counts once it has stood this long. */
export const DOUBT_MS = 1_000;
/** How long Gmail's count has to stand before a page that looks like the whole inbox is taken for it, where rows left that page with no telling why: the count moves a moment apart from the rows. Less than DOUBT_MS. */
export const SETTLE_MS = 300;
/** Gmail has said that it brought mail back whose row never left: so long after it was told, the row is not about to leave any more (0.05-0.3s after the press that was taken back). */
export const STAYED_MS = 700;
/** How many rows of conversations that left the inbox are kept, for the screen to show one that is brought back. */
export const KEPT_LEFT = 200;
/** How many rows that searches of Gmail's found are kept besides those that may be on the screen now. */
export const KEPT_FOUND = 200;

/** A page of the inbox as it was last read. */
export interface Page {
  view: HTMLElement;
  rows: Row[];
}

/** The first page of the inbox as it was last read. */
export interface Home extends Page {
  /** The stamp of the load the rows are from. 0: Gmail's own, before anything was asked of it. */
  stamp: number;
  /** The page holds the whole inbox. */
  whole: boolean;
}

/** What a reading of a page shows of what became of its conversations: rows Gmail drew anew, and conversations it took out of the inbox. */
export interface Drawn {
  news: readonly Row[];
  gone: readonly ThreadId[];
}

/** The inbox's pages, for whoever reads through them or works in them. */
export interface Pages {
  /** The first page. None before it was seen. */
  readonly home: Readonly<Home> | null;
  /** When that was first seen. */
  readonly homeAt: number;
  /** The further page that was read last. */
  readonly aside: Readonly<Page> | null;
  /** The first page has just been loaded afresh: every row of it is as Gmail has it, as of `stamp`. `since`: when Gmail was asked for that. */
  loaded(stamp: number, since: number): void;
  /**
   * The inbox was read through: these are its conversations, or (null) the
   * read could not tell them all. `reading`: the email that is being read.
   * `most`: it told as much as is ever read of one.
   */
  known(all: readonly ThreadId[] | null, reading: ThreadId | null, most?: boolean): void;
  /** Each of these conversations as it was last read, wherever that was. */
  facts(list: readonly ThreadId[]): Facts[];
}

/** For whoever reads the list of a search: Gmail blinks a star there as it does in its inbox (blink.ts). */
export interface Steady {
  /** These rows, just read, with the star of each as it is but for a blink. */
  steady(rows: Row[]): Row[];
}

/** For mail that is not in the inbox: what a search of Gmail's shows of it (search.ts). */
export interface Found extends Steady {
  /** A search was made just now, and these are its rows: the screen's copies of mail that is not in the inbox are made of them. `wanted`: the conversations a search found that may be on the screen now. Their rows are kept, however many there are. */
  found(rows: readonly Row[], wanted: ReadonlySet<ThreadId>): void;
}

/** An inbox that Gmail splits, for whoever reads it through the search that has all of it (sweep.ts, glance.ts). */
export interface Parts extends Steady {
  /** How it is split, as its list was last seen. Null: it is one list. */
  readonly parted: Parted | null;
  /** There is something to make our list of. */
  readonly ready: boolean;
  /** These rows stand on a page of that search. */
  swept(rows: readonly Row[]): void;
  /** All of it was found, and Gmail counted this many over it. */
  counted(found: number, total: number | null): void;
  /** Gmail's count over that search is what is known of the inbox, as far as that can be told. */
  agrees(total: number | null): boolean;
  /** Mail that is known to be in the inbox is not among these. */
  misses(found: { has(id: ThreadId): boolean }): boolean;
  /** The inbox has to be read again. */
  outdated(): void;
  /** What the rows of its list say of mail that is known to be in the inbox. */
  standing(): Facts[];
}

/** What it is told of the changes Gmail was asked for (act/). */
export interface Asked {
  /** The row of a conversation as it was last read, also while its list is out of sight. */
  row(id: ThreadId): Row | undefined;
  /** Gmail was told to take these rows of the list on show out of the inbox. */
  takenOut(rows: readonly Row[]): void;
  /** Gmail was told to take this conversation out of the inbox, with its list out of sight. */
  takenOutUnseen(id: ThreadId): void;
  /** Gmail gave this conversation a star (`on`), or took it off, with its list out of sight. */
  starredUnseen(id: ThreadId, on: boolean): void;
  /** Gmail was told to bring these conversations back into the inbox. */
  comingBack(list: readonly ThreadId[]): void;
  /** Gmail has said that it did. */
  cameBack(list: readonly ThreadId[]): void;
  /** Gmail was told to put a star on these conversations, or to take it off: for a while after that their rows may blink (blink.ts). */
  starred(list: readonly ThreadId[], on: boolean): void;
  /** Gmail says in a notice when it has done to these stars what it was just told: `said`, whether it has. */
  starsSaid(list: readonly ThreadId[], said: () => boolean): void;
  /** What these rows, just read, say of their stars is to be gone by. Not so: it is known in a moment, and the list is looked at again then (blink.ts). `pressed`: the star of this one was pressed here a moment ago. */
  starsStand(rows: readonly Row[], pressed?: ThreadId | null): boolean;
  /** The row is not to be gone by: Gmail was told to take this conversation out, and it still stands there, or to bring it back, and it was not seen to since. */
  isBehind(id: ThreadId): boolean;
}

export const facts = (rows: readonly Row[]): Facts[] => rows.map((r) => r.facts);
export const ids = (rows: readonly Row[]): ThreadId[] => rows.map((r) => r.id);
/** (A row that was not read anew has the very same ones: keptRows.ts.) */
const same = (a: Facts, b: Facts): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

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

/**
 * The conversations whose row stands where it stood, going by the others, and has
 * not become unread: drawn anew like that it says nothing new. Gmail draws its
 * whole list anew 0.9s after a label (Q262). Mail that is new in its conversation
 * would have put it on top, or made it unread.
 */
export function unmoved(was: readonly Row[], now: readonly Row[]): Set<ThreadId> {
  const before = new Map(was.map((r, i) => [r.id, i]));
  const both = now.filter((r) => before.has(r.id));
  const at = both.map((r) => before.get(r.id)!);
  const out = new Set<ThreadId>();
  // (None that stood below it is above it now, and from the end up none that stood above it is below.)
  let most = -1;
  both.forEach((r, i) => {
    if (at[i]! > most && !(r.facts.unread && !was[at[i]!]!.facts.unread)) out.add(r.id);
    most = Math.max(most, at[i]!);
  });
  let least = Infinity;
  for (let i = both.length - 1; i >= 0; i--) {
    if (at[i]! > least) out.delete(both[i]!.id);
    least = Math.min(least, at[i]!);
  }
  return out;
}

/** Two readings of its list, for what is asked of each row: how it was, and whether it stands where it stood. */
interface Before {
  was: ReadonlyMap<ThreadId, Row>;
  unmoved: ReadonlySet<ThreadId>;
}
const since = (was: readonly Row[], now: readonly Row[]): Before => ({ was: new Map(was.map((r) => [r.id, r])), unmoved: unmoved(was, now) });

/** The rows that stand above one they stood below. */
function risen(was: readonly Row[], now: readonly Row[]): Set<ThreadId> {
  const before = new Map(was.map((r, i) => [r.id, i]));
  const up = new Set<ThreadId>();
  let above = Infinity;
  for (const r of [...now].reverse()) {
    const at = before.get(r.id);
    if (at === undefined) continue;
    if (at > above) up.add(r.id);
    else above = at;
  }
  return up;
}

export class Inbox implements Pages, Parts, Found, Asked {
  parted: Parted | null = null;
  /**
   * Of an inbox in parts there is something to show: a page of the search
   * that has all of it, or the list of Primary where that has mail. Not
   * before: an empty Primary is no empty inbox, and rows in the order of
   * their sections are in no order of the inbox's. (They are put in one
   * where the search has to wait: `showParts`.)
   */
  private begun = false;
  /** How many more Gmail counts over that search than it finds. */
  private over = 0;
  /** New conversations its list showed, for which the search was asked for once. */
  private wondered = new Set<ThreadId>();
  home: Home | null = null;
  /** Which conversations are in these rows of it. */
  private here: { rows: readonly Row[]; ids: ReadonlySet<ThreadId> } = { rows: [], ids: new Set() };
  homeAt = 0;
  aside: Page | null = null;
  /** Gmail's count over the first page was said. (It is written a moment after the rows.) */
  private countSaid = false;
  /** The first page was not the whole inbox, and lost all of its rows: the mail that comes next may only not be there yet. Until rows are, or the list was loaded afresh. */
  private emptied = false;
  /** Conversations that left the first page, pushed off its end or taken out of the inbox: which, the count will tell. */
  private unsure = new Set<ThreadId>();
  /** The count under which the page looked like the whole inbox while some had left it so, and whether it has stood long enough since. */
  private stood: { total: number | null; due: boolean; stop(): void } | null = null;
  /** Every conversation's row as it was last read: its ids, and Gmail's own row for the screen's copy. */
  private store = new Map<ThreadId, Row>();
  /** Conversations that left the inbox whose row is still kept, the first to leave first. */
  private attic = new Set<ThreadId>();
  /**
   * Rows that searches of Gmail's found, those of the last one at the end:
   * what mail that is not in the inbox looks like. Each is newer than any
   * row of the inbox's that is kept for its conversation (`read`).
   */
  private sought = new Map<ThreadId, { row: Row; words: string; rev: number }>();
  /** A number for each conversation's row, a new one each time it was seen drawn anew or saying something else. */
  private revs = new Map<ThreadId, number>();
  private drawn = 0;
  /** The words of each row as they were last read: a row can say something else with nothing the core goes by changed (its preview, its date, what its star is called). */
  private words = new Map<ThreadId, string>();
  /** The conversations of the inbox, going by the last full read and what Gmail drew since. Null: there was none yet. */
  private all: Set<ThreadId> | null = null;
  /** These are all of them: no read since then came out with less than the whole inbox. */
  private sure = false;
  /** When the whole inbox was last read. */
  private knownAt = -1;
  /** When the first page was last looked at. */
  private pageAt = -1;
  /** Gmail's count differs from the conversations known: waiting to see whether it stays so. */
  private doubt: (() => void) | null = null;
  private doubted = false;
  private staleSaid = false;
  /** Its newest part was read, and the rest is not read by itself. */
  private most = false;
  /**
   * Rows of conversations Gmail was told to take out of the inbox, as they
   * stood then. Such a row can still stand for a moment, even change what
   * it says (an email read a moment ago turns read in the list), and when
   * Gmail was told through its reader the list was not even on show: back
   * on show it is behind. The row tells nothing until Gmail has taken it
   * out, put it somewhere else, or loaded the list afresh. (Drawn anew
   * where it stood, it is behind as before: `unmoved`.)
   */
  private behind = new Map<ThreadId, HTMLElement>();
  /**
   * Conversations Gmail was told to bring back into the inbox, whose row it
   * has not been seen to put back since. The list may have been read last
   * before their rows left it (Gmail's reader came up at that moment), so
   * that they are first missed long after the Undo: that is the change that
   * was taken back, not the conversation leaving. That such a row is missing
   * tells nothing until Gmail has drawn it anew or loaded the list afresh:
   * asked to do that after it was told, which each stands here with the time
   * of. A Refresh from before that comes back without them.
   */
  private returning = new Map<ThreadId, number>();
  /**
   * How the row of each of those that are `behind` was then. Taken back right
   * away (e z), Gmail may never come to take the row out: it stands where it
   * stood, the same one, and counted as behind until the list was loaded
   * afresh. A star put on it had no answer, and all that came after it for that
   * mail waited (live tool, round 24). So once Gmail has said that it brought
   * the mail back, and the row stands there still a moment later (`stayed`), it
   * counts again, and what it says otherwise than then is news.
   */
  private then = new Map<ThreadId, Facts>();
  private stayed = new Set<ThreadId>();
  /**
   * Rows of conversations that got a star, or lost it, in Gmail's reader,
   * until they say so. Such a row changes 0.18s later, also out of sight,
   * and may be behind in everything else it says for a while more (that it
   * was read, or marked unread): its star changing is no news of the rest.
   */
  private starring = new Map<ThreadId, { el: HTMLElement; on: boolean }>();
  private blinks: Blinks;

  /**
   * `wonder`: the list of an inbox in parts shows something new, and cannot tell what it means for the inbox.
   * `starredThere`: the star of an email was changed in Gmail's reader.
   */
  constructor(
    private loop: Loop,
    private wonder: () => void = () => {},
    private starredThere: (id: ThreadId) => void = () => {},
  ) {
    this.blinks = new Blinks(loop);
  }

  /** Nothing is waited for any more. What was read stays, for the screen. */
  stop(): void {
    this.undoubt();
    this.behind.clear();
    this.then.clear();
    this.returning.clear();
    this.starring.clear();
    this.blinks.stop();
    this.stood?.stop();
    this.stood = null;
  }

  // ---- what was read ----

  /** A conversation's row as it was last read, on whichever page, or as a search found it where it is not in the inbox. */
  row(id: ThreadId): Row | undefined {
    return this.outside(id)?.row ?? this.store.get(id);
  }

  /**
   * Another word whenever `row` or `rev` may answer otherwise than before, for
   * any conversation: a row was read anew or let go, a search found one, or
   * one that a search found is in the inbox by now or no longer.
   */
  get turn(): string {
    return `${this.drawn}|${this.store.size}|${[...this.sought.keys()].map((id) => (this.holds(id) ? '' : id)).join()}`;
  }

  /** A number that is another one whenever Gmail drew that row anew or made it say something else. 0: no such row. */
  rev(id: ThreadId): number {
    return this.outside(id)?.rev ?? this.revs.get(id) ?? 0;
  }

  /** The conversation is in the inbox, going by the rows read there and by what Gmail was told: not one that has left it since, nor one that never had a row there. */
  holds(id: ThreadId): boolean {
    return this.store.has(id) && (this.returning.has(id) || this.has(id) !== false);
  }

  /** What a search found of a conversation that is not in the inbox. (Of one that is, the inbox's own row counts: it has buttons the other has not.) */
  private outside(id: ThreadId): { row: Row; rev: number } | undefined {
    return this.holds(id) ? undefined : this.sought.get(id);
  }

  facts(list: readonly ThreadId[]): Facts[] {
    return list.flatMap((id) => this.store.get(id)?.facts ?? []);
  }

  get ready(): boolean {
    return !this.parted || this.begun;
  }

  /** It is known which conversations are in the inbox. */
  isKnown(): boolean {
    return this.sure;
  }

  /** All of it was read, or as much as is ever read of one: Refresh on its first page is enough to keep up with it. */
  isRead(): boolean {
    return this.sure || this.most;
  }

  /** When all of it was last read. Null: that is not known. */
  get readAt(): number | null {
    return this.sure ? this.knownAt : null;
  }

  /**
   * This one is among them. (One that was still is after a read that could
   * not tell all: nothing has shown it leaving. Unless the first page holds
   * the whole inbox by now, and has not got it.) Null: that is not known.
   */
  has(id: ThreadId): boolean | null {
    if (this.isMissing(id)) return false;
    return this.all?.has(id) || (this.sure ? false : null);
  }

  /** As of when that is known. */
  knownSince(id: ThreadId): number {
    return this.isMissing(id) ? this.pageAt : this.knownAt;
  }

  /** The first page holds the whole inbox, and this one is not there. (Not while rows left that page with no telling why, nor one that is being brought back: its row may be late.) */
  private isMissing(id: ThreadId): boolean {
    return !!this.home?.whole && !this.unsure.size && !this.returning.has(id) && !this.isHere(id);
  }

  /** It has a row on the first page. (Asked of every row of our list at each draw: gone through one by one it would be all of them times all.) */
  private isHere(id: ThreadId): boolean {
    const rows = this.home?.rows ?? [];
    if (this.here.rows !== rows) this.here = { rows, ids: new Set(ids(rows)) };
    return this.here.ids.has(id);
  }

  // ---- reading ----

  /**
   * A page of the inbox (from 1) as it stands on show: what is new in it is
   * said, and what it shows of its conversations is the answer. `scanning`:
   * the whole inbox is being read just now.
   */
  read(view: HTMLElement, page: number, scanning: boolean): Drawn {
    const rows = this.steady(readRows(view, systemNames(this.loop.env.doc)));
    const reworded = new Set<ThreadId>();
    const strange = new Set<ThreadId>();
    const left = this.asLeft(view, page);
    for (const r of rows) {
      const old = this.store.get(r.id);
      if (old && left(r, old)) continue;
      const words = wordsOf(r.el);
      if (!old) strange.add(r.id);
      else if (this.words.get(r.id) !== words) reworded.add(r.id);
      this.keep(r, words);
      this.sought.delete(r.id);
    }
    if (page !== 1) return this.furtherPage(view, rows);
    // (One whose sections have all gone but one is in parts still, for as long as its view stands.)
    this.parted = partedIn(view) ?? (this.home?.view === view ? this.parted : null);
    return this.parted ? this.part(view, rows, { reworded, strange }) : this.firstPage(view, rows, scanning, reworded);
  }

  /** This is the conversation's row from here on. */
  private keep(r: Row, words: string): void {
    const old = this.store.get(r.id);
    if (!old || old.el !== r.el || !same(old.facts, r.facts) || this.words.get(r.id) !== words) this.revs.set(r.id, ++this.drawn);
    this.words.set(r.id, words);
    this.store.set(r.id, r);
  }

  /**
   * Back on the first page, Gmail has the list it kept on show at first: a row
   * that stands there as it stood when that was left says nothing of its mail
   * that a further page has not said since. (New mail pushes a row from the one
   * to the other while the inbox is read. A star it had got meanwhile was gone
   * again with that, and taken off by the user the change was called done with
   * Gmail never told.) What the kept list is worth it is once it was loaded
   * afresh (`loaded`).
   */
  private asLeft(view: HTMLElement, page: number): (now: Row, known: Row) => boolean {
    if (page !== 1 || this.parted || this.home?.view !== view) return () => false;
    const was = new Map(this.home.rows.map((r) => [r.id, r]));
    return (now, known) => {
      const then = was.get(now.id);
      return known.el !== now.el && then?.el === now.el && same(then.facts, now.facts);
    };
  }

  /** The first page as it stands. The very first time: as Gmail has it, on our screen before anything is asked of Gmail. */
  private firstPage(view: HTMLElement, rows: Row[], scanning: boolean, reworded: ReadonlySet<ThreadId>): Drawn {
    this.emptied = !rows.length && (this.emptied || (!!this.home?.rows.length && !this.home.whole));
    // (Should it turn out to have more parts later, when mail comes into another: the screen has had it from here on.)
    this.begun = true;
    const home = this.home;
    const whole = !this.emptied && this.whole(view, rows) && (!!home?.whole || !this.stays(rows));
    this.pageAt = this.loop.env.now();
    const of = this.countSaid ? null : countOver(view);
    this.countSaid ||= !!of;
    if (!home) {
      this.homeAt = this.pageAt;
      this.home = { view, rows, stamp: 0, whole };
      this.loop.say({ type: 'page', list: INBOX, stamp: 0, rows: facts(rows), complete: whole, ...(of && { of }) });
      return { news: [], gone: [] };
    }
    // (Which of the rows that left the page's end were taken out is for `left` to say.)
    const d = diff(home.rows, rows);
    const before = since(home.rows, rows);
    d.news = d.news.filter((r) => !this.onlyStarred(r, before));
    const missed = (id: ThreadId): boolean => !this.returning.has(id);
    const gone = this.left(view, rows, whole, { gone: d.gone.filter(missed), lost: d.lost.filter(missed) });
    const news = this.newsOf(d.news, before, rows);
    const fresh = news.filter((r) => !this.repeats(r, before, reworded));
    for (const r of news) this.returning.delete(r.id);
    if (d.changed || news.length || of || (whole && !home.whole)) {
      this.loop.say({ type: 'page', list: INBOX, stamp: home.stamp, rows: facts(rows), complete: whole, ...(of && { of }) });
      if (fresh.length) this.loop.say({ type: 'news', list: INBOX, rows: facts(fresh) });
    }
    this.home = { view, rows, stamp: home.stamp, whole };
    if (gone.length) this.loop.say({ type: 'gone', ids: gone });
    if (this.all) {
      for (const r of news) this.all.add(r.id);
      for (const id of gone) this.all.delete(id);
    }
    this.count(view, scanning);
    return { news, gone };
  }

  /** What is news of the rows Gmail drew anew, going by what it was told. */
  private newsOf(drawn: readonly Row[], before: Before, rows: readonly Row[]): Row[] {
    const others = new Set(rows.filter((r) => this.stayed.has(r.id) && this.behind.get(r.id) === r.el && this.behind.delete(r.id) && !same(this.then.get(r.id)!, r.facts)));
    this.stayed.clear();
    const at = new Map(rows.map((r) => [r.id, r]));
    const anew = new Set(drawn);
    // A row that still stands as it stood when Gmail was told to take its conversation out is not news, whatever it says.
    for (const [id, el] of this.behind) {
      const now = at.get(id);
      if (now?.el === el) continue;
      // (Told to bring it back meanwhile, Gmail did just that when it draws the row anew.)
      if (now && !this.returning.has(id) && before.unmoved.has(id)) this.behind.set(id, now.el);
      else this.behind.delete(id);
    }
    for (const [id, { el, on }] of this.starring) {
      const now = at.get(id);
      if (now?.el !== el || now.facts.starred === on) this.starring.delete(id);
    }
    return rows.filter((r) => others.has(r) || (anew.has(r) && !this.behind.has(r.id)));
  }

  /**
   * The list of an inbox in parts as it stands. The very first time that of
   * Primary goes to the screen as it is: the rest joins it. From then on it
   * is said what a row says of a conversation that is known, where that
   * stands as it stood, and that one is gone which Gmail was told to take
   * out. A new conversation, one that moved up, one that is missing with
   * nobody having taken it out: what that means the search will tell.
   * `reworded`: rows that do not say what they said. `strange`: those of
   * conversations none was ever read of.
   */
  private part(view: HTMLElement, rows: Row[], { reworded, strange }: { reworded: ReadonlySet<ThreadId>; strange: ReadonlySet<ThreadId> }): Drawn {
    this.pageAt = this.loop.env.now();
    const home = this.home;
    this.home = { view, rows, stamp: home?.stamp ?? 0, whole: false };
    this.unsure.clear();
    this.undoubt();
    const first = this.parted === 'tabs' && !this.begun && rows.length > 0;
    if (first) {
      this.begun = true;
      this.loop.say({ type: 'page', list: INBOX, stamp: this.home.stamp, rows: facts(rows), complete: false });
    }
    if (!home || first) return { news: [], gone: [] };
    const d = diff(home.rows, rows);
    const left = [...d.gone, ...d.lost].filter((id) => !this.returning.has(id));
    const gone = left.filter((id) => this.behind.has(id));
    const before = since(home.rows, rows);
    const drawn = d.news.filter((r) => !this.onlyStarred(r, before));
    const news = this.newsOf(drawn, before, rows);
    // Nobody here took it out, and no new row pushed it off the end.
    let odd = left.length > gone.length && (d.gone.some((id) => !gone.includes(id)) || rows.length < home.rows.length);
    const up = risen(home.rows, rows);
    for (const r of news) {
      if (this.repeats(r, before, reworded)) continue;
      const back = this.returning.delete(r.id);
      const known = back || (this.all ? this.all.has(r.id) : before.was.has(r.id));
      if (!known) {
        odd ||= !this.wondered.has(r.id);
        this.wondered.add(r.id);
        // (One that was in the inbox before is back in it, and has its old place until the search says otherwise.)
        if (strange.has(r.id)) continue;
        this.all?.add(r.id);
      }
      // (One by one: together they would say something of their order.)
      this.loop.say({ type: 'news', list: INBOX, rows: [r.facts] });
      // New mail in a conversation: its row says so, and stands higher. (One that was read goes down to another
      // section, and those below it stand higher too.)
      odd ||= !back && up.has(r.id) && reworded.has(r.id);
    }
    if (gone.length) this.loop.say({ type: 'gone', ids: gone });
    for (const id of gone) this.all?.delete(id);
    if (odd) this.wonder();
    return { news, gone };
  }

  /** The user is on an email the tab was opened on, and until it is left nothing is read. So the list of an inbox in sections goes to the screen with what it has, as one list: the search says the rest later. */
  showParts(): void {
    const { home } = this;
    if (this.ready || !home?.rows.length) return;
    this.begun = true;
    this.loop.say({ type: 'page', list: INBOX, stamp: home.stamp, rows: facts(asOne(home.rows)), complete: false });
  }

  /**
   * Gmail drew the row anew where it stood, and it says word for word what it said (`unmoved`). That is as old as the
   * list: mail archived on the phone, of which a search had told us, was back in our list by it until the next Refresh.
   */
  private repeats(row: Row, { was, unmoved }: Before, reworded: ReadonlySet<ThreadId>): boolean {
    const old = was.get(row.id);
    return !!old && !this.returning.has(row.id) && !reworded.has(row.id) && same(old.facts, row.facts) && unmoved.has(row.id);
  }

  /** All that is new in this row is a star that was made in Gmail's reader. */
  private onlyStarred(row: Row, { was }: Before): boolean {
    const old = was.get(row.id);
    return !!old && this.starring.get(row.id)?.el === row.el && same({ ...old.facts, starred: row.facts.starred }, row.facts);
  }

  /** A further page: the rows Gmail drew since it was last read. On a page that has just come, all of them. */
  private furtherPage(view: HTMLElement, rows: Row[]): Drawn {
    const was = new Map((this.aside?.view === view ? this.aside.rows : []).map((r) => [r.id, r]));
    const news = rows.filter((r) => {
      const old = was.get(r.id);
      return (!old || old.el !== r.el || !same(old.facts, r.facts)) && this.behind.get(r.id) !== r.el;
    });
    this.aside = { view, rows };
    if (news.length) {
      this.loop.say({ type: 'news', list: INBOX, rows: facts(news) });
      if (this.all) for (const r of news) this.all.add(r.id);
    }
    return { news, gone: [] };
  }

  /** The page holds the whole inbox: Gmail's count says so, and the rows add up to it. */
  private whole(view: HTMLElement, rows: readonly Row[]): boolean {
    const p = pagerOf(view);
    if (!p) return rows.length === 0 && !!view.querySelector('td.TC');
    return p.from === 1 && p.total !== null && p.to === p.total && rows.length === p.total;
  }

  /**
   * A row stands there still that Gmail was told to take out. Its count may be
   * without that one already: the full page of an inbox with one more on the
   * next looks like the whole inbox then, a moment before the last row moves up.
   * (Taken for that, the inbox was read through, and of a bundle that was
   * cleared before, that row stayed: random use, 1026.)
   */
  private stays(rows: readonly Row[]): boolean {
    return rows.some((r) => this.behind.get(r.id) === r.el);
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
        stop: this.loop.env.after(SETTLE_MS, () => {
          stood.due = true;
          // Looked at once more, as things stand then.
          this.loop.reread();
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
  private count(view: HTMLElement, scanning: boolean): void {
    const total = pagerOf(view)?.total ?? (view.querySelector('td.TC') ? 0 : null);
    const differs = this.sure && total !== null && total !== this.all!.size;
    // While the inbox is being read anyway, there is nothing to ask for.
    if (!differs || this.staleSaid || scanning) return this.undoubt();
    if (this.doubted) {
      this.doubted = false;
      return this.outdated();
    }
    this.doubt ??= this.loop.env.after(DOUBT_MS, () => {
      this.doubt = null;
      this.doubted = true;
      // Counted once more, as things stand then.
      this.loop.reread();
    });
  }

  /** Gmail's count is another than ours, and in a moment it is known whether it stays so: its list is to be on show until then. */
  get wonders(): boolean {
    return this.doubt !== null || this.doubted;
  }

  private undoubt(): void {
    this.doubt?.();
    this.doubt = null;
    this.doubted = false;
  }

  /** The inbox has to be read again: said once, until it was. */
  outdated(): void {
    this.staleSaid = true;
    this.loop.say({ type: 'stale' });
  }

  // ---- what it is told ----

  steady(rows: Row[]): Row[] {
    return this.blinks.steady(rows);
  }

  found(rows: readonly Row[], wanted: ReadonlySet<ThreadId>): void {
    for (const r of rows) {
      const old = this.sought.get(r.id);
      const says = wordsOf(r.el);
      const still = old && old.words === says && same(old.row.facts, r.facts);
      this.sought.delete(r.id);
      // (A copy of its own is kept: with Gmail's row the whole list would be, which Gmail throws away.)
      this.sought.set(r.id, still ? old : { row: { ...r, el: r.el.cloneNode(true) as HTMLElement }, words: says, rev: ++this.drawn });
    }
    // (Of a long inbox the older rows are nowhere else.)
    const spare = [...this.sought].filter(([id, { row }]) => !wanted.has(id) && !(this.most && row.facts.inbox)).map(([id]) => id);
    for (const id of spare.slice(0, Math.max(0, spare.length - KEPT_FOUND))) this.sought.delete(id);
  }

  swept(rows: readonly Row[]): void {
    this.begun = true;
    const here = new Set(ids(this.home?.rows ?? []));
    for (const r of rows) {
      this.sought.delete(r.id);
      this.attic.delete(r.id);
      this.all?.add(r.id);
      // (Its row in Gmail's own list has what a search's has not, and is brought up to date by Gmail.)
      if (here.has(r.id)) continue;
      const old = this.store.get(r.id);
      const says = wordsOf(r.el);
      if (old && this.words.get(r.id) === says && same(old.facts, r.facts)) continue;
      this.revs.set(r.id, ++this.drawn);
      this.words.set(r.id, says);
      this.store.set(r.id, { ...r, el: r.el.cloneNode(true) as HTMLElement });
    }
  }

  counted(found: number, total: number | null): void {
    this.over = total === null ? 0 : total - found;
  }

  agrees(total: number | null): boolean {
    return !this.sure || total === null || total - this.over === this.all!.size;
  }

  misses(found: { has(id: ThreadId): boolean }): boolean {
    return [...(this.all ?? ids(this.home?.rows ?? []))].some((id) => !found.has(id));
  }

  standing(): Facts[] {
    // (What a new one means for the inbox is for the search to say: `part`.)
    return facts((this.home?.rows ?? []).filter((r) => (this.all ? this.all.has(r.id) : !this.wondered.has(r.id))));
  }

  loaded(stamp: number, since: number): void {
    if (this.home) this.home.stamp = stamp;
    // (Also where it stands as it stood: `asLeft`.)
    if (!this.parted) for (const r of this.home?.rows ?? []) this.keep(r, wordsOf(r.el));
    // (No row on it is behind any more, and it did not only just lose them all.)
    if (this.home && !this.parted) this.home.whole ||= this.whole(this.home.view, this.home.rows);
    this.emptied = false;
    this.behind.clear();
    this.then.clear();
    for (const [id, at] of this.returning) {
      if (at >= since) continue;
      this.returning.delete(id);
      // (With no row here it is on a further page, or Gmail has it no more, whatever it said: its count tells, `count`.)
      if (!this.parted) this.all?.add(id);
    }
    this.starring.clear();
  }

  known(all: readonly ThreadId[] | null, reading: ThreadId | null, most = false): void {
    this.sure = !!all;
    this.most = most;
    this.staleSaid = false;
    this.undoubt();
    this.wondered.clear();
    if (this.parted && !this.begun) {
      // The search did not come. What Gmail's own list has is better than nothing.
      this.begun = true;
      if (this.home) this.loop.say({ type: 'page', list: INBOX, stamp: this.home.stamp, rows: facts(this.home.rows), complete: false });
    }
    if (!all) return;
    this.all = new Set(all);
    this.knownAt = this.loop.env.now();
    this.unsure.clear();
    // Rows of mail that is no longer in the inbox are kept for a while, the last ones that left: one that is
    // brought back (z) shows on our screen at once, as its row last was. The older ones are let go.
    for (const id of this.store.keys()) {
      if (this.all.has(id)) this.attic.delete(id);
      else if (id !== reading) this.attic.add(id);
    }
    for (const id of this.attic) {
      if (this.attic.size <= KEPT_LEFT) break;
      this.attic.delete(id);
      this.store.delete(id);
      this.revs.delete(id);
      this.words.delete(id);
    }
  }

  /** They stand there now: when they are missing from here on, they left for this. */
  takenOut(rows: readonly Row[]): void {
    for (const r of rows) {
      this.behind.set(r.id, r.el);
      this.then.set(r.id, r.facts);
      this.returning.delete(r.id);
      if (this.parted) this.all?.delete(r.id);
    }
  }

  takenOutUnseen(id: ThreadId): void {
    // (No list on show will tell that it is gone: not one of another tab.)
    if (this.parted) this.all?.delete(id);
    const row = this.home?.rows.find((r) => r.id === id);
    if (row) this.behind.set(id, row.el), this.then.set(id, row.facts);
  }

  starredUnseen(id: ThreadId, on: boolean): void {
    const row = this.home?.rows.find((r) => r.id === id);
    if (row) this.starring.set(id, { el: row.el, on });
    if (!on) this.blinks.off(id);
    this.starredThere(id);
  }

  /** They are no longer ones that left with no telling why, and their rows may be missing from a list that is behind for a moment more. */
  comingBack(list: readonly ThreadId[]): void {
    for (const id of list) {
      this.unsure.delete(id);
      this.returning.set(id, this.loop.env.now());
      if (this.parted) this.all?.add(id);
    }
  }

  cameBack(list: readonly ThreadId[]): void {
    for (const id of list) {
      const at = this.returning.get(id);
      if (at === undefined || !this.behind.has(id)) continue;
      this.loop.env.after(STAYED_MS - (this.loop.env.now() - at), () => {
        // (Taken out once more since, it is another matter.)
        if (this.returning.get(id) !== at || !this.behind.has(id)) return;
        this.stayed.add(id);
        this.loop.reread();
      });
    }
  }

  starred(list: readonly ThreadId[], on: boolean): void {
    this.blinks.told(list, on);
  }

  starsSaid(list: readonly ThreadId[], said: () => boolean): void {
    this.blinks.by(list, said);
  }

  starsStand(rows: readonly Row[], pressed?: ThreadId | null): boolean {
    return this.blinks.stand(rows, pressed);
  }

  isBehind(id: ThreadId): boolean {
    return this.behind.has(id) || this.returning.has(id);
  }
}
