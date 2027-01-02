/**
 * The cursor of our list glides to its new row as the user goes on to the
 * next email beside it.
 *
 * The cursor is the background of its row, which cannot move. So a copy of
 * it slides behind the rows from the one to the other, and the new row's own
 * background waits. Then that one fades in over the copy, in the same colour,
 * and the copy goes: nothing of the change shows.
 *
 * The copy stands in a layer of its own that takes no room, behind the rows
 * and, where they stand in cards, before those. The rows stay the only
 * children of the body of our list.
 */
import type { Env } from './env';
import type { Frame } from './copy';

/** On the frame of our list while the copy is on its way. */
export const CURSOR_GLIDES = 'tidings-cursor-glides';
const LAYER = 'tidings-cursor-layer';

export const GLIDE = { ms: 150, curve: 'cubic-bezier(.2,0,0,1)' };
/** The row's background needs so long to fade in (look.ts), and the copy stays a little longer. */
const FADE_MS = 100;
const STAYS_MS = 120;

/**
 * The rules for it, for the style sheet of our rows (look.ts). `list`: the selector of our list's place.
 *
 * The last one names the cursor's class first, before the one every row has. The mark it hangs on comes and goes on
 * the frame of our list at every step, and for a mark that changes the browser works out anew the style of whatever
 * below it carries one thing of the rule's last part: the first class named there. With `tr.zA.btb` that was every row
 * of our list, drawn or not, twice a step: 300 rows beside an email, 1.5ms of the 15 the key took (2027-01-02). So it
 * is the cursor's row alone. (The mark stays on the frame: the row is drawn anew by Gmail within the glide, as the
 * email on it is read, and the copy of that one waits like the one before.)
 */
export const cursorGlideCss = (list: string, carded: string): string => `
${list} :has(> .${LAYER}) { isolation: isolate; }
${list} .${LAYER} { position: relative; z-index: -1; height: 0; pointer-events: none; }
${list} .${carded} .${LAYER} { z-index: 998; }
${list} .${LAYER} > div { position: absolute; border-radius: 12px; background: var(--tidings-row-cursor); }
${list} .${CURSOR_GLIDES} tr.btb.zA:not(.x7) { background: transparent !important; transition: none !important; }
`;

export class CursorGlide {
  /** The copy that is on its way, or that the row's background is fading in over. */
  private now: { layer: HTMLElement; copy: HTMLElement; run: Animation; over: (() => void) | null } | null = null;

  constructor(
    private frame: Frame,
    private env: Pick<Env, 'after'>,
  ) {}

  /** The cursor went to this row just now, from one that showed at `was`, px down the window. (Our list may have scrolled for it: past the last row in sight the cursor stays where it shows, and the rows go by.) */
  go(was: number, to: HTMLElement): void {
    this.stop();
    const { root, body } = this.frame;
    const table = body.parentElement!;
    const ground = table.parentElement!;
    if (!to.isConnected) return;
    const layer = body.ownerDocument.createElement('div');
    layer.className = LAYER;
    layer.setAttribute('aria-hidden', 'true');
    const copy = body.ownerDocument.createElement('div');
    layer.append(copy);
    ground.insertBefore(layer, table);
    // (By where the rows stand to the layer: our list may be scrolled, and the rows stand in from its edge.)
    const [is, origin] = [to, layer].map((el) => el.getBoundingClientRect());
    Object.assign(copy.style, { left: `${is!.left - origin!.left}px`, top: `${is!.top - origin!.top}px`, width: `${is!.width}px`, height: `${is!.height}px` });
    root.classList.add(CURSOR_GLIDES);
    const run = copy.animate([{ transform: `translateY(${was - is!.top}px)` }, { transform: 'none' }], { duration: GLIDE.ms, easing: GLIDE.curve });
    const mine = (this.now = { layer, copy, run, over: null });
    // (Settled also when it is called off: then this is not the one any more.)
    void Promise.allSettled([run.finished]).then(() => {
      if (this.now === mine) this.land();
    });
  }

  /** The row shows its own background from here on. */
  private land(): void {
    this.frame.root.classList.remove(CURSOR_GLIDES);
    this.now!.over ??= this.env.after(STAYS_MS, () => this.stop());
  }

  /** The cursor goes elsewhere, and no copy goes with it: the one that is on its way fades. (Once, and not when it is there: the row's background is fading in over it by then.) */
  leave(): void {
    if (!this.now || this.now.over) return;
    this.now.copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, fill: 'forwards' });
    this.land();
  }

  /** Nothing of it is left on the page. */
  stop(): void {
    const { now } = this;
    this.now = null;
    this.frame.root.classList.remove(CURSOR_GLIDES);
    now?.over?.();
    now?.run.cancel();
    now?.layer.remove();
  }
}
