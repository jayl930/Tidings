/**
 * Gmail sent somewhere behind our list, and back: to a conversation by its
 * id ('all/<id>'), to a search. Whoever needs something that is on no list
 * at hand sends Gmail there (`go`), sees at every look what has come of it
 * (`Trip`), and says when Gmail can come back (`back`). There is one trip at
 * a time, and until Gmail is back from it nothing else is asked of it
 * (`step`, in gmailPort.ts).
 *
 * The user sees nothing of it, and none of it is told as the user's doing:
 * from the call that sends Gmail there until the inbox's list is on show
 * again, where Gmail is counts as 'behind' (`Where`, in dom.ts). Our screen
 * stands in front all that time. An empty inbox is Gmail's own list, with
 * nothing of ours in front of it: there the page is told not to show what is
 * not the user's (`setBehind`, in column.ts). The caret stays where someone
 * types (caret.ts), and Gmail's search box is as it was (searchBox.ts).
 *
 * What it goes by, looked up on real Gmail (2026-12-23, 2026-12-24):
 * - Gmail goes where its address says, and keeps the view it had on show
 *   until the next one is in. A list does not say which list it is, so one
 *   counts as what the address brought when it was first seen on show under
 *   it. An email says itself which one it is: whoever asked looks at that.
 * - Told to change the conversation that is up under '#all/<id>', Gmail
 *   leaves for '#all' by itself, and so it does at once for an id it does
 *   not know (`makes`). It can do so in the very moment in which it is told
 *   to come back: then it is told once more.
 * - Back at '#inbox' the list Gmail kept is on show 0.1-0.4s later: the same
 *   element, its rows in place, with no Refresh needed.
 * - The list of '#all' never came on show where Gmail was told to come back
 *   at once. Should another list come up under the inbox's address all the
 *   same, then or a moment later, it is not taken for the inbox's: Gmail
 *   keeps that one (`nameOf`).
 *
 * The tab's history: Gmail is sent out the way an email is opened, by a step
 * of our own, or over the one that is there since the last time. The way
 * back is written over that step. Where Gmail has put a step of its own on
 * top, it goes back past both (Env.rewind). So the browser's Back does not
 * lead to what was done behind our list.
 *
 * The user may take Gmail somewhere else meanwhile: to an address that is
 * neither ours nor what Gmail makes of ours. Then it is over at once, and our
 * screen gives way as it does for any view of Gmail's own. (Not before that
 * view is in: until then what we had opened is still on show, see `isRest`.)
 */
import { holdCaret } from './caret';
import { setBehind } from './column';
import { cleanHash, emailIn, isList, pageOf } from './dom';
import { BACK_MS, OPEN_MS, type Loop, type Upkeep } from './loop';
import { SearchBox } from './searchBox';

/** For this long after it is over, a list that is not the inbox's may still come on show under its address, and Gmail may still give the focus to what it had opened. */
export const STRAY_MS = 2_000;
/** While an answer is waited for there that does not tell itself (Gmail's notice), Gmail is looked at this often. */
export const PEEK_MS = 20;
/** Where something else is to be asked of Gmail, such an answer is waited for there no longer than this (it takes 0.03-0.12s). It can still come later. */
export const ANSWER_MS = 500;

/** What a list goes by that came on show under the inbox's address and is not known to be the inbox's. (No address of Gmail's.) */
const STRANGE = 'behind';

/** One way out and back, as it stands at this look. */
export interface Trip {
  /** What the address brought, while Gmail has it on show. (An email says which one it is: the one that was up there before may still be on show for a moment.) */
  readonly view: HTMLElement | null;
  /** Gmail went on from the address to what it makes of it by itself: from '#all/<id>' because it was told to change the conversation, or does not know the id. */
  readonly left: boolean;
  /** What it was sent for did not come in time. */
  readonly late: boolean;
  /** Nothing more comes of it: Gmail is on its way back, or is back, or the user has taken it somewhere else. */
  readonly over: boolean;
}

interface Way extends Trip {
  view: HTMLElement | null;
  left: boolean;
  late: boolean;
  over: boolean;
  /** Where Gmail was sent, and what it makes of that address by itself. */
  to: string;
  makes: RegExp | null;
  /** The request it is for. */
  whose: object;
  /** Gmail stays there while this holds, and comes back then. `since`: from when on. */
  stay: { while: () => boolean; since: number } | null;
  /** Gmail was told to come back, and its address is still the one it had then: it may change a moment after the call. */
  told: string | null;
  /** Takes back its time limit. */
  stop(): void;
}

export class Away {
  private way: Way | null = null;
  /** The user has taken Gmail somewhere else: what we had opened, for as long as it is still on show. */
  private rest: { view: HTMLElement; email: string | null } | null = null;
  /** It is over since less than STRAY_MS: the call that ends that. */
  private wary: (() => void) | null = null;
  /** Lets go of the caret. */
  private letGo: (() => void) | null = null;
  private peek: (() => void) | null = null;
  /** Gmail's search box: Gmail writes over what is in it on every such way. */
  readonly box: SearchBox;

  /** `home`: the list of the inbox Gmail keeps, once it was seen. */
  constructor(
    private loop: Loop & Pick<Upkeep, 'again' | 'broken'>,
    private home: () => HTMLElement | null,
  ) {
    this.box = new SearchBox(loop.env, () => loop.settle());
  }

  /** Gmail is not left behind our list, and nothing is waited for any more. */
  stop(): void {
    const way = this.way;
    if (way && isOurs(way, this.at)) this.send(way);
    if (way) this.end(way);
    this.calm();
    this.box.stop();
    this.rest = null;
    setBehind(this.loop.env.doc, false);
  }

  // ---- for whoever needs something there ----

  /**
   * Gmail is sent to `to`: only from the inbox's list. `whose`: the request
   * it is for, the only one that goes on meanwhile. `makes`: what Gmail makes
   * of that address by itself. `ms`: how long it gets to show it.
   */
  go(to: string, whose: object, { makes = null, ms = OPEN_MS }: { makes?: RegExp | null; ms?: number } = {}): Trip {
    if (this.way) throw new Error('Gmail was sent behind our list twice at once');
    const { env } = this.loop;
    this.calm();
    this.rest = null;
    const way: Way = (this.way = { view: null, left: false, late: false, over: false, to, makes, whose, stay: null, told: null, stop: () => {} });
    this.limit(way, ms);
    this.letGo = holdCaret(env);
    this.box.hold();
    setBehind(env.doc, true);
    // (The step Gmail is on is ours already when an email was read before, or something was looked up like this.)
    env.go(to, !env.mine());
    return way;
  }

  /** Gmail can come back now. */
  back(trip: Trip): void {
    const way = this.way;
    if (!way || way !== trip || way.over) return;
    way.over = true;
    way.view = null;
    this.limit(way, BACK_MS);
    this.send(way);
  }

  /**
   * Gmail went somewhere by itself from what the user had up, and that is
   * no place of theirs: it is brought back to the inbox's list as from
   * anywhere behind ours. Nobody waits for what it has on show there.
   */
  fetch(): void {
    if (this.way) return;
    this.calm();
    const way: Way = (this.way = { view: null, left: true, late: false, over: true, to: this.at, makes: null, whose: this, stay: null, told: null, stop: () => {} });
    this.limit(way, BACK_MS);
    this.letGo = holdCaret(this.loop.env);
    this.box.hold();
    setBehind(this.loop.env.doc, true);
    this.send(way);
  }

  /** Gmail stays there while `holds` does, and comes back then, or as soon as it has gone on from there by itself. */
  backAfter(trip: Trip, holds: () => boolean): void {
    if (this.way === trip) this.way.stay = { while: holds, since: this.loop.env.now() };
  }

  // ---- for the loop ----

  /** Gmail is behind our list for us, or on its way there or back. */
  get on(): boolean {
    return this.way !== null;
  }

  /** It is there for this request. */
  isFor(job: object | null): boolean {
    return this.way !== null && this.way.whose === job;
  }

  /** What Gmail has on show is what we had opened, though the user has gone on to something else by now: our screen stands in front of it until that is in. */
  isRest(view: HTMLElement | null): boolean {
    return !!view && this.rest?.view === view && this.rest.email === emailIn(view);
  }

  /**
   * The address a view that is on show goes by: the one it was first seen
   * under (`first`: that, where it was seen before). Not a list that comes up
   * under the inbox's address while Gmail is on its way back or shortly after
   * it, and is not the one Gmail keeps: it goes by no address, until it has
   * stood for longer than any that was only late.
   */
  nameOf(view: HTMLElement, first: string | undefined): string {
    if (first !== undefined && first !== STRANGE) return first;
    const at = this.at;
    const home = this.home();
    const strange = (this.way || this.wary) && home?.isConnected && view !== home && isList(view) && pageOf(at) === 1;
    return strange ? STRANGE : at;
  }

  /** Where it stands, going by Gmail's address and the view on show, which goes by `first`. True: Gmail is behind our list for us. */
  look(view: HTMLElement | null, first: string | undefined): boolean {
    const is = this.place(view, first);
    setBehind(this.loop.env.doc, is || this.isRest(view) || (!!view && first === STRANGE));
    return is;
  }

  private place(view: HTMLElement | null, first: string | undefined): boolean {
    if (this.rest && !this.isRest(view)) this.rest = null;
    const at = this.at;
    const way = this.way;
    if (!way) {
      // (From the inbox's list on to something else: that is to have the focus.)
      if (pageOf(at) !== 1) this.release();
      return false;
    }
    const ours = isOurs(way, at);
    if (at !== way.told) way.told = null;
    if (!way.over) {
      way.view = ours && view && view !== this.home() && (!isList(view) || isOurs(way, first)) ? view : null;
      way.left ||= ours && at !== way.to;
      if (ours) return true;
    } else if (pageOf(at) === 1) {
      if (!view || first === undefined || !isList(view) || pageOf(first) !== 1) return true;
      this.end(way);
      return false;
    } else if (ours || way.told !== null) return true;
    // Neither ours nor what Gmail makes of it: the user has taken it there.
    this.end(way);
    this.release();
    this.rest = view && view !== this.home() ? { view, email: emailIn(view) } : null;
    return false;
  }

  /** What is next is done. `waited`: something else is to be asked of Gmail. */
  tend(waited: boolean): void {
    const way = this.way;
    if (!way) return;
    const { env } = this.loop;
    if (!way.over) {
      if (!way.stay) return;
      if (!way.stay.while() || way.left || way.late || (waited && env.now() - way.stay.since >= ANSWER_MS)) return this.back(way);
      this.peek ??= env.after(PEEK_MS, () => {
        this.peek = null;
        this.loop.settle();
      });
      return;
    }
    if (way.late) {
      // Gmail does not come back. When its inbox does, it is read.
      env.go('inbox');
      this.end(way);
      this.loop.broken(false);
      this.loop.again();
    } else if (way.told === null && pageOf(env.hash()) !== 1) this.send(way);
  }

  // ---- inside ----

  /** Gmail's address, without the drafts it keeps in it. */
  private get at(): string {
    return cleanHash(this.loop.env.hash());
  }

  private limit(way: Way, ms: number): void {
    way.stop();
    way.late = false;
    way.stop = this.loop.env.after(ms, () => {
      way.late = true;
      this.loop.settle();
    });
  }

  /** Gmail is told to come back to the inbox's list: over the step we added, or past it where Gmail has put one of its own on top. */
  private send(way: Way): void {
    const { env } = this.loop;
    way.told = this.at;
    if (env.mine() || !env.rewind()) env.go('inbox');
  }

  private end(way: Way): void {
    way.stop();
    way.over = true;
    way.view = null;
    this.way = null;
    this.peek?.();
    this.peek = null;
    this.wary = this.loop.env.after(STRAY_MS, () => {
      this.calm();
      this.loop.settle();
    });
  }

  /** What may still come of it is not waited for any more. */
  private calm(): void {
    this.wary?.();
    this.wary = null;
    this.release();
  }

  /** The focus goes where Gmail puts it again. */
  private release(): void {
    this.letGo?.();
    this.letGo = null;
  }
}

/** Where we sent Gmail, or what it makes of that by itself. */
const isOurs = (way: Way, address: string | undefined): boolean => address !== undefined && (address === way.to || !!way.makes?.test(address));
