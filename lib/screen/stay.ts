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
 * They read on in the picture, scroll it, and any key of theirs ends the trip. But
 * they cannot answer in it, nor label by what they see. So Gmail begins with
 * nothing more that waits after ENOUGH_MS (`homeward` in lib/core/runner.ts), and once
 * it has the email up again the picture gives way 1.9s after it came at the latest
 * (giveWay.ts). The email is the user's for AGAIN_MS then, before Gmail leaves it for
 * what is left.
 *
 * The user goes on to another email meanwhile (e, j, a click). Gmail has none
 * up at that moment, or one of those it was sent out for, and the place was
 * empty for as long as the next one took: 0.75 to 1.35s (live round 23). So
 * the picture stays then too, as that of an email that has left does after e:
 * pale, until the next one is in its place. It is handed to whoever sees to
 * that (reading.ts). Where no email is wanted any more it goes at once.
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
import { EmailStill, type Taken } from '../engine/emailStill';
import type { Env } from '../engine/env';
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

/** So long after Gmail left the email it begins with nothing more that waits, ms. One mail takes it 0.3 to 0.7s, and up to 1.6 where the server is slow; the way back 0.3. */
export const ENOUGH_MS = 700;
/** So long the user has the email then, before Gmail leaves it for what is left, ms. (Not as long as one that has just come up: they are reading, and mail that was brought back is still missing on their phone.) */
export const AGAIN_MS = 1_500;

/** Gmail has an email up before all of it is there: what stands above its text comes some 50ms later (giveWay.ts). A picture made before this long is made once more, ms. */
export const WHOLE_MS = 150;

/** What this goes by. */
export interface Away {
  /** The email being read. */
  open(): ThreadId | null;
  /** The one Gmail's reader has on show. */
  showing(): ThreadId | null;
  /** Gmail is away from it still, or on its way back. */
  away(): boolean;
  /** Gmail may lose it at any moment, for an email it was sent on from. */
  mayLose(): boolean;
}

export class Stay {
  private picture: EmailStill;
  private id: ThreadId | null = null;
  /** The email that is being read, and since when it is up for the user. */
  private read: ThreadId | null = null;
  private since: number | null = null;
  private timer: (() => void) | null = null;
  /** Takes back the word that Gmail was away for long enough. */
  private word: (() => void) | null = null;
  /** The picture of the email that is up, for when Gmail loses it. */
  private spare: { id: ThreadId; taken: Taken } | null = null;

  /** `rested`: the email has been up for long enough by now. `homeward`: Gmail was away from it for long enough. */
  constructor(
    private env: Env,
    private at: Away,
    private rested: () => void = () => {},
    private homeward: () => void = () => {},
  ) {
    this.picture = new EmailStill(env, () => this.look());
    env.doc.addEventListener('scroll', this.scrolled, { capture: true, passive: true });
  }

  /** The picture stands there: Gmail's column stays on show for it, whatever Gmail has in it (stage.ts). */
  get on(): boolean {
    return this.picture.on;
  }

  /** The user goes on from the email: the picture is whoever's asks for it, and stands there until they take it away. Null: there is none, for Gmail is not away. */
  hand(): HTMLElement | null {
    this.id = null;
    this.quiet();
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
    this.since = null;
    if (this.id !== null) this.word = this.env.after(ENOUGH_MS, () => this.homeward());
  }

  /** Gmail is back, or the user went on. */
  private quiet(): void {
    this.word?.();
    this.word = null;
  }

  /** The page is about to be laid out for how things stand now: an email that Gmail has lost has its picture there in the same step. */
  before(): void {
    const { spare } = this;
    if (!spare || this.id !== null || this.at.open() !== spare.id || this.at.showing() !== null || !this.at.mayLose()) return;
    this.spare = null;
    this.picture.put(spare.taken, true);
    if (this.picture.on) this.id = spare.id;
  }

  /** Made as the email is up, and once more when all of it is there (`whole`). As far down as that is read by the time it is needed. */
  private keeps(open: ThreadId | null, whole = false): void {
    // (Of one they went on from it is not needed: whoever saw to that has a picture of its own.)
    if (open === null || this.id !== null || this.spare?.id !== open || !this.at.mayLose()) this.spare = null;
    if (open !== null && this.id === null && !this.spare && this.at.showing() === open && this.at.mayLose()) {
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
    // (Not from behind the picture on: they have it again once that is gone.)
    if (open !== null && this.id === null && this.at.showing() === open) this.since ??= this.env.now();
    if (this.id === null) return;
    if (this.at.open() !== this.id) return this.stop();
    if (this.at.away() || this.at.showing() !== this.id) return this.picture.waits();
    if (!this.picture.gives()) return;
    this.stop();
    this.since = this.env.now() - REST_MS + AGAIN_MS;
  }

  stop(): void {
    this.id = null;
    this.quiet();
    this.picture.drop();
  }

  /** The screen goes. */
  end(): void {
    this.env.doc.removeEventListener('scroll', this.scrolled, { capture: true });
    this.spare = null;
    this.timer?.();
    this.timer = null;
    this.stop();
  }
}
