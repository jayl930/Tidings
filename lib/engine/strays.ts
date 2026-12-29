/**
 * Emails Gmail was sent on from before it had them up, and that come up all
 * the same.
 *
 * What it goes by, looked up on real Gmail (2026-12-26): sent to '#all/X' for
 * a star, and on to '#inbox/Y' 40 to 50ms later, for the user had asked for Y,
 * Gmail had X up after all, wrote X's address over Y's and stayed there: 14s
 * and more, 2 of 2. An earlier time ('#inbox/X', then '#inbox/Y' 30ms later) X
 * never showed. When it does and when not is not known, so it is taken that it
 * always can.
 *
 * So an email that WE asked for and gave up is nobody's doing when it comes up
 * late. It is never shown: where Gmail is counts as nowhere in particular
 * ('none', or 'behind' in the middle of a trip), and our screen stands as it
 * does while an email is on its way. Nothing is told of it, so no change is
 * made there because it happens to be at hand. Gmail is sent on once more in
 * the same look to where it was to be (`meant`): the email the user wants, our
 * list, a view of the user's. That Gmail has marked it as read is said
 * ('peeked'), and mail that was unread is made unread again as after any other
 * look behind our list.
 *
 * Every way of giving one up goes through here, for all of them are the same
 * thing: Gmail's address was that of an email, one of ours (`guard`: all the
 * engine sends Gmail anywhere by) or one the user went to by themselves, its
 * email was not up yet, and the address is another one now. Who changed it, and
 * for what, does not matter.
 *
 * The email Gmail is sent on to once more was asked for twice by then, for the
 * browser tells Gmail of both changes of the address. So it can come up twice
 * too, the second time long after it was up and left (`twice`): it counts as
 * given up from the moment it is left. So is one we ask for again that had been
 * given up a moment before: mail that is to be unread again, where Gmail went
 * off before it could be told. And so is one the user goes back to: from the
 * email to Gmail's Sent, and by the browser's Back to the email again. Where Sent
 * was not there yet, the email is up all that while, and was taken for one that
 * is there and does not have to come: closed by the next Back, it was up again
 * 0.4s later (random use, "20,paged,backs"). The same where it is up behind our
 * list for a change, and the user opens it as Gmail is about to leave ("49,backs").
 *
 * So is the email Gmail had up as its own Undo was pressed, once it is sent on
 * from that (`anew`): Gmail builds it anew some moments later, and is back at it
 * then, whatever it had been sent to. Taken for the user's own way there, their
 * key was lost: the cursor went to the next email for 0.1s and back again (j or
 * k right behind z z, live round 25, 4 of 4). It is not come late but was never
 * gone: as long as Gmail has it on show it stands there as it does behind any
 * step, until the next one is up.
 *
 * The user can go to that very email by themselves a moment later, and then it
 * is theirs. Two things tell: a hand of theirs on something of Gmail's that
 * leads somewhere, just before its address changed (GO_MS), and the browser,
 * which says itself what was done by its own means (Env.by). A hand leads to one
 * place: once Gmail is at the list it led to, it tells of no email any more. (An
 * email closed, and a label of Gmail's clicked at once: the email came up over the
 * label as if they had gone to it.)
 *
 * A LIST nobody asked for is the same thing. Told to change an email it has up
 * under '#all/X', Gmail leaves that by itself for its list of all mail (away.ts
 * says when: up to some 3s after the email came up), and it can do so when it
 * is long back and has the user's email up beside our list. Taken for the
 * user's own way there, the tab showed Gmail's list and stayed so, 150s and
 * more, with changes that Gmail was still to be told of (live round 23, 1 of
 * 9). So, where Gmail was at a place of ours (its inbox, or where the engine
 * sent it last) and is at a list now:
 * - It is the user's where they did it: with the browser (Back, Forward, an
 *   address typed in, a link), which the browser itself says (Env.by); by a
 *   door of ours that is not the engine's; or with a hand on Gmail's page
 *   shortly before (`LIST_MS`: longer than for an email, for Gmail can take a
 *   while to get there, as after "Send & archive"), or a key that Gmail got.
 *   (A letter is none where Gmail's keys are known to be turned off, nor what is
 *   written in a reply. And what they did with Gmail is over once they have us
 *   take it to its inbox: `over`.)
 * - It is what Gmail was told where it is on its way out of an email we had it
 *   change (`expects`), and is seen to by whoever told it.
 * - Else it is nobody's, and Gmail is sent back in the same look to where it was
 *   to be. Nothing is told, nothing is drawn: the email it has up is still up.
 *   (The list may come on show for a moment all the same, under the address
 *   Gmail was sent back to: Away.beware.)
 *   With an email on its way there it may be that Gmail does not know that one
 *   (it goes to '#all' then), or that it left the one before: it is asked for
 *   once more. One it does not know Gmail leaves at once, each time (0.06s
 *   after its address was set, live 2026-12-24): the second time it is that quick
 *   (UNKNOWN_MS) that is the answer. Later than that Gmail had set out for the
 *   email and wandered off, and it is asked for again: taken for an answer, the
 *   change to it was given up, and mail nobody had read stayed read. Should the
 *   line be slow, it is the answer the fourth time all the same (TRIES).
 *
 * An address typed in was thought to give no sign but that the page has not
 * the focus. It has it again by then, and the browser says it better: tried in
 * Chromium, 2026-12-26 (browser.ts).
 *
 * NEVER STUCK. Where Gmail insists on a list (TRIES), or has an email up as a
 * view of its own that only the engine ever asked for, and that came up later
 * than any is waited for, the user is somewhere they never went, and nothing
 * they did can be told Gmail there. That is `unasked`: Escape leads to our list
 * from it, and it is left by itself once the user has not touched Gmail's page
 * for a few seconds (REST_MS).
 * The same holds for every list of Gmail's own (its Sent, its All Mail: `OWN`)
 * that it goes to from a place of ours, however that was taken above, unless
 * the user is known to have asked for it (`isSure`): by the browser, by a door
 * of ours, by its place in Gmail's menu, by a link to it or a key for it. A hand
 * of theirs on a link that does not say where it leads (the word in Gmail's
 * notice) may have led there, so it is not sent back (`doorAt`). But where whoever
 * expected it does not see to it, or it was no hand of theirs, they are not left
 * there. (The hurried user of the browser tests: Escape in a reply, or an email
 * gone on from that Gmail was to leave, and its All Mail stood there for good.)
 * Nothing else leads to a list of Gmail's own from a place of ours, and none of it
 * counts: no button, no letter, no Enter in the text of an email, and no link to
 * another place. (Each of them did, for five seconds. Enter pressed with an email
 * up, Escape 2.6s later, Gmail off to its All Mail by itself: that was on show for
 * 4 to 9s, and e, z and s went to whatever Gmail had there. So did Gmail's own
 * "Inbox", clicked 73ms before Gmail went to its Sent.)
 *
 * WHOSE KEYS THEN. At what nobody is known to have asked for, a key that changes
 * mail may be meant for our list, which was there a moment ago, and Gmail would
 * do it to a row of its own. So it is nobody's (`unsure`), and the user is told
 * (lib/screen/nobodys.ts). A press of the mouse on that list tells that they see
 * it: from then on the keys are Gmail's there.
 *
 * Should Gmail insist on such an email, it is let go there in the end (TRIES):
 * sent to and fro for ever, the tab would be of no use at all. It is an email
 * that was opened here then, whatever step of the history Gmail made of it
 * (`stays`): it comes up beside our list, and one Escape leads back to that.
 * (Live it was a view of Gmail's own, and Escape led to its list of all mail.)
 */
import type { ThreadId } from '../core/types';
import { cleanHash, emailIn, pageOf, undoLink } from './dom';
import type { Env } from './env';
import { OPEN_MS } from './loop';
import { isOurs } from './press';
import { longId } from './token';

/** So long after Gmail was sent on from an email it may still come up: as long as it gets to come up at all. */
export const LATE_MS = OPEN_MS;
/** The same once it was up like that, and is not any more. */
export const AGAIN_MS = 2_000;
/** So long after its own Undo was pressed Gmail may build the email it had up anew, and be back at it (160 to 340ms, live round 23; more where the line is slow). */
export const ANEW_MS = 3_000;
/** So soon after the user's hand Gmail's address is taken to change by it. It does within the click, or the key. */
export const GO_MS = 1_000;
/** So often Gmail is sent on from the same email, and so long after the time before it takes it for sure (away.ts, HOLD_MS). */
export const TRIES = 4;
export const APART_MS = 50;
/** Sent back, and gone off again later than this, Gmail does not insist on a list: that is another time. */
export const STOOD_MS = 1_000;
/** So soon after it was sent to an email Gmail goes to its list of all mail instead where it does not know that email. */
export const UNKNOWN_MS = 300;
/** So long after the user's hand on Gmail's page a list it goes to is taken to be theirs. */
export const LIST_MS = 5_000;
/** After so long without a hand of the user's on it Gmail leaves what nobody asked for by itself. */
export const REST_MS = 4_000;

/** What of Gmail's leads to an email, or on from one, as it is clicked. */
const LEADS = 'a, button, tr.zA, [role="button"], [role="link"], [role="menuitem"]';
/** On something of ours. (By the whole way it goes: what stands in a shadow root of ours names itself as the target to some, and not the element of ours around it.) */
const onOurs = (e: Event): boolean => e.composedPath().some((el) => (el as Element).id?.startsWith?.('tidings-'));
/** Gmail's own keys that do, and with Alt, Ctrl or Cmd those of the browser. */
const KEYS = /^(Enter|o|j|k|n|p|\[|\]|\{|\})$/;
const BROWSERS = /^(ArrowLeft|ArrowRight|\[|\])$/;
const FIELD = 'input, textarea, [contenteditable="true"]';
/** The addresses of Gmail's lists. (Not its settings, nor its other apps: it goes there for the user alone.) */
const LISTS = /^(inbox(\/p\d+)?|all|starred|snoozed|sent|drafts|imp|scheduled|chats|spam|trash|(all|sent|trash|spam|starred)\/p\d+|(category|label|search|section_query|advanced-search)\/.*)$/;
/** Those of them that Gmail has a place in its menu for and a key. */
const OWN = /^(all|starred|snoozed|sent|drafts|imp|scheduled|chats|spam|trash)(\/p\d+)?$/;
/** That menu. */
const MENU = '.aeN';
/** What leads somewhere and does not say where: a word in Gmail's notice ("View"), and a link with no address. (A "Reply" under an email is called a link too, and leads nowhere.) */
const DOORS = 'a:not([href]), .b8 [role="link"]:not(#link_undo)';
/** The text of an email: a press there leads nowhere, but on a link in it. */
const TEXT = '.a3s';

/** The name of an email in an address of ours. Null: that is no email's. */
const emailAt = (hash: string): string | null => (pageOf(hash) === null && /^(?:inbox|all)\/(.+)$/.exec(hash)?.[1]) || null;

/** An email that was given up. */
interface Gone {
  since: number;
  until: number;
  /** How often Gmail was sent on from it since, and before when it is not again. */
  tries: number;
  next: number;
  /** It was up as it was left, in this view, and is still on show there: on its way out, and not come late. */
  still: HTMLElement | null;
}

export class Strays {
  /** The one Gmail was sent to last, by us or by the user, until it is up. */
  private due: string | null = null;
  /**
   * The one the tab was opened on, until it is up or anybody asks for something else. It is on its way like any other, and
   * given up by whoever leaves it before that. Not by Gmail, which writes addresses of its own as it starts (arrival.ts).
   */
  private first: string | null = null;
  private gone = new Map<string, Gone>();
  /** Where Gmail is to be: where we sent it last, or the user took it. */
  private meant: string;
  /** The step of the tab's history it was last seen on there. */
  private step: string | null = null;
  /** Its address as it was last seen, or written. */
  private was: string;
  /** The view such an email is up in. */
  private on: { view: HTMLElement; name: string } | null = null;
  /** The one Gmail was sent to once more, by us or by the user. */
  private twice: string | null = null;
  /** The one Gmail had its way with. */
  private let: string | null = null;
  /** The one that was up as Gmail's own Undo was pressed, and how long Gmail may go back to it. */
  private anew: { name: string; until: number } | null = null;
  /** The user's last hand on something of Gmail's that leads to an email, on anything that can lead to a list, and on Gmail's page at all. */
  private handAt = -Infinity;
  private listAt = -Infinity;
  private touchedAt = -Infinity;
  /** The same on what is known to lead to a list, and to which where that is known. */
  private sure: { at: number; to: string | null } = { at: -Infinity, to: null };
  /** The same on what can lead to one of Gmail's own lists, and does not say to which. */
  private doorAt = -Infinity;
  /** The same on anything that leads somewhere, with an email before them that came up under '#all'. */
  private outAt = -Infinity;
  /** The address the email that is on show came up under. Null: none is up, or it came up under no address of its own. */
  private under: string | null = null;
  /** When they last pressed the mouse on Gmail's page. */
  private pressedAt = -Infinity;
  /** When they last pressed g. */
  private gAt = -Infinity;
  /** Where Gmail is to be is where the engine sent it. */
  private ours = false;
  /** When the user last took it anywhere themselves. */
  private takenAt = -Infinity;
  /** The list Gmail is at that nobody asked for, until it is sent back: how often it was, one time right after the other, and when last. */
  private list: { at: string; tries: number; last: number } | null = null;
  /** The email Gmail went to its list of all mail instead of: how often since it was asked for, and how often at once. */
  private instead: { name: string; times: number; quick: number } | null = null;
  /** When Gmail was last sent anywhere from here. */
  private sentAt = -Infinity;
  /** The emails the engine ever asked for. */
  private asked = new Set<string>();
  /** Gmail is at this address, and nobody asked for that: since when. */
  private idle: { at: string; since: number; stop(): void } | null = null;
  private stops: (() => void)[] = [];
  /** What the engine sends Gmail anywhere by. */
  readonly guard: Env;

  /** `view`: what Gmail has on show. `came`: this email has come up like that. `expects`: Gmail is about to go to this list for what it was told, from the email of this name where it is to be at one. `sentBack`: it was sent back from a list, which may come on show all the same. `keysOff`: Gmail's own keys are known to be turned off. */
  constructor(
    private env: Env,
    private view: () => HTMLElement | null,
    private came: (id: ThreadId) => void,
    private settle: () => void,
    private expects: (list: string, from: string | null) => boolean = () => false,
    private sentBack: () => void = () => {},
    private keysOff: () => boolean = () => false,
  ) {
    this.meant = this.was = this.at;
    this.guard = Object.assign(Object.create(env) as Env, {
      go: (hash: string, push?: boolean, theirs?: boolean) => {
        this.sends(cleanHash(hash));
        env.go(hash, push, theirs);
        this.note();
      },
      rewind: () => {
        // (The address changes a moment after the call.)
        const does = env.rewind();
        if (does) this.sends('inbox');
        return does;
      },
    });
  }

  start(): void {
    this.meant = this.at;
    this.note();
    // (The one the tab was opened on can be left before it is up like any other.)
    this.first = emailAt(this.at);
    this.awaits(this.first);
    const win = this.env.doc.defaultView;
    if (!win) return;
    const heard: Record<string, (e: Event) => void> = { mousedown: this.hand, mouseup: this.hand, click: this.hand, wheel: this.touch, keydown: this.touch };
    for (const [type, fn] of Object.entries(heard)) win.addEventListener(type, fn, true);
    // (The keys of ours never come this far.)
    win.addEventListener('keydown', this.key);
    win.addEventListener('click', this.undone, true);
    this.stops.push(() => {
      win.removeEventListener('click', this.undone, true);
      for (const [type, fn] of Object.entries(heard)) win.removeEventListener(type, fn, true);
      win.removeEventListener('keydown', this.key);
    });
  }

  stop(): void {
    for (const s of this.stops.splice(0)) s();
    this.gone.clear();
    this.due = this.on = this.let = this.twice = this.list = this.anew = null;
    this.asks(null);
  }

  /** The user has just told Gmail to go somewhere, by a key or a button that is not heard here (or not heard as theirs). `to`: to this list. */
  led(to?: string): void {
    this.handAt = this.listAt = this.doorAt = this.outAt = this.touchedAt = this.env.now();
    if (to !== undefined) this.sure = { at: this.listAt, to };
  }

  /** The user has just asked us to take Gmail to its inbox: what they did with Gmail before that is over, and leads nowhere any more. */
  over(): void {
    this.handAt = this.listAt = this.doorAt = this.outAt = this.gAt = -Infinity;
    this.sure = { at: -Infinity, to: null };
  }

  /** The user has taken Gmail somewhere themselves, then or since. */
  taken(since: number): boolean {
    return this.takenAt >= since;
  }

  /** What Gmail is at is nobody's doing, and it was not sent back from it. */
  get unasked(): boolean {
    return this.idle !== null && this.idle.at === this.at;
  }

  /** So is it, and the user has not shown that they see it: a key may be meant for what was there before. */
  get unsure(): boolean {
    return this.unasked && this.pressedAt <= this.idle!.since;
  }

  /** One that was given up can still come up: Gmail may put it in the place of the email it has up now. */
  get mayCome(): boolean {
    return [...this.gone.keys()].some((name) => this.isGone(name));
  }

  /** It has been so for long enough with no hand of the user's on Gmail's page. */
  get idles(): boolean {
    return this.unasked && this.env.now() - Math.max(this.idle!.since, this.touchedAt) >= REST_MS;
  }

  /** What this view shows is such an email. */
  is(view: HTMLElement | null): boolean {
    return !!view && this.nameIn(view) !== null;
  }

  /** Gmail's address is that of such an email still: it is about to be sent on. */
  get named(): boolean {
    const name = emailAt(this.at);
    return name !== null && this.isGone(name);
  }

  /** Gmail's address is that of one it had its way with. */
  get stays(): boolean {
    return this.let !== null && emailAt(this.at) === this.let;
  }

  /** At the beginning of each look, with the view that is on show: before anything goes by where Gmail is. */
  look(view: HTMLElement | null): void {
    this.awaits(this.due);
    if (this.due === null) this.first = null;
    const { at, on } = this;
    if (at !== this.was) this.moved(at);
    for (const gone of this.gone.values()) if (gone.still !== view) gone.still = null;
    // (Gmail may put the next one in the same view.)
    if (on && !(view === on.view && namesIn(view).includes(on.name))) {
      const gone = this.gone.get(on.name);
      if (gone) gone.until = Math.min(gone.until, this.env.now() + AGAIN_MS);
      this.on = null;
    }
    const name = view && !this.on ? this.nameIn(view) : null;
    if (view && name !== null) {
      this.on = { view, name };
      this.came(emailIn(view)!);
    }
    if (at !== this.meant && this.named) this.sendOn(emailAt(at)!);
    else if (this.list?.at === at) this.sendBack(this.list);
    this.stands();
    this.note();
  }

  // ---- inside ----

  private get at(): string {
    return cleanHash(this.env.hash());
  }

  private note(): void {
    this.was = this.at;
    if (this.was === this.meant) this.step = this.env.steps.at();
  }

  /** Which address the email on show came up under. With the next one on its way that is Gmail's address no more. */
  private stands(): void {
    const view = this.view();
    const names = view ? namesIn(view) : [];
    const { at, under } = this;
    if (names.includes(emailAt(at) ?? '')) this.under = at;
    else if (under !== null && !names.includes(emailAt(under)!)) this.under = null;
  }

  /** A hand of theirs, or a key, on what leads somewhere. */
  private leadsOn(): void {
    this.stands();
    this.handAt = this.env.now();
    if (this.under?.startsWith('all/')) this.outAt = this.handAt;
  }

  /** We send Gmail there. */
  private sends(to: string): void {
    const name = emailAt(to);
    this.awaits(this.due);
    const again = name !== null && this.isAgain(name);
    this.leaves(name);
    this.first = null;
    if (again) this.twice = name;
    if (name !== null) this.gone.delete(name);
    this.let = null;
    this.meant = to;
    this.ours = true;
    this.instead = null;
    this.sentAt = this.env.now();
    this.asks(null);
    if (name !== null) this.asked.add(name);
    this.awaits(name);
  }

  /** The email of this name is on show. */
  private isUp(name: string | null): boolean {
    const view = this.view();
    return name !== null && !!view && namesIn(view).includes(name);
  }

  /** The email of this name is to come up, unless it is there already. */
  private awaits(name: string | null): void {
    this.due = this.isUp(name) ? null : name;
  }

  /**
   * Gmail is told to go to the email of this name once more: to one that was given up, or to one that is on show still from
   * before its address was another one. It loads that for each time it is told, so it can come up twice.
   */
  private isAgain(name: string): boolean {
    return this.isGone(name) || (this.isUp(name) && !this.isUp(emailAt(this.was)));
  }

  /** Gmail goes to the email of this name, or to none: what it was to have up until now is given up. */
  private leaves(to: string | null): void {
    const { due, twice, anew } = this;
    const since = this.env.now();
    const view = this.view();
    const up = (name: string): boolean => this.isUp(name);
    for (const name of [due, twice]) {
      if (name === null || name === to) continue;
      this.gone.set(name, { since, until: since + LATE_MS, tries: 0, next: 0, still: up(name) ? view : null });
    }
    if (anew && anew.name !== to && since <= anew.until && up(anew.name) && !this.isGone(anew.name)) this.gone.set(anew.name, { since, until: anew.until, tries: 0, next: 0, still: view });
    if (due !== to) this.due = null;
    if (twice !== to) this.twice = null;
  }

  /** Gmail's address is another one, and not by the engine. */
  private moved(at: string): void {
    const name = emailAt(at);
    const theirs = this.isTheirs(name);
    if (theirs) this.takenAt = this.env.now();
    const again = name !== null && this.isAgain(name);
    if (name !== null && this.isGone(name)) {
      if (!theirs) return;
      this.gone.delete(name);
    }
    // (The very email it is at for us, by the address the user had asked for it by and had left: that one has come up late.
    // Taken for theirs it was put before them with nobody asking, and counted as read. Seed "3590,paged" of random use.)
    if (!theirs && this.ours && name !== null && at === 'inbox/' + name && this.meant === 'all/' + name) return this.goneOff(at);
    // (And the other way round: the user has gone to the email it was at for us, and that comes up late under our address. It
    // was a view of Gmail's own then, and what was still to be told waited for good. No hand on Gmail's page leads there.)
    if (this.env.by() === 'page' && name !== null && at === 'all/' + name && this.meant === 'inbox/' + name && this.asked.has(name)) return this.goneOff(at);
    if (name === null && !theirs && this.isNobodys(at)) return;
    // (The hand that led to a list has led there: an email that comes up over it after that does so by itself.)
    if (name === null) this.handAt = -Infinity;
    const starts = !theirs && this.first !== null && this.due === this.first;
    if (!starts) this.leaves(name);
    if (again) this.twice = name;
    if (name !== this.let) this.let = null;
    const was = emailAt(this.meant);
    const astray = !starts && OWN.test(at) && !this.isUsers && !this.isSure(at);
    this.list = null;
    this.meant = at;
    // (One the user went to by themselves, and asked us for another before it was up, is given up like any other.)
    if (!starts || name !== null) this.awaits(name);
    this.ours = false;
    this.asks(astray || (name !== null && !theirs && name !== was && this.asked.has(name)) ? at : null);
  }

  /** Gmail is to be somewhere the user took it, away from its inbox: where it goes from there is no matter of ours. */
  private get isUsers(): boolean {
    return !this.ours && pageOf(this.meant) === null && this.idle?.at !== this.meant;
  }

  /** The user is known to have asked for this list. */
  private isSure(at: string): boolean {
    const { sure } = this;
    return this.env.by() !== 'page' || (this.env.now() - sure.at <= LIST_MS && (sure.to === null || sure.to === at));
  }

  /** It was the user: by the browser's own means, by a door of ours that is not the engine's, or with a hand of theirs on Gmail's page just before. */
  private isTheirs(name: string | null): boolean {
    if (this.env.by() !== 'page') return true;
    const now = this.env.now();
    // (To a list of Gmail's own nothing leads but what leads to lists: not a button, or a click on a subject. But from an
    // email up under '#all' any button over it can: Back, or what takes the email out of there. Our list is there then,
    // for it is brought home from that: GmailPort.homeward. It goes by what they had before them as they pressed: Gmail
    // can have been sent on to another email by then, that is yet to come up.)
    const outOf = this.at === 'all' ? Math.max(this.outAt, this.doorAt) : this.doorAt;
    if (name === null) return OWN.test(this.at) ? this.isSure(this.at) || now - outOf <= LIST_MS : now - this.listAt <= LIST_MS;
    return now - this.handAt <= GO_MS && this.handAt > (this.gone.get(name)?.since ?? -Infinity);
  }

  /** Gmail went to this list by itself, from where it was to be for us. */
  private isNobodys(at: string): boolean {
    const { due, meant } = this;
    // (Its inbox by another name: a tab that is starting has none at first.)
    if (!LISTS.test(at) || this.isUsers || at === meant || (pageOf(at) === 1 && pageOf(meant) === 1)) return false;
    // With an email on its way under '#all' it may be one Gmail does not know.
    const unknown = at === 'all' && due !== null && meant === 'all/' + due;
    if (unknown ? this.isUnknown(due) : this.expects(at, emailAt(meant))) return false;
    this.goneOff(at);
    return true;
  }

  /** It is at this address by itself, and is sent back in this look. */
  private goneOff(at: string): void {
    const again = this.list && this.env.now() - this.list.last <= STOOD_MS;
    this.list = { ...(again ? this.list! : { tries: 0, last: 0 }), at };
  }

  /** Gmail went to its list of all mail instead of this email. True: it does not know it. */
  private isUnknown(name: string): boolean {
    const { times, quick } = this.instead?.name === name ? this.instead : { times: 0, quick: 0 };
    const now = { name, times: times + 1, quick: quick + (this.env.now() - this.sentAt <= UNKNOWN_MS ? 1 : 0) };
    this.instead = now;
    return now.quick > 1 || now.times >= TRIES;
  }

  /** Gmail is sent back from there. It insists: it stays where it is for now, and that is nobody's doing. */
  private sendBack(list: NonNullable<Strays['list']>): void {
    if (this.unasked) return;
    if (++list.tries > TRIES) {
      this.leaves(null);
      this.meant = list.at;
      this.ours = false;
      this.list = null;
      // (Its inbox is where our list stands: nobody is stuck there, and it was looked at 20 times a second for ever.)
      return this.asks(pageOf(list.at) === 1 ? null : list.at);
    }
    // (At once each time: for as long as it stood there, whatever Gmail was sent off for would count as left.)
    list.last = this.sentAt = this.env.now();
    this.again();
    this.sentBack();
    // (Asked for twice, it can come up twice: once more after Gmail was sent on.)
    this.twice = emailAt(this.meant);
  }

  /** Gmail is to be where it was before it went off by itself: on the step it was on, where it has added one of its own. */
  private again(): void {
    if (!this.env.takeBack(this.meant, this.step)) this.env.go(this.meant);
  }

  /** Gmail is at this address, and nobody asked for it. Null: it is where someone wants it. */
  private asks(at: string | null): void {
    if (this.idle?.at === at) return;
    this.idle?.stop();
    this.idle = at === null ? null : { at, since: this.env.now(), stop: () => {} };
    if (this.idle) this.rests(this.idle);
  }

  /** It is looked at again once it can have been long enough. */
  private rests(idle: NonNullable<Strays['idle']>): void {
    const due = Math.max(idle.since, this.touchedAt) + REST_MS - this.env.now();
    idle.stop = this.env.after(Math.max(due, APART_MS), () => {
      this.settle();
      if (this.idle === idle) this.rests(idle);
    });
  }

  private sendOn(name: string): void {
    const { env } = this;
    const gone = this.gone.get(name)!;
    const now = env.now();
    // (On its way out no more: until Gmail is sent on it is at that email.)
    if (now < gone.next) return void (gone.still = null);
    if (++gone.tries > TRIES) {
      this.gone.delete(name);
      this.let = name;
      this.meant = this.at;
      return this.asks(this.at);
    }
    gone.next = now + APART_MS;
    if (gone.tries > 1) env.after(APART_MS, this.settle);
    this.again();
    this.twice = emailAt(this.meant);
    this.awaits(this.twice);
  }

  private isGone(name: string): boolean {
    const gone = this.gone.get(name);
    if (gone && (this.on?.name === name || this.env.now() <= gone.until)) return true;
    this.gone.delete(name);
    return false;
  }

  private nameIn(view: HTMLElement): string | null {
    return this.gone.size ? (namesIn(view).find((name) => this.isGone(name) && this.gone.get(name)!.still !== view) ?? null) : null;
  }

  /** Gmail's own Undo was pressed, by us or by the user. */
  private undone = (e: Event): void => {
    const view = this.view();
    const name = view && undoLink(this.env.doc)?.contains(e.target as Node) ? namesIn(view)[0] : undefined;
    if (name !== undefined) this.anew = { name, until: this.env.now() + ANEW_MS };
  };

  private hand = (e: Event): void => {
    const on = e.target as Element | null;
    if (isOurs(e)) return;
    this.touch(e);
    // (The mouse has buttons for the browser's Back and Forward.)
    const browsers = (e as MouseEvent).button >= 3;
    if (!browsers && onOurs(e)) return;
    // (Of its menu the whole of a line does, and not the link in it alone.)
    const leads = browsers || !!on?.closest?.(`${LEADS}, ${MENU}`);
    if (leads) this.leadsOn();
    // (Nor does one in a box for words.)
    if (leads || !on?.closest?.(`${TEXT}, ${FIELD}`)) this.listAt = this.env.now();
    this.pressedAt = this.env.now();
    // (Of its menu a line leads where the link in it does.)
    const link = on?.closest?.('a[href]') ?? on?.closest?.('.TO')?.querySelector('a[href]');
    const to = /#(.+)$/.exec(link?.getAttribute('href') ?? '')?.[1];
    if (browsers || to || on?.closest?.(MENU)) this.sure = { at: this.env.now(), to: to ? cleanHash(to) : null };
    else if (on?.closest?.(DOORS)) this.doorAt = this.env.now();
  };

  /** Anything the user does on Gmail's part of the page. (A key typed into a box of Gmail's can lead to a list: a search. Whether Gmail lets go of it is not known, so it is heard before Gmail is.) */
  private touch = (e: Event): void => {
    const on = e.target as Element | null;
    if (isOurs(e) || onOurs(e)) return;
    const now = (this.touchedAt = this.env.now());
    if (e.type !== 'keydown') return;
    // (Gmail's keys for a place, g and a letter, are its own wherever the keys are: goTo.ts.)
    const { key, ctrlKey, metaKey } = e as KeyboardEvent;
    const field = !!on?.closest?.(FIELD);
    // (In a box for one line Enter does, and in what is being written only what sends it.)
    const leads = field ? key === 'Enter' && (ctrlKey || metaKey || !!on!.closest('input')) : now - this.gAt <= GO_MS && !this.keysOff();
    if (leads) {
      this.listAt = now;
      this.sure = { at: now, to: null };
    }
    if (key.length === 1) this.gAt = key === 'g' && !field ? now : -Infinity;
  };

  private key = (e: Event): void => {
    const { key, altKey, ctrlKey, metaKey } = e as KeyboardEvent;
    const browsers = altKey || ctrlKey || metaKey;
    const on = e.target as Element | null;
    // (What is written leads nowhere. In a box for one line Enter does.)
    const typed = !browsers && !!on?.closest?.(FIELD) && !(key === 'Enter' && on.closest('input'));
    if (isOurs(e) || typed) return;
    // (With its keys turned off Gmail does nothing at a letter, wherever it goes after that.)
    if (!browsers && key !== 'Enter' && this.keysOff()) return;
    if (browsers ? BROWSERS.test(key) : key === 'Enter' || /^\S$/.test(key)) this.listAt = this.env.now();
    if ((browsers ? BROWSERS : KEYS).test(key)) this.leadsOn();
    // (Enter is that link's where it is on one, and the browser's own keys go anywhere.)
    if (browsers ? BROWSERS.test(key) : key === 'Enter' && on?.closest?.(DOORS)) this.doorAt = this.env.now();
  };
}

/** The names an address can have for the email in this view: by the long id, and by the short one. */
function namesIn(view: HTMLElement): string[] {
  const id = emailIn(view);
  return id === null ? [] : [longId(id), view.querySelector('h2.hP')?.getAttribute('data-legacy-thread-id')].filter((x): x is string => !!x);
}
