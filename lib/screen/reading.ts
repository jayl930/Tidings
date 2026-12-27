/**
 * Reading one email after the other by the keys (j and k, the arrows down
 * and up beside our list), and going through the one that is up (Space, the
 * arrows where it is up alone). As in the structure in use
 * (lib/gmail-dom/readMotion.ts), to the number:
 *
 * - A step beside our list is a motion: the cursor glides to its new row, the
 *   email that is up fades out, and the next one rises in once Gmail has it.
 *   At the first and the last row the email only gives a little. (Where Gmail
 *   has more of the list than was read, the last one is no end, nor is an
 *   email whose place in the list is not known: Core.onward.)
 * - Quick steps, a key held down or pressed again within 150ms, have none:
 *   the cursor moves with every press, and what is up stays as it is until
 *   the next one is there. Nor has an email that is up alone,
 *   and nobody who asked the browser for less motion sees any.
 * - e, d and the other keys that take the email out of the list bring up the
 *   next one: the same motion goes with it. So it does where something else
 *   took it out (a label, one of Gmail's own buttons, the user's Undo). The
 *   one that left stays there, pale, until the next one is in its place: a
 *   still picture of it (lib/engine/emailStill.ts), for Gmail leaves its
 *   reader at once. It goes as soon as as much is seen of the next one, which
 *   rises in behind it from nothing (SEEN_MS: gone the moment that was there it
 *   left the place empty for a frame), and at once where none comes, or where
 *   the next one just shows.
 * - The same goes for every way on from an email Gmail has left for a moment
 *   by itself (a trip: stay.ts), a step and a click too: its picture stands
 *   there already, and Gmail takes longer for the next one than from an email
 *   that is up (0.8 to 1.3s, live round 23). It would be an empty place for all
 *   that time, or the email of before with the cursor on another one.
 * - Back at the email they went on from while Gmail still has it (j, and k
 *   behind it), the user sees it come in at once, as a still picture
 *   (lib/engine/emailStill.ts): Gmail is on its way to the other one by then,
 *   and takes 0.4 to 0.7s to go there and come back. How the picture gives way
 *   to the email then: lib/engine/giveWay.ts.
 *
 * What Gmail is asked for, and when. Gmail marks as read whatever comes up in
 * its reader, so an email the user only passes by is not to come up:
 * - The first step of a run goes at once. That is right after the first frame
 *   of its motion: Gmail holds the page up for a moment as it opens an email,
 *   and nothing would move before that is over.
 * - So does each quick press after it whose email is read already: nothing
 *   can be marked by that, and to wait would only keep the user waiting. Gmail
 *   is sent on from the one before, which is not waited for (Core.move, and
 *   `overtake` in lib/core/runner.ts).
 * - A quick press onto an unread one waits until the keys rest, for the same
 *   150ms. Then the email under the cursor is asked for, and none of those in
 *   between. (An email Gmail has loaded is up 0.07s after it was asked for,
 *   and Gmail marks it as read by that. What was on show for less than 0.3s is
 *   made unread again, unseen.ts: that is work this spares.)
 * - A key held down asks for nothing as long as it is down, at 30 rows a
 *   second. Let go, it is one press like any other. (Where the browser does
 *   not tell that it was let go: once 150ms have gone by without another
 *   step.)
 * - To the core the email under the cursor is the one being read from the
 *   moment of the step (Core.move). So every other key is about that one, and
 *   none of them is held back.
 *
 * (In the structure in use Gmail opens each of them, and one is marked as
 * read once it was up for 0.3s: lib/gmail-dom/markRead.ts.)
 */
import type { Core } from '../core/core';
import type { ThreadId } from '../core/types';
import { EmailMotion, SEEN_MS, type Way } from '../engine/emailMotion';
import { EmailScroll } from '../engine/emailScroll';
import { EmailStill } from '../engine/emailStill';
import type { Env } from '../engine/env';
import { maySlide } from '../engine/slides';
import type { List } from './list';

/** Steps this close to each other are a run, and the keys rest once so long has gone by without one, ms. */
export const QUICK_MS = 150;
/** So long the next email is waited for with nothing in its place: then the one before is shown again. After a step, and after a key that took the email away, ms. */
export const WAIT_MS = { step: 2500, change: 1200 };
/** No frame is painted (a tab nobody looks at): Gmail is asked all the same after this long, ms. */
const NO_FRAME_MS = 80;
/** Gmail may not leave the email that is up yet: it is asked again after this long, ms. */
const ASK_MS = 50;

/** What the steps go by. */
export interface UpNow {
  /** The email Gmail's reader has on show. */
  showing(): ThreadId | null;
  /** Gmail is on its way to another one, or back to its list. */
  moving(): boolean;
  /** It stands beside our list. */
  beside(): boolean;
  /**
   * Gmail may leave the email that is up, for another one: nothing the user
   * typed under it would be lost. The one question asked before a step has
   * Gmail open another email. As long as the answer is no the email that is
   * up stays, the cursor is on the next one, and it is asked again.
   */
  mayLeave(): boolean;
  /** Gmail is away from the email being read for a moment, and a still picture of it stands there: that is the asker's from now on. Null: nothing of that. */
  stands?(): HTMLElement | null;
}

export class Reading {
  private motion: EmailMotion;
  private scroll: EmailScroll;
  private picture: EmailStill;
  /** When the last step was. */
  private last = -Infinity;
  /** Takes back the word that Gmail is to be asked now. */
  private wait: (() => void) | null = null;
  /** The last step was one of a key that is held down. */
  private held = false;
  /** The email that was up is leaving, or has left, for the next one that way. `late` takes back the word that it is shown again. */
  private left: { way: Way; late: () => void } | null = null;
  /** The picture is of this email, which has left the list, and is pale. */
  private gone: ThreadId | null = null;
  /** The next one just shows. */
  private settled = false;
  /** What Gmail's reader showed at the last look, and the email that was being read. */
  private up: ThreadId | null = null;
  private read: ThreadId | null = null;
  /** That one had a row in our list. */
  private had = false;
  /** The email that came up for the user, and which they have not left since. */
  private stayed: ThreadId | null = null;

  constructor(
    private env: Env,
    private core: Core,
    private list: Pick<List, 'step'>,
    private at: UpNow,
  ) {
    this.motion = new EmailMotion(env.doc);
    this.scroll = new EmailScroll(env, () => core.view.open);
    this.picture = new EmailStill(env, () => this.look());
    // (Before the keys' own listener, which keeps the event from everyone after it.)
    env.doc.defaultView?.addEventListener('keyup', this.letGo, true);
  }

  /** One row down (1) or up, and to its email while one is being read. `again`: the key is held down, and this is one more of it. */
  step(way: Way, again: boolean): void {
    const { core, env } = this;
    if (core.view.open === null) return this.list.step(() => core.move(way), false);
    const now = env.now();
    const run = again || now - this.last < QUICK_MS;
    this.last = now;
    this.held = again;
    const moves = !run && (this.at.beside() || this.left !== null) && maySlide(env.doc);
    if (core.beyond(way) === null) {
      if (core.onward(way)) return;
      return moves && !this.left ? this.motion.nudge(way) : undefined;
    }
    this.wait?.();
    this.wait = null;
    const stands = this.at.stands?.() ?? null;
    if (moves || stands) this.leave(way, WAIT_MS.step, core.view.open, stands);
    else if (this.gone === null) this.still();
    // (Nor does the next one rise in after a run. Until it is there the one that left the list stays.)
    else this.settled = true;
    this.list.step(() => core.move(way, true), moves);
    if (again || (run && this.unread())) this.wait = env.after(QUICK_MS, this.rest);
    else if (moves || run) this.wait = this.painted(this.rest);
    else this.rest();
  }

  /** The key that was held down is up again: the user has come to where they wanted. */
  private letGo = (): void => {
    if (!this.held) return;
    this.held = false;
    if (!this.wait || this.unread()) return;
    this.wait();
    this.wait = this.painted(this.rest);
  };

  /** Up in Gmail's reader, the email the user is on would be marked as read. */
  private unread(): boolean {
    const { open } = this.core.view;
    return open === null || this.core.facts(open)?.unread !== false;
  }

  /** The user is on the email they want: Gmail is asked for it. */
  private rest = (): void => {
    this.wait = null;
    if (this.core.passing && !this.at.mayLeave()) this.wait = this.env.after(ASK_MS, this.rest);
    else this.core.rest();
  };

  /** `fn` runs once what is on the page now was painted. */
  private painted(fn: () => void): () => void {
    const { env } = this;
    let next = env.after(NO_FRAME_MS, () => go());
    const frame = env.frame(() => {
      next();
      next = env.after(0, () => go());
    });
    const go = (): void => {
      frame();
      fn();
    };
    return () => {
      frame();
      next();
    };
  }

  /** The email being read, `was` until now, left the list or went on to another one by a change: that one takes its place, from below or (-1) from above. */
  changed(was: ThreadId | null, way: Way = 1): void {
    const { open } = this.core.view;
    if (was === null || open === null || open === was || !this.at.beside()) return;
    // (Seen in `look` already, where nobody could say which way it goes.)
    if (this.gone === was && this.left?.way === way) return;
    const stands = this.at.stands?.() ?? null;
    this.leave(way, stands ? WAIT_MS.step : WAIT_MS.change, was, stands ?? this.at.showing() === was);
  }

  /** From `was`. `gone`: it has left the list, and is up still; or this picture of it stands in its place. */
  private leave(way: Way, ms: number, was: ThreadId | null, gone: HTMLElement | boolean | null): void {
    if (!gone && !maySlide(this.env.doc)) return;
    this.left?.late();
    // (With none up at all, as after e, there is nothing to show again: the next one comes in whenever it is there.)
    this.left = { way, late: this.env.after(ms, () => void (this.up !== null && this.back())) };
    this.settled = false;
    if (gone) {
      this.motion.still();
      this.motion.pale(way, gone === true ? this.picture.show({ asRead: true }) : this.picture.adopt(gone));
      this.gone = was;
    } else if (this.gone === null) {
      this.picture.drop();
      this.motion.leave(way);
    }
  }

  /** A picture stands in the email's place, whatever Gmail's reader shows behind it. */
  get pictured(): boolean {
    return this.picture.on;
  }

  /** No other email comes: the one that left is shown again. */
  private back(): void {
    this.left?.late();
    this.left = null;
    if (this.picture.on) return this.still();
    this.motion.back();
  }

  /** Nothing moves, and what is up shows. */
  private still(): void {
    this.left?.late();
    this.left = this.gone = null;
    this.settled = false;
    this.picture.drop();
    this.motion.still();
  }

  /** The page was laid out for how things stand now: another email may have come up. */
  look(): void {
    const { open } = this.core.view;
    const { read: was, had } = this;
    this.read = open;
    if (open !== was || !had) this.had = open !== null && this.has(open);
    if (open !== was) this.stayed = null;
    const up = this.at.showing();
    const other = up !== this.up;
    this.up = up;
    if (open === null) return this.still();
    // (Whatever took it out: a key, a label, a button of Gmail's.)
    if (was !== null && open !== was && had && !this.left && !this.has(was)) this.changed(was);
    // (A click on another row, with Gmail away from this one.)
    if (was !== null && open !== was) this.wentOn(was, open);
    if (up === null) return;
    if (other) {
      // (Gmail alone was away from it, or had none up while it built it anew: the user reads on where they were.)
      if (this.stayed !== up) this.scroll.anew(up);
      this.picture.waits();
    }
    if (up === open) this.stayed = up;
    // (One the user has gone on from by now stays out of sight as well: the next one is on its way.)
    if (!this.left || up !== open) return;
    const { way } = this.left;
    // (The user is back at it, and sees the picture of it. That goes once the email stands there just so.)
    if (this.picture.on && this.gone === null) {
      if ((other || this.picture.giving || !this.at.moving()) && this.picture.gives()) this.still();
    } else if (other) {
      const comes = !this.settled && maySlide(this.env.doc);
      // (In the first frames of its way there is nothing to be seen of it: the pale one stands there that long.)
      const pale = comes ? this.picture.hand() : null;
      const over = pale && this.motion.letGo();
      this.still();
      if (comes) this.motion.come(way);
      if (pale && over) this.picture.lingers(pale, SEEN_MS, over);
    } else if (!this.at.moving()) this.back();
    else if (!this.picture.on) this.motion.come(way, this.picture.show());
  }

  /** They are on this one by a way that has no motion: that is as it is, but for a picture that stands there. */
  private wentOn(was: ThreadId, open: ThreadId): void {
    const stands = this.at.stands?.() ?? null;
    const rows = this.core.rows();
    if (stands) this.leave(rows.indexOf(open) < rows.indexOf(was) ? -1 : 1, WAIT_MS.step, was, stands);
  }

  private has(id: ThreadId): boolean {
    return this.core.rows().includes(id);
  }

  /** Space, and Shift+Space: a page on in the email, or back. False: the key is for what it was pressed on. */
  page(way: Way): boolean {
    return this.scroll.page(way);
  }

  /** The arrows in an email that is up alone. */
  arrow(way: Way, again: boolean): boolean {
    return this.scroll.by(way, again);
  }

  stop(): void {
    this.env.doc.defaultView?.removeEventListener('keyup', this.letGo, true);
    this.wait?.();
    this.wait = null;
    this.still();
    this.scroll.stop();
  }
}
