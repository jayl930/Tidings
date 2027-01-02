/**
 * The place the user reads at in the email that is up is theirs for as long
 * as that email is up. Gmail builds it anew under their eyes (its own Undo, a
 * trip, a label: new elements for the head, the messages, the text), more than
 * once at times, and is at its top each time: read 200px down, it stood at 0
 * for good 160 to 340ms after a z (live round 23).
 *
 * - A place is where the text the user sees first stands, not how far the
 *   email is scrolled. What stands above the text comes some 50ms after it, 88px
 *   high: until then the email is scrolled by so much less, and nothing the
 *   user sees moves. At its top an email cannot be scrolled by less: there the
 *   text keeps that much room above it, for LATE_MS at the most.
 * - Which text is not enough: the pictures in it get their height after it is
 *   there, one by one, and all below them stands too high until then (304px, live
 *   round 26). So it is the line the user reads that stays (line.ts), and while
 *   that is not where it was in its message the email is held for LONG_MS.
 * - It is put right before the frame is painted. Tried in Chromium
 *   (e2e/v2-rebuilt.mjs keeps trying it): a MutationObserver is in time for
 *   whatever is done in a script; a ResizeObserver for whatever comes out of
 *   the layout, where an element is only hidden or gets shorter; a scroll event
 *   for a script that scrolls, but not for a place cut short by the layout: of
 *   that it tells a frame late. So all three are heard.
 * - Which boxes are asked for their size: all that the place of the text hangs
 *   on (`boxesAt`). The one child of the part that scrolls does not tell: it is
 *   564 to 7100px shorter than what is in it, and stays as high as it is
 *   whatever happens to that (live round 24). Which box in there is the first
 *   that is as high as what it holds is not known.
 * - It costs next to nothing where nothing falls: at a change to the page it is
 *   asked whether four elements are still there, and nothing is measured.
 * - Whatever scrolls the email with nothing built anew is somebody's will: the
 *   wheel, the scroll bar, a key of ours or of Gmail's, the search in the page. That
 *   is the place from then on. So is what Gmail scrolls it by where a label put on
 *   makes the head higher, by 28px: the text stays where it is seen (live round 24). After Gmail built the email anew only the
 *   user's hand is (SETTLE_MS), for Gmail scrolls it too then.
 * - A hand that only leads down (Space, the wheel that way) sends nobody up: an
 *   email at its top half a second after a Space is there by Gmail's doing, like
 *   any other time. (Counted as the user's for a second, the place was lost where
 *   z came right behind the Space: 751px to 0, live round 25, both quick runs of
 *   it and none of the slow ones.)
 * - An email that has just come up is scrolled by Gmail, to its first unread message, while
 *   it is still being built. Until the user has touched it, or OPENING_MS
 *   have gone by, its place is Gmail's affair.
 * - While a picture stands over the email (emailStill.ts) that is what the user
 *   sees and scrolls: the place is the one in the picture. The email is put
 *   there by whoever takes the picture away (giveWay.ts), and stays there after that.
 *   But not a picture of the email before, which stands there until the text of this one
 *   can be read (lib/screen/reading.ts): the place in that is none in this one.
 *
 * A reply that comes in goes to the end, and moves nothing. Who says that another email is
 * up, and scrolls by the keys: emailScroll.ts.
 */
import type { ThreadId } from '../core/types';
import type { Env } from './env';
import { boxOf, foundOf, known, linesAt, type Line } from './line';
import { isOurs } from './press';
import { CARD, edgeOf, hasNone, inScroller, scrollerAt, scrollerOf, scrollsIn, shownOff, STILL_ID } from './reader';

/** So long after Gmail last built the email anew it is kept in its place, ms, and so long its text is waited for. */
export const SETTLE_MS = 1_000;
export const WAIT_MS = 5_000;
/** The same as long as the line stands elsewhere in its message than it did: a picture above it is still to come, ms. */
export const LONG_MS = 2_500;
/** So long the room for what stands above the text is kept, ms (it came 52 to 75ms after it, live round 23). */
export const LATE_MS = 150;
/** So long after it came up Gmail scrolls an email as it likes, ms. */
export const OPENING_MS = 1_500;
/** Gmail scrolled it to its top, and built it anew within so long: one thing, ms. */
const PRIOR_MS = 300;
/** After the user's hand it is them who made the email shorter, ms. */
const HAND_MS = 500;
/** This much further up or down is the same place, px. */
const NEAR = 1;
/** The text of a message, as Gmail marks it, and the message it is in. */
const TEXT = 'div.a3s';
const MESSAGE = '[data-legacy-message-id]';
/** The keys that scroll an email, or go from message to message in it. */
const SCROLLS = /^(PageUp|PageDown|Home|End|ArrowUp|ArrowDown| |n|p)$/;
export const HANDS = ['wheel', 'touchmove', 'mousedown', 'keydown'] as const;
/** One of those can scroll an email, going by what it is. */
export const byHand = (e: Event): boolean => e.type !== 'keydown' || SCROLLS.test((e as KeyboardEvent).key);
/** Down is the only way it can go by that. */
const DOWN = /^(PageDown|End|ArrowDown|n)$/;
export const isDown = (e: Event): boolean => (e.type === 'wheel' ? (e as WheelEvent).deltaY > 0 : e.type === 'keydown' && (DOWN.test((e as KeyboardEvent).key) || ((e as KeyboardEvent).key === ' ' && !(e as KeyboardEvent).shiftKey)));

interface Place {
  /** So far the email is scrolled, px. */
  down: number;
  /** The text the user sees first: the how manyth it is, and its message. Null: there is no text. */
  text: { nth: number; of: string | null; /** So far from the start of the email it stands, px. */ at: number } | null;
  /** The line in it the user sees first, and those behind it where that is a picture; so far below the start of the text each stands, px. */
  lines: (Line & { below: number })[];
}

/** Where the email in `el` begins, px down the window. (While it rises into its place it is drawn elsewhere than it stands.) */
const startOf = (el: HTMLElement): number => edgeOf(el) - el.scrollTop + shownOff(el).down;
const messageOf = (text: Element): string | null => text.closest(MESSAGE)?.getAttribute('data-legacy-message-id') ?? null;

/** Where the user is in what `el` scrolls. */
function placeIn(el: HTMLElement): Place {
  const down = el.scrollTop;
  const texts = [...el.querySelectorAll<HTMLElement>(TEXT)];
  const start = startOf(el);
  const first = texts.findIndex((t) => t.getBoundingClientRect().bottom - start > down);
  const nth = first < 0 ? texts.length - 1 : first;
  const text = texts[nth];
  // (Hidden, it stands nowhere: an attachment alone.)
  if (!text || hasNone(text)) return { down, text: null, lines: [] };
  const { top } = text.getBoundingClientRect();
  const lines = linesAt(text, start + down, start + down + el.clientHeight);
  return { down, text: { nth, of: messageOf(text), at: top - start }, lines: lines.map((at) => ({ ...known(text, at), below: boxOf(at)!.top - top })) };
}

/** So much further down in its text than it was that line stands now, px, and whether a picture is still to come in what the user sees first. (`room`: the text has so much above it, within itself.) */
function lineOff(text: Element, { lines }: Place, room: number): { off: number; late: boolean } {
  const { line, at, late } = foundOf(text, lines);
  return { off: at ? boxOf(at)!.top - text.getBoundingClientRect().top - room - line!.below : 0, late };
}

/** The text that place goes by. */
function textAt(el: HTMLElement, { text }: Place): HTMLElement | null {
  if (!text) return null;
  const all = [...el.querySelectorAll<HTMLElement>(TEXT)];
  const its = all[text.nth];
  if (text.of === null || (its && messageOf(its) === text.of)) return its ?? null;
  return all.find((t) => messageOf(t) === text.of) ?? null;
}

/**
 * What the place of the text hangs on: every box on the way from it up to what scrolls the email, and all that stands beside
 * one of them. One of those is another size as soon as anything in the email is.
 */
function boxesAt(el: HTMLElement, text: Element | null): Element[] {
  const boxes: Element[] = [];
  for (let at = text ?? el.querySelector('h2.hP'); at && at !== el; at = at.parentElement) boxes.push(...at.parentElement!.children);
  return boxes;
}

export class EmailPlace {
  /** The email the place is in, and since when it is up. */
  private id: ThreadId | null = null;
  private came = 0;
  private place: Place = { down: 0, text: null, lines: [] };
  /** The place before Gmail scrolled away from it with nobody's hand on it. */
  private prior: { place: Place; at: number } | null = null;
  /** What shows whether the email was built anew: they are not on the page any more then. */
  private known: Element[] = [];
  /** Gmail builds the email anew: the last time it did. Null: it stands. */
  private since: number | null = null;
  /** The email is in the place by now. */
  private there = true;
  /** The line is not where it was in its text. */
  private late = false;
  /** The text the user reads is not there. */
  private gone = false;
  /** The user has touched the email since it came up, and when they last did something that can lead up in it, or make it shorter. */
  private theirs = false;
  private touched = -Infinity;
  private pictured = false;
  /** This picture is of the email before. */
  private before: Element | null = null;
  /** The text that has room above it for a moment, and what takes back the word that this is over. */
  private above: { text: HTMLElement; stop: () => void } | null = null;
  /** Gmail's column, which is watched for changes, and what in it is watched for its size. */
  private column: Element | null = null;
  private unwatch: (() => void) | null = null;
  private sized: readonly Element[] = [];
  private unsize: (() => void) | null = null;
  private stops: (() => void)[] = [];
  private doc: Document;

  /** `open`: the email that is being read. */
  constructor(
    private env: Pick<Env, 'doc' | 'now' | 'after' | 'watch' | 'sizes'>,
    private open: () => ThreadId | null,
  ) {
    const doc = (this.doc = env.doc);
    const win = doc.defaultView;
    doc.addEventListener('scroll', this.scrolled, { capture: true, passive: true });
    for (const type of HANDS) win?.addEventListener(type, this.hand, { capture: true, passive: true });
    this.stops.push(
      () => doc.removeEventListener('scroll', this.scrolled, { capture: true }),
      () => HANDS.forEach((type) => win?.removeEventListener(type, this.hand, { capture: true })),
      () => this.unwatch?.(),
      () => this.unsize?.(),
      () => this.room(null, 0),
    );
  }

  /** Another email is up since this moment, and stands as it is to start. `of`: a picture stands over it, of that email: of this one, or of the one before. */
  fresh(id: ThreadId, of: ThreadId | null = null): void {
    const still = of === null ? null : this.doc.getElementById(STILL_ID);
    this.before = of === id ? null : still;
    this.id = id;
    this.came = this.env.now();
    this.theirs = false;
    this.stands();
    // (Back at the email whose picture still stands there: that may go in this very step, and nothing else would tell of it.)
    if (still && of === id) this.picture(still);
  }

  /** The picture the user has of the email they read. (Back at the one before, that one's is it.) */
  private still(): HTMLElement | null {
    const el = this.doc.getElementById(STILL_ID);
    return el === this.before && this.id === this.open() ? null : el;
  }

  /** The user scrolls it, by a key of ours too: from here on it goes by that alone. `down`: that leads down and nowhere else. */
  moved(down = false): void {
    this.theirs = true;
    if (!down) this.touched = this.env.now();
    if (this.since !== null) this.stands();
  }

  private hand = (e: Event): void => {
    if (isOurs(e)) return;
    const at = e.target as Node;
    const its = e.type === 'keydown' ? SCROLLS.test((e as KeyboardEvent).key) : !!scrollerAt(this.doc, at) || this.still()?.contains(at);
    if (its) this.moved(isDown(e));
  };

  private scrolled = (e: Event): void => {
    const still = this.still();
    if (still?.contains(e.target as Node)) return this.picture(still);
    // (Our list scrolls beside the email: that is none of the email's.)
    if (!inScroller(e.target)) return;
    const el = this.up();
    if (!el || e.target !== el || still) return;
    // (Where a script asked for the layout in between, this is told before the size is.)
    if (this.keeps() || this.cut(el)) return this.keep(el);
    const { place } = this;
    const now = this.env.now();
    this.stands();
    if (now - this.touched > SETTLE_MS && this.place.down < place.down) this.prior = { place, at: now };
  };

  /** Something on the page is another than before. `size`: the email came to another size, and the browser has laid it out just now. */
  private changed(size: boolean): void {
    const now = this.env.now();
    if (this.prior && now - this.prior.at > PRIOR_MS) this.prior = null;
    const still = this.still();
    if (still) return void (this.pictured || this.picture(still));
    const anew = this.known.some((el) => !el.isConnected);
    if (!this.pictured && !anew && !size && !this.keeps()) return;
    const el = this.up();
    if (!el) return;
    if (this.pictured) {
      this.pictured = false;
      this.theirs = true;
      this.since = now;
    } else if (anew) {
      if (!this.theirs && now - this.came < OPENING_MS) return this.stands();
      if (this.prior) this.place = this.prior.place;
      this.prior = null;
      this.since = now;
    } else if (!this.keeps() && !this.cut(el)) return this.reads(el);
    this.keep(el);
  }

  /** The email has got too short for the place, and not by the user's hand: what was there is gone. (At another size alone most of the time a picture in it was loaded.) */
  private cut(el: HTMLElement): boolean {
    const now = this.env.now();
    const far = this.place.down - NEAR;
    if (now - this.touched < HAND_MS || el.scrollTop >= far || el.scrollHeight - el.clientHeight >= far) return false;
    this.since = now;
    return true;
  }

  /** The user sees a picture of the email, and reads in that. */
  private picture(still: HTMLElement): void {
    const el = scrollsIn(still);
    this.pictured = !!el;
    if (el) this.place = placeIn(el);
  }

  /** Whatever scrolls the email now but the user is Gmail building it. Not for ever: where its text never came the email stands as it is. */
  private keeps(): boolean {
    if (this.since === null) return false;
    if (this.env.now() - this.since <= (this.there ? SETTLE_MS : WAIT_MS) || (this.late && this.env.now() - this.since <= LONG_MS)) return true;
    this.since = null;
    if (!this.there) this.stands();
    return false;
  }

  /** What scrolls the email the place is in. Null: Gmail has it not up, or the user has gone on from it. */
  private up(): HTMLElement | null {
    if (this.id === null || this.id !== this.open()) return null;
    const el = scrollerOf(this.doc);
    return el?.querySelector('h2.hP')?.getAttribute('data-thread-perm-id') === this.id ? el : null;
  }

  /** The place is where the email is now. */
  private stands(): void {
    this.since = this.prior = null;
    this.pictured = this.gone = this.late = false;
    this.there = true;
    const el = scrollerOf(this.doc);
    if (el) this.reads(el);
  }

  private reads(el: HTMLElement): void {
    this.place = placeIn(el);
    this.know(el);
  }

  private know(el: HTMLElement): void {
    // (A hidden one says no place, but goes like any other.)
    const text = textAt(el, this.place) ?? el.querySelector<HTMLElement>(TEXT);
    this.known = [el, el.querySelector('h2.hP'), text, text?.firstElementChild].filter((x) => !!x);
    // (The pictures stand in the column as well, beside the card.)
    const column = el.closest(CARD)?.parentElement;
    if (column && column !== this.column) {
      this.unwatch?.();
      this.column = column;
      this.unwatch = this.env.watch(column, () => this.changed(false));
    }
    const boxes = boxesAt(el, text);
    if (boxes.length !== this.sized.length || boxes.some((x, i) => x !== this.sized[i])) {
      this.unsize?.();
      this.sized = boxes;
      this.unsize = this.env.sizes(boxes, () => this.changed(true));
    }
  }

  /** The email is in the place again, as far as what is there of it allows. */
  private keep(el: HTMLElement): void {
    const { down, text } = this.place;
    const its = textAt(el, this.place);
    this.there = false;
    if (text && !its) {
      this.gone = true;
      this.known = this.known.filter((x) => x.isConnected);
      return;
    }
    if (this.gone) this.since = this.env.now();
    this.gone = false;
    const { off, late } = its ? lineOff(its, this.place, this.above?.text === its ? parseFloat(its.style.paddingTop) || 0 : 0) : { off: 0, late: false };
    this.late = late || Math.abs(off) > NEAR;
    const want = text ? down + its!.getBoundingClientRect().top - startOf(el) - text.at + off : down;
    const to = down <= 0 ? 0 : Math.max(0, want);
    if (Math.abs(el.scrollTop - to) > NEAR) el.scrollTop = to;
    this.there = Math.abs(el.scrollTop - to) <= NEAR;
    if (its) this.room(its, this.env.now() - this.since! < LATE_MS ? -want : 0);
    this.know(el);
  }

  /** This text has so much room above it, px. (Within itself: where it stands is not another for that.) */
  private room(text: HTMLElement | null, by: number): void {
    const { above } = this;
    if (above && (above.text !== text || by <= NEAR)) {
      above.stop();
      above.text.style.paddingTop = '';
      this.above = null;
    }
    if (!text || by <= NEAR) return;
    this.above ??= { text, stop: this.env.after(LATE_MS, () => this.room(null, 0)) };
    const px = `${Math.round(by)}px`;
    if (text.style.paddingTop !== px) text.style.paddingTop = px;
  }

  stop(): void {
    for (const s of this.stops.splice(0)) s();
  }
}
