/**
 * How long the user has not touched the tab: for what is asked of Gmail with
 * nobody waiting for it (scan.ts, a read of the inbox that is made again). A
 * press of ours on Gmail's buttons is nobody's hand.
 */
import type { Env } from './env';
import { isOurs } from './press';

const HANDS = ['keydown', 'mousedown', 'wheel', 'touchstart'] as const;

export class HandsOff {
  private last = -Infinity;
  private stops: (() => void)[] = [];

  constructor(private env: Pick<Env, 'doc' | 'now'>) {}

  start(): void {
    const win = this.env.doc.defaultView;
    const hand = (e: Event): void => {
      if (!isOurs(e)) this.last = this.env.now();
    };
    for (const type of HANDS) win?.addEventListener(type, hand, { capture: true, passive: true });
    this.stops.push(() => HANDS.forEach((type) => win?.removeEventListener(type, hand, { capture: true })));
  }

  stop(): void {
    for (const s of this.stops.splice(0)) s();
  }

  /** So much longer they are to stay off until it was `ms`. 0: it was. */
  left(ms: number): number {
    return Math.max(0, this.last + ms - this.env.now());
  }
}
