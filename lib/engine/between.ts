/**
 * Gmail between two views, as far as it can be told with nothing of ours
 * following its page. Gmail keeps the view it had on show until the next
 * one is in, and a list does not say which list it is. The engine names a
 * view by the address it first sees it under (gmailPort.ts): started while
 * the list of Sent is still on show under the inbox's address, it would
 * take that for the inbox. So bundles that are switched on in such a moment
 * wait for it to be over.
 *
 * Told by what was on show when Gmail last stood still: under another
 * address that very view is on its way out. Not for longer than any view of
 * Gmail's takes to come: an address can also leave the view as it is.
 */
import { cleanHash, mainView } from './dom';
import type { Env } from './env';

/** This long after its last change of address Gmail stands still, ms. */
export const STILL_MS = 2000;

export class Between {
  private at: string;
  /** On show when Gmail last stood still. */
  private still: HTMLElement | null;
  /** Gmail's address changed less than STILL_MS ago: the call that ends that. */
  private moving: (() => void) | null = null;
  private unhash: () => void;

  constructor(private env: Env) {
    this.at = cleanHash(env.hash());
    this.still = mainView(env.doc);
    this.unhash = env.onHash(() => this.moved());
  }

  /** The view on show is not the one Gmail's address names. */
  get views(): boolean {
    return !!this.moving && !!this.still && mainView(this.env.doc) === this.still;
  }

  /** What Gmail has on show now is where it stands (our screen has just left it there). */
  here(): void {
    this.still = mainView(this.env.doc);
  }

  stop(): void {
    this.unhash();
    this.moving?.();
    this.moving = null;
  }

  private moved(): void {
    const at = cleanHash(this.env.hash());
    if (at === this.at) return;
    this.at = at;
    // (A tab that was just opened had nothing on show when it was first looked at, and Gmail may build a view anew.)
    if (!this.moving && !this.still?.isConnected) this.still = mainView(this.env.doc);
    this.moving?.();
    this.moving = this.env.after(STILL_MS, () => {
      this.moving = null;
      this.here();
    });
  }
}
