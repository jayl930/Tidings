/**
 * The page glides over when an email folds the panel of bundles, and back
 * when it is closed: the motion of the structure in use
 * (lib/gmail-dom/splitGlide.ts), copied with its numbers.
 *
 * The page takes its new layout in one step, and the email is laid out
 * once. (A width that glides wrapped it anew in every frame, which read as
 * lag.) What moves after that only shows somewhere else than it stands, for
 * a moment: the browser runs that by itself, whatever the page is busy with.
 *
 * - The panel folds: all that stands right of it starts where it stood and
 *   glides left, over the panel's own colour, which shows for that long
 *   where the panel was. The email comes in a little later, from 16px to
 *   the right of its place.
 * - It unfolds: the panel shows at its full width at once, in front, and the
 *   list comes out from under it. (Passing over the panel's rows it looked
 *   like it slid into the panel.)
 * - Turned round in the middle of it (the email closed again right away), it
 *   goes on from where the page shows at that moment. The structure in use
 *   begins from the end of the way it was on, and jumps.
 *
 * Our list, the divider, the empty pane and Gmail's column are elements of
 * their own in Gmail's row, where the structure in use has all of it in
 * Gmail's column. So each of them makes the same way, all begun together:
 * also the ones that are not on show, for one of them may come on show in
 * the middle of it.
 */
import { besidePanel, PANEL_ID } from './column';
import { emailParts } from './reader';
import { maySlide } from './slides';

/** How the page glides over, and the rows of our list with it, which take another shape in the same step (lib/screen/list.ts). */
export const FOLD = { ms: 200, delay: 0, curve: 'cubic-bezier(.2,0,0,1)' };
/** The email comes in this much later, from this far right of its place, px. */
export const EMAIL_DELAY = 60;
export const EMAIL_ASIDE = 16;
/** The panel's colour goes on to the right in steps of this, px: less than the panel folded is wide, so that its round corners do not show. */
const STEP = 48;

export class PageGlide {
  /** The way the page is making, by how far, and what runs with it. */
  private way: { by: number; page: Animation; all: Animation[] } | null = null;
  /** Takes back what was put on the page for it. */
  private undo: (() => void)[] = [];

  constructor(private doc: Document) {}

  /**
   * The panel is `to` px wide in place of `from` since this step, and the
   * page is laid out for it: it shows gliding there. `email`: one comes up
   * beside our list with it.
   */
  go(from: number, to: number, email: boolean): void {
    const by = from + this.aside - to;
    this.stop();
    const panel = this.doc.getElementById(PANEL_ID);
    const parts = besidePanel(this.doc);
    if (!by || !panel || !parts.length || !maySlide(this.doc)) return;
    const how: KeyframeAnimationOptions = { duration: FOLD.ms, easing: FOLD.curve, fill: 'backwards' };
    const all = parts.map((el) => el.animate([{ transform: `translateX(${by}px)` }, { transform: 'none' }], how));
    const way = (this.way = { by, page: all[0]!, all });
    if (by < 0) this.set(panel, 'z-index', '1');
    else {
      this.spread(panel, by);
      // Only while the page moves. At rest it is drawn before the panel, and the colour stood over our rows for the
      // 60ms the email is still coming in.
      way.page.onfinish = () => {
        if (this.way === way) panel.style.removeProperty('box-shadow');
      };
    }
    if (email && by > 0) all.push(...this.comeIn({ ...how, delay: EMAIL_DELAY }));
    void Promise.allSettled(all.map((a) => a.finished)).then(() => {
      if (this.way === way) this.stop();
    });
  }

  /** How far right of its place the page beside the panel shows at this moment, px (left of it when negative). */
  get aside(): number {
    if (!this.way) return 0;
    const { by, page } = this.way;
    // (None once it is over: what was put on the page for it is taken off a moment later.)
    return by * (1 - (page.effect?.getComputedTiming().progress ?? 1));
  }

  /** The panel's colour goes on for `by` px to its right: copies of its box, one over the other. */
  private spread(panel: HTMLElement, by: number): void {
    const color = this.doc.defaultView!.getComputedStyle(panel).backgroundColor;
    const steps: number[] = [];
    for (let x = STEP; x < by; x += STEP) steps.push(x);
    this.set(panel, 'box-shadow', [...steps, by].map((x) => `${x}px 0 0 0 ${color}`).join(', '));
  }

  /** The email and Gmail's buttons over it come in as one. */
  private comeIn(how: KeyframeAnimationOptions): Animation[] {
    const parts = emailParts(this.doc);
    // Whatever can be scrolled around them would get a scroll bar for as long as they stand out to the right, and what
    // is in it would move up by that.
    const boxes = new Set<HTMLElement>();
    for (const part of parts) for (let el: HTMLElement | null = part; el && el !== this.doc.body; el = el.parentElement) boxes.add(el);
    for (const el of boxes) if (/auto|scroll/.test(this.doc.defaultView!.getComputedStyle(el).overflowX)) this.set(el, 'overflow-x', 'hidden');
    // (`translate`, not `transform`: the buttons go up with the email by that one.)
    return parts.map((el) => el.animate([{ opacity: 0, translate: `${EMAIL_ASIDE}px 0` }, { opacity: 1, translate: '0 0' }], how));
  }

  /** A style on an element of the page, for as long as this lasts. */
  private set(el: HTMLElement, name: string, value: string): void {
    const [was, how] = [el.style.getPropertyValue(name), el.style.getPropertyPriority(name)];
    el.style.setProperty(name, value, 'important');
    this.undo.push(() => (was ? el.style.setProperty(name, was, how) : el.style.removeProperty(name)));
  }

  /** The page shows where it stands, with nothing of this left on it. */
  stop(): void {
    const way = this.way;
    this.way = null;
    for (const a of way?.all ?? []) a.cancel();
    for (const back of this.undo.splice(0)) back();
  }
}
