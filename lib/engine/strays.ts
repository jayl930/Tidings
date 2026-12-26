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
 * given up from the moment it is left.
 *
 * The user can go to that very email by themselves a moment later, and then it
 * is theirs. Two things tell: a hand of theirs on something of Gmail's that
 * leads somewhere, just before its address changed (GO_MS), and the browser's
 * Back or Forward, which come to a step of the tab's history that is one of
 * ours, from one that is not. (Gmail writes over the step it is on, or adds
 * one, and neither makes it ours.)
 *
 * Should Gmail insist on such an email, it is let go there in the end (TRIES):
 * sent to and fro for ever, the tab would be of no use at all. It is an email
 * that was opened here then, whatever step of the history Gmail made of it
 * (`stays`): it comes up beside our list, and one Escape leads back to that.
 * (Live it was a view of Gmail's own, and Escape led to its list of all mail.)
 */
import type { ThreadId } from '../core/types';
import { cleanHash, emailIn, pageOf } from './dom';
import type { Env } from './env';
import { OPEN_MS } from './loop';
import { isOurs } from './press';
import { longId } from './token';

/** So long after Gmail was sent on from an email it may still come up: as long as it gets to come up at all. */
export const LATE_MS = OPEN_MS;
/** The same once it was up like that, and is not any more. */
export const AGAIN_MS = 2_000;
/** So soon after the user's hand Gmail's address is taken to change by it. It does within the click, or the key. */
export const GO_MS = 1_000;
/** So often Gmail is sent on from the same email, and so long after the time before it takes it for sure (away.ts, HOLD_MS). */
export const TRIES = 4;
export const APART_MS = 50;

/** What of Gmail's leads to an email, or on from one, as it is clicked. */
const LEADS = 'a, button, tr.zA, [role="button"], [role="link"], [role="menuitem"]';
/** What is ours on the page. */
const OURS = '[id^="tidings-"]';
/** Gmail's own keys that do, and with Alt, Ctrl or Cmd those of the browser. */
const KEYS = /^(Enter|o|j|k|n|p|\[|\]|\{|\})$/;
const BROWSERS = /^(ArrowLeft|ArrowRight|\[|\])$/;
const FIELD = 'input, textarea, [contenteditable="true"]';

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
  private gone = new Map<string, Gone>();
  /** Where Gmail is to be: where we sent it last, or the user took it. */
  private meant: string;
  /** Its address as it was last seen, or written, and whether that step of the tab's history is one of ours. */
  private was: string;
  private mine: boolean;
  /** The view such an email is up in. */
  private on: { view: HTMLElement; name: string } | null = null;
  /** The one Gmail was sent on to once more. */
  private twice: string | null = null;
  /** The one Gmail had its way with. */
  private let: string | null = null;
  private handAt = -Infinity;
  private stops: (() => void)[] = [];
  /** What the engine sends Gmail anywhere by. */
  readonly guard: Env;

  /** `view`: what Gmail has on show. `came`: this email has come up like that. */
  constructor(
    private env: Env,
    private view: () => HTMLElement | null,
    private came: (id: ThreadId) => void,
    private settle: () => void,
  ) {
    this.meant = this.was = this.at;
    this.mine = env.mine();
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
    const win = this.env.doc.defaultView;
    if (!win) return;
    const heard: Record<string, (e: Event) => void> = { mousedown: this.hand, mouseup: this.hand, click: this.hand };
    for (const [type, fn] of Object.entries(heard)) win.addEventListener(type, fn, true);
    // (The keys of ours never come this far.)
    win.addEventListener('keydown', this.key);
    this.stops.push(() => {
      for (const [type, fn] of Object.entries(heard)) win.removeEventListener(type, fn, true);
      win.removeEventListener('keydown', this.key);
    });
  }

  stop(): void {
    for (const s of this.stops.splice(0)) s();
    this.gone.clear();
    this.due = this.on = this.let = this.twice = null;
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
    this.note();
  }

  // ---- inside ----

  private get at(): string {
    return cleanHash(this.env.hash());
  }

  private note(): void {
    this.was = this.at;
    this.mine = this.env.mine();
  }

  /** We send Gmail there. */
  private sends(to: string): void {
    const name = emailAt(to);
    this.awaits(this.due);
    this.leaves(name);
    if (name !== null) this.gone.delete(name);
    this.let = null;
    this.meant = to;
    this.awaits(name);
  }

  /** The email of this name is to come up, unless it is there already. */
  private awaits(name: string | null): void {
    const view = this.view();
    this.due = name !== null && !(view && namesIn(view).includes(name)) ? name : null;
  }

  /** Gmail goes to the email of this name, or to none: what it was to have up until now is given up. */
  private leaves(to: string | null): void {
    const { due, twice } = this;
    const since = this.env.now();
    const view = this.view();
    for (const name of [due, twice]) {
      if (name === null || name === to) continue;
      this.gone.set(name, { since, until: since + LATE_MS, tries: 0, next: 0, still: view && namesIn(view).includes(name) ? view : null });
    }
    if (due !== to) this.due = null;
    if (twice !== to) this.twice = null;
  }

  /** Gmail's address is another one, and not by us. */
  private moved(at: string): void {
    const name = emailAt(at);
    if (name !== null && this.isGone(name)) {
      const hand = this.env.now() - this.handAt <= GO_MS && this.handAt >= this.gone.get(name)!.since;
      if (!hand && !(this.env.mine() && !this.mine)) return;
      this.gone.delete(name);
    }
    this.leaves(name);
    if (name !== this.let) this.let = null;
    this.meant = at;
    // (One the user went to by themselves, and asked us for another before it was up, is given up like any other.)
    this.awaits(name);
  }

  private sendOn(name: string): void {
    const { env } = this;
    const gone = this.gone.get(name)!;
    const now = env.now();
    if (now < gone.next) return;
    if (++gone.tries > TRIES) {
      this.gone.delete(name);
      this.let = name;
      this.meant = this.at;
      return;
    }
    gone.next = now + APART_MS;
    if (gone.tries > 1) env.after(APART_MS, this.settle);
    env.go(this.meant);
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

  private hand = (e: Event): void => {
    const on = e.target as Element | null;
    // (The mouse has buttons for the browser's Back and Forward.)
    if (isOurs(e) || ((e as MouseEvent).button < 3 && (!on?.closest?.(LEADS) || on.closest(OURS)))) return;
    this.handAt = this.env.now();
  };

  private key = (e: Event): void => {
    const { key, altKey, ctrlKey, metaKey } = e as KeyboardEvent;
    const browsers = altKey || ctrlKey || metaKey;
    const typed = !browsers && key !== 'Enter' && (e.target as Element | null)?.closest?.(FIELD);
    if (!isOurs(e) && !typed && (browsers ? BROWSERS : KEYS).test(key)) this.handAt = this.env.now();
  };
}

/** The names an address can have for the email in this view: by the long id, and by the short one. */
function namesIn(view: HTMLElement): string[] {
  const id = emailIn(view);
  return id === null ? [] : [longId(id), view.querySelector('h2.hP')?.getAttribute('data-legacy-thread-id')].filter((x): x is string => !!x);
}
