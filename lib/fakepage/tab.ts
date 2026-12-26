/**
 * The tab Gmail's page is in, as much of it as Gmail's page deals with:
 * its address and its history. In a test without a browser it is kept
 * here (ModelTab), where it can also be looked at. In a real tab it is the
 * browser's own (e2e/v2/gmail.ts).
 */
export interface Tab {
  /** The address after the '#'. */
  address(): string;
  /**
   * Somewhere else: as a new step of the history (`push`), or written over
   * the step the tab is on. `ours`: through the engine's own door, as a step
   * of ours. `door`: through that door, whoever's step it is.
   */
  go(hash: string, push: boolean, ours: boolean, door?: boolean): void;
  /** The browser's Back. */
  back(): void;
  /** The browser's Forward. False: the tab is on its last step, and nothing happens. A real tab cannot tell. */
  forward(): boolean | void;
  /**
   * The step the tab is on was added through the engine's own door, and
   * only that has written over it since. A real tab cannot tell: there the
   * engine asks the browser itself.
   */
  mine(): boolean;
  /** Back to the step below the one last added through the engine's own door, as the engine asks for it (Env.rewind). False: not done. A real tab cannot tell. */
  rewind(): boolean;
  /** On a step someone else added on top of the engine's last one, with the inbox's list below that (Env.atop). A real tab cannot tell. */
  atop(): boolean;
  /** Who had the tab go where it is (Env.by). A real tab cannot tell. */
  by(): 'us' | 'user' | 'page' | null;
  /** The address one step back. None at the first step, and where it cannot be told. */
  below(): string | null;
  /** `fn` runs whenever the tab came to be at another address or another step, however it did. */
  onMove(fn: () => void): void;
}

/** A tab without a browser. Its history, oldest first, and the step it is on are there to be looked at. */
export class ModelTab implements Tab {
  /** `ours`: the step was added through the engine's own door, and only that has written over it since. */
  readonly history: { hash: string; ours: boolean }[];
  step = 0;
  /** Where the engine's last step is. None, or no more: -1. */
  private last = -1;
  private who: 'us' | 'user' | 'page' | null = null;
  private moved: () => void = () => {};

  /** `at`: the address the tab is opened on. */
  constructor(at = 'inbox') {
    this.history = [{ hash: at, ours: false }];
  }

  address(): string {
    return this.history[this.step]!.hash;
  }

  go(hash: string, push: boolean, ours: boolean, door = ours): void {
    this.who = door ? 'us' : 'page';
    if (push) {
      this.history.length = this.step + 1;
      this.history.push({ hash, ours });
      this.step++;
      if (ours) this.last = this.step;
      else if (this.last >= this.step) this.last = -1;
    } else this.history[this.step] = { hash, ours: ours && this.history[this.step]!.ours };
    this.moved();
  }

  back(): void {
    if (this.step === 0) throw new Error('the browser was sent back out of Gmail');
    this.step--;
    this.who = 'user';
    this.moved();
  }

  forward(): boolean {
    if (this.step === this.history.length - 1) return false;
    this.step++;
    this.who = 'user';
    this.moved();
    return true;
  }

  mine(): boolean {
    return this.history[this.step]!.ours;
  }

  rewind(): boolean {
    for (let i = this.step; i > 0 && i >= this.step - 2; i--) {
      if (!this.history[i]!.ours) continue;
      if (!/^(inbox)?(\?|$)/.test(this.history[i - 1]!.hash)) return false;
      this.step = i - 1;
      this.who = 'us';
      this.moved();
      return true;
    }
    return false;
  }

  atop(): boolean {
    return this.last > 0 && this.last === this.step - 1 && this.history[this.last]!.ours && /^(inbox)?(\?|$)/.test(this.history[this.last - 1]!.hash);
  }

  by(): 'us' | 'user' | 'page' | null {
    return this.who;
  }

  below(): string | null {
    return this.step > 0 ? this.history[this.step - 1]!.hash : null;
  }

  onMove(fn: () => void): void {
    this.moved = fn;
  }
}
