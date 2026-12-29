/**
 * A still picture of the email that is up beside our list, for a moment in
 * which Gmail's reader has another one, or none:
 * - The user went on from it and is back at once (j, and k behind it), and
 *   Gmail was already on its way. It goes to the other email all the same and
 *   comes back from there, 0.4 to 0.7s on the stand-in, and that long the
 *   place was empty where the email had been a moment ago (e2e/v2-hammer.mjs,
 *   seed 3).
 * - The user went on from it, and the next one is still to come. After e
 *   Gmail leaves it by itself after 0.13s, and the next one takes 0.2s and
 *   more: the place was empty for 0.5 to 0.9s (live 2026-12-26).
 * - It was closed, and is opened again in the next moment (lib/screen/reopen.ts).
 * When which one shows: lib/screen/reading.ts.
 *
 * - It is a copy of the card Gmail's reader stands on, made while the email
 *   is still in it, and lies over that card, in Gmail's column: so Gmail's
 *   own style sheet draws it, and ours for the reader (reader.ts). It goes
 *   where the column goes and is as wide as that is.
 * - It has nothing Gmail's code or ours could find it by: no id, no role of a
 *   view, no conversation id, no number of a button. What those rules did for
 *   the look (what is hidden, how far in the email starts) is written on it.
 * - Its pictures are loaded anew, and may be later than it is: each has the size it
 *   had in the email until then, or all below it stood too high.
 * - It shows the email from its top, where Gmail opens it again, or as far
 *   down as it is read (`asRead`): where it is on its way out, or comes back
 *   to that place.
 * - Once the email is there again it gives way to it, and nothing moves
 *   (giveWay.ts). It scrolls like the email until then.
 * - Another email takes its place: that one rises in as the picture goes out
 *   over it (`goesOut`), and the card of the picture is clear for that, so that
 *   both are seen. It goes when it is out of sight, by its own motion and by no
 *   clock: Gmail holds the page up for 70 to 120ms as it builds an email (live
 *   2026-12-29), a clock runs out in that, and the place was empty until the next
 *   frame. It has another id by then: whoever asks for the picture of the email
 *   that is read finds none, and the place the user reads at is that in the
 *   next one (emailPlace.ts).
 * - It is no email: a press on it does nothing, and does not reach what lies
 *   behind it, which is another email at that moment, or Gmail's list. But
 *   where it is of the very email the user is reading (`live`) its links open,
 *   its text can be selected, and what else is pressed there is pressed in the
 *   email itself as soon as that is there again (stillHands.ts).
 */
import type { ThreadId } from '../core/types';
import type { Env } from './env';
import { GiveWay } from './giveWay';
import { LAST_ID } from './dom';
import { foundIn, type Pressed } from './heldPress';
import { pressLate } from './press';
import { BAR, CARD, STILL_ID, scrollsIn, turningIn } from './reader';
import { StillHands } from './stillHands';

export { STILL_ID };

/** What Gmail's code, or ours, finds things by. */
const FOUND_BY = /^(id|act|gh|tabindex|jsaction|jscontroller|jsname|jslog|data-.*)$/;
/** What would run, or be loaded anew. */
const LOADS = /^(script|iframe|object|embed|video|audio)$/i;

/** A part of the email, copied whole: all that comes off. */
function bare(el: HTMLElement): void {
  for (const x of [el, ...el.querySelectorAll('*')]) {
    if (LOADS.test(x.tagName)) x.remove();
    else for (const name of x.getAttributeNames()) if (FOUND_BY.test(name)) x.removeAttribute(name);
  }
}

/** A picture that is not on the page yet. */
export interface Taken {
  copy: HTMLElement;
  /** The parts that were copied whole, as they are in the email: `bare` is still to go over them. */
  rough: HTMLElement[];
  /** The pictures in it, and how large each is in the email, px. */
  sizes: (readonly [img: HTMLImageElement, width: number, height: number])[];
  down: number;
}
/** Something is being written in it: a picture would show old words. (What is not laid out is not in the picture either: Gmail may have such a box ready somewhere in the card.) */
const WRITES = '[contenteditable="true"], textarea';
const writtenIn = (card: Element | null): boolean => [...(card?.querySelectorAll(WRITES) ?? [])].some((el) => el.getClientRects().length > 0);

/** The picture on its way out: what is pressed goes through it, and what is behind it is seen. */
const OUT_OF_THE_WAY = [['pointer-events', 'none'], ['background', 'none']] as const;

/**
 * All of the picture that stands still while the email in it goes out: the card, and every box from there down to what moves.
 * Gmail has what scrolls the email white by itself, not the card alone. Left at that it hid the next email until the picture
 * was gone: that one was there all at once, 0.12s late, after a pane with a fifth of the text in it (live 2026-12-29, by the
 * frames that were drawn).
 */
function standing(still: HTMLElement): HTMLElement[] {
  const all = new Set([still]);
  for (const part of turningIn(still)) for (let el = part.parentElement; el && el !== still; el = el.parentElement) all.add(el);
  return [...all];
}

/** Since when each picture stands there. (It may be handed on, and is the same one to the user.) */
const came = new WeakMap<HTMLElement, number>();

export class EmailStill {
  private el: HTMLElement | null = null;
  private doc: Document;
  private way: GiveWay;
  private hands: StillHands;
  /** The pictures of the email that is being copied. */
  private sized: Taken['sizes'] = [];
  /** Takes away the picture that is on its way out, nobody's any more. */
  private last: (() => void) | null = null;
  /** Ends its motion. */
  private stop: () => void = () => {};

  /** `again`: the email is up again, and it is to be asked once more whether the picture can go (`gives`). */
  constructor(private env: Pick<Env, 'doc' | 'now' | 'after'>, again: () => void) {
    this.doc = env.doc;
    this.way = new GiveWay(env, again);
    this.hands = new StillHands(env.doc, again);
  }

  /** It is on show. */
  get on(): boolean {
    return this.el !== null;
  }

  /**
   * The email that is up now stays to be seen, whatever Gmail's reader comes to show. Returns what of the picture is to
   * move as the email would. `apart`: Gmail's column is out of sight, and the picture stands by itself at that place in
   * the window. `asRead`: as far down as the email is scrolled.
   * `live`: the user goes on reading it.
   */
  show({ apart = false, asRead = false, live = false } = {}): HTMLElement[] {
    this.drop();
    const taken = this.take(apart, asRead);
    return taken ? this.put(taken, live) : [];
  }

  /** The picture of the email `id`, for later: Gmail's reader has it up at this moment. Null: it has not, or something is written there. (Quick: it is made at a key, and mostly for nothing. What takes time is done by `put`.) */
  keep(id: ThreadId): Taken | null {
    const up = this.doc.querySelector('div[role="main"] h2.hP');
    return up?.getAttribute('data-thread-perm-id') !== id || writtenIn(up.closest(CARD)) ? null : this.take(false, false);
  }

  private take(apart: boolean, asRead: boolean): Taken | null {
    const card = this.doc.querySelector<HTMLElement>(CARD);
    const view = this.doc.defaultView;
    if (!card || !view) return null;
    const rough: HTMLElement[] = [];
    const copy = this.copyOf(card, view, false, rough);
    const sizes = this.sized.splice(0);
    const { left, top, right, width, height } = card.getBoundingClientRect();
    const column = card.parentElement!.getBoundingClientRect();
    const place = apart
      ? { position: 'fixed', left: `${left}px`, top: `${top}px`, width: `${width}px` }
      : { position: 'absolute', left: `${left - column.left}px`, top: `${top - column.top}px`, right: `${column.right - right}px`, width: 'auto' };
    copy.id = STILL_ID;
    copy.setAttribute('aria-hidden', 'true');
    for (const [name, value] of Object.entries({ ...place, height: `${height}px`, margin: '0', 'z-index': '3' })) copy.style.setProperty(name, value, 'important');
    // (Read before it is on the page: after that the browser would lay the email out a second time to answer.)
    return { copy, rough, sizes, down: asRead ? (scrollsIn(card)?.scrollTop ?? 0) : 0 };
  }

  /** It is on show from now on. Returns what of it is to move as the email would. */
  put({ copy, rough, sizes, down }: Taken, live = false): HTMLElement[] {
    this.drop();
    const card = this.doc.querySelector<HTMLElement>(CARD);
    if (!card) return [];
    for (const el of rough) bare(el);
    for (const [img, width, height] of sizes) if (!img.naturalWidth) for (const [name, value] of Object.entries({ 'box-sizing': 'border-box', width: `${width}px`, height: `${height}px` })) img.style.setProperty(name, value, 'important');
    card.after(copy);
    this.el = copy;
    came.set(copy, this.env.now());
    this.hands.on(copy, live);
    if (down) scrollsIn(copy)!.scrollTop = down;
    return turningIn(copy);
  }

  /** This picture, which stands there already, is somebody else's from now on, just as it stands. Null: there is none. */
  hand(): HTMLElement | null {
    const { el } = this;
    this.el = null;
    this.way.stop();
    this.hands.off();
    return el;
  }

  /** This picture, which was handed out, goes out over the email that comes in behind it. A press goes to that one. `gone`: it is out of sight. `over`: it is taken away. */
  goesOut(el: HTMLElement, gone: Promise<unknown>, over: () => void): void {
    this.ends();
    el.id = LAST_ID;
    for (const box of standing(el)) for (const [name, value] of OUT_OF_THE_WAY) box.style.setProperty(name, value, 'important');
    const last = (this.last = () => {
      el.remove();
      over();
    });
    this.stop = over;
    void gone.then(() => this.last === last && this.ends());
  }

  /** The user goes on while one picture is still on its way out, and more is seen of that than of the email behind it (`seen` of that): it is the one that stays, and is the picture again. Returns how it shows (by `now`). Null: there is none, or less is seen of it. */
  stays<P extends { seen: number }>(seen: number, now: (parts: HTMLElement[]) => P | null): P | null {
    const el = this.doc.getElementById(LAST_ID);
    const its = this.last && el ? now(turningIn(el)) : null;
    if (!el || !its || its.seen <= seen) return null;
    this.last = null;
    this.stop();
    el.id = STILL_ID;
    for (const box of standing(el)) for (const [name] of OUT_OF_THE_WAY) box.style.removeProperty(name);
    this.adopt(el);
    return its;
  }

  private ends(): void {
    this.last?.();
    this.last = null;
  }

  /** The other side of `hand`. */
  adopt(el: HTMLElement): void {
    this.drop();
    this.el = el;
  }

  /** The user reads on in it, or goes on from it: what a press on it does goes by that. */
  lives(is: boolean): void {
    if (this.el) this.hands.on(this.el, is);
  }

  /** What of the picture is to move as the email would. */
  get parts(): HTMLElement[] {
    return this.el ? turningIn(this.el) : [];
  }

  /** Gmail has this very email up, behind the picture. True: that can go, for the email stands there just as it does. */
  gives(): boolean {
    if (this.hands.busy) return this.way.stop(), false;
    if (!this.el) return true;
    if (!this.way.gives(this.el, came.get(this.el) ?? 0)) return false;
    this.passOn(this.hands.held());
    return true;
  }

  /** What the user pressed in the picture is pressed in the email, now that this is seen: as long as it is that one. */
  private passOn(presses: readonly Pressed[]): void {
    const up = (): string | null => this.doc.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') ?? null;
    const id = up();
    if (!presses.length || id === null) return;
    this.env.after(0, () => {
      for (const was of presses) {
        const card = this.doc.querySelector<HTMLElement>(CARD);
        const el = card && up() === id && !this.doc.getElementById(STILL_ID) ? foundIn(card, was) : null;
        if (el) pressLate(el);
      }
    });
  }

  /** The email came up once behind the picture, which is about to go. */
  get giving(): boolean {
    return this.way.begun;
  }

  /** Gmail left it again. */
  waits(): void {
    this.way.stop();
  }

  /** Gmail keeps its other views in the same card, out of sight: they are left out (`within`: this is the email, or the bar with its buttons, copied as it is). */
  private copyOf(el: Element, view: Window, within: boolean, rough: HTMLElement[]): HTMLElement {
    const to = el.cloneNode(false) as HTMLElement;
    const main = el.getAttribute('role') === 'main';
    if (main) to.style.setProperty('padding-left', view.getComputedStyle(el).paddingLeft, 'important');
    for (const name of el.getAttributeNames()) if (FOUND_BY.test(name) || (main && name === 'role')) to.removeAttribute(name);
    const bar = !!el.closest(BAR);
    for (const child of el.childNodes) {
      if (child.nodeType !== 1) to.append(child.cloneNode());
      else if (LOADS.test((child as Element).tagName)) continue;
      else if (within && !bar) {
        const its = child.cloneNode(true) as HTMLElement;
        rough.push(its);
        const [from, copies] = [child as Element, its].map((x) => (x.tagName === 'IMG' ? [x] : [...x.querySelectorAll('img')]) as HTMLImageElement[]) as [HTMLImageElement[], HTMLImageElement[]];
        from.forEach((img, i) => {
          const { width, height } = img.getBoundingClientRect();
          if (width && height) this.sized.push([copies[i]!, width, height]);
        });
        to.append(its);
      } else {
        const { display } = view.getComputedStyle(child as Element);
        if (!within && display === 'none') continue;
        const its = this.copyOf(child as Element, view, within || main || (child as Element).matches(BAR), rough);
        // (Which of Gmail's buttons show goes by what is taken off here.)
        if (bar) its.style.setProperty('display', display, 'important');
        to.append(its);
      }
    }
    return to;
  }

  /** The email itself is there again, or something else is wanted. */
  drop(): void {
    this.ends();
    this.way.stop();
    this.hands.off();
    this.el?.remove();
    this.el = null;
  }
}
