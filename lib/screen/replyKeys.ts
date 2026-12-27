/**
 * What the user types between asking for a reply and the moment its box is
 * there. Letters are keys of ours until the box has the caret: "d" deletes the
 * email, "e" archives it, by somebody who only wanted to write. Gmail has its box
 * up 0.12 to 0.2s after r (live round 23). While it is away from the email for
 * what it is owed (stay.ts) a click on Reply is pressed only once that is back,
 * up to 1.7s later (lib/engine/heldPress.ts), and r did nothing at all.
 *
 * So from the click or the key on (Reply, Reply all, Forward; r, a, f):
 * - What is typed is kept, from Gmail and from our own keys, and typed into the
 *   box as soon as that has the caret (pressInBox in lib/engine/press.ts): into its
 *   text, or for a forward at who it goes to, wherever Gmail puts the caret.
 *   Enter and Backspace are typed as well. The arrows and their like do nothing.
 * - r, a and f pressed while Gmail has not the user's email up are pressed once it
 *   has: on that very email, or not at all.
 * - It is over once the user has another email before them, or none: they went on
 *   with the mouse, or closed it with Escape, which is what it always is. So are
 *   keys with Ctrl, Alt or the command key.
 * - Where no box comes the keys kept go nowhere. And whoever is in the middle of a
 *   word then has not seen that: the letters behind it do nothing either, until
 *   there is a pause (PAUSE_MS).
 *
 * Letters that are put together to one sign as they are typed (Korean, an accent
 * on a key of its own) cannot be typed for the user: each would stand there by
 * itself. With one of those among them nothing is typed at all, and none of them
 * does anything.
 *
 * The structure in use has nothing of the kind: "d" right behind r deletes there.
 */
import { stageOf } from '../engine/column';
import { asksToWrite, isWriting } from '../engine/draft';
import { STILL_ID } from '../engine/emailStill';
import type { Env } from '../engine/env';
import { typing } from '../engine/popups';
import { isAgain, isOurs, pressInBox, pressOnPage, writes } from '../engine/press';
import { asksInPicture } from '../engine/stillHands';
import type { ThreadId } from '../core/types';
import type { KeyMode } from './keyTable';

/** Gmail has its box there by then, or none comes. */
export const COMES_MS = 2_000;
/** Gmail has the email up by then on which r was pressed. (A trip takes 1.7s at the most, live round 25.) */
export const UP_MS = 4_000;
/** Whoever types on has the next letter pressed by then. */
export const PAUSE_MS = 700;
/** So often it is looked at meanwhile whether the email is there. */
const LOOK_MS = 20;

/** Gmail's own keys that ask for the box. */
const ASKS = /^[raf]$/;
/** An email is up, and those keys are Gmail's. */
const THEIRS: readonly KeyMode[] = ['reading', 'reading-split', 'guest', 'gmail-email'];
/** One may be on its way, or back, or be seen in a picture as the tab starts: they would be lost. */
const COMING: readonly KeyMode[] = ['coming', 'changing', 'starting'];
/** What does nothing in a box that is not there, and something in our list. */
const MOVES = /^(Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|Delete)$/;
/** It becomes a sign only with the next one. */
const isPart = (key: string): boolean => /^(Dead|Process|Unidentified)$/.test(key) || /^[\u1100-\u11ff\u3130-\u318f]$/.test(key);

/** What is asked of the screen. */
interface Up {
  /** The email that is up for the user, whoever's it is, or that is on its way. */
  id(): ThreadId | null;
  /** Gmail has it up, and is not on its way anywhere. */
  there(): boolean;
  /** Gmail's keys are known to be turned off: r asks for nothing. */
  keysOff(): boolean;
}

export class ReplyKeys {
  /** The email the reply is for. Null: none is asked for. */
  private id: ThreadId | null = null;
  private until = -Infinity;
  /** Gmail was asked. Not yet: it has not that email up. */
  private asked = false;
  /** The key that asks for it, and is still to be pressed. */
  private first: KeyboardEvent | null = null;
  /** What was typed since. */
  private kept: KeyboardEvent[] = [];
  /** The keys that were taken going down. */
  private down = new Set<string>();
  /** The box has the caret, and what was kept is about to be typed. */
  private due: (() => void) | null = null;
  private timer: (() => void) | null = null;
  private stops: (() => void)[] = [];

  /** (Made before the keys of the screen: they hear of nothing that is kept here.) */
  constructor(
    private env: Env,
    private up: Up,
  ) {
    const win = env.doc.defaultView;
    if (!win) return;
    const heard: Record<string, (e: Event) => void> = {
      keydown: (e) => this.key(e as KeyboardEvent),
      keypress: (e) => this.rest(e as KeyboardEvent),
      keyup: (e) => this.rest(e as KeyboardEvent),
      click: (e) => this.clicked(e),
      focusin: (e) => this.caret(e),
    };
    for (const [type, fn] of Object.entries(heard)) win.addEventListener(type, fn, true);
    this.stops.push(() => {
      for (const [type, fn] of Object.entries(heard)) win.removeEventListener(type, fn, true);
    });
  }

  stop(): void {
    for (const s of this.stops.splice(0)) s();
    this.over();
  }

  /** The user pressed this key, and nothing of ours is done by it. True: it asks for a reply to an email Gmail has not up yet, and is kept until it has. */
  asks(e: KeyboardEvent, key: string, mode: KeyMode): boolean {
    if (e.shiftKey || !ASKS.test(key) || this.up.keysOff()) return false;
    if (THEIRS.includes(mode)) this.begins(true, COMES_MS);
    if (!COMING.includes(mode) || this.up.id() === null) return false;
    this.begins(false, UP_MS);
    this.first = e;
    return true;
  }

  /** From now on what is typed is for a reply to the email the user reads. */
  private begins(asked: boolean, ms: number): void {
    const id = this.up.id();
    // (What was typed since the click on the picture is for the box that is asked for by it now.)
    if (id !== this.id) this.kept = [];
    this.id = id;
    this.asked = asked;
    this.first = null;
    this.until = this.env.now() + ms;
    this.look();
  }

  private over(): void {
    this.id = this.first = null;
    this.asked = false;
    this.kept = [];
    this.timer?.();
    this.due?.();
    this.timer = this.due = null;
  }

  /** A reply is asked for, and its box is still to come. */
  private get waits(): boolean {
    if (this.id === null) return false;
    const now = this.env.now();
    if (asksInPicture(this.env.doc)) this.until = Math.max(this.until, now + PAUSE_MS);
    if (now < this.until && this.up.id() === this.id) return true;
    this.over();
    return false;
  }

  private look = (): void => {
    this.timer?.();
    this.timer = null;
    if (!this.waits) return;
    const { first } = this;
    const { doc } = this.env;
    if (first && this.up.there() && /^(read|native)/.test(stageOf(doc) ?? '') && !doc.getElementById(STILL_ID)) {
      this.first = null;
      // (Heard once more by the keys of the screen, which find the email up now: `asks`.)
      pressOnPage(doc, first);
      if (!this.asked) return;
    }
    this.timer = this.env.after(LOOK_MS, this.look);
  };

  // ---- the user's hands ----

  private clicked(e: Event): void {
    if (isOurs(e) || !asksToWrite(e.target)) return;
    // (The picture keeps it, or not: `waits`.)
    const pictured = !!(e.target as Element).closest('#' + STILL_ID);
    if (this.up.id() !== null) this.begins(!pictured, pictured ? PAUSE_MS : COMES_MS);
  }

  private key(e: KeyboardEvent): void {
    if (isOurs(e) || isAgain(e) || e.ctrlKey || e.metaKey || e.altKey || !this.waits) return;
    // (The user has the caret somewhere else by now. In the box it is theirs once what they typed before is.)
    if (!this.due && typing(this.env.doc, e)) return;
    if (!writes(e) && !isPart(e.key) && !MOVES.test(e.key)) return;
    this.down.add(e.code);
    this.take(e);
    this.until = Math.max(this.until, this.env.now() + PAUSE_MS);
    // (The key that asked for it, held down.)
    if (!MOVES.test(e.key) && !(e.repeat && !this.kept.length)) this.kept.push(e);
  }

  /** What was taken going down is taken going up too, with what it types. */
  private rest(e: KeyboardEvent): void {
    if (isOurs(e) || isAgain(e) || !this.down.has(e.code)) return;
    if (e.type === 'keyup') this.down.delete(e.code);
    this.take(e);
  }

  private take(e: Event): void {
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  /** The caret goes into the box. (Gmail may still write into it in the same moment: a forwarded email.) */
  private caret(e: Event): void {
    if (!this.asked || this.due || !isWriting(e.target as Element) || !this.waits) return;
    this.due = this.env.after(0, () => {
      this.due = null;
      const { doc } = this.env;
      const at = doc.activeElement;
      if (!isWriting(at)) return;
      const { kept } = this;
      this.over();
      if (kept.some((k) => isPart(k.key))) return;
      for (const k of kept) if (doc.activeElement === at) pressInBox(doc, k);
    });
  }
}
