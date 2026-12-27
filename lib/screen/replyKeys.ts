/**
 * What the user types between asking for a reply, or for a new message, and the
 * moment its box is there. Letters are keys of ours until the box has the caret: "d" deletes the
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
 * - Behind a Tab nothing more is typed: it would be for the next box, and which
 *   one that is only Gmail knows. It does nothing to mail either.
 *
 * A new message is the same (c, our own Compose button, Gmail's): its window has
 * the caret 0.1 to 1s later, at who it goes to. "e" typed in that time archived the
 * mail under the cursor. It has nothing to do with the email that is up, so it is
 * over with Escape, and with the mouse going down anywhere.
 *
 * / is the same too: Gmail's search box gets the caret by it, and what is typed
 * before that is for the box. (How long Gmail takes was not looked up.) Enter does
 * nothing where Gmail does not take it from a script: the words stand there.
 *
 * Gmail's menu Move to, for the rows that are ticked, comes 0.1 to 0.7s after v, or
 * after its button (live rounds 18 and 23), and has a box for the name of a label.
 * What is typed before the user sees it is for that box as well: "e" archived the rows
 * and called the menu off. It is typed there up to the first Enter or Tab, for Enter
 * takes the first label of those that are left, and which one that is the user has not
 * seen. The other menus have no box: a key behind those is for our list, as before
 * (lib/engine/act/called.ts).
 *
 * Our label picker has the keys from the l on, in the same step. Where it does not
 * open (nobody has seen the row yet: keyTable.ts) the name of the label was typed at
 * our list, and "e" in it archived the mail that had just come there. It does nothing
 * up to the first pause.
 *
 * With Shift r, a, f and c open a window of the browser's own. What is typed until
 * that is in front goes nowhere, for no box of this page gets the caret, and does
 * nothing to mail. It is over as soon as the browser's window here is no longer the
 * one in front.
 *
 * Letters that are put together to one sign as they are typed (Korean, an accent
 * on a key of its own) cannot be typed for the user: each would stand there by
 * itself. With one of those among them nothing is typed at all, and none of them
 * does anything.
 *
 * The structure in use has nothing of the kind: "d" right behind r deletes there.
 */
import { stageOf } from '../engine/column';
import { asksForMessage, inMessage } from '../engine/compose';
import { asksToWrite, isWriting } from '../engine/draft';
import { STILL_ID } from '../engine/emailStill';
import type { Env } from '../engine/env';
import { typing } from '../engine/popups';
import { isAgain, isOurs, pressInBox, pressOnPage, writes } from '../engine/press';
import { inSearch } from '../engine/searchBox';
import { asksInPicture } from '../engine/stillHands';
import type { ThreadId } from '../core/types';
import { stops, type KeyMode } from './keyTable';

/** Gmail has its box there by then, or none comes. */
export const COMES_MS = 2_000;
/** The same for the window of a new message, which can take Gmail 1s. */
export const WINDOW_MS = 3_000;
/** Gmail's search box has the caret by then. */
export const SEARCH_MS = 1_000;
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
const MOVES = /^(Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|Delete|Tab)$/;
/** It becomes a sign only with the next one. */
const isPart = (key: string): boolean => /^(Dead|Process|Unidentified)$/.test(key) || /^[\u1100-\u11ff\u3130-\u318f]$/.test(key);

/** It is typed, or goes about in what is: a key of the box, wherever that is. */
const isText = (e: KeyboardEvent): boolean => !(isOurs(e) || isAgain(e) || e.ctrlKey || e.metaKey || e.altKey) && (writes(e) || isPart(e.key) || MOVES.test(e.key));

/** What is asked of the screen. */
interface Up {
  /** The email that is up for the user, whoever's it is, or that is on its way. */
  id(): ThreadId | null;
  /** Gmail has it up, and is not on its way anywhere. */
  there(): boolean;
  /** Gmail's keys are known to be turned off: r asks for nothing. */
  keysOff(): boolean;
  /** Gmail's menu Move to was asked for, and nobody sees it yet. */
  menuComes(): boolean;
  /** Its box, once they do. */
  menuBox(): HTMLElement | null;
}

/** What has a box that is still to come: a reply to the email that is up, a new message, or a search, whose box is there and has the caret in a moment. Or Gmail's menu Move to. Or nothing: what was asked for does not come. */
type What = 'reply' | 'message' | 'search' | 'menu' | 'nothing';
/** The caret is in that box. (That of a menu has it before anyone sees the menu: `look`.) */
const IS_IN: Record<What, (at: Element | null) => boolean> = { reply: isWriting, message: inMessage, search: inSearch, menu: () => false, nothing: () => false };

export class ReplyKeys {
  /** What is asked for. Null: nothing is. */
  private what: What | null = null;
  /** The email the reply is for. */
  private id: ThreadId | null = null;
  private until = -Infinity;
  /** Gmail was asked. Not yet: it has not that email up. */
  private asked = false;
  /** It comes in a window of the browser's own. */
  private apart = false;
  /** The key that asks for it, and is still to be pressed. */
  private first: KeyboardEvent | null = null;
  /** What was typed since. */
  private kept: KeyboardEvent[] = [];
  /** They pressed Tab: what follows is for another box than the one that has the caret first. Or Enter, for a menu they have not seen. */
  private further = false;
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
      // (The user goes on to something else. One that is on its way into the box of a reply is seen by the email it is for: `waits`.)
      mousedown: (e) => void (this.what !== 'reply' && !isOurs(e) && this.over()),
      blur: (e) => void (this.apart && e.target === win && this.over()),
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
    if (this.up.keysOff()) return false;
    if (key === 'c' && !stops(mode, key)) this.newMessage(e.shiftKey);
    if (key === '/' && !stops(mode, key)) this.awaits('search', SEARCH_MS);
    if (!ASKS.test(key)) return false;
    if (THEIRS.includes(mode)) this.begins(true, COMES_MS, e.shiftKey);
    if (!COMING.includes(mode) || this.up.id() === null) return false;
    this.begins(false, UP_MS);
    this.first = e;
    return true;
  }

  /** Gmail is asked for a new message right now, and what is typed from here on is for that. `apart`: in a window of the browser's own. */
  newMessage(apart = false): void {
    this.awaits('message', WINDOW_MS);
    this.apart = apart;
  }

  /** The label picker was asked for and does not open: what is typed right behind that was for its box. */
  unopened(): void {
    this.awaits('nothing', PAUSE_MS);
  }

  /** Gmail's menu Move to was asked for. */
  menu(): void {
    this.awaits('menu', PAUSE_MS);
    this.look();
  }

  /** This key is typed for that menu, and is kept until it is there: nothing else is meant by it. */
  keepsForMenu(e: KeyboardEvent): boolean {
    return this.what === 'menu' && isText(e) && !this.inMenu() && this.waits;
  }

  /** The user sees that menu, and its box has the caret: what was kept is typed there now, and the next key goes to it as ever. */
  private inMenu(): boolean {
    const box = this.what === 'menu' ? this.up.menuBox() : null;
    if (!box || this.env.doc.activeElement !== box) return false;
    this.types(box);
    return true;
  }

  /** From now on what is typed is for this, which has nothing to do with the email that is up. */
  private awaits(what: What, ms: number): void {
    this.over();
    this.what = what;
    this.asked = true;
    this.until = this.env.now() + ms;
  }

  /** From now on what is typed is for a reply to the email the user reads. */
  private begins(asked: boolean, ms: number, apart = false): void {
    const id = this.up.id();
    // (What was typed since the click on the picture is for the box that is asked for by it now.)
    if (this.what !== 'reply' || id !== this.id) [this.kept, this.further] = [[], false];
    this.what = 'reply';
    this.id = id;
    this.asked = asked;
    this.apart = apart;
    this.first = null;
    this.until = this.env.now() + ms;
    this.look();
  }

  private over(): void {
    this.what = this.id = this.first = null;
    this.asked = this.apart = false;
    this.kept = [];
    this.further = false;
    this.timer?.();
    this.due?.();
    this.timer = this.due = null;
  }

  /** Something is asked for, and its box is still to come. */
  private get waits(): boolean {
    const { what } = this;
    if (what === null) return false;
    const now = this.env.now();
    if (what === 'reply' ? asksInPicture(this.env.doc) : what === 'menu' && this.up.menuComes()) this.until = Math.max(this.until, now + PAUSE_MS);
    if (now < this.until && (what !== 'reply' || this.up.id() === this.id)) return true;
    this.over();
    return false;
  }

  private look = (): void => {
    this.timer?.();
    this.timer = null;
    if (!this.waits) return;
    const { first } = this;
    const { doc } = this.env;
    if (this.inMenu()) return;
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
    if (isOurs(e)) return;
    if (asksForMessage(e.target)) return this.newMessage();
    if (!asksToWrite(e.target)) return;
    // (The picture keeps it, or not: `waits`.)
    const pictured = !!(e.target as Element).closest('#' + STILL_ID);
    if (this.up.id() !== null) this.begins(!pictured, pictured ? PAUSE_MS : COMES_MS);
  }

  private key(e: KeyboardEvent): void {
    if (isOurs(e) || isAgain(e) || e.ctrlKey || e.metaKey || e.altKey || !this.waits) return;
    // (The user has the caret somewhere else by now. In the box it is theirs once what they typed before is, and in that of a menu once they see it.)
    if (!this.due && this.what !== 'menu' && typing(this.env.doc, e)) return;
    if (this.what !== 'reply' && e.key === 'Escape') return this.over();
    if (!isText(e)) return;
    this.down.add(e.code);
    this.take(e);
    this.until = Math.max(this.until, this.env.now() + PAUSE_MS);
    // (The key that asked for it, held down.)
    if (e.key === 'Tab' || (e.key === 'Enter' && this.what === 'menu')) this.further = true;
    if (!MOVES.test(e.key) && !this.further && !(e.repeat && !this.kept.length)) this.kept.push(e);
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
    const { what } = this;
    if (what === null || !this.asked || this.due || !IS_IN[what](e.target as Element) || !this.waits) return;
    this.due = this.env.after(0, () => {
      this.due = null;
      const { doc } = this.env;
      const at = doc.activeElement;
      if (!IS_IN[what](at)) return;
      this.types(at!);
    });
  }

  /** What was kept is typed in the box that has the caret. */
  private types(at: Element): void {
    const { doc } = this.env;
    const { kept } = this;
    this.over();
    if (kept.some((k) => isPart(k.key))) return;
    for (const k of kept) if (doc.activeElement === at) pressInBox(doc, k);
  }
}
