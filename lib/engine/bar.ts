/**
 * The toolbar over our own list: a copy of the one Gmail has over its list,
 * in the band between the header and the rows, so that Gmail's own style
 * sheet draws it, in every theme and with whatever icons Gmail has at the
 * time, and Gmail's own words are what it says. Everything known about
 * Gmail's markup for that is here. What each button does is the screen's to
 * say (lib/screen/toolbar.ts).
 *
 * Gmail's toolbar stands in the view of its list (dom.ts says how it is
 * built, and which number each button has). The copy is ours alone, like the
 * rows (copy.ts): no ids, no numbers, no names Gmail looks anything up by. So
 * nothing that looks for a button of Gmail's finds one of ours, and a press
 * on ours is never one of Gmail's. What each is for is said by a mark of our
 * own (PART).
 *
 * - Gmail has all the buttons in its page, with the groups that do not
 *   apply out of sight (display:none). The copy takes them along, and shows
 *   what the screen says in the same step: Gmail needs 10 to 60ms to change
 *   its own, and nobody sees that here.
 * - A button Gmail did not draw yet when the copy was made is copied as soon
 *   as it is there. Until then ours is one of Gmail's make with a drawing of
 *   our own on it (the same Material icon), and says what the button on a
 *   row of Gmail's says for the same thing, where there is one.
 * - A button nobody here can do the work of is left out: Automate, and
 *   whatever Gmail may add.
 * - Gmail's script puts a class on a button for the mouse over it, for one
 *   that is held down and for the focus of the keyboard. Ours get the same
 *   ones from here. A press with the mouse takes no focus, so the keys stay
 *   with the list.
 * - It has the place and the room it has in the structure in use
 *   (lib/gmail-dom/skin.ts): 2px of air above the 20px of an icon, 16px
 *   under it, 24px at either side.
 * - At the right stand Gmail's count and the buttons it has there, the one
 *   for the split layout among them. That one is Gmail's to work: a press on
 *   ours is a press on Gmail's (`asGmail`). The count says how many rows our
 *   list has, all on one page. (In "View all" of a bundle more of them come in
 *   as the user goes down, and it says of how many, as Gmail does.) While an email is read beside the list
 *   nothing stands there, and it fades in again afterwards, as in the
 *   structure in use (lib/gmail-dom/readTop.ts). (There it also fades out,
 *   where it was. Here it goes at once: the list is narrow by then, and it
 *   would be seen jumping to the end of it.)
 * - In a narrow list what stands at the right gives way first: the count
 *   with its arrows, then the rest. Then the buttons move closer, down to
 *   4px on either side of an icon, and then the gaps between their groups.
 *   Then the ones used least go, in the order the structure in use has for
 *   it. More and Select always stay.
 */
import { bare } from './bare';
import { BAND_H, HOST_ID, STAGE, THEME } from './column';
import type { Env } from './env';
import { press } from './press';

export type BarPart = 'select' | 'refresh' | 'archive' | 'spam' | 'trash' | 'read' | 'unread' | 'snooze' | 'tasks' | 'move' | 'labels' | 'more' | 'pager' | 'aside';

/** The mark on each button of ours: what it is for. */
export const PART = 'data-tidings-bar';
const BAR = 'tidings-bar';
const STYLE_ID = 'tidings-bar';

/** How the toolbar is to stand. */
export interface BarLook {
  /** The buttons that are on show. */
  parts: ReadonlySet<BarPart>;
  /** What the box says of the rows of our list. */
  ticks: 'none' | 'some' | 'all';
  /** How many rows the count at the right speaks of. Null: there is no count, and its room stays. */
  count: number | null;
  /** How many there are in all, or Gmail's word for it where it does not count, when our list is a part of them. Left out: it has them all. */
  of?: number | string;
  /** The list is being read afresh: the sign of that stands in the place of the icon of Refresh. */
  busy: boolean;
}

/** The numbers Gmail has on its buttons (dom.ts). Labels, Move to and More have none. */
const NUMBERS: Record<string, BarPart> = { 20: 'refresh', 7: 'archive', 9: 'spam', 10: 'trash', 1: 'read', 2: 'unread', 290: 'snooze', 95: 'tasks' };

/** What goes first where not all of them fit. (l does what Labels does.) */
const LEAST: readonly BarPart[] = ['tasks', 'snooze', 'spam', 'move', 'labels'];

/** The space at either side of an icon and between two groups, px: as Gmail has it, and at the least. */
const ROOM = { side: 12, gap: 20 };
const TIGHT = 4;

/** What one of Gmail's buttons is for. None: nothing here can do its work. */
function partOf(b: HTMLElement): BarPart | null {
  if (b.querySelector('[role="checkbox"]')) return 'select';
  if (b.closest('.ar5')) return 'pager';
  const act = b.getAttribute('act');
  if (act) return NUMBERS[act] ?? null;
  if (b.querySelector('div.ase')) return 'move';
  if (b.matches('.mw') && b.querySelector('div.asb')) return 'labels';
  if (b.matches('.nf')) return 'more';
  // (One that opens a menu would have it come up where Gmail's own button stands, which is nowhere.)
  return b.closest('.aqJ') && b.getAttribute('aria-haspopup') !== 'true' ? 'aside' : null;
}

/** Material's drawings (Apache 2.0) for what Gmail has not drawn yet, as masks: the theme picks their colour. */
const mask = (d: string): string => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='${d}'/%3E%3C/svg%3E")`;
const ICON = {
  archive: mask('M20.54 5.23l-1.39-1.68C18.88 3.21 18.47 3 18 3H6c-.47 0-.88.21-1.16.55L3.46 5.23C3.17 5.57 3 6.02 3 6.5V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6.5c0-.48-.17-.93-.46-1.27zM6.24 5h11.52l.83 1H5.42l.82-1zM5 19V8h14v11H5zm11-5.5l-4 4-4-4 1.41-1.41L11 13.67V10h2v3.67l1.59-1.59L16 13.5z'),
  trash: mask('M16 9v10H8V9h8m-1.5-6h-5l-1 1H5v2h14V4h-3.5l-1-1zM18 7H6v12c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7z'),
  read: mask('M21.99 8c0-.72-.37-1.35-.94-1.7L12 1 2.95 6.3C2.38 6.65 2 7.28 2 8v10c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2l-.01-10zM12 3.32L19.99 8v.01L12 13 4 8l8-4.68zM4 18v-7.66l8 5.02 7.99-4.99L20 18H4z'),
  unread: mask('M22 8.98V18c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2h10.1c-.06.32-.1.66-.1 1 0 1.48.65 2.79 1.67 3.71L12 11 4 6v2l8 5 5.3-3.32c.54.2 1.1.32 1.7.32 1.13 0 2.16-.39 3-1.02zM16 5c0 1.66 1.34 3 3 3s3-1.34 3-3-1.34-3-3-3-3 1.34-3 3z'),
  labels: mask('M17.63 5.84C17.27 5.33 16.67 5 16 5L5 5.01C3.9 5.01 3 5.9 3 7v10c0 1.1.9 1.99 2 1.99L16 19c.67 0 1.27-.33 1.63-.84L22 12l-4.37-6.16zM16 17H5V7h11l3.55 5L16 17z'),
  some: mask('M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10H7v-2h10v2z'),
};
type Drawn = Exclude<keyof typeof ICON, 'some'>;
/** The groups Gmail has them in, and the button on a row of Gmail's that does the same and has a word for it. */
const DRAWN: readonly { part: Drawn; row?: string }[][] = [
  [{ part: 'archive', row: 'brq' }, { part: 'trash', row: 'bru' }],
  [{ part: 'read', row: 'brr' }, { part: 'unread', row: 'SHFPQe' }],
  [{ part: 'labels' }],
];
const OWN = 'tidings-drawn';
/** On the box while some of the rows are ticked, and Gmail's own was never seen so. */
const SOME = 'tidings-some';

const L = `#${HOST_ID} .${BAR}`;
const reading = `html[${STAGE}="read-split"] ${L}`;

/** The style sheet for the toolbar over our list. */
export const barCss = (): string => `
${L} { position: absolute; inset: 0; height: ${BAND_H}px; --tidings-bar-icon: #444746; }
html[${THEME}="dark"] ${L} { --tidings-bar-icon: #c4c7c5; }
${L} > div { display: block !important; height: auto !important; min-height: 0 !important; overflow: visible !important; }
${L} .G-atb { box-sizing: border-box !important; width: auto !important; height: auto !important; min-height: 0 !important; padding: 2px 24px 16px !important; }
${L} [hidden] { display: none !important; }
${L}[data-tidings-tight] .G-atb { padding-right: 8px !important; }
${L}[data-tidings-tight] .Cq .G-Ni + .G-Ni { margin-left: calc(-1 * var(--tidings-bar-side)) !important; }
${L}[data-tidings-tight] .Cq .G-Ni.G-aE { margin-right: var(--tidings-bar-gap) !important; }
${L}[data-tidings-tight] .Cq .T-I { margin-right: var(--tidings-bar-side) !important; }
${L}[data-tidings-tight] .Cq .T-I:not([${PART}="select"]) { margin-left: var(--tidings-bar-side) !important; }
${L} .Cr { opacity: 1; transition: opacity 200ms ease 60ms; }
${reading} .Cr { opacity: 0; visibility: hidden; transition: none; }
${L} .T-I-JE { pointer-events: none; }
${L}[data-tidings-busy] [${PART}="refresh"] .T-I-J3 { background-image: none !important; }
${L} .${OWN}, ${L} .${SOME} { background: var(--tidings-bar-icon) !important; -webkit-mask: var(--tidings-bar-mask) center / 20px no-repeat; mask: var(--tidings-bar-mask) center / 20px no-repeat; }
${L} .${OWN} { width: 20px; height: 20px; }
${L} .${SOME} { --tidings-bar-mask: ${ICON.some}; }
${L} .${SOME} > * { visibility: hidden; }
`;

/** Our style sheet for the toolbar is on the page (once). */
function installBar(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const st = doc.createElement('style');
  st.id = STYLE_ID;
  st.textContent = barCss();
  (doc.head ?? doc.documentElement).append(st);
}

/** Gmail's toolbar over its list. */
const toolbarOf = (view: HTMLElement): HTMLElement | null => view.querySelector<HTMLElement>('div.G-atb');
const buttonsIn = (bar: HTMLElement): HTMLElement[] => [...bar.querySelectorAll<HTMLElement>('div.T-I')];

const hide = (el: Element, on: boolean): void => void el.toggleAttribute('hidden', on);

/** What Gmail says about a button that a plain copy leaves out: that the keyboard gets to it, that it has a menu, and how its tooltip stands. */
const said = (name: string): boolean => name === 'tabindex' || name === 'aria-haspopup' || name === 'aria-disabled' || name.startsWith('data-tooltip-');

/** Where a press on our toolbar was. */
export interface BarHit {
  part: BarPart;
  /** The button of ours. */
  at: HTMLElement;
  /** Of Select: on its box, not on its arrow. */
  box: boolean;
}

/** How the buttons stand in the room there is. */
interface Fit {
  side: number;
  gap: number;
  out: BarPart[];
  /** What stands at the right: all of it, the rest without the count, or nothing. */
  right: 'all' | 'rest' | 'none';
}
const ROOMY: Fit = { side: ROOM.side, gap: ROOM.gap, out: [], right: 'all' };

export class Bar {
  /** What stands in the band. */
  readonly el: HTMLElement;
  /** Gmail's view the copy was made after. */
  private of: HTMLElement | null = null;
  private buttons = new Map<BarPart, HTMLElement[]>();
  /** What ours had to be drawn for, since Gmail has none yet. */
  private lacks: BarPart[] = [];
  private look: BarLook | null = null;
  private said = '';
  /** There is a count to show, and Gmail has no words for it yet: they come with its rows, or a moment later. */
  private mute = false;
  /** How wide the band is, px. Not known: 0. */
  private width = 0;
  private fits = new Map<string, Fit>();
  private stops: (() => void)[] = [];
  /** Gmail's own box, and the classes it has while some of the rows are ticked, once it was seen so. */
  private theirs: Element | null = null;
  private some: string[] | null = null;

  /** `band`: where it stands. */
  constructor(
    env: Env,
    private band: HTMLElement,
  ) {
    const { doc } = env;
    installBar(doc);
    this.el = doc.createElement('div');
    this.el.className = BAR;
    this.el.setAttribute('role', 'toolbar');
    band.append(this.el);
    this.stops.push(
      env.sizes([band], () => {
        if (band.clientWidth === this.width) return;
        this.width = band.clientWidth;
        this.fit();
      }),
      this.live(),
    );
  }

  /** It is off the page. */
  stop(): void {
    for (const stop of this.stops.splice(0)) stop();
    this.el.ownerDocument.getElementById(STYLE_ID)?.remove();
    this.el.remove();
  }

  /** There is something to show. */
  get there(): boolean {
    return this.of !== null;
  }

  // ---- the copy ----

  /** It is a copy of the toolbar in this view of Gmail's from here on. Whatever Gmail drew there since is taken in. */
  after(view: HTMLElement | null): void {
    if (view === this.of) this.learn();
    // (Asked at every step of the user's: Gmail's page is only looked at where there is something to look for.)
    if (!view || (view === this.of && !this.lacks.length)) return;
    const bar = toolbarOf(view);
    if (!bar || (view === this.of && !this.lacks.some((part) => buttonsIn(bar).some((b) => partOf(b) === part)))) return;
    this.theirs = bar.querySelector('[role="checkbox"]');
    const more = view === this.of;
    this.of = view;
    this.copy(view, bar, more);
    this.said = '';
    this.fits.clear();
    if (this.look) this.draw(this.look);
  }

  /** `more`: of the same one, that has more in it now. The buttons ours has of it already stay the ones they are: a menu may hang on one. */
  private copy(view: HTMLElement, bar: HTMLElement, more: boolean): void {
    const doc = view.ownerDocument;
    const stay = new Map([...this.buttons].filter(([part]) => more && part !== 'pager' && !this.lacks.includes(part)));
    this.buttons.clear();
    // The elements from the view down, for their classes: Gmail's rules may go by any of them.
    let top: HTMLElement | null = null;
    let last: HTMLElement | null = null;
    const chain: HTMLElement[] = [];
    for (let e = bar.parentElement; e; e = e.parentElement) {
      chain.unshift(e);
      if (e === view) break;
    }
    for (const e of chain) {
      const div = doc.createElement('div');
      div.className = e.className;
      last?.append(div);
      top ??= div;
      last = div;
    }
    const mine = bare(bar);
    const theirs = buttonsIn(bar);
    buttonsIn(mine).forEach((b, i) => {
      const gmails = theirs[i]!;
      const part = partOf(gmails);
      if (!part) return b.remove();
      const same = stay.get(part)?.shift();
      if (same) {
        b.replaceWith(same);
        return void this.buttons.set(part, [...(this.buttons.get(part) ?? []), same]);
      }
      for (const name of gmails.getAttributeNames()) if (said(name)) b.setAttribute(name, gmails.getAttribute(name)!);
      this.make(part, b);
    });
    // Whatever else Gmail has in its toolbar (the chips of a search) has nothing to do with our list.
    for (const e of [...mine.children]) if (!e.querySelector(`[${PART}]`)) e.remove();
    for (const e of mine.querySelectorAll('.z57oXc')) e.remove();
    for (const g of mine.querySelectorAll<HTMLElement>('.G-Ni')) {
      if (g.querySelector(`[${PART}]`)) g.style.removeProperty('display');
      else g.remove();
    }
    this.fill(view);
    last!.append(mine);
    this.el.replaceChildren(top!);
    this.greyOut();
    this.count(bar);
  }

  private make(part: BarPart, b: HTMLElement): void {
    b.setAttribute(PART, part);
    b.style.removeProperty('display');
    b.classList.remove('T-I-JW', 'T-I-JO', 'T-I-Zf-aw2');
    this.buttons.set(part, [...(this.buttons.get(part) ?? []), b]);
  }

  /** What Gmail has not drawn yet is drawn here. */
  private fill(view: HTMLElement): void {
    const doc = view.ownerDocument;
    this.lacks = [];
    const next = this.buttons.get('refresh')?.[0]?.closest('.G-Ni') ?? null;
    const row = next?.parentElement;
    if (!row) return;
    for (const group of DRAWN) {
      const lacking = group.filter(({ part }) => !this.buttons.has(part));
      if (!lacking.length) continue;
      const g = doc.createElement('div');
      g.className = lacking[0]!.part === 'labels' ? 'G-Ni J-J5-Ji' : 'G-Ni J-J5-Ji G-aE';
      for (const { part, row: cls } of lacking) {
        const b = doc.createElement('div');
        b.className = 'T-I J-J5-Ji T-I-ax7 mA';
        b.setAttribute('role', 'button');
        b.setAttribute('tabindex', '0');
        const word = cls && view.querySelector(`ul.bqY > li.bqX.${cls}`)?.getAttribute('data-tooltip');
        if (word) for (const name of ['data-tooltip', 'aria-label']) b.setAttribute(name, word);
        const icon = doc.createElement('div');
        icon.className = OWN;
        icon.style.setProperty('--tidings-bar-mask', ICON[part]);
        b.append(icon);
        g.append(b);
        this.make(part, b);
        this.lacks.push(part);
      }
      row.insertBefore(g, next);
    }
  }

  /** The two arrows beside the count lead nowhere: our list is all on one page. They look as Gmail's do then. */
  private greyOut(): void {
    const arrows = this.buttons.get('pager') ?? [];
    const off = arrows.find((b) => b.getAttribute('aria-disabled') === 'true');
    const grey = off ? [...off.classList].filter((c) => !arrows.every((b) => b.classList.contains(c)) && !c.startsWith('T-I-Js-')) : [];
    for (const b of arrows) {
      b.classList.add(...(grey.length ? grey : ['T-I-JE']));
      b.setAttribute('aria-disabled', 'true');
      b.removeAttribute('tabindex');
    }
  }

  /** The words of Gmail's count, once it says something. */
  private count(bar: HTMLElement): void {
    const theirs = bar.querySelector('span.Dj');
    const mine = this.el.querySelector('span.Dj');
    if (theirs && mine && theirs.querySelectorAll('.ts').length === 3) mine.replaceChildren(...bare(theirs).childNodes);
  }

  /** Gmail's own box is seen with some of the rows ticked: from here on ours looks like that then. */
  private learn(): void {
    if (this.some || this.theirs?.getAttribute('aria-checked') !== 'mixed') return;
    this.some = [...this.theirs.classList].filter((c) => c !== 'T-Jo-JW' && c !== 'T-Jo-JO');
    this.said = '';
  }

  // ---- what it shows ----

  draw(look: BarLook): void {
    this.look = look;
    if (!this.of) return;
    const parts = [...look.parts].join(' ');
    const say = `${parts}|${look.ticks}|${look.count}|${look.of}|${look.busy}`;
    if (say === this.said && !this.mute) return;
    this.said = say;
    for (const [part, all] of this.buttons) if (part !== 'pager') for (const b of all) hide(b, !look.parts.has(part));
    this.groups();
    this.el.toggleAttribute('data-tidings-busy', look.busy);
    this.tick(look.ticks);
    this.number(look.count, look.of);
    this.fit();
  }

  /** A group with nothing in it on show takes no room. */
  private groups(): void {
    for (const g of this.el.querySelectorAll('.G-Ni')) hide(g, !g.querySelector(`[${PART}]:not([hidden])`));
  }

  private tick(ticks: BarLook['ticks']): void {
    const box = this.box();
    if (!box) return;
    const hover = box.classList.contains('T-Jo-JW');
    box.className = ticks === 'some' && this.some ? this.some.join(' ') : 'T-Jo J-J5-Ji';
    box.classList.toggle('T-Jo-Jp', ticks === 'all');
    box.classList.toggle(SOME, ticks === 'some' && !this.some);
    box.classList.toggle('T-Jo-JW', hover);
    box.setAttribute('aria-checked', ticks === 'some' ? 'mixed' : String(ticks === 'all'));
  }

  private box(): HTMLElement | null {
    return this.buttons.get('select')?.[0]?.querySelector<HTMLElement>('[role="checkbox"]') ?? null;
  }

  private number(n: number | null, of: number | string | undefined): void {
    const place = this.el.querySelector<HTMLElement>('.ar5');
    if (!place) return;
    if (n && this.of && !place.querySelector('.ts')) this.count(toolbarOf(this.of)!);
    const says = [...place.querySelectorAll('.Dj .ts')];
    this.mute = !!n && says.length !== 3;
    place.style.visibility = n && !this.mute ? '' : 'hidden';
    if (!n || this.mute) return;
    const text = (n: number): string => n.toLocaleString(this.el.ownerDocument.documentElement.lang || undefined);
    ['1', text(n), typeof of === 'string' ? of : text(of ?? n)].forEach((t, i) => (says[i]!.textContent = t));
  }

  /** Where the middle of the icon of Refresh stands in the band, px. None: it is not on show. */
  refreshSpot(): { x: number; y: number } | null {
    const icon = this.buttons.get('refresh')?.[0];
    if (!this.of || !icon) return null;
    const box = icon.getBoundingClientRect();
    const from = this.band.getBoundingClientRect();
    return box.width ? { x: Math.round(box.left + box.width / 2 - from.left), y: Math.round(box.top + box.height / 2 - from.top) } : null;
  }

  // ---- in a narrow list ----

  /** The buttons stand in the room there is. What was measured once for as much room and as many buttons is not measured again. */
  private fit(): void {
    if (!this.width || !this.of || !this.look) return;
    // (The count is as wide as what it says.)
    const key = `${this.width}|${[...this.look.parts].join(' ')}|${this.el.querySelector('.Dj')?.textContent?.length}`;
    let fit = this.fits.get(key);
    if (!fit) this.fits.set(key, (fit = this.measure()));
    this.stand(fit);
  }

  private stand({ side, gap, out, right }: Fit): void {
    this.el.toggleAttribute('data-tidings-tight', right === 'none');
    this.el.style.setProperty('--tidings-bar-side', `${side}px`);
    this.el.style.setProperty('--tidings-bar-gap', `${gap}px`);
    for (const part of LEAST) for (const b of this.buttons.get(part) ?? []) hide(b, !this.look!.parts.has(part) || out.includes(part));
    this.groups();
    for (const [sel, off] of [['.ar5', right !== 'all'], ['.Cr', right === 'none']] as const) for (const e of this.el.querySelectorAll(sel)) hide(e, off);
  }

  private measure(): Fit {
    const left = [...this.el.querySelectorAll<HTMLElement>(`.Cq [${PART}]`)];
    const end = this.band.getBoundingClientRect().right;
    /** How far the last button stands over the edge with this much room, px. */
    const over = (fit: Fit, to: number): number => {
      const last = left.filter((b) => b.offsetWidth).at(-1);
      return last ? last.getBoundingClientRect().right + fit.side - to : 0;
    };
    let fit: Fit = ROOMY;
    for (const right of ['all', 'rest'] as const) {
      fit = { ...ROOMY, right };
      this.stand(fit);
      const at = this.el.querySelector('.Cr')?.getBoundingClientRect();
      // (Where there is no room for it the buttons push it over the edge.)
      if (at?.width ? over(fit, at.left) <= 0 && at.right <= end - 23.5 : over(fit, end - 24) <= 0) return fit;
    }
    const out: BarPart[] = [];
    for (const part of [null, ...LEAST]) {
      if (part && !this.look!.parts.has(part)) continue;
      if (part) out.push(part);
      // As Gmail has them, then the space beside the icons goes, then the one between the groups. (Rounded down: never a fraction of a pixel too wide.)
      fit = { ...ROOMY, out: [...out], right: 'none' };
      this.stand(fit);
      const much = over(fit, end - 8);
      if (much <= 0) return fit;
      const shown = left.filter((b) => !b.hasAttribute('hidden'));
      const groups = [...this.el.querySelectorAll('.Cq .G-Ni:not([hidden])')];
      const sides = 2 * shown.length - groups.length;
      const gaps = groups.filter((g) => g.classList.contains('G-aE')).length;
      const floor = (n: number): number => Math.floor(Math.max(TIGHT, n) * 10) / 10;
      fit.side = floor(ROOM.side - much / sides);
      const rest = much - (ROOM.side - fit.side) * sides;
      if (rest > 0.01 && gaps) fit.gap = floor(ROOM.gap - rest / gaps);
      this.stand(fit);
      if (over(fit, end - 8) <= 0.5) return fit;
    }
    return fit;
  }

  // ---- the mouse and the keyboard on it ----

  /** The button of ours at this element. */
  hit(at: EventTarget | null): BarHit | null {
    const b = (at as Element | null)?.closest?.<HTMLElement>(`[${PART}]`);
    if (!b || !this.el.contains(b) || b.getAttribute('aria-disabled') === 'true') return null;
    return { part: b.getAttribute(PART) as BarPart, at: b, box: !!(at as Element).closest('[role="checkbox"]') };
  }

  /** Our button for this, where it stands in the band and can be pressed. */
  buttonOf(part: BarPart): HTMLElement | null {
    return [...this.el.querySelectorAll<HTMLElement>(`[${PART}="${part}"]`)].find((b) => !b.hidden && this.hit(b)) ?? null;
  }

  /** A press on ours is a press on Gmail's own button of the same place: for what is Gmail's alone to do. */
  asGmail(at: HTMLElement): void {
    const bar = this.of && toolbarOf(this.of);
    const part = at.getAttribute(PART) as BarPart;
    const i = this.buttons.get(part)?.indexOf(at) ?? -1;
    const gmails = bar && buttonsIn(bar).filter((b) => partOf(b) === part)[i];
    if (gmails) press(gmails);
  }

  /** The menu of this button is open, or is not any more. */
  opened(at: HTMLElement, on: boolean): void {
    at.classList.toggle('T-I-Zf-aw2', on);
    at.setAttribute('aria-expanded', String(on));
  }

  /** The classes Gmail's script has for the mouse and the keyboard, put on ours. Returns the call that ends it. */
  private live(): () => void {
    const { el } = this;
    const doc = el.ownerDocument;
    let under: HTMLElement | null = null;
    let down: HTMLElement | null = null;
    const over = (e: Event): void => {
      const at = this.hit(e.target)?.at ?? null;
      if (at === under) return;
      under?.classList.remove('T-I-JW');
      at?.classList.add('T-I-JW');
      this.box()?.classList.toggle('T-Jo-JW', at?.getAttribute(PART) === 'select');
      under = at;
    };
    const press = (e: MouseEvent): void => {
      // (No focus, and nothing selected: the keys stay where they are.)
      e.preventDefault();
      if (e.button) return;
      down = this.hit(e.target)?.at ?? null;
      down?.classList.add('T-I-Zf-aw2');
    };
    const up = (): void => {
      if (down && down.getAttribute('aria-expanded') !== 'true') down.classList.remove('T-I-Zf-aw2');
      down = null;
    };
    const focus = (e: Event): void => void this.hit(e.target)?.at.classList.add('T-I-JO');
    const blur = (e: Event): void => void (e.target as Element | null)?.closest?.(`[${PART}]`)?.classList.remove('T-I-JO');
    el.addEventListener('mouseover', over);
    el.addEventListener('mouseleave', over);
    el.addEventListener('mousedown', press);
    el.addEventListener('focusin', focus);
    el.addEventListener('focusout', blur);
    doc.addEventListener('mouseup', up, true);
    return () => doc.removeEventListener('mouseup', up, true);
  }
}
