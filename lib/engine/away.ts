/**
 * Gmail sent somewhere behind our list, and back: to a conversation by its
 * id ('all/<id>'), to a search. Whoever needs something that is on no list
 * at hand sends Gmail there (`go`), sees at every look what has come of it
 * (`Trip`), and says when Gmail can come back (`back`). There is one trip at
 * a time, and until Gmail is back from it nothing else is asked of it
 * (`step`, in gmailPort.ts). With nothing asked of it Gmail stands there for
 * as long as the user looks at a list whose mail it is to load (`stands`,
 * ahead.ts): that gives way to whatever is asked for next.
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
 * - After such a change it leaves 0.07-0.13s after the press, or as late as
 *   2.5s after the email came up. Told to come back in the step of the press,
 *   or in the next, it mostly leaves for '#all' all the same, with our list
 *   on show by then. Told so 50ms after the press or later, or once it has
 *   left, it comes back and stays, also with that very email up again (19 of
 *   19, 2026-12-25). So it is never sent anywhere sooner than that (HOLD_MS).
 * - Back at '#inbox' the list Gmail kept is on show 0.1-0.4s later: the same
 *   element, its rows in place, with no Refresh needed.
 * - The list of '#all' never came on show where Gmail was told to come back
 *   at once. Should another list come up under the inbox's address all the
 *   same, then or a moment later, it is not taken for the inbox's: Gmail
 *   keeps that one (`nameOf`).
 *
 * The tab's history: where the step Gmail is on holds a screen of ours, as it
 * does while our list is on show, it is sent out over that one, and back the
 * same way: no step comes of it, and should the user leave in between, that
 * step is the inbox's again as they come back to it (Env.held). Elsewhere it is
 * sent out the way an email is opened, by a step
 * of our own, or over the one that is there since the last time. The way
 * back is written over that step. Where Gmail has put a step of its own on
 * top, it goes back past both (Env.rewind). So the browser's Back does not
 * lead to what was done behind our list. Two ways of the user's lead there
 * all the same, most of all in the first seconds of a tab, when the search
 * for Home is made:
 * - A click on Gmail's own "Inbox" adds a step on top of ours, with the
 *   same address as the one below it. They are at the inbox then, and Gmail
 *   goes back past both here too (`hop`): the click costs no step, and what
 *   is asked for next adds none on top of it.
 * - A click on another view of Gmail's leaves our step below that one. When
 *   the browser's Back comes to it, a list only we had asked for would come
 *   up. Gmail is brought back to its inbox from there (`isLeft`).
 *
 * The user may take Gmail somewhere else meanwhile: to an address that is
 * neither ours nor what Gmail makes of ours. Then it is over at once, and our
 * screen gives way as it does for any view of Gmail's own. (Not before that
 * view is in: until then what we had opened is still on show, see `isRest`.)
 * Its list of all mail is such an address where they have just pressed its
 * own keys for that, g a (`allMail`): Gmail being there is their doing then,
 * and shows nothing of the change it was told of.
 *
 * What may follow what. The next thing is asked for once the last one was
 * answered, and a change or a look is answered while Gmail is still there.
 * So whatever comes next can find Gmail behind our list:
 * - An email, the very one Gmail has up there or is on its way to: it stays,
 *   and is on show from that look on (`handOver`). It is the one the user has
 *   just changed, most of the time. Gmail's answer to the change comes with
 *   the email on show, as for any email that is changed while it is read.
 * - Another email: Gmail goes to it from where it is, as from one email to
 *   the next (`goOn`), and what it had up stays behind our list until that
 *   one is in. First it gets to answer the change it was told of, half a
 *   second at most (ANSWER_MS): sent on before, it might keep its notice to
 *   itself, and the Undo in it.
 *   So it does from a list, from its way to anything that is not needed any
 *   more, and from its way back to the inbox once its address is there: the
 *   list is not waited for (it took 0.1 to 0.4s more).
 * - Neither where Gmail goes on from there by itself after the change
 *   (`leaves`): its own step and one of ours would cross. It is brought back
 *   to the list as soon as it has answered, and goes out from there again.
 * - A change to another conversation that has no row to be made in either:
 *   Gmail goes to it straight from the one before (`onTo`), as soon as it has
 *   answered that, and never sooner than HOLD_MS after the press. The way by
 *   the list took 0.3s each time, with the picture of the open email on show.
 *   Not where Gmail has left the first by itself: it is on a step of its own
 *   then, and one more on top of that would be one more to go back past.
 * - Whatever else can be asked for waits until Gmail is back (0.1-0.4s): a
 *   change to a row, z, a look, a search, a read of the inbox all begin at the
 *   list.
 * - An email is never closed with Gmail here: what is closed was opened from
 *   the list, or was handed over, and is an email like any other by then.
 * - The user goes to an email by one of Gmail's own ways while one that was
 *   asked for here waits for Gmail: theirs is the later word, and is the one
 *   that is read (GmailPort.step).
 */
import type { ThreadId } from '../core/types';
import { holdCaret } from './caret';
import { setBehind } from './column';
import { cleanHash, emailIn, isList, pageOf } from './dom';
import { BACK_MS, OPEN_MS, type Loop, type Upkeep } from './loop';
import { SearchBox } from './searchBox';
import { longId } from './token';
import { Owed } from './whichList';

/** For this long after it is over, a list that is not the inbox's may still come on show under its address, and Gmail may still give the focus to what it had opened. */
export const STRAY_MS = 2_000;
/** How long after Gmail's own keys for its list of all mail (g a) its address is taken to change by them. It does within the key. */
const GO_MS = 1_000;
/** After a change that makes Gmail leave an email by itself it is not told to go anywhere for so long, unless it has left by then. */
export const HOLD_MS = 50;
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

/** `makes`: what Gmail makes of that address by itself. `ms`: how long it gets to show it. */
interface Out {
  makes?: RegExp | null;
  ms?: number;
}

interface Way extends Trip {
  view: HTMLElement | null;
  /**
   * What Gmail has up from the trip before, which it was sent on from. It can be this very email, by another address:
   * Gmail builds that anew 0.03 to 0.24 s later, always (9 of 9, live 2027-01-01), and nothing is told in the old one.
   */
  old: HTMLElement | null;
  left: boolean;
  late: boolean;
  over: boolean;
  /** Where Gmail was sent, and what it makes of that address by itself. */
  to: string;
  /** Where it was on this trip before that. */
  past: Set<string>;
  makes: RegExp | null;
  /** The request it is for. */
  whose: object;
  /** Gmail stays there while this holds, and comes back then. `since`: from when on. `leaves`: it goes on from there by itself before long. `still`: for as long as it likes. */
  stay: { while: () => boolean; since: number; leaves: boolean; still?: true } | null;
  /** When Gmail was sent there, and whether the list it was sent to was seen, there or anywhere else (whichList.ts). */
  since: number;
  came: boolean;
  /** Gmail was told to come back, and its address is still the one it had then: it may change a moment after the call. */
  told: string | null;
  /** The user went to the inbox by a step on top of ours, which Gmail has to go back past first: that step, for as long as Gmail is on it, and whether it was told so. */
  hop: { from: string | null; told: boolean } | null;
  /** The step of ours that holds the screen for as long as this lasts, and is ours again after it where Gmail is on it still. */
  lent: string | null;
  /** Takes back its time limit. */
  stop(): void;
}

export class Away {
  private way: Way | null = null;
  /** The user has taken Gmail somewhere else: what we had opened, for as long as it is still on show. */
  private rest: { view: HTMLElement; email: string | null } | null = null;
  /** It is over since less than STRAY_MS: the call that ends that. */
  private wary: (() => void) | null = null;
  /** Lets go of the caret. `own`: what Gmail opened is the user's, and gets the focus. */
  private letGo: ((own: boolean) => void) | null = null;
  /** The next of its moments, while Gmail is kept there. */
  private next: (() => void) | null = null;
  /** When the user last pressed Gmail's own keys for its list of all mail. */
  private toAll = -Infinity;
  /** The addresses of the lists Gmail was sent to for us. */
  private lists = new Set<string>();
  /** Where it was sent last for us. */
  private sent: string | null = null;
  /** Those it was sent on from before they were in. */
  private owed: Owed;
  /** Gmail's search box: Gmail writes over what is in it on every such way. */
  readonly box: SearchBox;

  /**
   * `home`: the list of the inbox Gmail keeps, once it was seen. `leaves`: Gmail is about to be sent out from a step
   * nobody has said anything of yet: whoever keeps the screens says now whether it is that of one (lib/app/steps.ts).
   */
  constructor(
    private loop: Loop & Pick<Upkeep, 'again' | 'broken'>,
    private home: () => HTMLElement | null,
    private leaves: () => void = () => {},
  ) {
    this.box = new SearchBox(loop.env, () => loop.settle());
    this.owed = new Owed(loop.env);
  }

  /** Gmail is not left behind our list, and nothing is waited for any more. */
  stop(): void {
    const way = this.way;
    // (As soon as Gmail heeds it.)
    if (way && this.isHeld(way)) this.loop.env.after(way.stay!.since + HOLD_MS - this.loop.env.now(), () => isOurs(way, this.at) && this.send(way));
    else if (way && isOurs(way, this.at)) this.send(way);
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
  go(to: string, whose: object, out: Out = {}): Trip {
    return this.out(to, whose, out, null);
  }

  private out(to: string, whose: object, { makes = null, ms = OPEN_MS }: Out, old: HTMLElement | null): Trip {
    if (this.way) throw new Error('Gmail was sent behind our list twice at once');
    const { env } = this.loop;
    // (The user went to our screen a moment ago, by a step of theirs, with nothing on it any different: no look has told of
    // it since. Sent out by a step on top of that, Gmail had been here for us in the tab's history, and Back led there.)
    if (!this.isOurStep()) this.leaves();
    this.calm();
    this.rest = null;
    const way: Way = (this.way = { view: null, old, left: false, late: false, over: false, to, past: new Set(), makes, whose, stay: null, since: env.now(), came: to.startsWith('all/'), told: null, hop: null, lent: null, stop: () => {} });
    this.limit(way, ms);
    this.letGo = holdCaret(env);
    this.box.hold();
    setBehind(env.doc, true);
    if (!to.startsWith('all/')) this.known(to);
    // (The step Gmail is on is ours already when an email was read before, or something was looked up like this.)
    // (The step of an email that was closed, before that is gone: it holds the screen for as long as Gmail is away over it.)
    if (env.spare()) env.steps.hold(false);
    // (So does one with no screen of ours below it, until this is over: with Gmail's Starred gone to meanwhile, by g s, Back
    // led to where Gmail had been for us. Seed 3561 of random use.)
    else if (env.mine() && pageOf(this.at) === 1) {
      way.lent = env.steps.at();
      env.steps.hold(false);
    }
    this.sent = to;
    env.go('us', to, !this.isOurStep());
    return way;
  }

  /**
   * Gmail is sent on to `to` for another request, from what it was sent to
   * for the one before, once that is over there. Null: not now, or not from
   * there. Then it comes back to the list first.
   */
  onTo(to: string, whose: object, o: Out = {}): Trip | null {
    const way = this.way;
    if (!way?.stay || way.over || way.late || way.to === to || this.box.isBusy() || !this.isOver(way) || !this.isLater(way)) return null;
    const old = way.view ?? way.old;
    this.end(way);
    return this.out(to, whose, o, old);
  }

  /** It is over there, but Gmail may not heed it yet if it is sent on: in a moment it can be, and is not to come back before that. */
  soonOn(): boolean {
    const way = this.way;
    if (!way?.stay || way.over || way.late || this.box.isBusy() || !this.isOver(way) || this.isLater(way)) return false;
    this.looks(way);
    return true;
  }

  /** What Gmail was sent there for is over, and it is still on the step of ours. */
  private isOver(way: Way): boolean {
    return this.isDue(way, true) && isOurs(way, this.at) && this.isOurStep();
  }

  /** The step Gmail is on can be written over: one added for an email or a trip, or one that holds a screen of ours. */
  private isOurStep(): boolean {
    return this.loop.env.mine() || this.loop.env.held();
  }

  private isLater({ stay }: Way): boolean {
    return this.loop.env.now() - stay!.since >= HOLD_MS;
  }

  /** Gmail is looked at again once it may be told to go on, or has had its time to answer. (What it answers, in its notice, its rows or its address, has it looked at in that very step.) */
  private looks({ stay }: Way): void {
    const since = this.loop.env.now() - stay!.since;
    const ms = [HOLD_MS, ANSWER_MS].find((at) => at > since);
    this.next?.();
    this.next = ms === undefined ? null : this.loop.env.after(ms - since, () => this.loop.settle());
  }

  /**
   * Gmail is at a list only we had asked for, at our own step, and for
   * nobody: the browser's Back or Forward came to it. (An email that was
   * opened like that comes up as any other, and is the user's.)
   */
  isLeft(): boolean {
    return !this.way && this.lists.has(this.at) && this.isOurStep();
  }

  /**
   * It goes on from there for the same request, to the next page of the same
   * list. Whether Gmail makes a view of its own for that is not known: the
   * one of before counts as the page's too, and whoever asked looks at which
   * page it has.
   */
  further(trip: Trip, to: string, ms = OPEN_MS): void {
    const way = this.way;
    if (!way || way !== trip || way.over) return;
    way.past.add(way.to);
    way.to = to;
    this.known(to);
    this.limit(way, ms);
    this.sent = to;
    this.loop.env.go('us', to);
  }

  /** Gmail is still at work on it: it gets so much longer. */
  longer(trip: Trip, ms: number): void {
    if (this.way === trip && !this.way.over) this.limit(this.way, ms);
  }

  /** Gmail is sent to this list for us. (Not where it is a page of the inbox: a read of it goes through those as well, and one that is left there is seen to by the loop.) */
  private known(to: string): void {
    if (pageOf(to) === null) this.lists.add(to);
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
    const way: Way = (this.way = { view: null, old: null, left: true, late: false, over: true, to: this.at, past: new Set(), makes: null, whose: this, stay: null, since: 0, came: true, told: null, hop: null, lent: null, stop: () => {} });
    this.limit(way, BACK_MS);
    this.letGo = holdCaret(this.loop.env);
    this.box.hold();
    setBehind(this.loop.env.doc, true);
    this.send(way);
  }

  /**
   * Gmail stays there while `holds` does, and comes back then, or as soon as
   * it has gone on from there by itself. `leaves`: it is going to, for it was
   * told of a change that makes it. Not in this very look: an email that is
   * asked for next can take it from there.
   */
  backAfter(trip: Trip, holds: () => boolean, leaves = false): void {
    if (this.way === trip) this.way.stay = { while: holds, since: this.loop.env.now(), leaves };
  }

  /** Gmail stands there while `holds` does (ahead.ts), for minutes: whoever has it there says when to look again. Its time runs only until its list is there. */
  stands(trip: Trip, holds: () => boolean): void {
    if (this.way === trip) this.way.stay = { while: holds, since: this.loop.env.now(), leaves: false, still: true };
  }

  // ---- for the user, who asks for an email meanwhile ----

  /**
   * This email, at `to`, is asked for, and Gmail was sent behind our list
   * for that very one: it stays there, and the email is the user's from now
   * on, up already or still on its way. False: it was sent there for
   * something else, or is not to stay.
   */
  handOver(to: string, id: ThreadId): boolean {
    const way = this.way;
    if (!way?.stay || way.over || way.left || way.late || way.stay.leaves || way.to !== to || (way.view && emailIn(way.view) !== id)) return false;
    this.end(way);
    this.calm(true);
    return true;
  }

  /**
   * Another one is asked for. True: Gmail can be sent to it from where it is,
   * which is not needed any more, or from its way back. What it has on show
   * (`view`) stays behind our list until the other is in.
   */
  goOn(view: HTMLElement | null): boolean {
    const way = this.way;
    if (!way) return false;
    // (On its way back it has the inbox's address already, and its list is not waited for.)
    const back = way.over && !way.late && way.hop === null && pageOf(this.at) === 1;
    if (!back && (way.over || way.left || way.stay?.leaves || !this.isDue(way, true))) return false;
    this.end(way);
    this.release();
    this.rest = view && view !== this.home() ? { view, email: emailIn(view) } : null;
    return true;
  }

  /**
   * The user pressed Gmail's own keys for its list of all mail (g a), and
   * Gmail goes there by them, where they are turned on.
   */
  allMail(): void {
    this.toAll = this.loop.env.now();
  }

  // ---- for the loop ----

  /**
   * A list that is not the inbox's may come on show under its address from
   * here on for a moment: Gmail was on its way to one, and was sent back.
   * From a trip of ours, or from where it had gone by itself (strays.ts).
   */
  beware(): void {
    // (On a trip its end says so.)
    if (this.way) return;
    this.wary?.();
    this.wary = this.loop.env.after(STRAY_MS, () => {
      this.calm();
      this.loop.settle();
    });
  }

  /** Gmail is at its list of all mail because the user has just asked for that. */
  isTheirs(): boolean {
    return this.at === 'all' && this.loop.env.now() - this.toAll <= GO_MS;
  }

  /** Gmail is behind our list for us, or on its way there or back. */
  get on(): boolean {
    return this.way !== null;
  }

  /** The address Gmail is at for us alone. Null: it is at one of the user's. */
  get errand(): string | null {
    return this.way && isOurs(this.way, this.at) && !this.isTheirs() ? this.at : null;
  }

  /**
   * The address of ours that the tab may be loaded again at: where Gmail is
   * for us, or else where it last was, unless the user has gone there. The
   * browser loads the address of the key, and until the new page comes the old
   * one goes on: Gmail can be back by then.
   */
  get reloads(): string | null {
    return this.errand ?? (this.sent === this.at ? null : this.sent);
  }

  /** Gmail was sent to an email for us, and is there, or on its way there or back. */
  get ofEmail(): boolean {
    return !!this.way?.to.startsWith('all/');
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
   * stood for longer than any that was only late. And where Gmail has thrown
   * away the one it keeps, it has built its lists anew (the user has turned the
   * split layout on or off). What comes up then, with Gmail still on its way
   * to where it was sent for us, is the inbox's: taken for the list it was
   * sent for, its rows were gone through for that, and Gmail counted as away
   * for good once it was back. And a list that comes up where Gmail was sent for
   * us can be the one it was sent to before that (whichList.ts).
   */
  nameOf(view: HTMLElement, first: string | undefined): string {
    if (first !== undefined && first !== STRANGE) return first;
    const at = this.at;
    const home = this.home();
    if (this.way && !this.way.over && !this.way.view && home && !home.isConnected && isList(view)) return 'inbox';
    const { way } = this;
    if (way && !way.over && at === way.to && view !== home && isList(view)) return this.owed.which(view, at, way.since) ?? STRANGE;
    const strange = (way || this.wary) && home?.isConnected && view !== home && isList(view) && pageOf(at) === 1;
    if (strange && first === undefined) {
      if (way && !way.came) way.came = true;
      else this.owed.came();
    }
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
    const ours = isOurs(way, at) && !this.isTheirs();
    if (at !== way.told) way.told = null;
    if (!way.over) {
      way.view = ours && view && view !== this.home() && view !== way.old && (!isList(view) || isOurs(way, first) || way.past.has(first ?? '')) ? view : null;
      way.left ||= ours && at !== way.to;
      way.came ||= !!way.view;
      if (way.stay?.still && way.view) way.stop();
      if (ours) return true;
      // (One that holds a screen of ours is the user's own, whatever is below it: they are back at it, and go no further.)
      if (pageOf(at) === 1 && this.loop.env.atop() && !this.loop.env.held()) {
        way.over = true;
        way.view = null;
        way.hop = { from: this.loop.env.steps.at(), told: false };
        this.limit(way, BACK_MS);
        return true;
      }
    } else if (pageOf(at) === 1) {
      // (Told by the step itself, not by what is below it: on the step it comes back to that can look the same. An email
      // the user had left by Gmail's "Inbox" was below our screen, and Gmail counted as on its way for 5s, and then as lost.)
      if (way.hop && this.loop.env.steps.at() === way.hop.from) return true;
      if (!view || first === undefined || !isList(view) || pageOf(first) !== 1) return true;
      this.end(way);
      return false;
    } else if (ours || way.told !== null) return true;
    // Neither ours nor what Gmail makes of it: the user has taken it there. (What the address names may be up already.)
    this.end(way);
    this.release();
    const email = view && emailIn(view);
    const there = !!email && at.endsWith('/' + longId(email));
    this.rest = view && view !== this.home() && !there ? { view, email } : null;
    return false;
  }

  /** What is next is done. `waited`: something else is to be asked of Gmail. */
  tend(waited: boolean): void {
    const way = this.way;
    if (!way) return;
    const { env } = this.loop;
    if (!way.over) {
      if (!way.stay) return;
      if (this.isDue(way, waited)) return this.back(way);
      return this.looks(way);
    }
    if (way.late) {
      // Gmail does not come back. When its inbox does, it is read.
      env.go('us', 'inbox');
      this.end(way);
      this.loop.broken(false);
      this.loop.again();
    } else if (way.hop && !way.hop.told) {
      way.hop.told = true;
      env.rewind();
    } else if (way.told === null && pageOf(env.hash()) !== 1) this.send(way);
  }

  // ---- inside ----

  /** Whoever sent Gmail there is done with it, or it is not to be kept there any longer. `waited`: something else is to be asked of it. */
  private isDue(way: Way, waited: boolean): boolean {
    const { stay, left, late } = way;
    return !!stay && !this.isHeld(way) && (!stay.while() || left || late || (waited && this.loop.env.now() - stay.since >= ANSWER_MS));
  }

  /** Gmail is about to leave there by itself, and may not heed it yet if it is told to go somewhere else. */
  private isHeld({ stay, left }: Way): boolean {
    return !!stay?.leaves && !left && this.loop.env.now() - stay.since < HOLD_MS;
  }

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
    if (this.isOurStep() || !env.rewind()) env.go('us', 'inbox');
  }

  private end(way: Way): void {
    if (way.lent !== null && way.lent === this.loop.env.steps.at()) this.loop.env.steps.spares();
    way.stop();
    way.over = true;
    way.view = null;
    if (!way.came) this.owed.left(way.to, way.since);
    this.way = null;
    this.next?.();
    this.next = null;
    this.beware();
  }

  /** What may still come of it is not waited for any more. */
  private calm(own = false): void {
    this.wary?.();
    this.wary = null;
    this.release(own);
  }

  /** The focus goes where Gmail puts it again. */
  private release(own = false): void {
    this.letGo?.(own);
    this.letGo = null;
  }
}

/** Where we sent Gmail, or what it makes of that by itself. */
const isOurs = (way: Way, address: string | undefined): boolean => address !== undefined && (address === way.to || !!way.makes?.test(address));
