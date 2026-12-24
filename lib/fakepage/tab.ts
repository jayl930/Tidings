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
   * the step the tab is on. `ours`: through the engine's own door.
   */
  go(hash: string, push: boolean, ours: boolean): void;
  /** The browser's Back. */
  back(): void;
  /** The browser's Forward. */
  forward(): void;
  /**
   * The step the tab is on was added through the engine's own door, and
   * only that has written over it since. A real tab cannot tell: there the
   * engine asks the browser itself.
   */
  mine(): boolean;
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
  private moved: () => void = () => {};

  /** `at`: the address the tab is opened on. */
  constructor(at = 'inbox') {
    this.history = [{ hash: at, ours: false }];
  }

  address(): string {
    return this.history[this.step]!.hash;
  }

  go(hash: string, push: boolean, ours: boolean): void {
    if (push) {
      this.history.length = this.step + 1;
      this.history.push({ hash, ours });
      this.step++;
    } else this.history[this.step] = { hash, ours: ours && this.history[this.step]!.ours };
    this.moved();
  }

  back(): void {
    if (this.step === 0) throw new Error('the browser was sent back out of Gmail');
    this.step--;
    this.moved();
  }

  forward(): void {
    if (this.step === this.history.length - 1) return;
    this.step++;
    this.moved();
  }

  mine(): boolean {
    return this.history[this.step]!.ours;
  }

  below(): string | null {
    return this.step > 0 ? this.history[this.step - 1]!.hash : null;
  }

  onMove(fn: () => void): void {
    this.moved = fn;
  }
}
