/**
 * The width of the panel while the user drags its edge. It follows the
 * mouse, at most once a frame, between the least and the most a panel has,
 * and is kept once, when the mouse lets go: kept with every step, a drag of
 * two seconds ran into the limit of the browser's synced storage (120
 * writes a minute), and whatever else was set in that minute was lost (QA
 * finding D45).
 */
import type { Env } from '../engine/env';
import { MAX_WIDTH, MIN_WIDTH } from './stored';

export class Width {
  /** What the drag started from, and the width the mouse asks for now. Null: nothing is dragged. */
  private drags: { from: number; to: number } | null = null;
  private frame: (() => void) | null = null;

  /**
   * `kept`: the width the user set. `show`: the panel has this width for
   * now, or (null) the kept one again. `keep`: this is the width from now on.
   */
  constructor(
    private env: Pick<Env, 'frame'>,
    private kept: () => number,
    private show: (width: number | null) => void,
    private keep: (width: number) => void,
  ) {}

  /** The mouse stands `by` px right of where it took hold of the edge. Null: it let go. */
  drag(by: number | null): void {
    if (by === null) return this.done();
    this.drags ??= { from: this.kept(), to: 0 };
    this.drags.to = Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, this.drags.from + by)));
    this.frame ??= this.env.frame(() => {
      this.frame = null;
      if (this.drags) this.show(this.drags.to);
    });
  }

  private done(): void {
    const { drags } = this;
    this.stop();
    if (!drags) return;
    if (drags.to !== drags.from) this.keep(drags.to);
    this.show(null);
  }

  stop(): void {
    this.frame?.();
    this.frame = this.drags = null;
  }
}
