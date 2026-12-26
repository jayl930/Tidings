/**
 * The email that is up stays where it is for the user while Gmail leaves it
 * for a moment, to be told what waits, and comes back (a trip: the head of
 * lib/core/runner.ts). That takes Gmail half a second and more, and the place
 * beside our list would be empty that long, and the email at its top after
 * it.
 *
 * So a still picture of it (lib/engine/emailStill.ts) stands there, as far
 * down as the email was read. It scrolls like the email. Once Gmail has the
 * email up again that is scrolled to where the picture stands, and the
 * picture goes: nothing moves. Gmail may not have all of the email there at
 * once, and what is too short does not scroll as far: the picture waits for
 * the rest, but not for long.
 *
 * Whatever the user does that is about another email, or none, has the
 * picture gone at once.
 */
import type { ThreadId } from '../core/types';
import { EmailStill } from '../engine/emailStill';
import type { Env } from '../engine/env';
import { scrollerOf } from '../engine/reader';

/** So long the email gets to be as long as it was, ms, looked at this often. */
export const WHOLE_MS = 600;
const LOOK_MS = 30;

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
  private scrolls: HTMLElement | null = null;
  /** When the email was there again. */
  private back: number | null = null;
  private wait: (() => void) | null = null;

  constructor(
    private env: Env,
    private at: Away,
  ) {
    this.picture = new EmailStill(env.doc);
  }

  /** The picture stands there: Gmail's column stays on show for it, whatever Gmail has in it (stage.ts). Not for a user who has gone on to another email: the picture goes in this very step (`look`), and what is behind it would be seen. */
  get on(): boolean {
    return this.picture.on && this.at.open() === this.id;
  }

  /** Gmail is about to leave the email that is up. */
  begin(): void {
    this.stop();
    this.scrolls = this.picture.showHere();
    this.id = this.picture.on ? this.at.open() : null;
  }

  /** The page was laid out for how things stand now. */
  look(): void {
    if (this.id === null) return;
    if (this.at.open() !== this.id) return this.stop();
    if (this.at.away() || this.at.showing() !== this.id) return void (this.back = null);
    const now = this.env.now();
    this.back ??= now;
    const top = this.scrolls?.scrollTop ?? 0;
    const el = scrollerOf(this.env.doc);
    if (el && Math.abs(el.scrollTop - top) > 1) el.scrollTop = top;
    const there = !!el && Math.abs(el.scrollTop - top) <= 1;
    if (there || now - this.back >= WHOLE_MS) return this.stop();
    this.wait ??= this.env.after(LOOK_MS, () => {
      this.wait = null;
      this.look();
    });
  }

  stop(): void {
    this.wait?.();
    this.wait = this.id = this.scrolls = this.back = null;
    this.picture.drop();
  }
}
