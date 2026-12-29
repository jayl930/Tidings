/**
 * The scroll bars of our list and of the email: Gmail's own are 16px wide,
 * square and always there, and each has another length with every email (the
 * owner, 2026-12-29). Ours are thin and round, and only seen while the user
 * scrolls by hand: not at rest, nor when the keys move the list or bring up
 * another email.
 *
 * - They are the browser's own, styled: it keeps them where they belong, and
 *   they can be dragged. Their room is kept all the time, also where there is
 *   nothing to scroll, so nothing beside them ever shifts.
 * - By hand is by the wheel, which a trackpad has too: no key sends that. A bar
 *   that is held with the mouse is seen as well.
 * - How much of a bar is seen is a number on what scrolls, and the browser takes
 *   it back by an animation of that: a bar cannot have one itself. The number
 *   ends at the first box in there, so what is scrolled is not styled anew in
 *   every frame of it.
 */
import { HOST_ID, STAGE, THEME } from './column';

const STYLE_ID = 'tidings-scroll-bars';
const SEEN = '--tidings-bar-seen';
const LIST = `#${HOST_ID} .tf`;
const EMAIL = `html[${STAGE}^="read"] div.nH.bkK > div.nH div.Tm`;
const BOTH = `:is(${LIST}, ${EMAIL})`;

/** So long a bar is seen after the last turn of the wheel, and so long it takes to go, ms. */
const STAYS = 700;
const GOES = 200;

export const scrollBarsCss = (): string => `
@property ${SEEN} { syntax: "<number>"; inherits: true; initial-value: 0; }
${BOTH} { overflow-y: scroll !important; --tidings-bar: 154 160 166; }
html[${THEME}="dark"] ${LIST} { --tidings-bar: 189 193 198; }
${BOTH} > * { ${SEEN}: 0; }
${BOTH}::-webkit-scrollbar { width: 12px !important; height: 12px !important; background: none !important; }
${BOTH}::-webkit-scrollbar-track { margin: 4px 0; background: none !important; }
${BOTH}::-webkit-scrollbar-corner { background: none !important; }
${BOTH}::-webkit-scrollbar-thumb { min-height: 40px; border: solid transparent !important; border-width: 0 3px !important; border-radius: 6px !important; background: rgb(var(--tidings-bar) / var(${SEEN})) padding-box !important; box-shadow: none !important; }
${BOTH}::-webkit-scrollbar-thumb:horizontal { min-height: 0; min-width: 40px; border-width: 3px 0 !important; }
${BOTH}::-webkit-scrollbar-thumb:active { background-color: rgb(var(--tidings-bar)) !important; }
`;

export class ScrollBars {
  private seen = new WeakMap<Element, Animation>();
  private style: HTMLStyleElement;

  constructor(private doc: Document) {
    this.style = doc.createElement('style');
    this.style.id = STYLE_ID;
    this.style.textContent = scrollBarsCss();
    (doc.head ?? doc.documentElement).append(this.style);
    doc.addEventListener('wheel', this.turned, { capture: true, passive: true });
  }

  private turned = (e: WheelEvent): void => {
    const el = (e.target as Element | null)?.closest?.<HTMLElement>(`${LIST}, ${EMAIL}`);
    if (!el) return;
    const run = this.seen.get(el);
    // (One that is over is played anew by that too.)
    if (run) return void ((run.currentTime = 0), run.play());
    const all = STAYS + GOES;
    this.seen.set(el, el.animate([{ [SEEN]: 1 }, { [SEEN]: 1, offset: STAYS / all }, { [SEEN]: 0 }], { duration: all }));
  };

  /** They are Gmail's own again. */
  stop(): void {
    this.doc.removeEventListener('wheel', this.turned, { capture: true });
    this.style.remove();
  }
}
