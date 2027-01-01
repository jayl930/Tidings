/**
 * How much of what Gmail was told its server knows of by now.
 *
 * A search goes by what the server knows, and that hears of a change later. How
 * much later nobody can see. Looked up on 2027-01-01 it was two seconds at most,
 * but what is known besides is how long a change may be lost with its tab, over a
 * minute at times (told.ts). So the same two minutes are waited here. Until then
 * mail that was archived a moment ago may be found "in the inbox", and mail that
 * was brought back may not be, or with the labels and the star it had before: what
 * a search says of it is not gone by (lib/core/mail.ts, `unheard`), and Home does
 * not ask for it yet (lib/core/onHome.ts). Gmail's own list knows at once.
 *
 * The core has a number for every change. How far those had come is noted every
 * NOTE_MS, for as long as there is any of it: each change has its own time, and
 * none waits for that of the one before.
 */
import type { Core } from '../core/core';
import type { Env } from '../engine/env';
import { HELD_MS } from './told';

const NOTE_MS = 20_000;

export class Served {
  /** Runs while the server may not know yet of everything Gmail was told. */
  private held: (() => void) | null = null;
  /** The number up to which it does. */
  private to = 0;
  /** How far the numbers had come, each time that was noted, and the server may not know so much yet. */
  private marks: number[] = [];
  private unwatch: () => void;

  constructor(
    private env: Pick<Env, 'after'>,
    private core: Core,
  ) {
    core.served(0);
    this.unwatch = core.watch(() => this.look());
  }

  private look(): void {
    const now = this.core.mail.now();
    if (this.held) return;
    if (now === this.to) return void (this.marks = []);
    this.marks.push(now);
    this.held = this.env.after(NOTE_MS, () => {
      this.held = null;
      const known = this.marks.length * NOTE_MS < HELD_MS ? this.to : this.marks.shift()!;
      if (known !== this.to) this.core.served((this.to = known));
      this.look();
    });
  }

  stop(): void {
    this.unwatch();
    this.held?.();
  }
}
