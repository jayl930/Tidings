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
 * It is no moment for a trip, however quiet, where the user would find the
 * email other than they left it (`busy`):
 * - a reply box is open under it, or the caret is in anything one can write
 *   in: Gmail's presses take the caret away;
 * - text is selected, or a menu or a window of Gmail's is open;
 * - something was pressed in the email since it came up, or a key went
 *   through to Gmail: what they unfolded there would be folded again. (Not
 *   a key that only scrolls, nor one of ours.) That is all this can know of
 *   where the user put the focus, too: Gmail puts it there by itself;
 * - the email has the page to itself: the list would show for that moment;
 * - part of it is a page of its own, of which no picture can be made.
 * What was to be told waits then until the email is left, as it always did,
 * and is written down (lib/app/owed.ts).
 */
import type { ThreadId } from '../core/types';
import { boxesIn } from './draft';
import type { Env } from './env';
import { popupUp } from './popups';
import { isOurs } from './press';
import { CARD } from './reader';

export const QUIET_MS = 1200;

const HANDS = ['keydown', 'keyup', 'mousemove', 'mousedown', 'mouseup', 'click', 'wheel', 'touchstart', 'input'] as const;
/** Keys that do nothing in an email, or scroll it. */
const HARMLESS = /^(Shift|Control|Alt|Meta|CapsLock|Fn|PageUp|PageDown|Home|End|ArrowUp|ArrowDown|Escape| )$/;
const WRITTEN_IN = 'input, textarea, select, [contenteditable="true"]';

export class Quiet {
  /** It was said that it is quiet. */
  private on = false;
  private last = 0;
  private timer: (() => void) | null = null;
  private stops: (() => void)[] = [];
  private seen = true;
  /** The email something was pressed in. */
  private pressed: ThreadId | null = null;
  private mouse = '';
  /** It was asked whether the email may be left, and it was not to be. */
  private refused = false;

  /** `up`: the email that is up. `beside`: it stands beside our list. `tell`: it is quiet from now on, or is not any more. */
  constructor(
    private env: Env,
    private at: { up(): ThreadId | null; beside(): boolean },
    private tell: (on: boolean) => void,
  ) {}

  start(): void {
    const { doc } = this.env;
    const win = doc.defaultView;
    if (!win) return;
    for (const type of HANDS) win.addEventListener(type, this.hand, { capture: true, passive: true });
    // (The keys of ours never come this far.)
    win.addEventListener('keydown', this.through);
    this.stops.push(() => {
      for (const type of HANDS) win.removeEventListener(type, this.hand, { capture: true });
      win.removeEventListener('keydown', this.through);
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

  private hand = (e: Event): void => {
    // (Our own presses on Gmail's buttons are nobody's hand.)
    if (isOurs(e)) return;
    if (e.type === 'mousemove') {
      // (The browser says so too when only the page has moved under the mouse.)
      const { screenX, screenY } = e as MouseEvent;
      const at = `${screenX} ${screenY}`;
      if (at === this.mouse) return;
      this.mouse = at;
    }
    if (e.type === 'mousedown' && (e.target as Element | null)?.closest?.(CARD)) this.pressed = this.at.up();
    this.touched();
  };

  private through = (e: Event): void => {
    if (!isOurs(e) && !HARMLESS.test((e as KeyboardEvent).key)) this.pressed = this.at.up();
  };

  private touched(): void {
    this.last = this.env.now();
    this.say(false);
    if (this.seen) this.wait(QUIET_MS);
  }

  private wait(ms: number): void {
    this.timer ??= this.env.after(ms, () => {
      this.timer = null;
      const left = this.last + QUIET_MS - this.env.now();
      if (left > 0) this.wait(left);
      else this.say(true);
    });
  }

  private say(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    this.tell(on);
  }

  /** The email that is up is not to be left, also not for a moment. */
  private get busy(): boolean {
    const { doc } = this.env;
    const up = this.at.up();
    const card = [...doc.querySelectorAll<HTMLElement>(CARD)];
    if (up === null || !card.length || card.some((el) => boxesIn(el).length)) return true;
    // (Nobody sees it.)
    if (!this.seen) return false;
    if (up === this.pressed || !this.at.beside() || popupUp(doc) || doc.activeElement?.closest(WRITTEN_IN)) return true;
    const text = doc.getSelection();
    return (!!text && !text.isCollapsed) || card.some((el) => el.querySelector('iframe'));
  }

  /** Gmail would leave it now. False: it may. It is said once more that it is quiet as soon as that has changed by itself (`look`): an email is not in its place yet in the moment it comes up. */
  refuses(): boolean {
    return (this.refused = this.busy);
  }

  /** To be called whenever the screen was laid out. */
  look(): void {
    if (!this.refused || !this.on || this.busy) return;
    this.refused = false;
    // (Not from inside of that.)
    this.env.after(0, () => this.on && this.tell(true));
  }

  stop(): void {
    this.timer?.();
    this.timer = null;
    for (const s of this.stops.splice(0)) s();
  }
}
