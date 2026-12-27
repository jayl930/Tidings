/**
 * Reading one email after the other by the keys (j and k, the arrows down
 * and up beside our list), and going through the one that is up (Space, the
 * arrows where it is up alone). As in the structure in use
 * (lib/gmail-dom/readMotion.ts), to the number:
 *
 * - A step beside our list is a motion: the cursor glides to its new row, the
 *   email that is up goes pale, and the next one rises in once Gmail has it.
 *   At the first and the last row the email only gives a little. (Where Gmail
 *   has more of the list than was read, the last one is no end, nor is an
 *   email whose place in the list is not known: Core.onward.)
 * - The place of the email is never empty, and never has another one in it than
 *   the one the user is on or comes from. Whatever way they go on, by a step, by
 *   a click, by e, d and the other keys that take the email out of the list, or
 *   by something else that took it out (a label, one of Gmail's own buttons,
 *   the user's Undo): the one that was up stays there, pale, until the next one
 *   is in its place, however long Gmail takes for that. What is seen of it is a
 *   still picture (lib/engine/emailStill.ts), for Gmail may leave its reader at
 *   once, or show one there that the user has gone on from by then. It goes as
 *   soon as as much is seen of the next one, which rises in behind it from
 *   nothing (SEEN_MS: gone the moment that was there it left the place empty for
 *   a frame), and at once where none comes, or where the next one just shows.
 *   (In the structure in use the email of before is gone 110ms after a step and
 *   back in full after 2.5s. Live one in ten takes 1 to 2.3s, round 25: an empty
 *   place for as long, every day.)
 * - Quick steps, a key held down or pressed again within 150ms, move nothing
 *   but the cursor. Nor does a click on another row: the email of before goes
 *   pale where it is, and the next one just shows. Nor does an email that is up
 *   alone, and nobody who asked the browser for less motion sees any.
 * - The same goes for every way on from an email Gmail has left for a moment
 *   by itself (a trip: stay.ts): its picture stands there already.
 * - Back at the email they went on from before the next one was there (j, and k
 *   behind it; k, and e on the one above), the user has it at once: its picture
 *   still stands there, and is all there again. Gmail may be on its way to the
 *   other one by then, and takes 0.4 to 0.7s to go there and come back. How the
 *   picture gives way to the email then: lib/engine/giveWay.ts. (Of one that came
 *   up behind the picture as they had gone on from it, one is made in that moment.)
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
import { EmailStill, STILL_ID } from '../engine/emailStill';
import type { Env } from '../engine/env';
import { maySlide } from '../engine/slides';
import type { List } from './list';

/** Steps this close to each other are a run, and the keys rest once so long has gone by without one, ms. */
export const QUICK_MS = 150;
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
  /** The user has gone on to this email, that way, and it is not in its place yet. */
  private left: { way: Way; to: ThreadId } | null = null;
  /** The email the picture is of, and which way it went as it went pale (0: it stayed where it is). Null: it is not pale. */
  private of: ThreadId | null = null;
  private pale: Way | 0 | null = null;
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
    const to = core.beyond(way);
    if (to === null) {
      if (core.onward(way)) return;
      return moves && !this.left ? this.motion.nudge(way) : undefined;
    }
    this.wait?.();
    this.wait = null;
    this.goes(core.view.open, to, way, moves);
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
    if (was === null || open === null || open === was) return;
    // (Seen in `look` already, where nobody could say which way it goes.)
    if (this.left?.to === open && this.left.way === way && !this.settled) return;
    this.goes(was, open, way, true);
  }

  /** The user goes on from `was` to `to`: what is up beside our list stays to be seen there until that one is up. `motion`: with one, for whoever wants any. */
  private goes(was: ThreadId, to: ThreadId, way: Way, motion: boolean): void {
    const moves = motion && maySlide(this.env.doc);
    const stands = this.at.stands?.() ?? null;
    const up = this.at.showing();
    if (stands) {
      this.picture.adopt(stands);
      this.of = was;
      this.pale = null;
    } else if (!this.picture.on) {
      // (None is up yet: nothing has to stay.)
      if (up === null || !this.at.beside()) return;
      this.motion.still();
      this.picture.show({ asRead: true });
      this.of = up;
      this.pale = null;
    }
    this.left = { way, to };
    this.settled = !moves;
    const { parts } = this.picture;
    this.picture.lives(this.of === to);
    if (this.of === to) {
      if (this.pale !== null) moves ? this.motion.back(this.pale, parts) : this.motion.full(parts);
      this.pale = null;
    } else if (this.pale === null || (was === this.of && moves && this.pale !== way)) {
      this.pale = moves ? way : 0;
      this.motion.pale(this.pale, parts);
    }
  }

  /** A picture stands in the email's place, whatever Gmail's reader shows behind it. */
  get pictured(): boolean {
    return this.picture.on;
  }

  /** Nothing moves, and what is up shows. */
  private still(): void {
    this.left = this.of = this.pale = null;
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
    if (was !== null && open !== was && this.left?.to !== open) this.wentOn(was, open, had && !this.has(was));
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
    if (this.picture.on && this.of === open) {
      if ((other || this.picture.giving || !this.at.moving()) && this.picture.gives()) this.still();
    } else if (other || !this.at.moving()) {
      const comes = !this.settled && maySlide(this.env.doc);
      // (In the first frames of its way there is nothing to be seen of it: the pale one stands there that long.)
      const pale = comes ? this.picture.hand() : null;
      const over = pale && this.motion.letGo();
      this.still();
      if (comes) this.motion.come(way);
      if (pale && over) this.picture.lingers(pale, SEEN_MS, over);
    } else {
      // (It came up as they had gone on from it, and Gmail is on its way from it now.)
      this.of = open;
      this.pale = null;
      this.motion.come(way, this.picture.show({ live: true }));
    }
  }

  /** They are on this one, and no key of theirs told of it. `gone`: the one before has left the list, whatever took it out (a label, a button of Gmail's). If not it was a click, which moves nothing. */
  private wentOn(was: ThreadId, open: ThreadId, gone: boolean): void {
    const rows = this.core.rows();
    this.goes(was, open, !gone && rows.indexOf(open) < rows.indexOf(was) ? -1 : 1, gone);
  }

  private has(id: ThreadId): boolean {
    return this.core.rows().includes(id);
  }

  /** Space, and Shift+Space: a page on in the email, or back. False: the key is for what it was pressed on. */
  page(way: Way): boolean {
    return this.scroll.page(way);
  }

  /** The same with Gmail away from the email the user reads: its picture is what they read. (Not in one that is on its way out: the key is for the next one, and that is not there yet.) */
  pageStill(way: Way): void {
    if (this.pale === null && this.env.doc.getElementById(STILL_ID)) this.scroll.page(way);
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
