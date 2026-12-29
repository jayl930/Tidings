/**
 * The still picture of an email that stands in the email's place (emailStill.ts): whether one is up, of which email, who
 * had it put there, and when it goes. There is one at a time, whoever asks:
 * - `step` (lib/screen/reading.ts): the user went on from the email, and the next one is still to come.
 * - `trip` (lib/screen/stay.ts): Gmail leaves the email for a moment.
 * - `again` (lib/screen/reopen.ts): it was closed a moment ago, and is opened again.
 * - `undo` (rebuilt.ts): Gmail builds it anew.
 *
 * - Asked for of the email it is of already, it stays just as it stands, and is that asker's from then on: the email
 *   behind it may be half there, and what the user sees is the picture.
 * - It goes once Gmail has its email up again, is not on its way from it, and that stands there as the picture does
 *   (giveWay.ts). It goes at once where the user is on no email any more, or on another one: but for a step, which has
 *   the picture of the one before stay until the next one can be read.
 *
 * Not in here: the picture a tab starts with (firstEmail.ts). It stands in the window and not in Gmail's column, which is
 * out of sight then, and is gone before any of these can ask.
 */
import type { ThreadId } from '../core/types';
import { EmailStill, type Taken } from './emailStill';
import type { Env } from './env';

export type By = 'step' | 'trip' | 'again' | 'undo';

export interface Asks {
  by: By;
  of: ThreadId;
  /** It stands there so long at most, ms. */
  most?: number;
  /** Gmail is done with the email. (Up is not enough for one it builds anew: that is up all the while.) */
  done?: () => boolean;
}

/** What it goes by. */
export interface Reader {
  /** The email the user is on. */
  open(): ThreadId | null;
  /** The one Gmail has on show, and is to stay at. */
  up(): ThreadId | null;
}

/** Gmail is not done with the email: it is asked again after this long, ms. */
const LOOK_MS = 15;

export class Picture {
  private still: EmailStill;
  private its: Asks | null = null;
  /** The email of the one that is on its way out. */
  private last: ThreadId | null = null;
  /** The end of its time, and the next look. */
  private end: (() => void) | null = null;
  private next: (() => void) | null = null;

  /** `again`: how things stand is to be looked at again, and with that whether it can go (`look`). */
  constructor(
    private env: Pick<Env, 'doc' | 'now' | 'after'>,
    private at: Reader,
    readonly again: () => void,
  ) {
    this.still = new EmailStill(env, again);
  }

  get on(): boolean {
    return this.its !== null;
  }

  /** The email it is of. */
  get of(): ThreadId | null {
    return this.its?.of ?? null;
  }

  /** It is of the email the user is on, and there because of this. */
  is(by: By): boolean {
    return this.its?.by === by && this.its.of === this.at.open();
  }

  /** What of it is to move as the email would. */
  get parts(): HTMLElement[] {
    return this.still.parts;
  }

  /** The email that is up now stays to be seen. Returns what of the picture is to move. */
  show(asks: Asks, how: { asRead?: boolean; live?: boolean }): HTMLElement[] {
    return this.stands(asks, how.live) ? this.parts : this.has(asks, this.still.show(how));
  }

  /** This picture, made before (`keep`), is on show from now on, and the user reads on in it. */
  put(asks: Asks, taken: Taken): void {
    if (!this.stands(asks, true)) this.has(asks, this.still.put(taken, true));
  }

  /** A picture of the email `id`, for later. */
  keep(id: ThreadId): Taken | null {
    return this.still.keep(id);
  }

  /** The user goes on from the email it is of, or is back at it: it is there for that from now on. */
  steps(live: boolean): void {
    if (this.its) this.stands({ by: 'step', of: this.its.of }, live);
  }

  private stands(asks: Asks, live = false): boolean {
    if (this.its?.of !== asks.of) return false;
    this.still.waits();
    this.has(asks);
    this.still.lives(live);
    return true;
  }

  private has(asks: Asks, parts: HTMLElement[] = []): HTMLElement[] {
    this.ends();
    if (!this.still.on) return parts;
    this.its = asks;
    if (asks.most !== undefined) this.end = this.env.after(asks.most, () => (this.drop(), this.again()));
    if (asks.done) this.soon();
    return parts;
  }

  private soon(): void {
    this.next ??= this.env.after(LOOK_MS, () => {
      this.next = null;
      this.again();
    });
  }

  /** It goes, if it can by now. True: it is gone. */
  look(): boolean {
    const { its } = this;
    if (!its) return true;
    const open = this.at.open();
    if (open === null || (its.of !== open && its.by !== 'step')) return this.drop(), true;
    if (its.of !== open) return false;
    if (this.at.up() !== open) return this.still.waits(), false;
    if (its.done && !its.done()) {
      this.still.waits();
      this.soon();
      return false;
    }
    if (!this.still.gives()) return false;
    this.drop();
    return true;
  }

  /** The next email comes in, and this one goes out over it (`goesOut`). Null: there is none. */
  out(): HTMLElement | null {
    this.last = this.of;
    this.ends();
    return this.still.hand();
  }

  goesOut(el: HTMLElement, gone: Promise<unknown>, over: () => void): void {
    this.still.goesOut(el, gone, over);
  }

  /** The user goes on in the middle of that: the one on its way out stays, if more is seen of it than `seen`. Returns how it shows by then. */
  stays<P extends { seen: number }>(seen: number, now: (parts: HTMLElement[]) => P | null): P | null {
    const its = this.still.stays(seen, now);
    if (its && this.last !== null) this.has({ by: 'step', of: this.last });
    return its;
  }

  private ends(): void {
    this.end?.();
    this.next?.();
    this.end = this.next = this.its = null;
  }

  drop(): void {
    this.ends();
    this.still.drop();
  }
}
