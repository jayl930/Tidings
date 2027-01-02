/**
 * The tab Gmail's page is in, as much of it as Gmail's page deals with:
 * its address and its history. In a test without a browser it is kept
 * here (ModelTab), where it can also be looked at. In a real tab it is the
 * browser's own (e2e/v2/gmail.ts).
 */
import { cleanHash } from '../engine/dom';
import type { TabSteps } from '../engine/env';

export interface Tab {
  /** The address after the '#'. */
  address(): string;
  /**
   * Somewhere else: as a new step of the history (`push`), or written over
   * the step the tab is on. `ours`: through the engine's own door, as a step
   * of ours. `door`: through that door, whoever's step it is.
   */
  go(hash: string, push: boolean, ours: boolean, door?: boolean): void;
  /** The browser's Back. `own`: Gmail's own code goes back in the history, and the user has pressed nothing of the browser's. */
  back(own?: boolean): void;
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
  /** Back over the step Gmail has added by itself, and at `hash` there (Env.takeBack). False: not done, and always in a real tab. */
  takeBack(hash: string, step: string | null): boolean;
  /** On a step someone else added on top of the engine's last one, with the inbox's list below that (Env.atop). A real tab cannot tell. */
  atop(): boolean;
  /** What the engine and the app ask of the steps themselves (Env.held, spare, parts, steps). A real tab cannot tell. */
  held(): boolean;
  spare(): boolean;
  parts(): void;
  readonly steps: TabSteps;
  /** Who had the tab go where it is (Env.by). A real tab cannot tell. */
  by(): 'us' | 'user' | 'page' | null;
  /** The address one step back. None at the first step, and where it cannot be told. */
  below(): string | null;
  /** The step below holds a screen of ours. A real tab cannot tell. */
  holdsBelow(): boolean;
  /** `fn` runs whenever the tab came to be at another address or another step, however it did. */
  onMove(fn: () => void): void;
}

const INBOX = /^(inbox)?(\?|$)/;

/** A tab without a browser. Its history, oldest first, and the step it is on are there to be looked at. */
export class ModelTab implements Tab {
  /** `ours`: the step was added through the engine's own door, and only that has written over it since. */
  readonly history: { hash: string; ours: boolean }[];
  step = 0;
  /** What the steps are known by, one for each, and those that hold a screen of ours. */
  private keys = ['step 0'];
  private made = 0;
  /** Whether what a step's address says was last written through the engine's own door, for something of ours. */
  private byUs = [false];
  /** The address a step was added for by the user or by Gmail: written back there by the engine (lib/engine/strays.ts), it is theirs still. */
  private meant: (string | null)[] = [null];
  private screens = new Set<string>();
  /** How often the user, or the engine after them, has gone to another step. */
  private walks = 0;
  /** Where the engine's last step is. None, or no more: -1. */
  private last = -1;
  private who: 'us' | 'user' | 'page' | null = null;
  private moved: () => void = () => {};
  private walked: ((by: -1 | 1) => void) | null = null;

  /** `at`: the address the tab is opened on. */
  constructor(at = 'inbox') {
    this.history = [{ hash: at, ours: false }];
  }

  address(): string {
    return this.history[this.step]!.hash;
  }

  go(hash: string, push: boolean, ours: boolean, door = ours): void {
    this.who = door ? 'us' : 'page';
    // (Gmail writes the messages that are open into the address: the step is whose it was.)
    if (!push && cleanHash(hash) === cleanHash(this.address())) {
      this.history[this.step]!.hash = hash;
      return this.moved();
    }
    if (ours && (push || this.mine()) && this.leftOne()) [push, this.step] = [false, this.step - 1];
    if (push) this.add(hash, ours);
    // (Written over by Gmail the step is ours still, as in the browser, where it keeps its key: e2e/engine-env.mjs.)
    else this.history[this.step]!.hash = hash;
    if (push && !ours) this.meant[this.step] = hash;
    this.byUs[this.step] = ours && this.meant[this.step] !== hash;
    this.moved();
  }

  /** Gmail has left an email of ours by a step of its own to its list, and is on that still (as in lib/engine/browser.ts). */
  private leftOne(): boolean {
    return !this.held() && INBOX.test(this.address()) && !!this.history[this.step - 1]?.ours;
  }

  private add(hash: string, ours: boolean): void {
    this.history.length = this.keys.length = this.byUs.length = this.meant.length = this.step + 1;
    this.history.push({ hash, ours });
    this.keys.push(`step ${++this.made}`);
    this.byUs.push(true);
    this.meant.push(null);
    this.step++;
    if (ours) this.last = this.step;
    else if (this.last >= this.step) this.last = -1;
  }

  back(own = false): void {
    if (this.step === 0) throw new Error('the browser was sent back out of Gmail');
    this.walk(-1, own);
  }

  forward(): boolean {
    if (this.step === this.history.length - 1) return false;
    this.walk(1);
    return true;
  }

  /** The user goes there. (Those who have the screens hear of it first, as in the browser: lib/engine/browser.ts.) */
  private walk(by: -1 | 1, own = false): void {
    const walk = ++this.walks;
    this.come(this.step + by, own ? 'page' : 'user');
    if (!own) this.walked?.(by);
    // (Gmail hears of it once that is done, and only where the tab is in the end. It does so where a step was added on that
    // way, too: Chromium tells the page all the same, 2027-01-01, e2e/engine-env.mjs.)
    if (this.walks === walk) this.moved();
  }

  private come(step: number, who: 'us' | 'user' | 'page'): void {
    this.step = step;
    this.who = who;
    if (this.held() && !INBOX.test(this.address())) this.history[step] = { hash: 'inbox', ours: false };
  }

  mine(): boolean {
    return this.history[this.step]!.ours;
  }

  held(): boolean {
    return this.holds(this.step);
  }

  /** The step there holds a screen of ours. */
  holds(step: number): boolean {
    return this.screens.has(this.keys[step] ?? '');
  }

  /** The address of the step there, where Gmail was last sent to it for us, and it is no screen of ours and no page of the inbox: only an email the user had up may stand there. */
  sentTo(step: number): string | null {
    const hash = this.history[step]?.hash;
    return hash !== undefined && this.byUs[step] && !this.holds(step) && !/^(inbox(\/p\d+)?)?(\?|$)/.test(hash) ? hash : null;
  }

  /** The address the step there was added for by the user or by Gmail, whatever was written over it since. Null: it was not, or it is the first. */
  madeFor(step: number): string | null {
    return this.meant[step] ?? null;
  }

  spare(): boolean {
    return this.mine() && INBOX.test(this.address()) && this.holds(this.past() ?? -1);
  }

  parts(): void {
    this.add(this.address(), true);
  }

  readonly steps: TabSteps = {
    at: () => this.keys[this.step]!,
    below: () => this.keys[this.step - 1] ?? null,
    list: () => {
      let i = this.step - 1;
      while (this.history[i]?.ours) i--;
      return this.keys[i] ?? null;
    },
    there: (step) => this.keys.includes(step),
    hold: (added) => {
      if (added) this.add(this.address(), false);
      this.history[this.step]!.ours = false;
      if (this.last === this.step) this.last = -1;
      this.screens.add(this.keys[this.step]!);
    },
    spares: () => {
      this.history[this.step]!.ours = true;
      this.last = this.step;
      this.screens.delete(this.keys[this.step]!);
    },
    recall: (held) => {
      const left = held.filter((k) => this.keys.includes(k));
      for (const k of left) this.screens.add(k);
      return left;
    },
    on: (by) => {
      if (!this.history[this.step + by]) return false;
      this.walk(by);
      return true;
    },
    onWalk: (fn) => {
      this.walked = fn;
      return () => void (this.walked = null);
    },
  };

  /** Where `rewind` leads. Null: nowhere. */
  private past(): number | null {
    for (let i = this.step; i >= 0 && i >= this.step - 2; i--) {
      if (i < this.step && this.holds(i)) return i;
      if (!this.history[i]!.ours || this.history[i - 1]?.ours) continue;
      return i > 0 && (this.holds(i - 1) || INBOX.test(this.history[i - 1]!.hash)) ? i - 1 : null;
    }
    return null;
  }

  rewind(): boolean {
    const to = this.past();
    if (to === null) return false;
    this.come(to, 'us');
    this.moved();
    return true;
  }

  takeBack(hash: string, step: string | null): boolean {
    const was = (i: number): boolean => this.keys[i] === step || this.history[i]!.ours || this.holds(i);
    let to = this.step;
    if (was(to)) return false;
    while (to >= 0 && !was(to)) to--;
    if (to < 0) return false;
    this.come(to, 'us');
    this.history[to]!.hash = hash;
    this.byUs[to] = this.meant[to] !== hash;
    this.moved();
    return true;
  }

  atop(): boolean {
    const below = this.step - 1;
    if (this.holds(below)) return !this.mine() && !this.held() && !INBOX.test(this.history[below]!.hash);
    return this.last > 0 && this.last === below && this.history[this.last]!.ours && (this.holds(below - 1) || INBOX.test(this.history[below - 1]!.hash));
  }

  by(): 'us' | 'user' | 'page' | null {
    return this.who;
  }

  below(): string | null {
    return this.step > 0 ? this.history[this.step - 1]!.hash : null;
  }

  holdsBelow(): boolean {
    return this.holds(this.step - 1);
  }

  onMove(fn: () => void): void {
    this.moved = fn;
  }
}
