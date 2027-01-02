/**
 * How far the email in Gmail's reader is scrolled: by the keys, and at its
 * start.
 *
 * - Space goes a page down, but for 80px that stay in sight, Shift+Space a
 *   page up. At the end of an email it does nothing more: it does not go on
 *   to the next one. On a button or a link Space is that one's.
 * - The arrows go 96px. Quick presses add up: a smooth scroll that is still
 *   running would go on from where it is, and three presses would move the
 *   email by one.
 * - Gmail's reader shows one email after the other in the same part that
 *   scrolls. Another email starts at its top, not as far down as the one
 *   before was read. Where Gmail itself scrolled to another place in it (to
 *   the first unread message of a long conversation), it stays there.
 * - With Gmail's list in between that part may not scroll at all. The browser
 *   gives it back its old place the moment it scrolls again, and holds the
 *   text where it is while the head comes to its height. So an email read down
 *   to 640, closed, and the next one opened: that stood at 654 (e2e/v2-live-keys.mjs).
 *   A place so near the old one is nobody's choice (LEFT_NEAR).
 * - From then on the place is the user's, whatever Gmail does with that email
 *   (emailPlace.ts).
 */
import type { ThreadId } from '../core/types';
import { EmailPlace } from './emailPlace';
import type { Env } from './env';
import { scrollerAt, scrollerOf, scrollsIn, STILL_ID } from './reader';
import { maySlide } from './slides';

/** One press of an arrow, px. */
export const STEP = 96;
/** What of a page stays in sight, and the least a page is, px. */
export const KEPT = 80;
/** A press this long after the last one, ms, goes by where the email is, not by where it was sent. */
const GOING_MS = 450;
/** An email that comes up this near to where the one before was read stands there by that alone, px: their heads differ by a row or two of labels, 28px each. */
export const LEFT_NEAR = 90;
/** What the browser does something with when Space is pressed on it. */
const PRESSED = 'button, a[href], summary, [role="button"], [role="link"], [role="checkbox"], [role="tab"], [role="option"], [role="menuitem"]';

export class EmailScroll {
  /** Where the arrows sent the email last, and when. */
  private goal: { el: HTMLElement; top: number; at: number } | null = null;
  /** How far the reader was scrolled when it last said so. */
  private stood = 0;
  /** What scrolls the email the user has gone on from. */
  private left: HTMLElement | null = null;
  private doc: Document;
  private place: EmailPlace;

  /** `open`: the email that is being read. */
  constructor(
    private env: Pick<Env, 'doc' | 'now' | 'after' | 'watch' | 'sizes'>,
    open: () => ThreadId | null,
  ) {
    this.doc = env.doc;
    this.place = new EmailPlace(env, open);
    this.doc.addEventListener('scroll', this.heard, { capture: true, passive: true });
  }

  private heard = (e: Event): void => {
    const el = scrollerAt(this.doc, e.target);
    if (el && e.target === el) this.stood = el.scrollTop;
  };

  /** What scrolls what the user sees: the picture of the email, where one stands there while Gmail is away from it (stay.ts). The email is as far down as that after it (giveWay.ts). */
  private seen(): HTMLElement | null {
    const still = this.doc.getElementById(STILL_ID);
    return still ? scrollsIn(still) : scrollerOf(this.doc);
  }

  /** A page down (1) or up. False: Space is for what it is pressed on, or no email is up. */
  page(way: 1 | -1): boolean {
    const el = this.seen();
    if (!el || this.doc.activeElement?.closest(PRESSED)) return false;
    this.place.moved(way > 0);
    el.scrollBy({ top: way * Math.max(KEPT, el.clientHeight - KEPT), behavior: this.smooth() });
    return true;
  }

  /** One press of an arrow down (1) or up. `again`: it is held down. */
  by(way: 1 | -1, again: boolean): boolean {
    const el = this.seen();
    if (!el) return false;
    const now = this.env.now();
    const { goal } = this;
    const going = goal?.el === el && now - goal.at < GOING_MS && Math.abs(el.scrollTop - goal.top) > 1;
    const top = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, (going ? goal.top : el.scrollTop) + way * STEP));
    this.goal = { el, top, at: now };
    this.place.moved(way > 0);
    el.scrollTo({ top, behavior: again ? 'auto' : this.smooth() });
    return true;
  }

  private smooth(): ScrollBehavior {
    return maySlide(this.doc) ? 'smooth' : 'auto';
  }

  /**
   * The user has gone on from the email that is up, and a picture of it stands over it (`is`), or no more. The browser holds
   * the text in its place where a picture above it gets its height, by scrolling, and tells of that a frame later: the next
   * email came up in between, 262px further down than the one before was known to be, and stayed there (v2-late-pictures on
   * GitHub, 2026-12-28; 5 of 408 on the stand-in). Nobody sees it behind the picture, so it is left where it is (back at it, giveWay.ts puts it where the picture is).
   */
  leaves(is: boolean): void {
    this.left?.style.removeProperty('overflow-anchor');
    this.left = is ? scrollerOf(this.doc) : null;
    this.left?.style.setProperty('overflow-anchor', 'none');
  }

  /** Another email is up since this moment, or the same one opened once more: it shows from its top. `of`: the email whose picture stands over it. */
  anew(id: ThreadId, of: ThreadId | null = null): void {
    this.goal = null;
    this.leaves(false);
    const el = scrollerOf(this.doc);
    if (!el) return;
    const at = el.scrollTop;
    // As far down as the email before was, or as far as this one goes where it is shorter: nobody has sent it there.
    const left = (this.stood > 0 && Math.abs(at - this.stood) <= LEFT_NEAR) || (at < this.stood && at >= el.scrollHeight - el.clientHeight - 1);
    if (at > 0 && left) el.scrollTop = 0;
    this.stood = el.scrollTop;
    this.place.fresh(id, of);
  }

  stop(): void {
    this.leaves(false);
    this.place.stop();
    this.doc.removeEventListener('scroll', this.heard, { capture: true });
  }
}
