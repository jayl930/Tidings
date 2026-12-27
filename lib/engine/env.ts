/**
 * The world the engine runs in: Gmail's page, its address, time, and a word
 * when something changed. The engine itself never names the page, a timer
 * or the clock (lib/structure.test.ts keeps it so): in Gmail's tab this is
 * the browser (lib/engine/browser.ts), in a test it is a page made for the
 * test, with time that only moves when the test moves it (lib/fakepage).
 */
export interface Env {
  /** Gmail's page. */
  readonly doc: Document;
  /** Where Gmail is: its address after the '#', as it is written there. */
  hash(): string;
  /**
   * Send Gmail there. `push`: as a new step in the tab's history, so the
   * browser's Back comes back to where Gmail is now. Without it the step
   * Gmail is on is written over, and the history is as long as before.
   * Sending Gmail where it already is does nothing. `theirs`: the user
   * asked for that step itself, as with a link of Gmail's. It is theirs
   * then, and not one that was added for something shown on it (`mine`).
   */
  go(hash: string, push?: boolean, theirs?: boolean): void;
  /**
   * The step of the tab's history Gmail is on is one `go` added for us, and only
   * `go` has written over it since: one step back is where Gmail was when
   * it was added.
   */
  mine(): boolean;
  /**
   * Back, in the tab's history, to the inbox's list below the step `go`
   * added last: past that step, and past one that someone else added on
   * top of it, or two (Gmail went off by itself, was sent back over the step
   * it had added, and did so again: strays.ts). Nothing is written over, and the browser's Back then leads
   * where it led before that step was added. The address changes a moment
   * after the call. False, and nothing done: there is no such step just
   * below, or it is not the inbox's list.
   */
  rewind(): boolean;
  /**
   * Someone else added the step Gmail is on, on top of the one `go` added
   * last, and `rewind` would go back past both. It is so until that is
   * done, which is a moment after the call, also where the address is the
   * same on both ends of the way.
   */
  atop(): boolean;
  /**
   * Who had the tab go to the address it is at. 'us': `go`, whoever of ours
   * called it. 'user': they did, by the browser's own means (Back, Forward,
   * an address typed in, a link the page leaves to the browser). 'page':
   * Gmail's own code, whether of itself or for something the user pressed
   * in it. Null: it has not gone anywhere yet, or the browser does not say.
   */
  by(): 'us' | 'user' | 'page' | null;
  /** `fn` runs `ms` from now. The call it returns takes it back. */
  after(ms: number, fn: () => void): () => void;
  /** The time, in ms, on the clock the browser's own animations go by. */
  now(): number;
  /**
   * `fn` runs just before the next frame is painted, with the time of that
   * frame. Not at all while the tab is not on show. The call it returns
   * takes it back.
   */
  frame(fn: (at: number) => void): () => void;
  /**
   * `fn` runs after something under `node` changed: an element came or
   * went, or one is marked or worded another way. It runs once for all
   * that changed together, after Gmail's own code is done with it. Returns
   * the call that stops it.
   */
  watch(node: Node, fn: () => void): () => void;
  /**
   * The same, for whoever keeps what they have read under `node`: `fn` is
   * told what changed. `latest`: what has changed that `fn` was not told
   * yet, for whoever reads there before it is. It is not told again, but
   * `fn` runs all the same, when it would have. (It may be told of nothing.)
   */
  follow(node: Node, fn: (changes: readonly Change[]) => void): { latest(): readonly Change[]; stop(): void };
  /**
   * `fn` runs for every change of one attribute of `node`, with the value
   * it had before: each change is told, also one that was undone again
   * before anyone could have looked. Returns the call that stops it.
   */
  attr(node: Element, name: string, fn: (was: string | null) => void): () => void;
  /**
   * `fn` runs when one of the elements `els` came to another size, or went
   * off the page (it has none then): before the browser paints it, so what
   * is put right there never shows wrong. Once soon after the call, too.
   * Returns the call that stops it.
   */
  sizes(els: readonly Element[], fn: () => void): () => void;
  /**
   * `fn` runs after Gmail's address changed, or the tab went to another
   * step of its history. Returns the call that stops it.
   */
  onHash(fn: () => void): () => void;
}

/** One change under a node that is followed (Env.follow). */
export interface Change {
  /** What is marked or worded another way, or had something come or go right in it. */
  readonly target: Node;
  /** What came there, with all that is in it. */
  readonly addedNodes: Iterable<Node>;
}
