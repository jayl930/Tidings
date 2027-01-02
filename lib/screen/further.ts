/**
 * How far down the user has come in "View all" of a bundle: near the end of
 * what was read of it the core asks Gmail for the next page
 * (lib/core/allMail.ts). They come there by the keys, with the wheel, or have
 * a window so high that the end is in sight at once.
 *
 * The same goes for a bundle of an inbox that is too long to be read to its end
 * (lib/core/older.ts).
 *
 * And when Gmail's search could not be made (no network, or the user was in
 * Gmail's search box) it is made again after a while, three times, each time
 * after twice as long, or as the user leaves that box: on a list that stands still nothing else asks before the
 * inbox itself is looked at again (lib/app/app.ts).
 */
import type { Core } from '../core/core';
import { wideOf } from '../core/types';
import { standing, type Frame } from '../engine/copy';
import type { Env } from '../engine/env';
import { inSearch } from '../engine/searchBox';

/** How long after a search that could not be made it is made again the first time, and how often. */
export const AGAIN_MS = 5_000;
export const TIMES = 3;

export class Further {
  private frame: Frame | null = null;
  private due: (() => void) | null = null;
  /** The search is made again after a while. */
  private wait: (() => void) | null = null;
  private times = 0;

  constructor(
    private env: Pick<Env, 'doc' | 'after' | 'frame'>,
    private core: Core,
  ) {
    env.doc.addEventListener('focusout', this.left);
  }

  /** The frame our rows stand in from now on. */
  into(frame: Frame): void {
    this.frame?.scroller.removeEventListener('scroll', this.moved);
    this.frame = frame;
    frame.scroller.addEventListener('scroll', this.moved, { passive: true });
  }

  /** The list on screen can have more than was read of it. */
  private on(): boolean {
    const { key } = this.core.view;
    return wideOf(key) !== null || this.core.isPart(key);
  }

  /** The list was scrolled: it is looked at with the next frame. */
  private moved = (): void => {
    if (!this.on()) return;
    this.due ??= this.env.frame(() => {
      this.due = null;
      this.look();
    });
  };

  /** After every drawing of our list. */
  look(): void {
    const { core, frame } = this;
    if (!this.on()) return this.calm();
    if (core.allFailed && this.times < TIMES) {
      this.wait ??= this.env.after(AGAIN_MS * 2 ** this.times, () => {
        this.times++;
        this.again();
      });
    } else if (core.allCount() && !core.allFailed) this.calm();
    const { cursor } = core.view;
    const list = frame && standing(frame);
    const seen = list ? Math.ceil((list.scroll + list.sight) / list.high) - 1 : 0;
    core.down(Math.max(seen, cursor === null ? 0 : core.rows().indexOf(cursor)));
  }

  private again(): void {
    this.wait?.();
    this.wait = null;
    this.core.freshen();
  }

  /** (Gmail's search options belong to the box: the user is in it still.) */
  private left = ({ target, relatedTarget }: FocusEvent): void => {
    const el = target as Element;
    if (this.wait && inSearch(el) && !el.closest('form')?.contains(relatedTarget as Node | null)) this.again();
  };

  private calm(): void {
    this.wait?.();
    this.wait = null;
    this.times = 0;
  }

  stop(): void {
    this.env.doc.removeEventListener('focusout', this.left);
    this.calm();
    this.due?.();
    this.due = null;
    this.frame?.scroller.removeEventListener('scroll', this.moved);
    this.frame = null;
  }
}
