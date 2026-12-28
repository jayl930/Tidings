/**
 * Mail nobody has seen is not read. Gmail marks as read whatever comes up in
 * its reader, and an email the user asked for can come up when they have gone
 * on already: e brings up the next one, a second e takes that away while Gmail
 * is still loading it, and Gmail has it up all the same, to be told that it is
 * archived. A still picture of the one before stands over it for that long
 * (reading.ts). Five archived like that were read, and nobody had seen them:
 * the mark that would have told the user so was gone.
 *
 * So here it is said when an email was seen. What came up unread the core
 * writes down (Core.cameUp), its row shows it as unread until then, and what
 * was gone on from before that is unread again in Gmail too, when it costs
 * nobody anything ("Mail nobody has seen" in lib/core/runner.ts).
 *
 * Seen is:
 * - what was on show for 0.3s, counted from the first frame that was painted
 *   with it in its place: Gmail's reader has it up, it is the email the user is
 *   on, and no picture stands over it. (One that comes in after a step rises
 *   for the first of that time.) A tab nobody looks at paints no frame: what
 *   comes up there is seen once the tab is on show again.
 * - before that, what the user does something in: they answer it, give it a
 *   star or a label, scroll in it, click in it. A key that takes it away, or
 *   goes on from it, is no such thing, and neither is Gmail's own Back button,
 *   which stands over the email where that has the page to itself.
 *
 * The email a tab was opened on is seen as its picture already
 * (lib/engine/firstEmail.ts), and so is one that is opened once more right
 * after it was closed (reopen.ts).
 *
 * An email that has the page to itself goes by the same rule.
 */
import type { Core } from '../core/core';
import type { ThreadId } from '../core/types';
import type { Env } from '../engine/env';
import { typing } from '../engine/popups';
import { isOurs } from '../engine/press';
import { CARD } from '../engine/reader';
import { keyOf } from './key';

/** So long an email is on show before it counts as read, ms. */
export const SEEN_MS = 300;
/** So many frames at most it is waited for that a picture goes from over the email. (Whoever takes it away does not say so. It stands there for 2.5s at most.) */
const FRAMES = 240;
/** The keys that are about the email and leave it where it is: an answer, a star, a label, the menus, a page on, the next message in it. */
const ABOUT = /^[rafslbvnpi ]$|^Page(Up|Down)$/;
/** And where it is up alone, with no list beside it to go through. */
const ALONE = /^Arrow(Up|Down)$/;
/** Gmail's button that leads back to the list. It is in the same card as the email. */
const BACK = '[act="19"]';
const HANDS = ['keydown', 'mousedown', 'wheel', 'touchmove'] as const;

/** What this goes by. */
export interface Shows {
  /** The email the user has before them at this moment, itself or as its own picture. */
  email(): ThreadId | null;
  /** It has the page to itself. */
  alone(): boolean;
}

export class Unseen {
  /** The email on show, and since when a frame with it is painted. */
  private id: ThreadId | null = null;
  private since: number | null = null;
  private frame: (() => void) | null = null;
  private left = 0;
  private timer: (() => void) | null = null;

  constructor(
    private env: Pick<Env, 'doc' | 'now' | 'after' | 'frame'>,
    private core: Core,
    private at: Shows,
  ) {
    core.unseen = new Set();
    // (Before the keys' own listener, which keeps the event from everyone after it.)
    for (const type of HANDS) env.doc.defaultView?.addEventListener(type, this.hand, { capture: true, passive: true });
  }

  /** The page was laid out for how things stand now. */
  look(): void {
    this.left = FRAMES;
    this.see();
  }

  /** This one is on show. Another one than before counts from its own first frame. */
  private is(id: ThreadId | null): void {
    if (id === this.id) return;
    this.id = id;
    this.since = null;
    this.timer?.();
    this.timer = null;
  }

  private see(): void {
    this.is(this.at.email());
    if (!this.waits()) return;
    if (this.since !== null) return this.count();
    this.frame ??= this.env.frame(() => {
      this.frame = null;
      const still = this.at.email();
      this.is(still);
      // (It is in its place as this frame is made: this is the first one with it.)
      if (still !== null) this.since ??= this.env.now();
      if (still !== null || this.left-- > 0) this.see();
    });
  }

  /** There is one the user is on that they have not seen. */
  private waits(): boolean {
    const { unseen, view } = this.core;
    const on = view.open ?? view.guest;
    return on !== null && !!unseen?.has(on);
  }

  private count(): void {
    const { id } = this;
    if (id === null || !this.core.unseen?.has(id)) return;
    this.timer ??= this.env.after(this.since! + SEEN_MS - this.env.now(), () => {
      this.timer = null;
      if (this.at.email() === id) this.core.saw(id);
      else this.see();
    });
  }

  private hand = (e: Event): void => {
    const { id } = this;
    if (id === null || this.since === null || !this.core.unseen?.has(id) || isOurs(e) || this.at.email() !== id) return;
    if (e.type === 'keydown' ? this.isAbout(e as KeyboardEvent) : this.isIn(e.target as Element | null)) this.core.saw(id);
  };

  private isIn(el: Element | null): boolean {
    return !!el?.closest?.(CARD) && !el.closest(BACK);
  }

  private isAbout(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey || typing(this.env.doc, e)) return false;
    const key = keyOf(e);
    return ABOUT.test(key) || (this.at.alone() && ALONE.test(key));
  }

  stop(): void {
    for (const type of HANDS) this.env.doc.defaultView?.removeEventListener(type, this.hand, { capture: true });
    this.frame?.();
    this.timer?.();
    this.frame = this.timer = null;
    this.core.unseen = null;
  }
}
