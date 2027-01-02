/**
 * A quiet moment: the user touches nothing, and has nothing going on in the
 * email that is up. Then Gmail may leave that email for a moment (a trip:
 * the head of lib/core/runner.ts).
 *
 * Quiet is 1.2s without a key, the mouse or its wheel. It is as short as it
 * can be without being in the way: somebody who goes through their mail by
 * the keys has the next one pressed by then (a second is a long look at a
 * subject), and what waits is with Gmail long before they have read an email
 * and close the tab. In a tab nobody looks at it is quiet at once.
 *
 * What ends a trip is a key, a click, the wheel, or the mouse moving over the
 * email: there it may be about to click what is only a picture. Moving anywhere
 * else ends nothing, nor does letting go of a key or a button: the press that
 * asked for a refresh would end the trip made for it. It is not quiet then all
 * the same, and no other trip begins.
 *
 * After a click in the email it is 3s. Whoever clicks there clicks again:
 * the next link, the next message, a word to be marked. They read a line or two in
 * between, and a click on the picture that stands for the email during a trip
 * goes nowhere (emailStill.ts), where a key would still do its work.
 *
 * It is no moment for a trip, however quiet, where the user would find the
 * email other than they left it (`busy`):
 * - a reply box is open under it, or the caret is in anything one can write
 *   in: Gmail's presses take the caret away;
 * - text is selected or being selected, or a menu or a window of Gmail's is
 *   open;
 * - something in it is unfolded, or folded, that Gmail would open its own way
 *   again (unfolded.ts);
 * - the email has the page to itself: the list would show for that moment;
 * - part of it is a page of its own, of which no picture can be made.
 *
 * All of that is asked as it is at that moment. What the user pressed once is
 * no reason: after one click in the email, or a reply that was given up, Gmail
 * was told nothing for as long as the email stayed up (live round 23). Where it is
 * no moment for it, it is asked again as soon as something changes that could
 * be the reason: the page, what is selected, where the caret is (`heed`). Until
 * then what is to be told waits, and is written down (lib/app/owed.ts).
 *
 * Which message Gmail's own keys for that (n, p) have come to is lost by a
 * trip. It shows nowhere that this could read.
 */
import type { ThreadId } from '../core/types';
import { boxesIn, boxOf } from './draft';
import type { Env } from './env';
import { popupUp } from './popups';
import { isOurs } from './press';
import { CARD } from './reader';
import { Unfolded } from './unfolded';

export const QUIET_MS = 1200;
/** After a click in the email that is up. */
export const CLICKED_MS = 3000;

const HANDS = ['keydown', 'keyup', 'mousemove', 'mousedown', 'mouseup', 'click', 'wheel', 'touchstart', 'input'] as const;
/** Something can come of it in the email. */
const PRESSES = /^(keydown|mousedown|click|touchstart)$/;
const LETS_GO = /^(keyup|mouseup)$/;
const WRITTEN_IN = 'input, textarea, select, [contenteditable="true"]';

export class Quiet {
  /** It was said that it is quiet. */
  private on = false;
  private last = 0;
  private timer: (() => void) | null = null;
  private stops: (() => void)[] = [];
  private seen = true;
  /** A button of the mouse is down in the email: on the picture of a trip, too, which goes with the next one (lib/screen/stay.ts). */
  private held = false;
  /** When something was last pressed in an email. (Another one that is up since is not left before that long either: REST_MS in lib/screen/stay.ts.) */
  private clicked = -Infinity;
  private mouse = '';
  /** It was asked whether the email may be left, and it was not to be: whether what kept it is so still. Null: it may. */
  private kept: (() => boolean) | null = null;
  /** What is listened to since. */
  private heeds: (() => void)[] = [];
  private unfolded: Unfolded;

  /** `up`: the email that is up. `beside`: it stands beside our list. `tell`: it is quiet from now on, or is not any more, and whether that ends a trip. */
  constructor(
    private env: Env,
    private at: { up(): ThreadId | null; beside(): boolean },
    private tell: (on: boolean, ends: boolean) => void,
  ) {
    this.unfolded = new Unfolded(env.doc, () => at.up());
  }

  start(): void {
    const { doc } = this.env;
    const win = doc.defaultView;
    if (!win) return;
    for (const type of HANDS) win.addEventListener(type, this.hand, { capture: true, passive: true });
    this.stops.push(() => {
      for (const type of HANDS) win.removeEventListener(type, this.hand, { capture: true });
    });
    this.touched();
  }

  /** The tab is looked at, or it is out of sight. */
  sight(on: boolean): void {
    this.seen = on;
    if (on) return this.touched();
    this.timer?.();
    this.timer = null;
    this.say(true);
  }

  /** The user is back at the window: their hands are about to be in it. Ends nothing. */
  back(): void {
    if (this.seen) this.touched(false);
  }

  /** It is quiet. */
  get still(): boolean {
    return this.on;
  }

  private hand = (e: Event): void => {
    // (Our own presses on Gmail's buttons are nobody's hand.)
    if (isOurs(e)) return;
    if (e.type === 'mousemove') {
      // (The browser says so too when only the page has moved under the mouse.)
      const { screenX, screenY } = e as MouseEvent;
      const at = `${screenX} ${screenY}`;
      if (at === this.mouse) return;
      this.mouse = at;
      // (It may have come up outside of the window.)
      if (!(e as MouseEvent).buttons) this.held = false;
    }
    // (Its picture is a card as well.)
    const over = !!(e.target as Element | null)?.closest?.(CARD);
    const inEmail = over && e.type === 'mousedown';
    if (inEmail || e.type === 'mouseup') this.held = inEmail;
    // (Before Gmail hears of it. Nothing in the box of a reply folds a message.)
    if (PRESSES.test(e.type) && !boxOf(e.target)) this.unfolded.note();
    if (inEmail) this.clicked = this.env.now();
    this.touched(e.type === 'mousemove' ? over : !LETS_GO.test(e.type));
  };

  /** When it is quiet, as things stand. */
  private get due(): number {
    return Math.max(this.last + QUIET_MS, this.clicked + CLICKED_MS);
  }

  private touched(ends = true): void {
    this.last = this.env.now();
    this.say(false, ends);
    if (this.seen) this.wait(QUIET_MS);
  }

  private wait(ms: number): void {
    this.timer ??= this.env.after(ms, () => {
      this.timer = null;
      const left = this.due - this.env.now();
      if (left > 0) this.wait(left);
      else this.say(true);
    });
  }

  private say(on: boolean, ends = false): void {
    if (on === this.on && !ends) return;
    this.on = on;
    if (!on) this.deaf();
    this.tell(on, ends);
  }

  /**
   * The email that is up is not to be left, also not for a moment: the first thing that keeps it, asked anew at each
   * call. Until that is over nothing else has to be asked: the page changes all the time. Null: nothing does.
   */
  private busy(): (() => boolean) | null {
    const { doc } = this.env;
    const cards = (): HTMLElement[] => [...doc.querySelectorAll<HTMLElement>(CARD)];
    const first = (...all: (() => boolean)[]): (() => boolean) | null => all.find((is) => is()) ?? null;
    const gone = first(() => this.at.up() === null, () => !doc.querySelector(CARD), () => cards().some((el) => boxesIn(el).length > 0));
    // (Nobody sees it.)
    if (gone || !this.seen) return gone;
    return first(
      () => this.held || !this.at.beside(),
      () => popupUp(doc),
      () => !!doc.activeElement?.closest(WRITTEN_IN),
      () => doc.getSelection()?.isCollapsed === false,
      () => cards().some((el) => el.querySelector('iframe')),
      () => this.unfolded.any,
    );
  }

  /** Gmail would leave it now. False: it may. It is said once more that it is quiet as soon as that has changed by itself (`look`): an email is not in its place yet in the moment it comes up. */
  refuses(): boolean {
    this.deaf();
    this.kept = this.busy();
    if (this.kept) this.heed();
    else this.unfolded.forget();
    return this.kept !== null;
  }

  /** It is asked again as soon as the page changes, or what is selected, or where the caret is. (What the user does themselves has it asked again anyway, once it is quiet after that.) */
  private heed(): void {
    const { doc } = this.env;
    // (The caret is still there while its going is told.)
    const later = (): void => void this.env.after(0, () => this.look());
    for (const type of ['selectionchange', 'focusout']) {
      doc.addEventListener(type, later);
      this.heeds.push(() => doc.removeEventListener(type, later));
    }
    this.heeds.push(this.env.watch(doc.body, () => this.look()));
  }

  private deaf(): void {
    this.kept = null;
    for (const s of this.heeds.splice(0)) s();
  }

  /** To be called whenever the screen was laid out. (What else may have come to keep it meanwhile is found as it is asked again: `refuses`.) */
  look(): void {
    if (!this.on || !this.kept || this.kept()) return;
    this.deaf();
    // (Not from inside of that.)
    this.env.after(0, () => this.on && this.tell(true, false));
  }

  stop(): void {
    this.timer?.();
    this.timer = null;
    this.deaf();
    for (const s of this.stops.splice(0)) s();
  }
}
