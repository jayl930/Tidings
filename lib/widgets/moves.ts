/**
 * What moves in the panel when other bundles are in it than before, or the
 * same ones in another order. Times and curves are those of the structure
 * in use (ui/panel/Panel.tsx, panel.css).
 *
 * - The rows that stay, and the lines between them, glide from where they
 *   showed to where they stand now.
 * - The row of a bundle that is gone takes no room from the start. It fades
 *   where it stood, on its way to the side; the rows below wait until it is
 *   out of sight, and close up then.
 * - The row of a bundle that came in shows once there is room for it. One
 *   that comes back while it is still leaving turns round from how it shows.
 *
 * The browser runs each motion by itself, beside a page that Gmail keeps
 * busy. Nothing moves where the system asks for less motion, nor while the
 * panel is not on show, and then a row that is gone is gone at once.
 */
const EASE = 'cubic-bezier(.2,0,0,1)';
/** A row that leaves is out of sight, and the ones below begin to close up; a row that comes in begins to show. */
const ROOM_MS = 200;

/** How the panel's list stands: how far down it each thing is, and how far it is scrolled. */
export interface Stand {
  tops: ReadonlyMap<Element, number>;
  scroll: number;
}

export class Moves {
  /** The rows that are leaving, each with its motion. */
  private going = new Map<HTMLElement, Animation>();
  private glides = new WeakMap<Element, Animation>();
  /** How the rows that turned round showed when they did. */
  private turned = new Map<HTMLElement, Keyframe>();

  constructor(private list: HTMLElement) {}

  /** The rows that are leaving: they stay in the list until they are out of sight, but take no room in it. */
  get leaving(): HTMLElement[] {
    return [...this.going.keys()];
  }

  /** How things stand before the list is changed, for `run`. Null: nothing is to move. */
  stand(): Stand | null {
    const win = this.list.ownerDocument.defaultView;
    if (!win || !this.list.clientHeight || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    return { tops: new Map([...this.list.children].map((el) => [el, (el as HTMLElement).offsetTop])), scroll: this.list.scrollTop };
  }

  /** The row `el` leaves from where it stood, for as long as it can be seen. `rail`: it is a mark on the rail. */
  leave(el: HTMLElement, was: Stand, rail: boolean): void {
    el.style.top = `${was.tops.get(el) ?? 0}px`;
    const run = el.animate(rail ? [{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.6 }] : [{ opacity: 0.6, translate: '0 0' }, { opacity: 0, translate: '14px 0' }], { duration: 210, easing: EASE, fill: 'forwards' });
    this.going.set(el, run);
    run.onfinish = () => {
      this.going.delete(el);
      el.remove();
    };
  }

  /** The row `el`, which was leaving, is in the list again. */
  back(el: HTMLElement): void {
    const run = this.going.get(el);
    if (!run) return;
    const { opacity, translate, scale } = this.now(el, run);
    this.turned.set(el, { opacity, translate, scale });
    this.going.delete(el);
    run.onfinish = null;
    run.cancel();
    el.style.top = '';
  }

  /** The list is another one now than `was` says: what is in it goes from there to where it stands. */
  run(was: Stand, rail: boolean): void {
    // (The rows and the lines between them. The words under them stand where they are.)
    const here = [...this.list.children].filter((el) => el.matches('[role]') && !this.going.has(el as HTMLElement)) as HTMLElement[];
    const came = here.filter((el) => el.matches('[role="option"]') && (this.turned.has(el) || !was.tops.has(el)));
    // (A list that got shorter at the end of its scroll was pulled back by the browser.)
    const pulled = was.scroll - this.list.scrollTop;
    const wait = this.going.size ? ROOM_MS : 0;
    // (Every place is read before the first thing moves.)
    const ways = here.flatMap((el) => (was.tops.has(el) ? [[el, was.tops.get(el)! - el.offsetTop - pulled] as const] : []));
    for (const [el, by] of ways) if (by) this.glide(el, by, wait);
    for (const el of came) {
      const from = this.turned.get(el);
      // (To how the row looks by itself: one with nothing left in it is pale.)
      const to = { opacity: el.matches('.done') ? 0.5 : 1, translate: '0 0', scale: 1 };
      el.animate([from ?? { ...to, opacity: 0, scale: rail ? 0.6 : 1 }, to], { duration: 160, delay: from ? 0 : ROOM_MS, easing: EASE, fill: 'backwards' });
    }
    this.turned.clear();
  }

  /** Nothing moves any more: every row is where it stands, and the ones that were leaving are gone. */
  stop(): void {
    for (const [el, run] of this.going) {
      run.onfinish = null;
      run.cancel();
      el.remove();
    }
    this.going.clear();
    for (const el of this.list.children) this.glides.get(el)?.cancel();
  }

  /** `el` stood `by` px further down, and shows there and not here: it goes from there to its place, after `wait` ms. */
  private glide(el: HTMLElement, by: number, wait: number): void {
    const before = this.glides.get(el);
    const at = before?.playState === 'running' ? new (el.ownerDocument.defaultView as unknown as { DOMMatrix: typeof DOMMatrix }).DOMMatrix(this.now(el, before).transform).m42 : 0;
    this.glides.set(el, el.animate([{ transform: `translateY(${by + at}px)` }, { transform: 'none' }], { duration: wait ? 250 : 220, delay: wait, easing: EASE, fill: 'backwards' }));
    before?.cancel();
  }

  /** How `el` shows by its motion at this very moment, not at the page's last frame: Gmail holds those up. */
  private now(el: HTMLElement, run: Animation): CSSStyleDeclaration {
    const win = el.ownerDocument.defaultView!;
    if (run.playState === 'running' && typeof run.startTime === 'number') run.currentTime = win.performance.now() - run.startTime;
    return win.getComputedStyle(el);
  }
}
