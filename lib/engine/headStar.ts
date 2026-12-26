/**
 * The star in the head of the email in Gmail's reader, held steady. It
 * changes at once with s or a click. Some 2s later, as the server's answer
 * is in, Gmail draws the head again as it was before, and 26 to 43ms after that
 * as it is (live 2026-12-25, 2 of 2): the star went off and on again. The
 * same happens in the conversation's row (blink.ts), where our copy hides
 * it.
 *
 * For that moment the star that says the opposite of what Gmail was told is
 * drawn as the one it was: a style sheet does it, with the look the star had
 * when it was right (its pictures, and those of the element inside it). What
 * Gmail's star is made of is not touched, so whatever Gmail does to it next
 * is what stands there. One that goes on saying the opposite for STAYS_MS
 * means it, and is shown.
 */
import type { ThreadId } from '../core/types';
import { BLINK_MS, STAYS_MS } from './blink';
import { headStars, isOn, type Where } from './dom';
import type { Env } from './env';

/** On a star that is drawn as it was: which of the head's stars it is. */
export const STAR = 'data-tidings-star';
const STYLE_ID = 'tidings-head-star';

/** What makes a star look as it does. */
const LOOK = ['background-image', 'background-position', 'background-size', 'background-repeat', 'background-color', 'opacity', 'filter', 'color'];
/** Where that may be written: on the star, before it, and on the element inside it. */
const PARTS: readonly [inside: string, pseudo: string][] = [['', ''], ['', '::before'], [' > *', '']];

interface Held {
  id: ThreadId;
  /** Until when Gmail may draw the head as it was. */
  until: number;
  /** Which of the stars were on, and the rules that draw each as it was then. None: it was not looked at yet. */
  right: { on: boolean; css: string }[] | null;
  /** Takes back the call that ends the hold: some star says the opposite. */
  other: (() => void) | null;
}

/** The rules that draw the star with this number as this one is drawn now. */
function lookOf(star: HTMLElement, n: number): string {
  const { defaultView: win } = star.ownerDocument;
  return PARTS.map(([inside, pseudo]) => {
    const el = inside ? star.firstElementChild : star;
    if (!el || !win) return '';
    const look = win.getComputedStyle(el, pseudo || null);
    const rules = LOOK.map((name) => [name, look.getPropertyValue(name)]).filter(([, value]) => value);
    return `[${STAR}="${n}"]${inside}${pseudo} { transition: none !important; ${rules.map(([name, value]) => `${name}: ${value} !important;`).join(' ')} }`;
  }).join('\n');
}

export class HeadStar {
  private held: Held | null = null;
  private stops: (() => void)[] = [];

  constructor(private env: Env) {}

  start(): void {
    const { doc } = this.env;
    // Whoever changes it anew means it.
    const key = (e: Event): void => void ((e as KeyboardEvent).key === 's' && this.drop());
    const click = (e: Event): void => {
      if ((e.target as Element | null)?.closest?.('span.T-KT')) this.drop();
    };
    doc.addEventListener('keydown', key, true);
    doc.addEventListener('click', click, true);
    this.stops = [() => doc.removeEventListener('keydown', key, true), () => doc.removeEventListener('click', click, true)];
  }

  stop(): void {
    for (const fn of this.stops.splice(0)) fn();
    this.drop();
  }

  /** The star of this email was changed just now, and says so. */
  told(id: ThreadId): void {
    this.drop();
    this.held = { id, until: this.env.now() + BLINK_MS, right: null, other: null };
  }

  /** As Gmail stands at this look, before it is painted. */
  look(w: Where): void {
    const h = this.held;
    if (!h) return;
    if (w.at !== 'reader' || w.id !== h.id || (this.env.now() > h.until && !h.other)) return this.drop();
    const stars = headStars(w.view);
    if (!h.right) {
      h.right = stars.map((star, n) => ({ on: isOn(star), css: lookOf(star, n) }));
      return;
    }
    // (Drawn with more messages, or with fewer: which is which cannot be told.)
    const wrong = stars.length === h.right.length ? h.right.flatMap(({ on }, n) => (isOn(stars[n]!) === on ? [] : [n])) : [];
    this.draw(stars, wrong, h.right);
    if (!wrong.length) {
      h.other?.();
      h.other = null;
    } else h.other ??= this.env.after(STAYS_MS, () => this.drop());
  }

  private draw(stars: readonly HTMLElement[], wrong: readonly number[], right: NonNullable<Held['right']>): void {
    const { doc } = this.env;
    stars.forEach((star, n) => {
      if (!wrong.includes(n)) star.removeAttribute(STAR);
      else if (star.getAttribute(STAR) !== String(n)) star.setAttribute(STAR, String(n));
    });
    const sheet = doc.getElementById(STYLE_ID);
    if (!wrong.length) return sheet?.remove();
    if (sheet) return;
    const css = doc.createElement('style');
    css.id = STYLE_ID;
    css.textContent = right.map((r) => r.css).join('\n');
    (doc.head ?? doc.documentElement).append(css);
  }

  private drop(): void {
    const { doc } = this.env;
    this.held?.other?.();
    this.held = null;
    doc.getElementById(STYLE_ID)?.remove();
    for (const star of doc.querySelectorAll(`[${STAR}]`)) star.removeAttribute(STAR);
  }
}
