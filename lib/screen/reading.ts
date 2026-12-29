/**
 * Reading one email after the other by the keys (j and k, the arrows down
 * and up beside our list), and going through the one that is up (Space, the
 * arrows where it is up alone).
 *
 * - A step beside our list is a motion: the cursor glides to its new row, and
 *   once the next email can be read it rises in as the one that was up goes out.
 *   At the first and the last row the email only gives a little. (Where Gmail
 *   has more of the list than was read, the last one is no end, nor is an
 *   email whose place in the list is not known: Core.onward.)
 * - The place of the email is never empty, and never has another one in it than
 *   the one the user is on or comes from. Whatever way they go on, by a step, by
 *   a click, by e, d and the other keys that take the email out of the list, or
 *   by something else that took it out (a label, one of Gmail's own buttons,
 *   the user's Undo): the one that was up stays there, in full, until the next one
 *   can be read. After LONG_MS it goes pale, once, and stays so: the cursor
 *   has been on another row for that long. (That is counted from the step that left it, and
 *   not from the last one, or a steady walk would never come to it.) What is seen of it is a
 *   still picture (lib/engine/emailStill.ts), for Gmail may leave its reader at
 *   once, or show one there that the user has gone on from by then.
 * - It can be read once its text is laid out, and a frame with it was painted. Gmail
 *   has the head of an email up 40 to 100ms after the key, where it has loaded it, and its text
 *   75 to 130ms later, in a frame it holds up for 70 to 120ms (live 2026-12-29, every step).
 *   (The motion went by the head once. It ran in front of an email without text, behind which the
 *   one of before was gone already: an empty place at every step.) Where no text comes it is seen after TEXT_MS as it is.
 * - Quick steps, a key held down or pressed again within 150ms, move the
 *   cursor without a glide; the email goes by the same rules as ever. A step in the
 *   middle of the motion goes on from what is seen: of the two emails the one there is more of
 *   stays, and is there in full again. A click on another row moves nothing: the next one
 *   just shows. Nor does an email that is up alone, and nobody who asked the browser for less motion sees any.
 * - The same goes for every way on from an email Gmail has left for a moment
 *   by itself (a trip: stay.ts): its picture stands there already.
 * - Back at the email they went on from before the next one was there (j, and k
 *   behind it; k, and e on the one above), the user has it at once: its picture
 *   still stands there, and is there in full again if it went pale. Gmail may be on its way to the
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
 */
import type { Core } from '../core/core';
import type { ThreadId } from '../core/types';
import { EmailMotion, type Way } from '../engine/emailMotion';
import { EmailScroll } from '../engine/emailScroll';
import { EmailStill, STILL_ID } from '../engine/emailStill';
import type { Env } from '../engine/env';
import { textUp, turningIn } from '../engine/reader';
import { maySlide } from '../engine/slides';
import type { List } from './list';

/** Steps this close to each other are a run, and the keys rest once so long has gone by without one, ms. */
export const QUICK_MS = 150;
/** No frame is painted (a tab nobody looks at): Gmail is asked all the same after this long, ms. */
const NO_FRAME_MS = 80;
/** Gmail may not leave the email that is up yet: it is asked again after this long, ms. */
const ASK_MS = 50;

/** The email the user has gone on from stays in full for so long, ms. (With e the next one comes after some 400 on real Gmail: it is not to go pale each time.) */
export const LONG_MS = 450;
/** The text of the next one is waited for no longer than this, ms. */
export const TEXT_MS = 700;
/** It is looked for this often, ms. */
const LOOK_MS = 15;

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
  /** The email the picture is of. */
  private of: ThreadId | null = null;
  /** The user has gone on from that one: its picture is on its way to pale, or pale by now. `stop`: it is to stay in full. */
  private leaves: { pale: boolean; stop: () => void } | null = null;
  /** The next one is up, and its text is waited for. `seen`: a frame with it was painted. `leaving`: Gmail was on its way from it by then. */
  private comes: { since: number; seen: boolean; leaving: boolean; stop: () => void } | null = null;
  /** The email of the picture that is on its way out. */
  private before: ThreadId | null = null;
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
    const slides = (this.at.beside() || this.left !== null) && maySlide(env.doc);
    const moves = slides && !run;
    const to = core.beyond(way);
    if (to === null) {
      if (core.onward(way)) return;
      return moves && !this.left ? this.motion.nudge(way) : undefined;
    }
    this.wait?.();
    this.wait = null;
    this.goes(core.view.open, to, way, slides);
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
    const stands = this.at.stands?.() ?? null;
    const up = this.at.showing();
    if (stands) {
      this.picture.adopt(stands);
      this.of = was;
      this.stays();
    } else if (!this.picture.on) {
      // (None is up yet: nothing has to stay.)
      if (up === null || !this.at.beside()) return;
      this.takes(up);
    }
    this.left = { way, to };
    this.anew();
    this.settled = !(motion && maySlide(this.env.doc));
    this.picture.lives(this.of === to);
    this.scroll.leaves(true);
    if (this.of === to) {
      const { parts } = this.picture;
      if (this.leaves?.pale) this.motion.full(parts, this.motion.now(parts));
      this.stays();
    } else if (!this.leaves) {
      const leaves = { pale: false, stop: () => {} };
      leaves.stop = this.env.after(LONG_MS, () => {
        leaves.pale = true;
        this.motion.dim(this.picture.parts);
      });
      this.leaves = leaves;
    }
  }

  /** A picture of the email that is up takes its place. In the middle of a motion it is one of what more is seen of, and goes on from there. */
  private takes(up: ThreadId): void {
    const now = this.motion.now();
    const older = now && this.picture.stays(now.seen, (parts) => this.motion.now(parts));
    if (!older) this.picture.show({ asRead: true });
    this.of = older ? this.before : up;
    const from = older ?? now;
    this.motion.full(this.picture.parts, from && from.seen < 1 ? from : null);
  }

  /** The email of the picture is the one the user is on. */
  private stays(): void {
    this.leaves?.stop();
    this.leaves = null;
  }

  /** The email that is up can be read. If not, it is looked at again (`look`) as soon as it may be. */
  private readable(leaving: boolean): boolean {
    const { env } = this;
    const comes = (this.comes ??= { since: env.now(), seen: false, leaving, stop: () => {} });
    if (comes.seen || env.now() - comes.since >= TEXT_MS) return true;
    comes.stop();
    comes.stop = textUp(env.doc)
      ? this.painted(() => {
          comes.seen = true;
          this.look();
        })
      : env.after(LOOK_MS, () => this.look());
    return false;
  }

  /** Nothing more is waited for: another email is up, or asked for. */
  private anew(): void {
    this.comes?.stop();
    this.comes = null;
  }

  /** A picture stands in the email's place, whatever Gmail's reader shows behind it. */
  get pictured(): boolean {
    return this.picture.on;
  }

  /** Nothing moves, and what is up shows. */
  private still(): void {
    this.left = this.of = null;
    this.stays();
    this.anew();
    this.settled = false;
    this.scroll.leaves(false);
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
      if (this.stayed !== up) this.scroll.anew(up, this.picture.on ? this.of : null);
      this.picture.waits();
      this.anew();
    }
    if (up === open) this.stayed = up;
    // (One the user has gone on from by now stays out of sight as well: the next one is on its way.)
    if (!this.left || up !== open) return;
    const { way } = this.left;
    // (The user is back at it, and sees the picture of it. That goes once the email stands there just so.)
    if (this.picture.on && this.of === open) {
      if ((other || this.picture.giving || !this.at.moving()) && this.picture.gives()) this.still();
    } else if (this.picture.on && !this.readable(!other && this.at.moving())) {
      // (Its head is there and its text is not: the one of before is what can be read.)
    } else {
      // (It came up as they had gone on from it, and Gmail is on its way from it now: a picture of it comes in, and stays until it is there again.)
      const leaving = this.comes?.leaving === true && this.at.moving();
      const { of } = this;
      const moves = !this.settled && maySlide(this.env.doc);
      const old = moves ? this.picture.hand() : null;
      const parts = old && turningIn(old);
      // (Read before anything is stilled: one that is still going pale is as pale as it was to be from then on.)
      const from = parts && this.motion.now(parts);
      const next = leaving ? this.picture.show({ live: true }) : undefined;
      if (!leaving) this.still();
      else {
        this.of = open;
        this.stays();
      }
      if (!old || !parts) return;
      this.before = of;
      const { gone, over } = this.motion.swap(way, parts, from, next);
      this.picture.goesOut(old, gone, over);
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
    if (!this.leaves && this.env.doc.getElementById(STILL_ID)) this.scroll.page(way);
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
