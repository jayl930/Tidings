/**
 * Keeps Gmail in step with the core: tells it the queued commands one at a
 * time, asks for the reads that prove them, and has Gmail's reader show the
 * email being read. It never waits: it looks at how things stand, makes at
 * most one request, and looks again when something comes back.
 *
 * Who goes first. What is at hand in what Gmail shows costs nothing: it
 * goes at any time, and before anything that takes Gmail somewhere else.
 * While an email is being read nothing else goes, but in a quiet moment (a
 * trip, below). While
 * one is being opened, a change by id to that very email goes before it: up in
 * Gmail's reader, it could not be made any more. Every other change that is not
 * at hand, and every look by id, waits until the email is closed, or for such a
 * trip: what the user waits to see goes before what Gmail has to be told.
 * (Rows Gmail kept went first too, 0.1-0.4s each. With several emails archived
 * one after the other that was a way back to the list for each of them.) But
 * for mail that is deleted: that is not written down for the next tab, so it
 * is told on the way. And but for the email Gmail has at that moment: it is
 * told right there, or by its row before Gmail goes on. The search for what is on Home goes last of all.
 * Only while Home is on screen with nothing on it, at the start of a tab, it
 * goes before the inbox is read: that takes a second or two for each of its
 * pages, and all of them were waited for. Comes nothing of it, the inbox has
 * its turn, and it is made once more after that. And where the user is back
 * from an email of a further page (F5 on it, then Escape) the inbox goes first:
 * its row comes with that page.
 * That for "View all" (allMail.ts) is one the user waits for: it goes as
 * soon as all they did is with Gmail and no email is up, before any look or
 * read that nobody asked for, and has one of those cut short. So does the one
 * for a bundle they go to before the inbox was read (bundleFirst.ts), and it
 * is cut short itself as soon as they are on another screen.
 * Many conversations of a bundle that are on further pages go in one go by
 * way of a search, where there is one that has them together (gather.ts):
 * two seconds or so.
 *
 * The user asks for an email while a change is with Gmail: that is hurried,
 * and the port gives it up where Gmail was not told yet and that would take
 * a while (a way out behind our list, a star that takes several keys). It is
 * as new then, stands back until the email is up (`aside`), and goes once it
 * is at hand again, or the email is left. Not the change by id to that very
 * email: Gmail has it up for that, and it stays.
 *
 * One look is made under an email: at that email itself, where Gmail did
 * not take a label for it. Its head says which labels it has, and nothing
 * is loaded for that. So the label goes once more, or is given up and said
 * to have failed, while the user has the email up, and not minutes later.
 *
 * Two keys on one email within a moment (a label, then e) are two changes
 * one after the other: the second waits for Gmail's word on the first,
 * which takes 0.1s. The email is then no longer the one being read, and
 * were Gmail sent on at once, the second would have to wait until the next
 * one is left. So Gmail stays where it is as long as something could be
 * told there but for that word. Not for ever: 0.4s after Gmail was told,
 * the port says that it is 'slow', and Gmail is sent on.
 *
 * A read of the inbox goes through all its pages, for seconds. An email the
 * user asks for meanwhile does not wait for that: the read is hurried, and
 * made again once Gmail is free. That goes for the read a change needs that
 * Gmail could not be told of, too: an email the user asked for behind it
 * waited for all the pages (6s, live 2026-12-26). The change is on our
 * screen all along, and goes on once the email is left.
 *
 * Mail that was unread and is brought back by its id is read in Gmail as it
 * comes up there, and is to be unread again: two changes to the same mail, and
 * each was a way of its own there and back. Told in one step Gmail takes both
 * (Port.also), so the second goes along with the first (`second`). It is the
 * one exception to "one after the other", and only for that: each is told,
 * answered and proven by itself, and where the second could not go it goes by
 * itself as ever.
 *
 * An email that is archived and goes on being read (e on Home, with it up
 * beside the list): told that, Gmail leaves its reader by itself 0.13s
 * later. The email would be gone for a moment, and come back at its top. So
 * that change stays with the core until the reading is over, or nobody looks
 * at the tab, or bundles are switched off. A z meanwhile is no matter of
 * Gmail's at all, and other changes to the email pass it. (No button of
 * Gmail's is known to do it with the email staying up: one on the row
 * behind the reader does nothing, live 2026-12-24.)
 *
 * A trip. What waits only because an email is up (two emails archived and
 * brought back with a third one up: they have no row in Gmail's list) would
 * wait for as long as that is read, and Gmail would have them archived all
 * that time. So in a moment in which the user touches nothing (`quiet`)
 * Gmail leaves the email for them, is told all of it, one after the other,
 * and shows the email again. The screen keeps a picture of it meanwhile
 * (`leaves`). For Gmail no email is wanted while that goes on (`up`); to the
 * core it is being read all along. Nothing is read or looked for on the
 * way, but what an earlier tab left to be done, and a refresh (below). A
 * change to the email that is up itself has no part in it. As soon as the
 * user does anything about the email (lib/engine/quiet.ts) the trip is over:
 * it is asked for like any other, and what Gmail was not told yet stands
 * back for it. Where they go on to another one, a
 * change on its way does not get the moment any other gets to be told all
 * the same (`hurry`): Gmail is not on its way to anything they want.
 *
 * A refresh the user asked for (`asked`) is what they wait for, so with an email
 * up a trip sets out for it with the press itself, and for the first page of the
 * inbox alone: new mail is there. What else a refresh reads (the further pages,
 * the search for Home) goes once the email is closed, as any read nobody waits
 * for. Ended before that page was in, the trip is made again in the next quiet
 * moment. All of it on the way would have the email under a picture for 4s and
 * more, and the first page is in after about 1.5s.
 *
 * A change Gmail never answered. What Gmail made of it only a look can tell,
 * and that was made once the email was closed. All that while whatever the
 * user does to that mail next waits behind it, and they may read for minutes.
 * So where the port has given up waiting for an answer (4s), or could not tell
 * Gmail, a trip sets out for that as well, once for each change:
 * - First Gmail goes back to its list, no further. That costs the least, and
 *   what a row there says settles it. (Mail that was brought back and is unread
 *   again stands there so. Opened by its id instead it was read in Gmail, and
 *   had to be made unread once more.)
 * - Where that does not tell, the mail is looked at by its id: that says where
 *   it is and which labels it has. Whether it is read, and its star, it does
 *   not say: such a change is told once more by the id, where nothing is
 *   pressed if it is made already.
 * - But mail that is unread is not opened for this, and neither is each of more
 *   than SETTLES of them. Those wait until the email is closed, as before.
 * - And of mail brought back and made unread again in one step Gmail says one
 *   thing for the two, so neither counts as answered. That is no silence: no
 *   trip is made for it, unless something else the user did to that mail waits
 *   (`halfSaid`). (Two such emails of a further page, z z: both were as they
 *   should be, and four more visits had the email under a picture for 2.5s.)
 *   But they are not owed for as long as the email is read: 200s and more, live
 *   round 25, and where Gmail had taken only one of the two that mail was wrong
 *   all that time. Once the user has touched nothing for a long time it is
 *   settled like any other, once.
 * A look that was cut short, for the user touched something, does not count.
 *
 * An email the user may only be passing by (a key held down, Core.move) is
 * not asked for before they rest on it: Gmail marks as read whatever comes
 * up in its reader. What it shows stays there meanwhile, and nothing is
 * loaded in its place. A change to the very email the cursor is on goes all
 * the same.
 *
 * Gone on from an email that is still on its way (0.2-0.5s), the user does
 * not wait for it: Gmail is sent on to the one they are on by now, in the
 * middle of the request (`overtake`). Also where they have archived it, or
 * changed it in another way (e e): it was waited for to be told so, then
 * Gmail's own way back to its list, and only then the next one was asked for
 * (2.4s and up to 3.4 from the second e on the stand-in, live up to 2.9, round
 * 25). It is told so in the next quiet moment, by its row, and was never up, so
 * mail nobody has read stays unread. Not where it was deleted, nor where a
 * change waits that goes before any email.
 *
 * Mail nobody has seen. e brings up the next email, and a second e takes that
 * away while Gmail is still loading it: Gmail has it up all the same, to be
 * told so, and as read by that. It is unread again (Core.unseen), and nobody
 * waits for that: no trip is made for it alone. It goes with the next one
 * that is due anyway, or once Gmail's list is on show, or where nobody looks:
 * the tab is out of sight, or the user has touched nothing for a long time
 * (`rested`). Until then it is written down like any other change
 * (lib/app/owed.ts).
 * The same for one Gmail was sent on from before it was up, and that it had up all
 * the same (j every second, onto mail that takes as long: strays.ts).
 *
 * The numbers in Gmail's menu can say that mail was changed elsewhere (`check`,
 * lib/core/numbers.ts). The search that says which is the last thing of all, and
 * ends as soon as there is anything else: what the user did, the inbox to be
 * read, Home.
 *
 * An email the user opened by one of Gmail's own ways ('entered') counts as
 * one that is being read, whether or not it is in the inbox: nothing goes
 * that would take it off the screen, and it is never asked for again once
 * it is gone.
 */
import type { Asking } from './allMail';
import type { Wish } from './bundleFirst';
import type { Core } from './core';
import { canGather, FROM, GATHERS, searchFor } from './gather';
import { isSearch } from './home';
import type { Picks, Port, PortEvent } from './port';
import { SENT_MAIL } from './sentMail';
import { byId, HOME, INBOX, type Command, type Facts, type ListKey, type Op, type ThreadId } from './types';

/** How often a conversation is looked at that does not come up, before that is left at that. A change Gmail was told of and never answered is given up then, and the user told so: that has to be right. */
export const LOOKS = 4;
/** Of a change to more mail than this that Gmail never answered none is looked at on a trip: each is a visit of its own, with the picture of the email on show. */
export const SETTLES = 3;

/** A search nobody waits for. `over` is told what came of it: nothing, where it could not be made or (`cut`) something else was wanted. */
interface Check {
  list: ListKey;
  over: (came: { rows: readonly Facts[]; complete: boolean } | null, cut: boolean) => void;
}

/**
 * One page of a search, to be gone through for a job of ours that no key
 * asked for. `over`: Gmail was told of these, or nothing was picked, or
 * something else was wanted (`held`), or it could not be done.
 */
export interface PageJob {
  op: Op;
  list: ListKey;
  page: number;
  picks: Picks;
  over: (how: 'told' | 'none' | 'held' | 'failed', ids: readonly ThreadId[]) => void;
  /** Nothing has shown that Gmail made that change. */
  silent: () => void;
}
/** Such jobs have numbers from here on: none of them is a command's. */
const JOBS = 1e9;
export const isJob = (cmd: number): boolean => cmd >= JOBS;

export class Runner {
  /** A request is with Gmail. */
  private busy = false;
  /** That request is Gmail's own Undo. */
  private viaUndo = false;
  /** The conversation Gmail's reader shows. */
  private shows: ThreadId | null = null;
  /** The conversation the reader was last asked to show. */
  private opening: ThreadId | null = null;
  /** The inbox has to be read before a command can go that Gmail could not be told. */
  private verify = false;
  /** The inbox is to be read again when Gmail is free. */
  private fresh = false;
  /** The user asked for that, and its first page is not in yet. */
  private asked = false;
  /** The read that is with Gmail: which email was wanted in its reader as it was asked for, whether it was hurried since, whether it is a look at the very email being read, and which page of "View all" it is, or which bundle's own search, where it is one, and whether it is a read of the inbox. */
  private reading: { wanted: ThreadId | null; hurried: boolean; here: boolean; inbox?: boolean; only?: boolean; home?: boolean; all?: Asking; first?: Wish; check?: Check } | null = null;
  /** Gmail is to be asked what is on Home, once it is free. */
  private seek = false;
  /** A search that is to be made once there is nothing else at all. */
  private toCheck: Check | null = null;
  /** A page that is to be gone through then, and the ones Gmail was asked for that it may still say something of. */
  private toPage: PageJob | null = null;
  private pages = new Map<number, PageJob>();
  private jobs = JOBS;
  /** The one that is with Gmail, and whether it was hurried. */
  private paging: { cmd: number; hurried: boolean } | null = null;
  /** That was tried while Home had nothing to show, and came to nothing: the inbox goes first from now on. */
  private vain = false;
  /** It is made again once the inbox was read. */
  private owed = false;
  /** The inbox was read for the row of this one. */
  private hunted: ThreadId | null = null;
  /** It is not known yet what there is to ask: see `hold`. */
  private held = false;
  /** Conversations the inbox could not speak for: they are to be looked at themselves. */
  private look: ThreadId[] = [];
  /** The one being looked at. */
  private looking: ThreadId | null = null;
  /** What was done on a trip to settle a change (`unsettled`): the change and how. And which of them the look that is with Gmail is for. */
  private settled = new Set<string>();
  private settling: string | null = null;
  /** Those of them that were told in one step with another change, where one notice came for the two (`halfSaid`). */
  private half = new Set<number>();
  /** Those looked at since the inbox was last read, and how often the others did not come up. */
  private looked = new Set<ThreadId>();
  private missed = new Map<ThreadId, number>();
  /** Those of them no change of this tab needs that (`lookFor`), and what is to be run where one never comes up. */
  private others = new Map<ThreadId, () => void>();
  /** Commands Gmail's own Undo was refused for: they go by id. */
  private byId = new Set<number>();
  /** Commands Gmail's reader was tried for and could not do: they wait for the row in the list. */
  private inRow = new Set<number>();
  /** Many conversations are changed by way of a search that has them together (gather.ts). */
  gathers = GATHERS;
  /** The change that is with Gmail: which, whether it goes by way of a search, or by the id of this one that is not at hand, whether it was hurried since, and whether Gmail left the email that was up for it (a trip). */
  private telling: { c: Command; gathers: boolean; far: ThreadId | null; hurried: boolean; away: boolean } | null = null;
  /** The one that goes in the same step as that change, until Gmail was told of it. */
  private second: Command | null = null;
  /** Commands that were given up as the user asked for an email: they stand back until one is up. */
  private aside = new Set<number>();
  /** The email Gmail has up could not be left just now, for what is written there: an email would not open either. */
  private stuck = false;
  /** Commands nothing came of that way for: they go the others. */
  private apart = new Set<number>();
  /** Commands Gmail was told and is taking its time over: nothing waits for its word on these any more. */
  private slow = new Set<number>();
  /** Commands Gmail does not make at this moment: they wait until the port says that it does, and nothing waits for them. */
  private resting = new Set<number>();
  /** Bundles are being switched off: see `finish`. */
  private last = false;
  /** Nobody looks at the tab. */
  private unseen = false;
  /** Of this one it is not known yet whether it is still to be made: it waits, whatever is up (lib/app/owed.ts). */
  unsure: (c: Command) => boolean = () => false;
  /** The user touches nothing, and has nothing going on in the email that is up. */
  private calm = false;
  /** And has not for a long time. */
  private long = false;
  /** The email Gmail has left for a moment, to be told what waits, and shows again after that. */
  private trip: ThreadId | null = null;
  /** Gmail is about to leave the email that is up for a trip, and still has it. `asked`: for what the user waits for. False: it is not to. Whoever draws sets this. */
  leaves: (asked: boolean) => boolean = () => true;
  private pumping = false;
  private again = false;
  /** Whoever waits for the runner to have nothing to do. */
  private idlers = new Set<() => void>();

  constructor(
    private core: Core,
    private port: Port,
  ) {
    core.watch(() => this.pump());
    core.beforeUndo = () => port.beforeUndo?.();
  }

  /** Read the whole inbox again (at the start, when Gmail's unread count moved, back on the tab). `asked`: the user pressed Refresh, and that press is as good a moment for a trip as a quiet one. */
  refresh(asked = false): void {
    this.fresh = true;
    if (!asked) return this.pump();
    const { calm } = this;
    [this.asked, this.calm] = [true, true];
    this.pump();
    this.calm = calm;
  }

  /** What the user's Refresh can bring as things stand is still to come: with an email up the first page of the inbox, else all of it, and what Gmail is to say of Home. */
  get brings(): boolean {
    return this.asked || ((this.core.view.open ?? this.core.view.guest) === null && (this.core.resorting || this.seek || !!this.reading?.home));
  }

  /**
   * Ask Gmail what is on Home of the mail that is not in the inbox (see
   * Core.homeSearch). That takes it a second or two, so everything the user
   * did or asked for goes first, and a read of the inbox.
   */
  search(): void {
    this.seek = true;
    this.pump();
  }

  /** This search is to be made when there is nothing else to do for Gmail: mail may have been changed elsewhere. */
  check(list: ListKey, over: Check['over']): void {
    this.toCheck = { list, over };
    this.pump();
  }

  /** This page is gone through when there is nothing else to do for Gmail. */
  goThrough(job: PageJob): void {
    this.toPage = job;
    this.pump();
  }

  /** This conversation is to be looked at itself, like those a change needs that for: an earlier tab left something to be done to it (lib/app/owed.ts). `nothing` runs where it does not come up. */
  lookFor(id: ThreadId, nothing: () => void): void {
    this.others.set(id, nothing);
    if (!this.look.includes(id)) this.look.push(id);
    this.pump();
  }

  /**
   * Nothing is read or searched for of all that nobody waits for (`on`):
   * what the user set is not known yet, and with it what is to be on Home.
   * What the user does goes to Gmail all the same.
   */
  hold(on: boolean): void {
    if (on === this.held) return;
    this.held = on;
    this.pump();
  }

  /**
   * The conversation Gmail's reader shows. The screen shows Gmail's reader
   * only while this is the email being read, never another one.
   */
  showing(): ThreadId | null {
    return this.shows;
  }

  /**
   * Bundles are being switched off. What the user did is still told to Gmail,
   * and the email they asked for still opens. Nothing is read or looked at
   * any more: what could only be told after that is given up.
   */
  finish(): void {
    this.last = true;
    if (this.reading && !this.reading.hurried) {
      this.reading.hurried = true;
      this.port.hurry();
    }
    this.pump();
  }

  /** The tab is looked at, or it is out of sight (it may be closed there). */
  seen(on: boolean): void {
    this.unseen = !on;
    this.pump();
  }

  /** The user touches nothing, or (false) they just did: see "A trip" at the top of this file. `ends`: and a trip is over with it. */
  quiet(on: boolean, ends = !on): void {
    if (!on && !this.calm && !(ends && this.away)) return;
    this.calm = on;
    this.long &&= on;
    if (ends) this.trip = null;
    this.pump();
  }

  /** They have touched nothing for so long that a trip nobody waits for is in nobody's way: see "Mail nobody has seen". */
  rested(): void {
    this.long = this.calm;
    this.pump();
  }

  /** What kept Gmail from leaving the email for a trip (`leaves`) may be over. */
  wake(): void {
    this.pump();
  }

  /** Nobody looks at the tab. */
  get hidden(): boolean {
    return this.unseen;
  }

  /** Gmail is on such a trip, and the email comes back by itself. */
  get away(): boolean {
    return this.trip !== null;
  }

  /** After `finish`: nothing is with Gmail, and nothing that waits can be told where Gmail is. */
  get done(): boolean {
    return !this.busy && !this.core.commands.awaits((c, ids) => this.near(c, ids, false), (c) => this.slow.has(c.id));
  }

  /** Nothing is with Gmail and nothing waits to go. (But for mail nobody has seen, which waits for the email that is up to be left.) */
  idle(): boolean {
    const { commands } = this.core;
    if (this.busy || this.away || commands.open().some((c) => !c.unseen || this.up === null) || this.verify || this.fresh || this.seek || this.toCheck || this.toPage || this.look.length || this.core.allDue()) return false;
    return this.shows === this.up;
  }

  /** `fn` runs once, after the next step or change that leaves the runner with nothing to do. The call it returns takes that back. */
  whenIdle(fn: () => void): () => void {
    this.idlers.add(fn);
    return () => this.idlers.delete(fn);
  }

  /** The email that is to be up in Gmail's reader: the one being read, or one the user opened in Gmail's own way. None during a trip. */
  private get up(): ThreadId | null {
    return this.away ? null : (this.core.view.open ?? this.core.view.guest);
  }

  /** What Gmail says. */
  handle(ev: PortEvent): void {
    const cs = this.core.commands;
    if (ev.type === 'page') return this.core.observed(ev.list, ev.stamp, ev.rows, ev.complete, ev.of);
    if (ev.type === 'news') return this.core.news(ev.list, ev.rows);
    if (ev.type === 'rows') {
      if (ev.apart) return this.core.each(ev.list, ev.stamp, ev.rows);
      if (!ev.asked) {
        // (The first page of the inbox, with others to come.)
        if (ev.list === INBOX) this.asked = false;
        return this.core.loaded(ev.list, ev.stamp, ev.rows, ev.complete, false, undefined, undefined, ev.of);
      }
      if (this.reading?.check) return this.checked(this.reading.check, ev, this.reading.hurried);
      const at = this.looking;
      this.looking = null;
      // Cut short for an email the user asked for, it counts as not made: what waited for it is asked for again once
      // Gmail is free, and that is after the email. (What it has seen all the same is not lost.)
      const some = ev.rows.length > 0;
      const cut = !!this.reading?.hurried && !(isSearch(ev.list) ? some || ev.complete : at === null ? ev.complete : some);
      // Not cut short, and not all of the inbox either: no more than its first page was asked for.
      const part = !cut && !!this.reading?.only && !ev.complete;
      if (part) this.asked = false;
      const here = !!this.reading?.here;
      const all = this.reading?.all;
      const first = this.reading?.first;
      this.reading = null;
      if (cut && this.settling !== null) this.settled.delete(this.settling);
      this.settling = null;
      if (cut || part) {
        if (all) this.core.allGoes(all, true);
        // (That for a bundle is due as it was, as long as that is on screen.)
        else if (isSearch(ev.list)) this.seek ||= !first;
        else if (at === null) this.fresh = true;
        else this.look.unshift(at);
        this.core.loaded(ev.list, ev.stamp, ev.rows, ev.complete);
        this.busy = false;
        return this.pump();
      }
      if (at !== null) this.sawOne(at, some);
      const had = first && new Set(this.core.rows(first.key));
      this.core.loaded(ev.list, ev.stamp, ev.rows, ev.complete, true, all && (ev.page ?? { n: all.page, to: 0, total: null, says: '' }), ev.short);
      if (first) this.core.bundleCame(first, ev.rows, had!, ev.page);
      if (isSearch(ev.list)) {
        // Home still has nothing to show: the search is made again after the next read of the inbox, and not before (with Gmail on another view neither can be made, and both are answered at once).
        if (!all && !first) this.owed = this.core.waiting && !some && !ev.complete;
        this.vain ||= this.owed;
        // (No command waits for a search: when one goes, there is none.)
        this.busy = false;
        return this.pump();
      }
      if (ev.list === INBOX) {
        this.asked = false;
        // What the inbox cannot show (the labels of mail that is no longer in it) is looked at next, one conversation at a time.
        this.look = [...new Set([...cs.unproven(), ...this.others.keys()])];
        this.looked.clear();
        this.missed.clear();
        this.seek ||= this.owed;
        this.owed = false;
      }
      // Gmail counts as busy up to here: nothing more is asked of it before what the read proves was worked out in full.
      this.busy = false;
      return this.core.update(() => {
        if (here) {
          // Only what is about that email alone. With nothing else left that waits for the inbox, the next email does not have to either.
          cs.relabel(at!);
          this.verify &&= cs.stuck();
          return;
        }
        // A fresh read was what the commands Gmail could not be told were waiting for.
        if (cs.recheck([...this.looked], ev.list === INBOX)) this.verify = true;
        cs.distrust([...this.looked], ev.list === INBOX && ev.complete);
      });
    }
    if (ev.type === 'stale') return this.refresh();
    if (ev.type === 'gone') return this.core.left(ev.ids);
    if (ev.type === 'left') {
      this.shows = null;
      return this.core.close();
    }
    if (ev.type === 'entered') {
      this.shows = ev.id;
      this.core.cameUp(ev.id);
      return this.core.entered(ev.id);
    }
    if (ev.type === 'opened') {
      this.shows = ev.id;
      // Gmail left an email that only Gmail had on show: that is over, nobody here asked for it.
      let failed = this.core.view.guest !== null && this.core.view.guest !== ev.id;
      if (ev.asked) {
        this.busy = false;
        // (Each time an email is to open they have their chance before it.)
        this.aside.clear();
        this.stuck = false;
        const wanted = this.opening;
        this.opening = null;
        failed ||= wanted !== null && ev.id !== wanted && this.core.view.open === wanted;
      }
      if (ev.id !== null) this.core.cameUp(ev.id);
      // Gmail could not show it: the reader closes, it never shows another email in its place.
      return failed ? this.core.close() : this.core.update(() => {});
    }
    if (ev.type === 'peeked') return this.core.update(() => cs.peeked(ev.id, ev.late));
    if (ev.type === 'theirs') return this.core.theirs(ev);
    if (ev.type === 'perhaps') return this.core.update(() => cs.mayBeUndone(ev.cmds, ev.open));
    if (isJob(ev.cmd)) return this.paged(ev);
    const c = cs.get(ev.cmd);
    if (!c) return;
    if (ev.type === 'rested') return this.resting.delete(c.id), this.pump();
    if (c === this.second && (ev.type === 'told' || ev.type === 'refused')) {
      this.second = null;
      this.busy = false;
      return this.core.update(() => (ev.type === 'told' ? cs.told(c) : cs.unstart(c)));
    }
    switch (ev.type) {
      case 'told':
        if (c.state !== 'running') return;
        // (The one that went with it is answered next.)
        this.busy = this.second !== null;
        this.telling = null;
        // (That it was slow over it the time before says nothing of this time.)
        this.slow.delete(c.id);
        return this.core.update(() => cs.told(c, ev.ids));
      case 'refused':
        if (c.state !== 'running') return;
        this.busy = this.second !== null;
        const was = this.telling;
        this.telling = null;
        this.stuck = !!ev.stuck;
        if (ev.rests) this.resting.add(c.id);
        if (this.viaUndo) {
          // Gmail's Undo is not surely for that command any more: the opposite change goes by id. (Where there is no
          // opposite, `tell` gives it up.)
          this.byId.add(c.id);
          return this.core.update(() => cs.unstart(c));
        }
        // (No trip either, before the user has done something there. But a star that has to rest for some seconds is no matter of the email that is up: the trip goes on with the others, and one more sets out once it can go.)
        if (ev.held && !ev.rests) this.calm = false;
        if (ev.held && !ev.rests) this.trip = null;
        // The email that is up could not be left for it: it waits for that as it did before, however often this happens. (Or it is never told, where z came meanwhile.)
        if (ev.held && was?.hurried) this.aside.add(c.id);
        if (ev.held) return this.core.update(() => void (cs.callOff(c) || cs.unstart(c)));
        if (ev.among) {
          this.apart.add(c.id);
          return this.core.update(() => cs.unstart(c));
        }
        if (ev.row && !this.inRow.has(c.id)) {
          // Nothing is wrong with the mail: it is not read again for this, and the row in the list is tried next.
          this.inRow.add(c.id);
          return this.core.update(() => cs.unstart(c));
        }
        return this.core.update(() => {
          if (cs.refused(c, !!ev.left)) return;
          if (!ev.left || !c.mends || this.trip === null) return void (this.verify = true);
          // (No read comes before the email is left. Mail that is to be unread again goes with the next trip.)
          cs.retry(c);
          this.trip = null;
          this.aside.add(c.id);
        });
      case 'lapsed':
        c.lapsed = true;
        return;
      case 'slow':
        this.slow.add(c.id);
        return this.pump();
      case 'acked':
        // (Gmail may give its Undo for a change of the user's a second time, where they pressed twice.)
        if (ev.undo) delete c.lapsed;
        return this.core.update(() => cs.acked(c));
      case 'silent':
        if (c.state !== 'sent') return;
        this.half[ev.half ? 'add' : 'delete'](c.id);
        // (Gmail was told, only the proof is owed: no email waits for that.)
        this.fresh = true;
        return this.core.update(() => cs.check(c));
    }
  }

  /** The search nobody waited for is over. */
  private checked(check: Check, { list, stamp, rows, complete }: Extract<PortEvent, { type: 'rows' }>, hurried: boolean): void {
    this.reading = null;
    const came = rows.length > 0 || complete;
    if (came) this.core.loaded(list, stamp, rows, complete);
    this.busy = false;
    check.over(came ? { rows, complete } : null, !came && hurried);
    this.pump();
  }

  /** Gmail's word on a page that was gone through. */
  private paged(ev: Extract<PortEvent, { cmd: number }>): void {
    const job = this.pages.get(ev.cmd);
    if (!job) return;
    if (ev.type === 'acked' || ev.type === 'silent') {
      this.pages.delete(ev.cmd);
      return ev.type === 'silent' ? job.silent() : undefined;
    }
    if (ev.type !== 'told' && ev.type !== 'refused') return;
    if (ev.type === 'told') this.core.update(() => this.core.mail.toldOf(ev.ids ?? []));
    this.busy = false;
    this.paging = null;
    if (ev.type === 'told') job.over('told', ev.ids ?? []);
    else {
      this.pages.delete(ev.cmd);
      job.over(ev.none ? 'none' : ev.held ? 'held' : 'failed', []);
    }
    this.pump();
  }

  /** A look at one conversation is over. Where it did not come up it is looked at again, a few times, and then left at that. */
  private sawOne(id: ThreadId, up: boolean): void {
    const missed = (this.missed.get(id) ?? 0) + 1;
    if (up || missed >= LOOKS) {
      this.looked.add(id);
      const nothing = this.others.get(id);
      this.others.delete(id);
      if (!up) nothing?.();
    } else {
      this.missed.set(id, missed);
      this.look.push(id);
    }
  }

  private pump(): void {
    if (this.pumping) {
      this.again = true;
      return;
    }
    this.pumping = true;
    try {
      do {
        this.again = false;
        this.step();
      } while (this.again);
    } finally {
      this.pumping = false;
    }
    // (The first of them may have given it something to do: the others go on waiting.)
    for (const fn of [...this.idlers]) if (this.idle() && this.idlers.delete(fn)) fn();
  }

  /** At most one request to Gmail. */
  private step(): void {
    const { commands } = this.core;
    // (Gone on to another email, or closed: that is what Gmail is wanted for now.)
    if (this.trip !== this.core.view.open || this.last) this.trip = null;
    const { up } = this;
    this.hasten();
    const passed = this.passed();
    if (passed.length) return this.core.update(() => commands.passedBy(passed));
    // (Also in the middle of a request: until this is in the queue the mail shows as read.)
    if (commands.owes()) return this.core.update(() => commands.mend());
    if (this.busy) return this.pair() ? undefined : this.overtake(up);
    // Gmail shows the email being read: nothing may load another page under it.
    const reading = up !== null && this.shows === up;
    const opening = up !== null && !reading;
    const near = (c: Command, ids: ThreadId[]) => this.near(c, ids, up !== null);
    const unkept = (now: (c: Command, ids: ThreadId[]) => ThreadId[]) => (c: Command, ids: ThreadId[]) => (this.keptBack(c) ? null : now(c, ids));
    const next = commands.next(unkept((c, ids) => (near(c, ids) ? ids : this.undoes(c, ids))));
    if (next) return this.tell(...next);
    // Something more could be told right where Gmail is, but for its word on the change before.
    if (!reading && commands.awaits(near, (c) => this.slow.has(c.id))) return;
    const other = reading ? undefined : commands.next(unkept((c, ids) => (this.away && ids.includes(this.trip!) ? [] : this.part(c, ids, opening))));
    if (other) return this.tell(...other);
    if (this.away) return this.goOn();
    if (this.last) return this.shows === up ? undefined : this.open(up);
    if (opening && this.core.passing) return;
    // (With an email that cannot be left there is none to wait for this, and what the user is told of the change does.)
    if ((up === null || (opening && this.stuck)) && this.verify) return this.read(INBOX);
    if (this.shows !== up) return this.open(up);
    if (reading) return commands.labelsOwed(up).length ? this.lookAt(up, true) : this.setOut(up);
    const all = commands.open().length ? null : this.core.allDue();
    if (all && !isLong(all)) return this.readAll(all);
    if (this.held) return;
    const first = commands.open().length ? null : this.core.bundleDue();
    if (first) return this.readFirst(first);
    if (this.core.waiting && this.core.view.key === HOME && !this.vain && this.seekHome()) return;
    // A change that goes in parts goes on with the next one as soon as Gmail has given its word on this: a read that nobody waits for would only stand in its way.
    if (commands.open().some((c) => c.state === 'sent' && c.later.length > 0 && !this.slow.has(c.id))) return;
    if (this.look.length) return this.lookAt(this.look.shift()!);
    if (this.fresh || this.hunts()) return this.read(INBOX);
    if (this.seekHome() || commands.open().length) return;
    if (!this.toCheck) return all && this.calm && !this.unseen ? this.readAll(all) : this.toPage && up === null ? this.goPage(this.toPage) : undefined;
    this.busy = true;
    this.reading = { wanted: up, hurried: false, here: false, check: this.toCheck };
    this.toCheck = null;
    this.port.read(this.reading.check!.list, this.core.mail.tick());
  }

  private goPage(job: PageJob): void {
    this.toPage = null;
    const cmd = ++this.jobs;
    if (!this.port.onPage) return job.over('failed', []);
    this.busy = true;
    this.pages.set(cmd, job);
    this.paging = { cmd, hurried: false };
    this.port.onPage(cmd, job.op, job.list, job.page, job.picks);
  }

  /** Emails that came up for the user and are gone again, and that they have not seen: they went on meanwhile. (Not one they are still on: it comes up once more.) */
  private passed(): ThreadId[] {
    const { unseen, view } = this.core;
    if (!unseen?.size) return [];
    const gone = [...unseen].filter((id) => id !== this.shows && id !== view.open && id !== view.guest);
    for (const id of gone) unseen.delete(id);
    return gone;
  }

  /** The search for Home would go now, and the user waits for a row of the inbox. (Once for each: a read that did not come to it is made again by whoever has the clock.) */
  private hunts(): boolean {
    const id = this.core.rowDue;
    if (!this.seek || id === null || id === this.hunted) return false;
    this.hunted = id;
    return true;
  }

  /** This one could go, and is not to yet. */
  private keptBack(c: Command): boolean {
    return this.keeps(c) || this.unsure(c) || this.standsBack(c);
  }

  /** With an email up: a trip begins, where the user is quiet and something waits that Gmail could be told of then. */
  private setOut(up: ThreadId): void {
    if (!this.calm || this.core.passing || this.core.view.open !== up) return;
    const alone = this.long || this.unseen;
    const due = this.core.commands.next((c, ids) => (this.keptBack(c) || (c.unseen && !alone) ? null : ids.includes(up) ? [] : ids));
    // (One for a change Gmail never answered can wait until this email has been told what is for it: that takes a moment, and would be left behind.)
    const waits = () => this.core.commands.awaits((c) => !this.keeps(c), (c) => this.slow.has(c.id));
    if ((!due && !this.asked && !this.left().length && (waits() || !this.unsettled(up))) || !this.leaves(this.asked)) return;
    this.trip = up;
    this.again = true;
  }

  /** On a trip, with nothing to be told this moment: it is over, but for what waits for Gmail's word on the change before, for a refresh the user asked for, and for a look an earlier tab left to be made. */
  private goOn(): void {
    if (this.core.commands.awaits((c) => !this.keeps(c), (c) => this.slow.has(c.id))) return;
    if (this.asked) return this.read(INBOX, false, true);
    const [id] = this.left();
    if (id !== undefined) {
      this.look = this.look.filter((x) => x !== id);
      return this.lookAt(id);
    }
    const silent = this.unsettled(this.trip!);
    if (silent) return this.settle(silent.c, silent.at);
    this.trip = null;
    this.again = true;
  }

  /** A change Gmail never answered that a trip is to settle, and how: at Gmail's list, by a look at this mail, or (null) told once more. Not where the email that is up is among them. */
  private unsettled(up: ThreadId): { c: Command; at: ThreadId | 'list' | null } | null {
    const { commands, mail } = this.core;
    for (const { c, ids, look } of commands.unanswered()) {
      if (ids.includes(up) || (!this.long && !this.unseen && (c.unseen || this.halfSaid(c)))) continue;
      if (!this.settled.has(`${c.id} list`)) return { c, at: 'list' };
      if (ids.length > SETTLES || (c.op.type !== 'read' && ids.some((id) => mail.believed(id)?.unread))) continue;
      const at = look ? ids.find((id) => !this.settled.has(`${c.id} ${id}`)) : null;
      if (at !== undefined && !this.settled.has(`${c.id} null`)) return { c, at };
    }
    return null;
  }

  /** One notice came for this change and the one that was told with it, and nothing the user did to that mail since waits for either. */
  private halfSaid(of: Command): boolean {
    return this.half.has(of.id) && !this.core.commands.open().some((c) => c.state === 'queued' && c.ids.some((id) => of.ids.includes(id)));
  }

  private settle(c: Command, at: ThreadId | 'list' | null): void {
    const what = `${c.id} ${at}`;
    this.settled.add(what);
    if (at === null) return this.core.update(() => this.core.commands.retry(c));
    if (at === 'list') {
      // (What it shows goes for all of them. And on a trip that was made for something else it was on show on the way out.)
      for (const x of this.core.commands.unanswered()) this.settled.add(`${x.c.id} list`);
      if (this.shows === null) return void (this.again = true);
      return this.open(null);
    }
    this.settling = what;
    this.lookAt(at);
  }

  /** What is to be looked at for an earlier tab. */
  private left(): ThreadId[] {
    return this.look.filter((id) => this.others.has(id));
  }

  /** Gmail is asked what is on Home, where that is due and nothing the user did waits for it. False: it is not asked. */
  private seekHome(): boolean {
    if (!this.seek || this.core.commands.open().length) return false;
    this.seek = false;
    const home = this.core.homeSearch();
    if (home === null) return false;
    this.read(home);
    return true;
  }

  /** The user has asked for another email since the read that is with Gmail was, or has closed the one they had, or has gone to "View all": Gmail is wanted for that. (Or has taken back the change that is on its way by a search, or has read the mail that is being made unread again.) */
  private hasten(): void {
    const t = this.telling;
    const opens = this.up !== null && this.up !== this.shows && !this.core.passing;
    if (t && !t.hurried && ((opens && t.far !== this.up) || (t.gathers && t.c.undoneBy !== undefined))) {
      t.hurried = true;
      this.port.hurry(t.away);
    }
    // (What Gmail was not told yet it never is: that would be the later word.)
    if (t && !t.hurried && t.c.mends && t.c.undoneBy !== undefined) {
      t.hurried = true;
      this.port.hurry(true);
    }
    const p = this.paging;
    if (p && !p.hurried && (this.up !== null || this.core.commands.open().length || this.fresh || this.seek || this.core.allDue() || this.core.bundleDue())) return this.cutShort(p);
    const r = this.reading;
    if (!r || r.hurried) return;
    if (r.check && (this.core.commands.open().length || this.fresh || this.seek)) return this.cutShort(r);
    if (this.toGather()) return this.cutShort(r);
    const free = this.up === null && !this.core.commands.open().length;
    const due = free ? this.core.allDue() : null;
    const all = due && !isLong(due) ? due : null;
    const first = free && !this.held ? this.core.bundleDue() : null;
    // (Also where they have cleared that bundle: what they do goes first, and the rest of it comes with the inbox.)
    const other = r.first && (this.core.view.key !== r.first.key || (free && first?.list !== r.first.list));
    if (other || (first && !r.first)) return this.cutShort(r);
    // (Home shows nothing before its own search is through. With the user back on it that goes before the inbox, which is read again after it.)
    if (r.inbox && free && !this.held && this.seek && !this.vain && this.core.waiting && this.core.view.key === HOME) return this.cutShort(r);
    if ((!all || r.all?.list === all.list) && (this.up === r.wanted || this.up === this.shows)) return;
    this.cutShort(r);
  }

  private cutShort(r: { hurried: boolean }): void {
    r.hurried = true;
    this.port.hurry();
  }

  /**
   * Many conversations wait to be changed by way of a search, and could be now, were it not for that read: a second
   * big bundle, cleared a few seconds behind a first one, for which the inbox is read again. It took five seconds
   * longer than the first. All of the inbox is known, so the read can be made after it. (Not before that: the panel and
   * the rest of such a bundle wait for the first one.)
   */
  private toGather(): boolean {
    if (!this.gathers || !this.core.readThrough || this.up !== null || this.shows !== null) return false;
    const next = this.core.commands.next((c, ids) => (this.among(c, ids) === null ? null : ids));
    return !!next && this.among(next[0], next[1]) !== null;
  }

  /**
   * All of `ids` are at hand for this change in what Gmail shows. `wanted`:
   * an email is up, or was asked for. What only puts right what was done
   * behind our list never stands between a key and its email: also not in
   * the moment in which Gmail has left the email by itself, its list is
   * there again, and nobody has said yet that the email is not up any more.
   */
  private near(c: Command, ids: ThreadId[], wanted: boolean): boolean {
    // (On a trip its row may be there. But it is being read: its changes are for its reader.)
    if (this.away && ids.includes(this.trip!)) return false;
    if ((c.mends && wanted) || this.standsBack(c) || (this.shows !== null && this.inRow.has(c.id))) return false;
    return this.port.near(ids, c.op);
  }

  /**
   * This one can wait until the email the user has asked for is up: it is written down for the next tab until Gmail
   * has made it (lib/app/owed.ts). Mail that was deleted is not, and goes first, as it always did. So does what is for
   * the email Gmail has now, or is about to have (a tab opened on it): it is told right there.
   */
  private canWait(c: Command): boolean {
    return c.op.type !== 'trash' && !(this.shows !== null && c.ids.includes(this.shows));
  }

  /** Gmail does not make this one at this moment, or the email the user has asked for goes first. */
  private standsBack(c: Command): boolean {
    return this.resting.has(c.id) || (this.aside.has(c.id) && this.up !== null && this.up !== this.shows);
  }

  /** The email that is up was archived and goes on being read: Gmail is not told of that yet (the reason is told at the top of this file). */
  keeps(c: Command): boolean {
    const { up, shows, trip } = this;
    // (Also as long as the user may only be passing by the next one: it is still up then. Not where Gmail has made it to
    // this one already, and only others of the same change are left.)
    const still = trip ?? (up !== null && shows !== null && (shows === up || this.core.passing) ? shows : null);
    return c.op.type === 'archive' && c.state === 'queued' && still !== null && c.ids.includes(still) && !c.proven.includes(still) && (!this.unseen || trip !== null) && !this.last;
  }

  /** Those of `ids`, not at hand, that Gmail can be told about now in one go, though it has to leave what it shows for them. None: the command has to wait. (The order is told at the top of this file.) */
  private part(c: Command, ids: ThreadId[], opening: boolean): ThreadId[] {
    if (c.mends && opening) return [];
    // (Those that go by way of a search wait for that also where some are at hand: the email comes first.)
    const together = this.among(c, ids) !== null;
    if (together && !opening) return ids;
    const kept = together ? [] : this.port.kept(ids);
    if (kept.length && !(opening && this.canWait(c))) return kept;
    if (!opening) return ids.slice(0, 1);
    const open = this.up!;
    return ids.includes(open) ? [open] : [];
  }

  /** The search in whose list Gmail is told of all of these in one go. Null: they go as they are at hand, and one by one. */
  private among(c: Command, ids: readonly ThreadId[]): ListKey | null {
    if (!this.gathers || !canGather(c.op) || this.apart.has(c.id) || ids.length - this.port.kept(ids).length < FROM) return null;
    // (A row Gmail has just been told to bring back is at hand, and none it keeps.)
    return this.port.near(ids, c.op) ? null : searchFor(ids, this.core.mail, c.op);
  }

  private tell(c: Command, ids: ThreadId[], later: ThreadId[]): void {
    const { commands, mail } = this.core;
    if (commands.lone(c) && !this.gmailUndo(c, ids)) return this.core.update(() => commands.fail(c));
    if (!ids.length && !commands.lone(c)) return this.core.update(() => commands.skip(c));
    this.busy = true;
    this.viaUndo = this.gmailUndo(c, ids);
    // What a look showed before this says nothing of it: where Gmail does not answer, these are looked at again.
    for (const id of ids) this.looked.delete(id);
    // (Closed again before it was seen, and told so while Gmail still has it up: once is enough.)
    if (c.unseen) for (const id of ids) this.core.unseen?.delete(id);
    this.core.update(() => commands.start(c, ids, later));
    const among = this.viaUndo ? null : this.among(c, ids);
    this.telling = { c, gathers: among !== null, far: ids.length === 1 && !this.port.near(ids, c.op) ? ids[0]! : null, hurried: false, away: this.away };
    if (this.viaUndo) this.port.undo(c.id, commands.get(c.undoes!)!.hand ?? c.undoes!);
    else if (among !== null) this.port.act(c.id, c.op, ids, mail.tick(), among);
    else this.port.act(c.id, c.op, ids, mail.tick());
  }

  /** What makes the mail unread again that Gmail has up to bring it back goes in the same step (the reason is told at the top of this file). */
  private pair(): boolean {
    const { telling: t, second, port } = this;
    if (!t || second || t.far === null || t.hurried || t.c.op.type !== 'inbox') return false;
    // (The user is on their way into an email. Where it is this very one, they have read it then.)
    if (this.up !== null && !this.away) return false;
    const c = this.core.commands.follows(t.far);
    if (!c || this.keptBack(c)) return false;
    this.core.commands.start(c, [t.far]);
    if (!port.also(c.id, c.op, t.far)) return this.core.commands.unstart(c), false;
    this.second = c;
    this.core.update(() => {});
    return true;
  }

  /**
   * Gmail's own Undo takes back its last action whole. It is the way only
   * when that is exactly what is asked: the command taken back is the last
   * one Gmail was told, it was about these conversations, and none of them
   * was that way before it (`already`): Gmail's Undo gives back what they
   * had, and would leave a label on that they had already. Whether Gmail
   * offers its Undo for it is the port's to know: it presses the Undo, waits
   * for it while Gmail's notice may still be on its way (z is often pressed
   * before that is up), or refuses, and the change then goes by id.
   */
  private gmailUndo(c: Command, ids: readonly ThreadId[]): boolean {
    const { commands } = this.core;
    const of = c.undoes === undefined ? undefined : commands.get(c.undoes);
    if (of?.already) return false;
    // (Where nothing but that takes it back there is nothing to choose.)
    return !!of && commands.lastTold === of.id && !this.byId.has(c.id) && (commands.lone(c) || sameIds(ids, of.last ?? []));
  }

  /** Those of `ids` that Gmail's own Undo takes back now: all of them, or, where the change went in parts, those of the last one. (The others are left for later, and go their own way then.) */
  private undoes(c: Command, ids: readonly ThreadId[]): ThreadId[] {
    const of = c.undoes === undefined ? undefined : this.core.commands.get(c.undoes);
    const part = ids.filter((id) => of?.last?.includes(id));
    return part.length && this.gmailUndo(c, part) ? part : [];
  }

  /** The email on its way to Gmail's reader is not the one the user is on any more: Gmail is sent on. (Not back to the one that is still up: Gmail would do nothing at that address, and has left it a moment later.) */
  private overtake(up: ThreadId | null): void {
    const { opening, core } = this;
    if (opening === null || up === null || up === opening || up === this.shows || core.passing || core.commands.open().some((c) => c.ids.includes(opening) && !this.canWait(c)) || this.goesFirst()) return;
    if (this.port.instead?.(up)) this.opening = up;
  }

  /** A change waits that goes before the email the user asks for (the order is told at the top of this file). */
  private goesFirst(): boolean {
    return !!this.core.commands.next((c, ids) => (this.keptBack(c) ? null : [...this.undoes(c, ids), ...this.part(c, ids, true)]));
  }

  private open(id: ThreadId | null): void {
    this.busy = true;
    this.opening = id;
    if (id === null) this.port.close();
    else this.port.open(id, this.core.mail.isAdrift(id) || this.core.mail.isNoted(id));
  }

  /** One conversation is looked at by itself. `here`: it is the email being read, and stays up. */
  private lookAt(id: ThreadId, here = false): void {
    this.looking = id;
    this.read(byId([id]), here);
  }

  /** `only`: of the inbox no more than its first page. */
  private read(list: ListKey, here = false, only = false): void {
    this.busy = true;
    this.reading = { wanted: this.up, hurried: false, here, inbox: list === INBOX, only, home: isSearch(list) };
    if (list === INBOX) this.verify = this.fresh = false;
    this.port.read(list, this.core.mail.tick(), only ? 1 : undefined);
  }

  /** What the bundle on screen has in the inbox. */
  private readFirst(first: Wish): void {
    this.busy = true;
    this.reading = { wanted: this.up, hurried: false, here: false, first };
    this.port.read(first.list, this.core.mail.tick(), first.page);
  }

  /** A page of "View all". */
  private readAll(all: Asking): void {
    this.busy = true;
    this.reading = { wanted: this.up, hurried: false, here: false, all };
    this.core.allGoes(all);
    this.port.read(all.list, this.core.mail.tick(), all.page);
  }
}

/** All sent mail may be read to its end with nothing in it for the user (sentMail.ts): what else is due goes between two pages of it, and a page of it only while the user looks at the tab and touches nothing (`quiet`), as with a trip. */
const isLong = (all: Asking): boolean => all.list === SENT_MAIL && all.page > 1;

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id));
