/**
 * A read of the whole inbox, through all its pages: Refresh on the first
 * page, then the further pages one after the other, then the first page
 * again, fresh once more. What was drawn on each page is said by inbox.ts
 * as it is drawn; what is said here is the answer, and whether it is the
 * whole inbox. A read that could not tell is made again a little later.
 *
 * It takes several seconds in a large inbox, and an email the user opens
 * does not wait for that: hurried, the read ends where it is, on whichever
 * page Gmail stands, and Gmail goes from there to what is asked next. It is
 * not made again from here then: whoever hurried it asks for it again.
 *
 * Where the search for Home went first, as a tab starts, the read comes that
 * much later. It makes up for a part of that: Gmail has only just loaded its
 * first page, and the Refresh before the further ones is left out, which
 * would take 0.6-1.1s and show the same. Whether that page still holds the
 * Refresh at the end tells, as ever. Until then what stands on it is as old
 * as the page, and is no part of an answer: it says nothing of what Gmail
 * was told since. The same, however old that page is, where the user is back
 * from an email that stands on a further one and has no row yet: the row is
 * what they wait for.
 *
 * The first read of a tab, with Gmail's Undo on offer (the user archives within
 * the first seconds): a Refresh would take the notice away with the Undo in it,
 * from before their eyes, and z would go the slower way by the mail's id. So none
 * is pressed, as in gmailPort.ts: an inbox of several pages is gone through all
 * the same, for its other mail is waited for, and is read in full once the offer
 * is gone. One of a single page has nothing more to show until then. (A read of an
 * inbox that is known is made for the user's own Refresh too, and is not held up.)
 *
 * A read that did not tell the whole inbox is made again, for as long as there is
 * none that did: the user would miss mail in the bundles, and nothing else has it
 * read again in a tab that is left alone (a tab stayed at 104 rows of 287 for more
 * than two minutes, live 2026-12-27, round 26). There used to be three more tries
 * and no other. The waits are twice as long each time, so that the first ones are
 * over soon after something only got lost, and an inbox that will not be read has
 * Gmail go through its address every other minute at the most, as often as a tab
 * on show asks for it anyway (app.ts). Never while the user has their hand in the
 * tab (HANDS_MS). Where they ask for it themselves, or come back to the tab, it
 * is read at once, and the waits begin anew (`anew`). Where they go to a bundle
 * meanwhile, or to the whole inbox, it is read at once as well (`now`): rows of it
 * may be missing. After MAX_RETRIES tries our list says that it is not all.
 *
 * An inbox that Gmail splits (parted.ts) has no pages that could be gone
 * through like that: it is read through the search that has all of it, in
 * one trip behind our list (sweep.ts). Its rows are as Gmail has them, so
 * there is no Refresh before it. Gmail's own list gets one after it.
 *
 * What it goes by (looked up on real Gmail, 2026-12-23):
 * - A further page ('inbox/p2') is loaded anew every time, 1-2s. In a slow hour
 *   it takes longer than PAGE_MS (not measured). While Gmail says that it is
 *   loading it gets as long again, MORE times: given up each time just before it
 *   came, such an inbox would never be read.
 */
import type { Short } from '../core/port';
import { INBOX, type ThreadId } from '../core/types';
import type { Ticks } from './act/ticks';
import type { Answers } from './answers';
import { cleanHash, pageHash, pagerOf, type Row, type Where } from './dom';
import { diff, facts, ids, type Home, type Pages, type Parts } from './inbox';
import { BACK_MS, START_MS, type Reader, type Turn, type Upkeep } from './loop';
import { saysMore } from './parted';
import { refresh, type Fresh } from './refresh';
import type { Sweep, Sweeps } from './sweep';
import { isLoading } from './unheard';

/** How long Gmail gets to load a further page of the inbox (1-2s). */
export const PAGE_MS = 8_000;
/** And so often as long again, while it says that it is loading. */
export const MORE = 3;
/**
 * A longer inbox is not gone through to its end: its newest conversations are
 * read, up to the page that has this one, and a bundle's older ones when the
 * user comes to it (lib/core/older.ts). Read to its end one of 5,000 takes
 * minutes, each time.
 */
export const MOST_READ = 500;
/** Nor for more pages than this, where Gmail has few on each. */
export const MAX_PAGES = 20;
/** A read that could not tell the whole inbox is made again by itself after this long, and after twice as long each further time. */
export const RETRY_MS = 5_000;
/** But never longer than this. */
export const RETRY_MOST_MS = 120_000;
/** How many times in a row, before the user is told that it is not all. */
export const MAX_RETRIES = 3;
/** The user has not touched the tab for so long, or it waits. */
export const HANDS_MS = 1_200;
/** So long after it was first seen the page a tab starts with counts as just loaded. */
export const YOUNG_MS = 10_000;

/** One read, on its way. */
export interface Scan {
  type: 'read';
  stamp: number;
  phase: 'home' | 'fresh' | 'page' | 'back' | 'last' | 'sweep';
  fresh: Fresh | null;
  /** The page being loaded (from 2). */
  n: number;
  /** How often it was given longer. */
  longer: number;
  /** The number of the last row of the page read before it. */
  to: number;
  /** The first page as it was read when the further pages were begun, and Gmail's count of the inbox then. */
  first: Row[];
  /** That page is the one the tab started with, and was not loaded afresh for this read. */
  old: boolean;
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
  /** No more than the first page is asked for. */
  only: boolean;
  /** Something else is waited for: it ends as soon as it can. */
  hurried: boolean;
  /** An inbox in parts, on its way through the search that has all of it. */
  sweep: Sweep | null;
}

export class Scans {
  /** A read that came out incomplete is made again later: the wait, and how many times in a row it was. */
  private retry: (() => void) | null = null;
  private tries = 0;
  /** The Refresh a hurried read had pressed, until Gmail is done with it: Gmail would ignore another press meanwhile, and its answer is no later one's. */
  private ebbing: Fresh | null = null;

  constructor(
    private loop: Turn & Reader & Upkeep,
    private inbox: Pages & Pick<Parts, 'parted'> & { isKnown(): boolean },
    private ticks: Pick<Ticks, 'leaving'>,
    private answers: Pick<Answers, 'pending' | 'offered'>,
    private sweeps: Sweeps,
    /** A search was made in this tab. */
    private sought: () => boolean,
    /** The user is back from an email whose row is on a page that was not read yet. */
    private rowless: () => boolean,
    /** So much longer the user is to keep their hands off until it was so long. */
    private hands: (ms: number) => number = () => 0,
  ) {}

  /** A read is asked for: its rows are as of `stamp`. */
  begin(stamp: number, only = false): Scan {
    this.stop();
    return { type: 'read', stamp, phase: 'home', fresh: null, n: 1, longer: 0, to: 0, first: [], old: false, total: null, more: [], holes: false, capped: false, rounds: 0, expect: null, only, hurried: false, sweep: null };
  }

  /** None is made again by itself any more. */
  stop(): void {
    this.retry?.();
    this.retry = null;
  }

  /** Mail that one would show is waited for: it is made now, if it was to be made later. */
  now(): void {
    if (!this.retry) return;
    this.stop();
    this.loop.again();
  }

  /** It is asked for by the user: the next one that comes to nothing is made again as soon as the first one was. */
  anew(): void {
    this.tries = 0;
  }

  /** A press of Refresh of a read that is over is still with Gmail. */
  pressing(): boolean {
    return !!this.ebbing && !this.ebbing.done;
  }

  /** Nothing of a read is waited for any more. */
  leave(): void {
    this.stop();
    this.ebbing?.stop();
    this.ebbing = null;
  }

  /** The read is taken one step further, as things stand at this look. */
  step(job: Scan, w: Where): void {
    if (job.hurried) return this.hurried(job);
    // Sent somewhere by someone else while the pages were gone through: the read ends with what it has.
    if (job.expect !== null && cleanHash(this.loop.env.hash()) !== job.expect) return this.cut(job, true);
    const { home } = this.inbox;
    switch (job.phase) {
      case 'home':
        return this.toHome(job, w);
      case 'fresh':
      case 'last': {
        if (job.fresh && !job.fresh.done && (w.at !== 'list' || w.view !== home?.view)) job.fresh.left = true;
        if (!job.fresh?.done) return;
        if (w.at !== 'list' || w.page !== 1 || !home) {
          // The list is not on show at this very moment: it gets a little time to be.
          if (this.loop.late()) return this.cut(job, true);
          if (!this.loop.limited()) this.loop.limit(BACK_MS);
          return;
        }
        this.loop.unlimit();
        const { late, left, at } = job.fresh;
        job.fresh = null;
        if (!late && !left) {
          this.inbox.loaded(job.stamp, at);
          this.loop.sound();
        } else if (job.phase === 'fresh') {
          // Gmail did not come back from Refresh, or had something else on show meanwhile: nothing on show is known to be
          // fresh. Once more in a while.
          this.retryLater();
          return this.cut(job, false);
        } else job.holes = true;
        if (home.rows.length === 0 && saysMore(w.view)) {
          // Not an empty inbox, and nothing to go by: Gmail's own list is on show, without anything of ours beside it.
          this.loop.broken(false);
          this.retryLater();
          return this.cut(job, false);
        }
        return job.phase === 'fresh' ? this.first(job, w.view, home) : this.last(job, w.view, home);
      }
      case 'page':
        return this.onPage(job, w);
      case 'back':
        if (w.at === 'list' && w.page === 1) return this.spares(job) ? undefined : this.press(job, w.view, 'last');
        if (this.loop.late()) this.cut(job, true);
        return;
      case 'sweep':
        return this.onSweep(job, job.sweep!);
    }
  }

  /** Before anything: Gmail's first page of the inbox on show, the reader left. */
  private toHome(job: Scan, w: Where): void {
    // A Refresh pressed before comes to its end first: its rows are not this read's.
    if (this.loop.freshening()) return;
    // The user is on the way to an email by one of Gmail's own ways, or has one up (a tab opened on it): it stays on
    // show, and the inbox is read once it was left. An address that names no email Gmail knows is put right.
    const coming = this.loop.coming(w);
    if (coming === 'yes') return;
    if (coming === 'never') {
      this.loop.limit(START_MS);
      return this.loop.env.go('us', 'inbox');
    }
    if (w.at === 'reader' && w.id !== this.loop.shown()) {
      this.loop.track(w);
      return this.cut(job, true);
    }
    // Gmail has no Refresh while rows are ticked: the ticks of a change just told go first.
    if (w.at === 'list' && !this.loop.late() && this.ticks.leaving()) return;
    if (w.at === 'away') {
      // Gmail shows something else, and is left there: the read goes on when the inbox is back.
      if (this.loop.late() || !this.loop.limited()) this.loop.limit(START_MS);
      this.loop.sleep();
      return;
    }
    if (w.at === 'list' && w.page === 1) {
      // Gmail's reader is left for the list: said as it is, not as the user's doing.
      if (this.loop.shown() !== null) this.loop.moved(null);
      if (this.inbox.parted) return this.sweep(job);
      if (!this.waits() && !this.young(job, w.view) && !this.spares(job)) this.press(job, w.view, 'fresh');
      return;
    }
    if (this.loop.late()) {
      // Gmail's inbox did not come. When it does, it is read.
      this.loop.broken(false);
      return this.cut(job, true);
    }
    if (this.loop.view()) this.loop.env.go('us', 'inbox');
  }

  /** It is the first read, and Gmail has yet to answer a change: its notice is on its way, and it is not sent anywhere before it has shown what it was told (live round 25, J5). */
  private waits(): boolean {
    return !this.inbox.isKnown() && this.answers.pending();
  }

  /** The same, with Gmail's Undo on offer: this read is over without a Refresh, and is made again once the offer is gone. */
  private spares(job: Scan): boolean {
    if (this.waits()) return true;
    if (this.inbox.isKnown() || !this.answers.offered()) return false;
    this.loop.again();
    this.answer(job, this.read(job), false);
    return true;
  }

  /** The tab has only just started, with a search, or with Gmail's Undo on offer, or the user waits for a row of a further page: the inbox has more than one, and they are gone through at once. */
  private young(job: Scan, view: HTMLElement): boolean {
    const { home, homeAt } = this.inbox;
    const p = pagerOf(view);
    // (That page is not fresh.)
    if (job.only) return false;
    const goes = this.rowless() || (!this.inbox.isKnown() && !!this.answers.offered()) || (this.sought() && this.loop.env.now() - homeAt <= YOUNG_MS);
    if (!goes || home?.view !== view || home.stamp !== 0 || p?.total == null || p.from !== 1 || p.to >= p.total) return false;
    job.old = true;
    this.round(job, home.rows, p.total, p.to);
    return true;
  }

  /** An inbox in parts is gone through in the search that has all of it. */
  private sweep(job: Scan): void {
    if (this.sweeps.isKept()) return this.loop.late() ? this.cut(job, true) : undefined;
    this.loop.unlimit();
    job.phase = 'sweep';
    job.sweep = this.sweeps.begin(job, job.stamp, job.only);
  }

  private onSweep(job: Scan, sweep: Sweep): void {
    if (this.sweeps.isKept()) return this.cut(job, true);
    const came = this.sweeps.step(sweep);
    if (came === 'going') return;
    if (came === 'left') return this.cut(job, true);
    job.capped = came === 'capped';
    if (came !== 'late') this.loop.sound();
    this.finish(job, [...sweep.rows.keys()], came === 'whole');
    // Gmail's own list, whose rows are changed in place, is loaded afresh once it is free.
    this.loop.freshen();
  }

  /** An email has Gmail's reader from here on: the inbox is read once that was left. */
  later(job: Scan): void {
    this.cut(job, true);
  }

  private press(job: Scan, view: HTMLElement, phase: 'fresh' | 'last'): void {
    this.loop.unlimit();
    job.fresh = refresh(this.loop.env, view, () => this.loop.settle());
    job.phase = phase;
    job.expect = 'inbox';
    if (job.fresh) return;
    // No Refresh to press, or no way to tell when it is done: nothing fresh can be had from this page. Once more
    // when Refresh is there again, and in a while.
    this.loop.broken(true);
    this.retryLater();
    this.cut(job, false);
  }

  /** The first page, fresh. */
  private first(job: Scan, view: HTMLElement, home: Readonly<Home>): void {
    const p = pagerOf(view);
    if (p?.total == null || p.to >= p.total || job.only) return this.finish(job, ids(home.rows), !job.holes && home.whole);
    // More pages follow: this one goes to the screen already.
    this.loop.say({ type: 'rows', list: INBOX, stamp: job.stamp, rows: facts(home.rows), complete: false, asked: false });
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
    job.longer = 0;
    job.to = to;
    job.expect = pageHash(n);
    this.loop.limit(PAGE_MS);
    this.loop.env.go('us', job.expect);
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
          if (job.n < MAX_PAGES && p.to < MOST_READ) return this.toPage(job, job.n + 1, p.to);
          job.holes = job.capped = true;
        }
        return this.toBack(job);
      }
    }
    if (!this.loop.late()) return;
    if (job.longer < MORE && isLoading(this.loop.env.doc)) return job.longer++, this.loop.limit(PAGE_MS);
    job.holes = true;
    this.toBack(job);
  }

  private toBack(job: Scan): void {
    job.phase = 'back';
    job.expect = 'inbox';
    this.loop.limit(BACK_MS);
    this.loop.env.go('us', 'inbox');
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
    const all = [...new Set([...ids(rows), ...this.read(job)])].filter((id) => !out.has(id));
    const complete = !job.holes && still && all.length === p!.total;
    if (!complete && !job.holes && job.rounds < 2 && p?.total != null && p.to < p.total) return this.round(job, rows, p.total, p.to);
    this.finish(job, all, complete);
  }

  /** The conversations of the pages gone through so far whose rows were loaded for this read. */
  private read(job: Scan): ThreadId[] {
    return [...new Set([...(job.old ? [] : ids(job.first)), ...job.more])];
  }

  private finish(job: Scan, all: ThreadId[], complete: boolean): void {
    // (The rest is asked for in its own time.)
    if (job.only && !complete) return this.answer(job, all, false);
    this.inbox.known(complete ? all : null, this.loop.shown(), job.capped);
    // Whatever was to be caught up with, this read did.
    this.loop.caughtUp();
    if (complete) this.tries = 0;
    else if (!job.capped) this.retryLater();
    this.answer(job, all, complete, !complete && this.isLast(job));
  }

  /** Not the whole inbox, for now: it is read once more in a while. */
  private retryLater(): void {
    this.retryIn(Math.min(RETRY_MS * 2 ** this.tries++, RETRY_MOST_MS));
  }

  private retryIn(ms: number): void {
    this.retry?.();
    this.retry = this.loop.env.after(ms, () => {
      this.retry = null;
      const left = this.hands(HANDS_MS);
      if (left > 0) return this.retryIn(left);
      this.loop.again();
      this.loop.settle();
    });
  }

  /** It is not read any further than this, or was tried so often that the user is told. */
  private isLast(job: Scan): boolean {
    return job.capped || this.tries > MAX_RETRIES;
  }

  /**
   * The read ends early, with the rows it has. `redo`: it was only cut
   * short, and the inbox is read again when Gmail is back on it.
   */
  private cut(job: Scan, redo: boolean): void {
    job.fresh?.stop();
    // (Over and over, and it is something that does not end by itself: from then on with a wait.)
    if (redo && this.tries < MAX_RETRIES) this.tries++, this.loop.again();
    else if (redo) this.retryLater();
    this.answer(job, this.read(job), false, this.isLast(job));
  }

  /**
   * Something else is waited for: the read ends with what it has. Gmail
   * stays where it is, on its way or there, and a press of Refresh is left
   * to run out. Nothing is known of the inbox by it but the rows it read.
   */
  private hurried(job: Scan): void {
    if (job.fresh && !job.fresh.done) this.ebbing = job.fresh;
    this.answer(job, this.read(job), false);
  }

  /** Each conversation as it was last read, wherever that was. `last`: it is not the whole inbox, and the user is told so. */
  private answer(job: Scan, all: readonly ThreadId[], complete: boolean, last = false): void {
    if (job.sweep) this.sweeps.end(job.sweep);
    const rows = job.sweep ? facts([...job.sweep.rows.values()]) : this.inbox.facts(all);
    this.loop.over({ type: 'rows', list: INBOX, stamp: job.stamp, rows, complete: complete && rows.length === all.length, asked: true, ...(last ? { short: this.short(job) } : {}) });
  }

  /** What Gmail says of an inbox that was not read in full. */
  private short({ sweep, first, total, capped }: Scan): Short {
    const most = capped && { most: true as const };
    if (sweep) return { total: sweep.first?.total ?? null, size: sweep.first?.ids.length ?? 0, ...most };
    const { home } = this.inbox;
    // (Cut short before the further pages were begun, it goes by the first one as it stands.)
    return first.length || !home ? { total, size: first.length, ...most } : { total: pagerOf(home.view)?.total ?? null, size: home.rows.length };
  }
}
