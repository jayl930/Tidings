/**
 * The cards the rows of our list stand in (Home): one for each section, a
 * soft tinted box with a heading, its name and how many rows it has. The
 * look is that of the structure in use, to the number (lib/home/view.ts).
 *
 * - The cards are drawn in a layer of their own behind the rows, which
 *   takes no room. The rows stay the only children of the body of our
 *   list: whoever goes through those, or counts them, has rows and nothing
 *   else. What makes room for the headings and the gaps is a margin on the
 *   first row of each card.
 * - Where a card stands and how high it is follows from how many rows
 *   stand above it and in it. It is said so in the style sheet, so a card
 *   is right with the rows of either shape, wide or narrow.
 * - Behind every row at once stands one box, not a slice behind each: a
 *   row that leaves leaves no hole. The box covers what is behind it, in
 *   the dark theme too: where a card closes up over one that is leaving,
 *   the two tints do not add up.
 * - From the back to the front: the cards that are leaving, then the others
 *   from the top down, then all rows. A row that leaves shows in front of
 *   the card it stood in, but behind the one below: that one closes up over
 *   its place, heading first, and nobody sees a name through a row.
 * - In motion (lib/screen/motion.ts) a card has two parts, its upper edge
 *   with the heading, and its lower edge. Where both go the same way the
 *   card glides as one. Where they do not (a row left it, or came back)
 *   the box goes along with the lower edge, and a clip that goes along
 *   with the upper one cuts it there. So a card is as high at any moment
 *   as its rows show, and the browser can do it by itself: nothing about
 *   its height changes over time.
 */
import { HOST_ID, THEME } from './column';
import { GROWS, ROW_HIGH, type Frame } from './copy';
import { FIRST, FOOT, footOf, GAP, HEAD, headOf, type Card, type Cards } from './places';
import type { Moving, Slide } from './slides';

/** On the frame of our list while its rows stand in cards. */
export const CARDED = 'tidings-carded';
const CARD = 'tidings-card';
/** On a card whose lower edge goes another way than its heading. */
const APART = 'tidings-card-apart';
/** On a card that is not in our list any more, for as long as it shows. */
const LEAVES = 'tidings-card-leaves';
/** On what the cards and the rows stand in: what is in front there is nobody else's business. */
const GROUND = 'tidings-card-ground';

/** The number of a card from the top, the rows above it and in it, and how much further down than where it stands its lower edge shows at most. */
const NTH = '--tidings-card-nth';
const ABOVE = '--tidings-card-above';
const ROWS = '--tidings-card-rows';
const MORE = '--tidings-card-more';

/** From the edge of our list to a card, and from there to its rows, px. */
const INSET = 16;
const PAD = 8;

const L = `#${HOST_ID}`;
const C = `${L} .${CARDED}`;
const DARK = `html[${THEME}="dark"]`;

/**
 * The rules for the cards, for the style sheet of our rows (look.ts). A
 * heading begins where the square of the toolbar's select-all box is
 * drawn: 27px from the edge of our list (that box is 20px wide and 24px
 * in, and its square is 3px inside it). The number stands 8px after the
 * name, one of them inside the name's own box: a letter may reach that far
 * out of it. Ticked rows next to each other do not join into one block
 * here, as in the structure in use.
 */
export const cardsCss = (): string => `
${L} { --tidings-card-tint: #f6f8fc; --tidings-card-ink: #1f1f1f; --tidings-card-faint: #444746; }
${DARK} ${L} { --tidings-card-tint: color-mix(in srgb, #fff 5.88%, var(--tidings-card, #1f1f1f)); --tidings-card-ink: #e3e3e3; --tidings-card-faint: #c4c7c5; }
${C} { --tidings-row-hover: #e9eef6; --tidings-row-cursor: #e3e9f2; }
${DARK} ${C} { --tidings-row-hover: #ffffff14; --tidings-row-cursor: #ffffff1a; }
${C} .${GROUND} { isolation: isolate; }
${C} table.F.zt { position: relative; z-index: 999; margin: 0 ${INSET + PAD}px; width: calc(100% - ${2 * (INSET + PAD)}px) !important; background: transparent !important; }
${C} table.F.zt > tbody { display: flex !important; flex-direction: column; padding-bottom: ${FOOT + GAP}px; }
${C} tr.zA { border-radius: 12px !important; }
${C}.${GROWS} tr.zA { --tidings-row-under: var(--tidings-card-tint); }
${C} tr.zA[${FIRST}="top"] { margin-top: ${HEAD}px; }
${C} tr.zA[${FIRST}="next"] { margin-top: ${FOOT + GAP + HEAD}px; }
${L} .${CARD}-layer { position: relative; height: 0; pointer-events: none; user-select: none; overflow-anchor: none; }
${L} .${CARD} {
  z-index: calc(var(${NTH}) + 1);
  position: absolute; left: ${INSET}px; right: ${INSET}px;
  top: calc(var(${ABOVE}) * var(${ROW_HIGH}, 40px) + var(${NTH}) * ${HEAD + FOOT + GAP}px);
  height: calc(var(${ROWS}) * var(${ROW_HIGH}, 40px) + ${HEAD + FOOT}px);
}
${L} .${LEAVES} { z-index: 0; }
${L} .${CARD}-clip, ${L} .${CARD}-box { position: absolute; inset: 0; border-radius: 16px; }
${L} .${CARD}-box { background: var(--tidings-card-tint); }
${L} .${APART} > .${CARD}-clip { overflow: clip; bottom: calc(-1 * var(${MORE})); border-radius: 16px 16px 0 0; }
${L} .${APART} .${CARD}-box { top: calc(-1 * var(${MORE})); bottom: var(${MORE}); }
${L} .${CARD}-head {
  position: absolute; left: 11px; right: 11px; top: 0; height: ${HEAD}px; line-height: ${HEAD}px; display: flex; white-space: nowrap;
  font-family: 'Google Sans', Roboto, Arial, sans-serif; -webkit-font-smoothing: antialiased;
}
${L} .${CARD}-name { min-width: 0; padding-right: 1px; overflow: hidden; text-overflow: ellipsis; font-size: 16px; font-weight: 500; letter-spacing: 0.1px; color: var(--tidings-card-ink); }
${L} .${CARD}-count { flex: none; margin-left: 7px; font-size: 14px; font-weight: 400; letter-spacing: normal; color: var(--tidings-card-faint); }
`;

/** What is in motion, as the reckoning has it (lib/screen/motion.ts): `top`, for what is leaving, is how far down our list it stood. */
type Movers = ReadonlyMap<string, { acts: readonly Slide[]; top?: number }>;

/** A card on the page. */
interface Drawn {
  el: HTMLElement;
  box: HTMLElement;
  name: HTMLElement;
  count: HTMLElement;
}

const say = (el: HTMLElement, text: string): void => {
  if (el.textContent !== text) el.textContent = text;
};
const set = (el: HTMLElement, name: string, value: string): void => {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
};
const downOf = (acts: readonly Slide[] | undefined): Slide | undefined => acts?.find((a) => a.what === 'down');

export class CardLayer {
  private layer: HTMLElement | null = null;
  private drawn = new Map<string, Drawn>();
  /** The cards that are leaving: in our list no more, on the page for as long as they show. */
  private leaving = new Map<string, Drawn>();

  constructor(private frame: Frame) {}

  /**
   * The rows on the page stand in these cards. `leave`: one that is not
   * among them any more goes with its rows, as `moving` says next. (Until
   * then it is out of sight: the page is asked how far our list can be
   * scrolled in between.)
   */
  draw(cards: Cards, leave: boolean): void {
    this.frame.cards = cards;
    this.frame.root.classList.toggle(CARDED, !!cards);
    this.makeRoom(cards);
    const wanted = new Set(cards?.map((c) => c.id));
    for (const [id, d] of this.drawn) {
      if (wanted.has(id)) continue;
      this.drawn.delete(id);
      d.el.classList.add(LEAVES);
      if (leave) this.leaving.set(id, d);
      else d.el.remove();
    }
    if (leave) {
      for (const d of this.leaving.values()) d.el.style.display = 'none';
      for (const d of this.drawn.values()) d.el.classList.remove(APART);
    }
    let above = 0;
    const here = (cards ?? []).map((c, nth) => {
      const el = this.put(c, nth, above);
      above += c.rows;
      return el;
    });
    // In the order of the list. The ones that are leaving stand behind: the others close up over them.
    [...[...this.leaving.values()].map((d) => d.el), ...here].forEach((el, i) => {
      if (this.layer!.children[i] !== el) this.layer!.insertBefore(el, this.layer!.children[i] ?? null);
    });
    if (this.layer?.childElementCount) return;
    this.layer?.parentElement?.classList.remove(GROUND);
    this.layer?.remove();
    this.layer = null;
  }

  /** The first row of each card has the room for the heading above it, and no other row has. */
  private makeRoom(cards: Cards): void {
    const firsts = new Map<number, string>();
    let above = 0;
    for (const c of cards ?? []) {
      firsts.set(above, above ? 'next' : 'top');
      above += c.rows;
    }
    const rows = this.frame.body.children;
    for (let i = 0; i < rows.length; i++) {
      const word = firsts.get(i);
      if (word === undefined) rows[i]!.removeAttribute(FIRST);
      else if (rows[i]!.getAttribute(FIRST) !== word) rows[i]!.setAttribute(FIRST, word);
    }
  }

  /** A card as it is now, where it belongs. One that is still leaving comes back as it is. */
  private put(c: Card, nth: number, above: number): HTMLElement {
    const back = this.leaving.get(c.id);
    const d = this.drawn.get(c.id) ?? back ?? this.make();
    if (back) {
      this.leaving.delete(c.id);
      back.el.classList.remove(LEAVES);
      back.el.style.display = '';
      back.el.style.top = '';
    }
    this.drawn.set(c.id, d);
    set(d.el, NTH, String(nth));
    set(d.el, ABOVE, String(above));
    set(d.el, ROWS, String(c.rows));
    say(d.name, c.name);
    say(d.count, String(c.rows));
    return d.el;
  }

  private make(): Drawn {
    const doc = this.frame.body.ownerDocument;
    const el = (cls: string, tag = 'div'): HTMLElement => {
      const x = doc.createElement(tag);
      x.className = `${CARD}${cls}`;
      return x;
    };
    if (!this.layer) {
      this.layer = el('-layer');
      // Before everything else beside the rows: what leaves (slides.ts) shows in front of the cards.
      const ground = this.frame.body.parentElement!.parentElement!;
      ground.classList.add(GROUND);
      ground.prepend(this.layer);
    }
    const d = { el: el(''), box: el('-box'), name: el('-name', 'span'), count: el('-count', 'span') };
    const clip = el('-clip');
    clip.append(d.box);
    const head = el('-head');
    head.setAttribute('role', 'heading');
    head.setAttribute('aria-level', '2');
    head.append(d.name, d.count);
    d.el.append(clip, head);
    return d;
  }

  /** How far in front a row shows that is leaving the card `id`, as the rules count it: before that card, and behind the one below. */
  front(id: string): number {
    return this.drawn.has(id) ? Number(this.drawn.get(id)!.el.style.getPropertyValue(NTH)) + 1 : 0;
  }

  /** What of the cards is in motion, for slides.ts to show. A card that left and is none of it is gone. */
  moving(rows: Movers, leaving: Movers): Moving[] {
    const all: Moving[] = [];
    for (const [id, d] of this.leaving) {
      const head = leaving.get(headOf({ id }));
      if (!head) {
        d.el.remove();
        this.leaving.delete(id);
        continue;
      }
      d.el.style.display = '';
      d.el.style.top = `${head.top}px`;
      all.push({ el: d.el, acts: head.acts, leaves: true }, ...this.apart(d, head.acts, leaving.get(footOf({ id }))?.acts));
    }
    for (const [id, d] of this.drawn) {
      const head = rows.get(headOf({ id }))?.acts;
      if (head) all.push({ el: d.el, acts: head });
      all.push(...this.apart(d, head, rows.get(footOf({ id }))?.acts));
    }
    return all;
  }

  /** The lower edge of a card, where it goes another way than the upper one. */
  private apart(d: Drawn, head: readonly Slide[] | undefined, foot: readonly Slide[] | undefined): Moving[] {
    const [up, low] = [downOf(head), downOf(foot)];
    const apart = up !== low;
    d.el.classList.toggle(APART, apart);
    if (!apart) return [];
    set(d.el, MORE, `${Math.max(0, low?.from ?? 0) + Math.max(0, -(up?.from ?? 0))}px`);
    return [{ el: d.box, acts: low ? [low] : [], against: up }];
  }

  /** Nothing of the cards moves, and what was leaving is gone. */
  still(): void {
    for (const d of this.leaving.values()) d.el.remove();
    this.leaving.clear();
    for (const d of this.drawn.values()) d.el.classList.remove(APART);
  }

  /** The cards are taken off the page. */
  stop(): void {
    this.still();
    this.draw(null, false);
  }
}
