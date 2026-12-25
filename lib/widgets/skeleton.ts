/**
 * Home before it is known what is on it: its cards with their names, and
 * grey shapes where the rows will stand, so that nothing moves when they
 * come in. It is the one the structure in use shows there, to the number
 * (lib/gmail-dom/skeleton.ts): each row has the box and the star Gmail's
 * rows have, and a bar where its senders, its subject and its date go.
 * Nothing pulses.
 *
 * - It lies over the rows of our list and begins right under the place it
 *   is handed (the band above them). It has no ground of its own.
 * - When the rows are in, they show under it at once, and it fades away
 *   over them. Its cards cover what is behind them, as those of the rows do
 *   (lib/engine/cards.ts): in the dark theme the two do not add up. Where
 *   the user goes somewhere else meanwhile it is gone in the same step:
 *   what stands there then is no Home.
 * - The narrow rows of a split layout are twice as high. There the subject
 *   has a line of its own, as in Gmail's.
 * - In the first frame of a tab another script has put it there (early.ts):
 *   whoever comes after it goes on with the element it finds, which stays on
 *   the page.
 * - Until the toolbar is there its four icons are drawn above the cards, in
 *   the same grey, where they will stand. It comes a good while before the
 *   rows do: Gmail has its toolbar as soon as it has a list.
 */
import { el, rootOf, setTheme } from './el';

/** How long it takes to fade. */
export const FADE_MS = 200;
/** More rows than this are not drawn in a card. */
export const MOST_ROWS = 6;

export interface SkeletonCard {
  name: string;
  rows: number;
}

export interface SkeletonState {
  /** The cards, from the top. Null: there is nothing to wait for. */
  cards: readonly SkeletonCard[] | null;
  /** The toolbar is not there yet: its icons are drawn too. */
  bar?: boolean;
  /** Without cards: what was waited for is there now, and it fades away over that. */
  fades: boolean;
  /** The rows that will come are narrow ones. */
  narrow: boolean;
  /** Gmail is in a dark theme. */
  dark: boolean;
}

/** Drawings of the Material icons (Apache 2.0), as masks: the theme picks their colour. */
const mask = (d: string): string => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='${d}'/%3E%3C/svg%3E")`;
const BOX = mask('M19 5v14H5V5h14m0-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z');
/** The icons of the toolbar, and how far each stands from the left edge, px (measured on real Gmail by the structure in use). */
const TOOLS: readonly (readonly [icon: string, left: number])[] = [
  [BOX, 24],
  [mask('M7 10l5 5 5-5z'), 44],
  [mask('M17.65 6.35A7.958 7.958 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z'), 84],
  [mask('M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z'), 124],
];
const STAR = mask('M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z');

/** (Measured on real Gmail by the structure in use, from the edge of a card: the box 24px, the star 54px, the senders 98px, the subject 298px, and the date ends 24px before the other edge.) */
const CSS = `
:host { --tint: #f6f8fc; --ink: #1f1f1f; --faint: #444746; --part: #c4c7c5; --bar: #e1e5ea; position: absolute; inset: 0; z-index: 1; pointer-events: none; }
:host([data-theme="dark"]) { --tint: color-mix(in srgb, #fff 5.88%, var(--tidings-card, #1f1f1f)); --ink: #e3e3e3; --faint: #c4c7c5; --part: #ffffff3d; --bar: #ffffff1f; }
.cards { position: absolute; left: 16px; right: 16px; top: 100%; display: flex; flex-direction: column; gap: 16px; }
.card { padding-bottom: 8px; border-radius: 16px; background: var(--tint); }
.name { height: 44px; padding: 0 11px; overflow: hidden; white-space: nowrap; color: var(--ink); font: 500 16px/44px 'Google Sans', Roboto, Arial, sans-serif; letter-spacing: 0.1px; -webkit-font-smoothing: antialiased; }
.name > span { margin-left: 8px; font-size: 14px; font-weight: 400; letter-spacing: normal; color: var(--faint); }
.row { position: relative; height: 40px; }
.narrow .row { height: 80px; }
.row > * { position: absolute; top: 20px; }
.box, .star { width: 20px; height: 20px; margin-top: -10px; background: var(--part); }
.box { left: 24px; -webkit-mask: ${BOX} center / 20px no-repeat; mask: ${BOX} center / 20px no-repeat; }
.star { left: 54px; -webkit-mask: ${STAR} center / 20px no-repeat; mask: ${STAR} center / 20px no-repeat; }
.who, .about, .date { height: 10px; margin-top: -5px; border-radius: 5px; background: var(--bar); }
.who { left: 98px; width: 120px; }
.tool { position: absolute; top: 2px; width: 20px; height: 20px; background: var(--part); -webkit-mask: var(--i) center / 20px no-repeat; mask: var(--i) center / 20px no-repeat; }
/* (However narrow the list is, the date stands clear of it.) */
.about { left: 298px; width: min(var(--w), 100% - 382px); }
.narrow .about { left: 98px; top: 40px; width: min(var(--w), 100% - 122px); }
.date { right: 24px; width: 36px; }
`;

/** How wide the subjects are, one row after the other. */
const SUBJECTS = ['46%', '38%', '52%', '34%', '44%', '40%'];

/** On its element: by it the one that was put there before is found. */
const OWN = 'data-grey';

export class Skeleton {
  private own: HTMLElement | null;
  /** What it was last drawn with. */
  private said = '';
  /** It is on its way out. */
  private fading: Animation | null = null;

  /** `place`: the element it begins right under. */
  constructor(private place: HTMLElement) {
    this.own = ([...place.children] as HTMLElement[]).find((x) => x.hasAttribute(OWN)) ?? null;
  }

  /** It stands on the page. */
  get there(): boolean {
    return !!this.own;
  }

  render(s: SkeletonState): void {
    if (!s.cards) return s.fades ? this.fade() : this.stop();
    if (this.fading) this.stop();
    const doc = this.place.ownerDocument;
    if (!this.own) {
      this.own = el(doc, 'div');
      this.own.setAttribute('aria-hidden', 'true');
      this.own.setAttribute(OWN, '');
      this.place.append(this.own);
      this.said = '';
    }
    setTheme(this.own, s.dark);
    const say = JSON.stringify([s.cards.map((c) => [c.name, c.rows]), s.narrow, !!s.bar]);
    if (say === this.said) return;
    this.said = say;
    let n = 0;
    const row = (): HTMLElement => {
      const about = el(doc, 'div', 'about');
      about.style.setProperty('--w', SUBJECTS[n++ % SUBJECTS.length]!);
      return el(doc, 'div', 'row', el(doc, 'div', 'box'), el(doc, 'div', 'star'), el(doc, 'div', 'who'), about, el(doc, 'div', 'date'));
    };
    const cards = s.cards.map((c) => el(doc, 'div', 'card', el(doc, 'div', 'name', c.name, el(doc, 'span', '', String(c.rows))), ...Array.from({ length: Math.max(1, Math.min(MOST_ROWS, c.rows)) }, row)));
    const tools = (s.bar ? TOOLS : []).map(([icon, left]) => {
      const tool = el(doc, 'div', 'tool');
      tool.style.setProperty('--i', icon);
      tool.style.left = `${left}px`;
      return tool;
    });
    rootOf(this.own, CSS).append(...tools, el(doc, 'div', s.narrow ? 'cards narrow' : 'cards', ...cards));
  }

  private fade(): void {
    const { own } = this;
    if (!own || this.fading) return;
    const win = own.ownerDocument.defaultView;
    // (No frame is drawn of a tab that is not on show: there it would only go once the user is back.)
    if (own.ownerDocument.hidden || typeof own.animate !== 'function' || win?.matchMedia('(prefers-reduced-motion: reduce)').matches) return this.stop();
    this.fading = own.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' });
    this.fading.onfinish = () => this.stop();
  }

  /** Nothing of it is on the page. */
  stop(): void {
    if (this.fading) this.fading.onfinish = null;
    this.fading = null;
    this.own?.remove();
    this.own = null;
  }
}
