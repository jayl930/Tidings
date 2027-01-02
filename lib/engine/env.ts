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
   * The step of the tab's history Gmail is on is one `go` added for us, and only
   * `go` has written over it since: one step back is where Gmail was when
   * it was added.
   */
  mine(): boolean;
  /**
   * Someone else added the step Gmail is on, on top of the one `go` added
   * last, and `rewind` would go back past both. It is so until that is
   * done, which is a moment after the call, also where the address is the
   * same on both ends of the way.
   */
  atop(): boolean;
  /**
   * The step Gmail is on holds a screen of ours the user went to
   * (lib/app/steps.ts). Behind our list Gmail is sent somewhere over it, and
   * back: when the browser's Back comes to it, its address is the inbox's
   * again before Gmail or anyone else hears of it.
   */
  held(): boolean;
  /** The step Gmail is on is one of ours that nothing is on any more (the email was closed), on top of one that holds the screen on show: Back would change nothing. */
  spare(): boolean;
  /** The same step once more, on top of the one Gmail is on, as one added for an email. (Gmail was sent to it behind our list, and it is the user's now.) */
  parts(): void;
  /** What the tab's history is to whoever keeps the screens in it. */
  readonly steps: TabSteps;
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
   * `fn` runs after something came or went right under body, or changed on or
   * in one of `els`: told as for `watch`, and nothing else on the page is
   * watched for it. Returns the call that stops it.
   */
  popups(els: readonly Element[], fn: () => void): () => void;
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
   * What the browser knows of the user's hands that the page around a frame is
   * not told. `touch`: the screen can be touched. `pressed`: something was
   * pressed in this tab since it was loaded, wherever that was. (False too
   * where the browser does not say.)
   */
  hands(): { touch: boolean; pressed: boolean };
  /**
   * `fn` runs after Gmail's address changed, or the tab went to another
   * step of its history. Returns the call that stops it.
   */
  onHash(fn: () => void): () => void;
}

/** The steps of the tab's history, for whoever has our screens in them (lib/app/steps.ts). */
export interface TabSteps {
  /** What the step the tab is on is known by, for as long as it is there: also once it is written over, and when the tab is loaded anew. Null: the browser does not say. */
  at(): string | null;
  /** The same of the step below. Null too where there is none of this page's. */
  below(): string | null;
  /** The step known by this is still in the tab's history. */
  there(step: string): boolean;
  /** The step the tab is on holds a screen of ours from now on. `added`: one is added on top for it, with the same address. */
  hold(added: boolean): void;
  /** The same of the nearest step below that is not one of an email of ours: the list those were opened from. */
  list(): string | null;
  /** It shows what that one holds already: it is one that is done with (Env.spare). */
  spares(): void;
  /** Those of these that are still there held screens of ours before the tab was loaded anew. The others are gone: what is left is the answer. */
  recall(held: readonly string[]): string[];
  /** One step further back (-1), or forward (1). False, and nothing done: this page has none there. */
  on(by: -1 | 1): boolean;
  /**
   * `fn` runs when the user came to another step by the browser's Back or
   * Forward, before anyone hears of the address. `by`: which of the two.
   * Returns the call that stops it.
   */
  onWalk(fn: (by: -1 | 1) => void): () => void;
}

/** One change under a node that is followed (Env.follow). */
export interface Change {
  /** What is marked or worded another way, or had something come or go right in it. */
  readonly target: Node;
  /** What came there, with all that is in it. */
  readonly addedNodes: Iterable<Node>;
  /** What went from there. */
  readonly removedNodes: Iterable<Node>;
  /** The attribute that is another one now. Null: it was no attribute that changed. */
  readonly attributeName: string | null;
}

/** The world with the means to send Gmail anywhere. course.ts has it, and hands out the door. */
export interface Wheel extends Env {
  /**
   * Send Gmail there. `push`: as a new step in the tab's history, so the
   * browser's Back comes back to where Gmail is now. Without it the step
   * Gmail is on is written over, and the history is as long as before.
   * Sending Gmail where it already is does nothing. `theirs`: the user
   * asked for that step itself, as with a link of Gmail's. It is theirs
   * then, and not one that was added for something shown on it (`mine`).
   * Where Gmail has left an email of ours by itself, for its list and by a step
   * of its own (the email was archived, say), none is added for what comes next:
   * the tab goes back over Gmail's step, to that of the email, and is there.
   */
  go(hash: string, push?: boolean, theirs?: boolean): void;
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
   * Gmail went off by itself, by a step of its own, and is to be at `hash` as
   * before: back over that step, and there. Written over that step (`go`) the
   * address would stand in the tab's history twice, with nobody to go by the
   * upper one: whatever came on top of it, Back led to where Gmail had been for
   * us behind our list. The address counts as the new one at once, and is a
   * moment after the call. `step`: the one Gmail was seen on last where it was to
   * be (TabSteps.at); a step of ours on top of that is it, too. False, and nothing
   * done: Gmail wrote over the step it was on.
   */
  takeBack(hash: string, step: string | null): boolean;
}

/** The world for whoever sends Gmail somewhere (course.ts). */
export interface Door extends Env {
  /** `Wheel.go`, with whose word it is: the engine's, for what it has to do, or the user's, who asked for that very place. */
  go(by: 'us' | 'user', hash: string, push?: boolean, theirs?: boolean): void;
  rewind(): boolean;
}
