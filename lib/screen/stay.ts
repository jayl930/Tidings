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
 * One that stands there already stays for the trip as well (lib/engine/picture.ts). A new
 * one would show the email as it stands behind it, with the text 304px too high, and
 * that was the user's place from then on, 304px more with every trip (live round 26).
 * Where the user goes on to another email meanwhile it stays too, until that is in its
 * place (reading.ts).
 *
 * And Gmail can lose the email with nobody sending it anywhere: one it was sent
 * on from a moment before comes up late, in the place of the one the user has
 * by now (lib/engine/strays.ts). Gmail is sent on again in that very look, and
 * takes 0.14 to 0.19s to have the email back on the stand-in: that long there
 * was an empty place beside our list (e, e and Enter, e2e/v2-wander.mjs on
 * GitHub, 2026-12-27). By then there is nothing left to make a picture of. So
 * one is made as soon as the email is up, for as long as that can happen
 * (`mayLose`: 10s after such a key at the most), and is put there if it does.
 */
import type { ThreadId } from '../core/types';
import type { Taken } from '../engine/emailStill';
import type { Env } from '../engine/env';
import type { Picture } from '../engine/picture';
import { scrollerOf } from '../engine/reader';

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

/** Gmail has an email up before all of it is there: what stands above its text comes some 50ms later (giveWay.ts). A picture made before this long is made once more, ms. */
export const WHOLE_MS = 150;

/** What this goes by. */
export interface Away {
  /** The email being read. */
  open(): ThreadId | null;
  /** The one Gmail's reader has on show. */
  showing(): ThreadId | null;
  /** Gmail may lose it at any moment, for an email it was sent on from. */
  mayLose(): boolean;
}

export class Stay {
  /** The email that is being read, and since when it is up for the user. */
  private read: ThreadId | null = null;
  private since: number | null = null;
  private timer: (() => void) | null = null;
  /** The picture of the email that is up, for when Gmail loses it. */
  private spare: { id: ThreadId; taken: Taken } | null = null;

  /** `rested`: the email has been up for long enough by now. */
  constructor(
    private env: Env,
    private at: Away,
    private picture: Picture,
    private rested: () => void = () => {},
  ) {
    env.doc.addEventListener('scroll', this.scrolled, { capture: true, passive: true });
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
    const of = this.at.open();
    if (of !== null) this.picture.show({ by: 'trip', of }, { asRead: true, live: true });
  }

  /** The page is about to be laid out for how things stand now: an email that Gmail has lost has its picture there in the same step. */
  before(): void {
    const { spare } = this;
    if (!spare || this.picture.on || this.at.open() !== spare.id || this.at.showing() !== null || !this.at.mayLose()) return;
    this.spare = null;
    this.picture.put({ by: 'trip', of: spare.id }, spare.taken);
  }

  /** Made as the email is up, and once more when all of it is there (`whole`). As far down as that is read by the time it is needed. */
  private keeps(open: ThreadId | null, whole = false): void {
    // (Not needed where a picture stands there already.)
    if (open === null || this.picture.on || this.spare?.id !== open || !this.at.mayLose()) this.spare = null;
    if (open !== null && !this.picture.on && !this.spare && this.at.showing() === open && this.at.mayLose()) {
      const taken = this.picture.keep(open);
      this.spare = taken && { id: open, taken };
      if (!taken) return;
      taken.down = scrollerOf(this.env.doc)?.scrollTop ?? 0;
      if (whole) return;
      this.env.after(WHOLE_MS, () => {
        if (this.spare?.taken !== taken) return;
        this.spare = null;
        this.keeps(this.at.open(), true);
      });
    }
  }

  private scrolled = (e: Event): void => {
    const { spare } = this;
    if (spare && this.at.showing() === spare.id && e.target === scrollerOf(this.env.doc)) spare.taken.down = (e.target as HTMLElement).scrollTop;
  };

  /** The page was laid out for how things stand now. */
  look(): void {
    const open = this.at.open();
    this.keeps(open);
    if (open !== this.read) {
      this.read = open;
      this.since = null;
    }
    if (open !== null && this.at.showing() === open) this.since ??= this.env.now();
  }

  /** The screen goes. */
  end(): void {
    this.env.doc.removeEventListener('scroll', this.scrolled, { capture: true });
    this.spare = null;
    this.timer?.();
    this.timer = null;
  }
}
