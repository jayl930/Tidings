/**
 * Gmail's own Undo, pressed for another mail, has Gmail build the email that is
 * up anew, 160 to 340ms after the press. One frame is painted without any text in
 * that email, 5 times of 5, and where it was read 200px down one more with the text
 * 200px off, 3 times of 5 (z z beside an email, live round 24): a blink, right in
 * front of whoever reads. The place itself is found again (emailPlace.ts),
 * but there is no place in an email without text.
 *
 * So a still picture of the email (emailStill.ts) is made as that Undo is
 * pressed, and kept for DUE_MS. It is put over the email in the very frame in
 * which that loses its text, or is scrolled with nobody's hand on it, and gives way once the
 * text stands there again as in the picture (giveWay.ts) and nothing has
 * been built anew for STANDS_MS. Where nothing happens to the email the picture is never seen.
 *
 * - Three things tell of it in time for the frame, each of what the others do
 *   not (tried in Chromium, see emailPlace.ts): a change to the page, another
 *   size of a text, a scroll.
 * - Built anew is also a message that stands where it was, with a line in it that
 *   does not: Gmail wrote what is in it anew, and the pictures above that line
 *   have no height yet (live round 26: 42px at the top of an email).
 * - What the user scrolls is theirs: the picture is as far down as that. A Space takes
 *   the browser a third of a second and more, and z may be pressed in the middle of it, or
 *   right before it: so their hands are heard all along, and ahead of our keys, and the
 *   email is on its way by them for as long as it goes on that way.
 * - Not where the Undo is about the email that is up: its labels are others after
 *   it, and a picture would show the old ones.
 * - Nor for an Undo the user presses in Gmail's notice themselves: which mail that is about
 *   is not known here in time.
 * - Gmail may leave the email for good meanwhile, or the user go on from it: the
 *   picture goes at once, or is handed on to whoever sees to that (lib/screen/reading.ts).
 */
import type { ThreadId } from '../core/types';
import { stageOf } from './column';
import { undoLink } from './dom';
import { byHand, HANDS, isDown } from './emailPlace';
import { EmailStill, type Taken } from './emailStill';
import type { Env } from './env';
import { boxOf, lineAt } from './line';
import { isOurs } from './press';
import { CARD, scrollerOf } from './reader';

/** So long after its Undo was pressed Gmail may build the email anew, ms. */
export const DUE_MS = 1_000;
/** So long nothing has changed in the email before it is seen again, ms. */
export const STANDS_MS = 50;
/** So long the picture stands there at most where the text never comes back, ms: longer than it waits for the line the user reads (LATE_MS in giveWay.ts), which is then seen to. */
export const GONE_MS = 2_000;
/** So long after the user's hand it is them who scroll, ms. */
const HAND_MS = 500;
const LOOK_MS = 15;
/** This much further up or down is the same place, px. */
const NEAR = 1;
/** The text of a message, as Gmail marks it. */
const TEXT = 'div.a3s';

/** What this goes by. */
export interface Reads {
  /** The email being read. */
  open(): ThreadId | null;
  /** The one Gmail's reader has on show. */
  showing(): ThreadId | null;
  /** Gmail is being told of a change to this one, or has yet to answer. */
  changes(id: ThreadId): boolean;
}

export class Rebuilt {
  private picture: EmailStill;
  private doc: Document;
  /** The email that may be built anew, and its picture as long as that is not on show. */
  private id: ThreadId | null = null;
  private taken: Taken | null = null;
  /** Its texts, the line the user reads, and where that stood (the first of the texts where there is no line). */
  private texts: Element[] = [];
  private line: Node | null = null;
  private top = 0;
  /** When something in it was last seen to be built anew, and since when the picture stands there. */
  private last = 0;
  private since = 0;
  /** The user's last hand that scrolls, or what still came of it, and whether that leads down alone. */
  private handed = -Infinity;
  private down = false;
  private wait: (() => void) | null = null;
  private stops: (() => void)[] = [];

  constructor(
    private env: Env,
    private at: Reads,
  ) {
    this.doc = env.doc;
    this.picture = new EmailStill(env, () => this.settles());
    this.doc.addEventListener('click', this.pressed, true);
    // (Before the keys' own listener, which keeps the event from everyone after it.)
    for (const type of HANDS) this.doc.defaultView?.addEventListener(type, this.touched, { capture: true, passive: true });
  }

  /** The picture stands there. */
  get on(): boolean {
    return this.picture.on;
  }

  /** The user goes on from the email: the picture is whoever's asks for it. Null: there is none. */
  hand(): HTMLElement | null {
    const el = this.picture.hand();
    this.drop();
    return el;
  }

  private pressed = (e: Event): void => {
    if (!isOurs(e) || !undoLink(this.doc)?.contains(e.target as Node)) return;
    this.drop();
    const id = this.at.open();
    const el = scrollerOf(this.doc);
    if (id === null || !el || this.at.showing() !== id || this.at.changes(id) || stageOf(this.doc) !== 'read-split') return;
    this.taken = this.picture.keep(id);
    if (!this.taken) return;
    this.id = id;
    this.reads(el);
    const { env, doc } = this;
    doc.addEventListener('scroll', this.scrolled, { capture: true, passive: true });
    this.stops.push(
      env.watch(el.closest(CARD)!.parentElement!, () => this.look()),
      env.sizes(this.texts, () => this.look()),
      env.after(DUE_MS, () => void (this.on || this.drop())),
      () => doc.removeEventListener('scroll', this.scrolled, { capture: true }),
    );
  };

  private touched = (e: Event): void => {
    if (isOurs(e) || !byHand(e)) return;
    this.handed = this.env.now();
    this.down = isDown(e);
  };

  private scrolled = (e: Event): void => {
    const el = scrollerOf(this.doc);
    if (this.on || !el || e.target !== el || !this.whole()) return;
    // (The head came to another height, and the browser scrolled by as much: the text stands where it stood.)
    const theirs = this.env.now() - this.handed < HAND_MS && !(this.down && el.scrollTop < (this.taken?.down ?? 0));
    if (theirs) this.handed = this.env.now();
    if (theirs || Math.abs(this.first() - this.top) <= NEAR) return this.reads(el);
    this.apart();
  };

  /** The email is as far down as this, and its text stands there. */
  private reads(el: HTMLElement): void {
    this.texts = [...el.querySelectorAll(TEXT)];
    const edge = el.getBoundingClientRect().top;
    const its = this.texts.find((text) => text.getBoundingClientRect().bottom > edge);
    this.line = its ? lineAt(its, edge) : null;
    this.top = this.first();
    if (this.taken) this.taken.down = el.scrollTop;
  }

  private first(): number {
    const at = this.line ?? this.texts[0];
    return at ? (boxOf(at)?.top ?? NaN) : 0;
  }

  /** The texts are the ones that were there, and laid out. */
  private whole(): boolean {
    return this.texts.every((el) => el.isConnected) && (!this.texts.length || this.texts.some((el) => el.getClientRects().length > 0));
  }

  /** The page changed, or is about to be laid out: an email that has just lost its text has its picture there in the same frame. */
  look(): void {
    if (this.id === null) return;
    // (One that is on show is handed on in this very step, or goes at the next look.)
    if (this.on) return;
    if (this.at.open() !== this.id) return this.drop();
    if (!this.whole() || this.moved()) this.apart();
  }

  /** The line is gone from its text, or stands elsewhere, and nobody has scrolled or had a hand in it. */
  private moved(): boolean {
    const el = scrollerOf(this.doc);
    if (!this.line || !el || !this.taken || this.env.now() - this.handed < HAND_MS || Math.abs(el.scrollTop - this.taken.down) > NEAR) return false;
    return !(Math.abs(this.first() - this.top) <= NEAR);
  }

  private apart(): void {
    const { taken } = this;
    this.taken = null;
    if (!taken) return this.drop();
    this.picture.put(taken, true);
    this.last = this.since = this.env.now();
    this.settles();
  }

  /** The picture goes once the email stands there again. */
  private settles(): void {
    if (!this.on) return;
    const now = this.env.now();
    const el = scrollerOf(this.doc);
    if (this.at.open() !== this.id || now - this.since > GONE_MS) return this.drop();
    const texts = [...(el?.querySelectorAll(TEXT) ?? [])];
    if (!texts.length || texts.length !== this.texts.length || !this.whole()) this.last = now;
    this.texts = texts;
    if (this.at.showing() === this.id && now - this.last >= STANDS_MS) return void (this.picture.gives() && this.drop());
    this.picture.waits();
    this.wait?.();
    this.wait = this.env.after(LOOK_MS, () => this.settles());
  }

  /** Nothing of it is there any more, and nothing is waited for. */
  drop(): void {
    for (const s of this.stops.splice(0)) s();
    this.wait?.();
    this.wait = this.id = this.taken = null;
    this.texts = [];
    this.line = null;
    this.picture.drop();
  }

  /** The screen goes. */
  stop(): void {
    this.doc.removeEventListener('click', this.pressed, true);
    for (const type of HANDS) this.doc.defaultView?.removeEventListener(type, this.touched, { capture: true });
    this.drop();
  }
}
