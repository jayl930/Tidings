/**
 * The sign that the inbox is being read because the user asked for it:
 * Google's round progress, an arc that grows and shrinks while the whole
 * turns, 18px wide. It is the one the structure in use shows in the place
 * of Gmail's refresh icon (lib/gmail-dom/spinner.ts).
 *
 * It moves by transforms alone, which the browser runs beside the page:
 * Gmail keeps the page busy just then, and anything drawn frame by frame
 * would stutter. The arc is two half circles that turn in clipped halves,
 * and the sliver between them.
 */
import { el, rootOf, setTheme } from './el';

const ARC = 1333;
const EASE = 'cubic-bezier(.4,0,.2,1)';
const CSS = `
:host { position: absolute; width: 18px; height: 18px; margin: -9px 0 0 -9px; pointer-events: none; }
.spin { position: absolute; inset: 0; color: #0b57d0; animation: turn 1568ms linear infinite; }
:host([data-theme="dark"]) .spin { color: #a8c7fa; }
.spin > i { position: absolute; inset: 0; animation: fill ${ARC * 4}ms ${EASE} infinite both; }
b { position: relative; display: inline-block; width: 50%; height: 100%; overflow: hidden; }
b > u, s > u { position: absolute; top: 0; bottom: 0; width: 200%; box-sizing: border-box; border: 2px solid currentColor; border-bottom-color: transparent; border-radius: 50%; }
b:first-child > u { left: 0; border-right-color: transparent; transform: rotate(129deg); animation: left ${ARC}ms ${EASE} infinite both; }
b:last-child > u { left: -100%; border-left-color: transparent; transform: rotate(-129deg); animation: right ${ARC}ms ${EASE} infinite both; }
s { position: absolute; top: 0; left: 45%; width: 10%; height: 100%; overflow: hidden; }
s > u { width: 1000%; left: -450%; }
@keyframes turn { to { transform: rotate(360deg); } }
@keyframes fill { 12.5% { transform: rotate(135deg); } 25% { transform: rotate(270deg); } 37.5% { transform: rotate(405deg); } 50% { transform: rotate(540deg); } 62.5% { transform: rotate(675deg); } 75% { transform: rotate(810deg); } 87.5% { transform: rotate(945deg); } to { transform: rotate(1080deg); } }
@keyframes left { from { transform: rotate(130deg); } 50% { transform: rotate(-5deg); } to { transform: rotate(130deg); } }
@keyframes right { from { transform: rotate(-130deg); } 50% { transform: rotate(5deg); } to { transform: rotate(-130deg); } }
@media (prefers-reduced-motion: reduce) { .spin, .spin > i, u { animation-duration: 4.2s !important; } }
`;

export interface SpinnerState {
  /** The middle of it, px from the left and from the top of the place it stands in. Null: there is none. */
  at: { x: number; y: number } | null;
  /** Gmail is in a dark theme. */
  dark: boolean;
}

export class Spinner {
  private own: HTMLElement | null = null;

  /** `place`: the element it stands in. */
  constructor(private place: HTMLElement) {}

  render(s: SpinnerState): void {
    if (!s.at) return this.stop();
    // (While it is there it is the same element: made anew it would start over.)
    if (!this.own) {
      const doc = this.place.ownerDocument;
      this.own = el(doc, 'div');
      this.own.setAttribute('aria-hidden', 'true');
      rootOf(this.own, CSS).append(el(doc, 'div', 'spin', el(doc, 'i', '', el(doc, 'b', '', el(doc, 'u')), el(doc, 's', '', el(doc, 'u')), el(doc, 'b', '', el(doc, 'u')))));
      this.place.append(this.own);
    }
    this.own.style.left = `${s.at.x}px`;
    this.own.style.top = `${s.at.y}px`;
    setTheme(this.own, s.dark);
  }

  stop(): void {
    this.own?.remove();
    this.own = null;
  }
}
