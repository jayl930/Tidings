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
 * Whatever the user does that is about another email, or none, has the
 * picture gone at once.
 */
import type { ThreadId } from '../core/types';
import { EmailStill } from '../engine/emailStill';
import type { Env } from '../engine/env';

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

  constructor(
    env: Env,
    private at: Away,
  ) {
    this.picture = new EmailStill(env, () => this.look());
  }

  /** The picture stands there: Gmail's column stays on show for it, whatever Gmail has in it (stage.ts). Not for a user who has gone on to another email: the picture goes in this very step (`look`), and what is behind it would be seen. */
  get on(): boolean {
    return this.picture.on && this.at.open() === this.id;
  }

  /** Gmail is about to leave the email that is up. */
  begin(): void {
    this.stop();
    this.picture.show({ asRead: true });
    this.id = this.picture.on ? this.at.open() : null;
  }

  /** The page was laid out for how things stand now. */
  look(): void {
    if (this.id === null) return;
    if (this.at.open() !== this.id) return this.stop();
    if (this.at.away() || this.at.showing() !== this.id) return this.picture.waits();
    if (this.picture.gives()) this.stop();
  }

  stop(): void {
    this.id = null;
    this.picture.drop();
  }
}
