/**
 * Rows of our own list in motion, on the page: what the reckoning says of
 * them (lib/screen/motion.ts) is handed to the browser, and nothing is
 * decided here.
 *
 * - The browser runs a motion by itself, beside whatever the page is busy
 *   with: Gmail holds the page up for 0.1-0.25s after most keys. So each
 *   thing that moves is one animation of the browser's, and none is a style
 *   written frame by frame.
 * - A row in motion glides on `transform` and goes aside on `translate`: it
 *   can do both at once (e again on a row that is still gliding up).
 * - A row that is leaving is not in our list any more. It shows in a layer
 *   of its own that takes no room, under the rows that glide over it, in a
 *   table like our list's, so that Gmail's style sheet draws it as before.
 * - The rows of a whole bundle leave a list that is another one by then
 *   (`hold`): they show in the part of it that is in sight and nowhere else,
 *   as wide as they were. The next bundle may be a short one, and rows that
 *   stuck out below it gave our list a scroll bar for as long as they were
 *   there.
 * - While rows move, the browser does not scroll our list by itself to keep
 *   in place what it takes for the row being looked at: that would move
 *   every row once more, a frame late.
 */
import { GLIDES, markRow, NEAR, type Frame } from './copy';

/** One thing about a row that changes over time (lib/screen/motion.ts, Act). */
export interface Slide {
  what: 'down' | 'aside' | 'seen';
  from: number;
  to: number;
  ms: number;
  delay: number;
  curve: string;
  /** When its first frame was painted, on the page's clock. Null: none was yet. */
  at: number | null;
}

/** A row and what moves of it. `top`: it is leaving, and stands this far down our list. */
export interface Moving {
  el: HTMLElement;
  acts: readonly Slide[];
  top?: number;
}

const style = (s: Slide, v: number): Keyframe => (s.what === 'down' ? { transform: `translateY(${v}px)` } : s.what === 'aside' ? { translate: `${v}px 0` } : { opacity: v });

/** Rows may move here: the user did not ask for less motion, and the browser can. */
export function maySlide(doc: Document): boolean {
  const view = doc.defaultView;
  return !!view && typeof view.HTMLElement.prototype.animate === 'function' && !view.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export class Slides {
  private playing = new Map<HTMLElement, { acts: readonly Slide[]; runs: Animation[] }>();
  private layer: HTMLElement | null = null;
  /** The part of our list the rows that leave are held in, px: how high and how wide it is, and how far down our list it stands. */
  private box: { high: number; wide: number; top: number } | null = null;
  private tables = new Map<HTMLElement, HTMLElement>();

  constructor(private frame: Frame) {}

  /** Exactly these rows are in motion. One that was already, in the same way, goes on as it is. */
  show(all: readonly Moving[]): void {
    const wanted = new Set(all.map((m) => m.el));
    for (const el of [...this.playing.keys()]) if (!wanted.has(el)) this.drop(el);
    this.frame.scroller.style.setProperty('overflow-anchor', all.length ? 'none' : '');
    if (this.layer) this.layer.style.display = '';
    for (const { el, acts, top } of all) {
      if (top !== undefined) this.lift(el, top);
      if (this.playing.get(el)?.acts === acts) continue;
      this.cancel(el);
      el.toggleAttribute(GLIDES, acts.some((a) => a.what === 'down'));
      const runs = acts.map((a) => {
        // (A row that left stays out of sight until it is taken away.)
        const run = el.animate([style(a, a.from), style(a, a.to)], { duration: a.ms, delay: a.delay, easing: a.curve, fill: top === undefined ? 'backwards' : 'both' });
        if (a.at !== null) run.startTime = a.at;
        return run;
      });
      this.playing.set(el, { acts, runs });
    }
  }

  /**
   * Every row shows where it stands, for our list to be changed and looked
   * at. What moved is shown again by `show`.
   */
  rest(): void {
    for (const el of this.playing.keys()) this.cancel(el);
    if (this.layer) this.layer.style.display = 'none';
  }

  /** Nothing of a motion is left on the page. */
  stop(): void {
    this.show([]);
    this.box = null;
  }

  /** The rows on the page leave all together, for another list: said before that one is there. */
  hold(): void {
    const { scroller } = this.frame;
    this.box = { high: scroller.getBoundingClientRect().height, wide: scroller.clientWidth, top: 0 };
  }

  /**
   * When each thing really began is the browser's to say, and is written
   * down before it is stopped, for it may go on from there: the page hears
   * of the start only a frame or more after it (lib/gmail-dom/rowGlide.ts).
   */
  private cancel(el: HTMLElement): void {
    const was = this.playing.get(el);
    if (!was) return;
    was.runs.forEach((r, i) => {
      if (typeof r.startTime === 'number') was.acts[i]!.at = r.startTime;
      r.cancel();
    });
    this.playing.set(el, { acts: [], runs: [] });
  }

  private drop(el: HTMLElement): void {
    this.cancel(el);
    this.playing.delete(el);
    el.removeAttribute(GLIDES);
    this.tables.get(el)?.remove();
    this.tables.delete(el);
    if (this.tables.size) return;
    this.layer?.remove();
    this.layer = this.box = null;
  }

  /** A row that is leaving stands in the layer, `top` px down our list. */
  private lift(el: HTMLElement, top: number): void {
    let table = this.tables.get(el);
    if (!table) {
      const doc = el.ownerDocument;
      const ours = this.frame.body.parentElement!;
      if (!this.layer) {
        this.layer = doc.createElement('div');
        this.layer.setAttribute('aria-hidden', 'true');
        this.layer.style.cssText = 'position:relative;height:0;pointer-events:none;';
        if (this.box) {
          const { high, wide } = this.box;
          this.box.top = this.frame.scroller.scrollTop;
          Object.assign(this.layer.style, { top: `${this.box.top}px`, height: `${high}px`, marginBottom: `${-high}px`, width: `${wide}px`, overflow: 'hidden' });
        }
        ours.before(this.layer);
      }
      table = ours.cloneNode(false) as HTMLElement;
      const cols = [...ours.children].find((c) => c.tagName === 'COLGROUP');
      if (cols) table.append(cols.cloneNode(true));
      const body = doc.createElement('tbody');
      // Neither the cursor nor a tick leaves with it, and it is drawn wherever it stands.
      markRow(el, { cursor: false, picked: false });
      el.setAttribute(NEAR, '');
      body.append(el);
      table.append(body);
      table.style.position = 'absolute';
      table.style.left = '0';
      this.layer.append(table);
      this.tables.set(el, table);
    }
    table.style.top = `${top - (this.box?.top ?? 0)}px`;
  }
}
