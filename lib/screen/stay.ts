/**
 * The email that is up stays where it is for the user while Gmail leaves it
 * for a moment, to be told what waits, and comes back (a trip: the head of
 * lib/core/runner.ts). That takes Gmail half a second and more, and the place
 * beside our list would be empty that long, and the email at its top after
 * it.
 *
 * So a still picture of it (lib/engine/emailStill.ts) stands there, as far
 * down as the email was read. It scrolls like the email, and once Gmail has
 * the email up again it gives way to it with nothing moving
 * (lib/engine/giveWay.ts).
 *
 * The user goes on to another email meanwhile (e, j, a click). Gmail has none
 * up at that moment, or one of those it was sent out for, and the place was
 * empty for as long as the next one took: 0.75 to 1.35s (live round 23). So
 * the picture stays then too, as that of an email that has left does after e:
 * pale, until the next one is in its place. It is handed to whoever sees to
 * that (reading.ts). Where no email is wanted any more it goes at once.
 */
import type { ThreadId } from '../core/types';
import { EmailStill } from '../engine/emailStill';
import type { Env } from '../engine/env';

/**
 * An email that came up for the user is not left for a trip before it was up
 * for so long, ms. (One they had up when they did what waits has been.)
 *
 * They had it for 0.4s, and then a picture stood over it for 0.5 to 1.6s (live
 * round 23): what waits has its trip 1.2s after the last key, and Gmail takes
 * the most of that to bring the email up. An email gets looked at for a second
 * or two by somebody who only goes through their mail, and those get none of
 * it by this. Who is still there after that is reading. What waits is written
 * down meanwhile (lib/app/owed.ts), and all of it goes in one trip.
 */
export const REST_MS = 3_000;

/** What this goes by. */
export interface Away {
  /** The email being read. */
  open(): ThreadId | null;
  /** The one Gmail's reader has on show. */
  showing(): ThreadId | null;
  /** Gmail is away from it still, or on its way back. */
  away(): boolean;
}

export class Stay {
  private picture: EmailStill;
  private id: ThreadId | null = null;
  /** The email that is being read, and since when it is up for the user. */
  private read: ThreadId | null = null;
  private since: number | null = null;
  private timer: (() => void) | null = null;

  /** `rested`: the email has been up for long enough by now. */
  constructor(
    private env: Env,
    private at: Away,
    private rested: () => void = () => {},
  ) {
    this.picture = new EmailStill(env, () => this.look());
  }

  /** The picture stands there: Gmail's column stays on show for it, whatever Gmail has in it (stage.ts). */
  get on(): boolean {
    return this.picture.on;
  }

  /** The user goes on from the email: the picture is whoever's asks for it, and stands there until they take it away. Null: there is none, for Gmail is not away. */
  hand(): HTMLElement | null {
    this.id = null;
    return this.picture.hand();
  }

  /** The email has only just come up: it is not to be left yet. It is said when it can be (`rested`). */
  get fresh(): boolean {
    const left = this.since === null ? REST_MS : this.since + REST_MS - this.env.now();
    if (left <= 0) return false;
    this.timer?.();
    this.timer = this.env.after(left, () => {
      this.timer = null;
      this.rested();
    });
    return true;
  }

  /** Gmail is about to leave the email that is up. */
  begin(): void {
    this.stop();
    this.picture.show({ asRead: true, live: true });
    this.id = this.picture.on ? this.at.open() : null;
  }

  /** The page was laid out for how things stand now. */
  look(): void {
    const open = this.at.open();
    if (open !== this.read) {
      this.read = open;
      this.since = null;
    }
    if (open !== null && this.at.showing() === open) this.since ??= this.env.now();
    if (this.id === null) return;
    if (this.at.open() !== this.id) return this.stop();
    if (this.at.away() || this.at.showing() !== this.id) return this.picture.waits();
    if (this.picture.gives()) this.stop();
  }

  stop(): void {
    this.id = null;
    this.picture.drop();
  }

  /** The screen goes. */
  end(): void {
    this.timer?.();
    this.timer = null;
    this.stop();
  }
}
