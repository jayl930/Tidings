/**
 * Time for the model of Gmail: a clock that only moves when a test moves
 * it, and random numbers that come out the same for the same seed. A run
 * that fails can be run again exactly, from its seed alone.
 */

/** Random numbers in [0, 1) from a seed (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Due {
  at: number;
  seq: number;
  fn: () => void;
}

/** So often a scene moves the clock on at the most: no scene there is comes near it. */
export const MOVES = 400_000;
/** And so much happens at one moment at the most. */
export const AT_ONCE = 50_000;

export class Sched {
  /** Milliseconds since the run began. */
  now = 0;
  /**
   * How often the clock was moved on. A scene that waits for something, moment
   * by moment, waits for ever where the code is broken so that it never comes,
   * and all the tests of its file with it: the long checks (mutate.mjs) stood
   * still for eight minutes, and nobody was told why. So it ends, and says so.
   */
  private moves = 0;
  private seq = 0;
  /** The same for what comes before all that (`next`): always lower. */
  private first = -Number.MAX_SAFE_INTEGER;
  private due: Due[] = [];
  /**
   * Runs whenever the clock is about to move on: everything due at the
   * moment that ends has happened, and this is how things stand for
   * whoever looks. (Between two things that happen at the same moment
   * nobody gets to look.)
   */
  onMoment: (() => void) | null = null;

  /** These run at the end of each thing that happens, before the next one: a page that is watched says then what it changed. */
  readonly ends = new Set<() => void>();

  /** `fn` runs `ms` from now. */
  after(ms: number, fn: () => void): void {
    this.due.push({ at: this.now + ms, seq: ++this.seq, fn });
  }

  /**
   * `fn` runs as soon as what happens now is over, before anything else that
   * is due at this same moment. That is how a browser tells whoever watches a
   * page of what a script has changed there: at the end of that script, with no
   * timer and no key in between.
   */
  next(fn: () => void): void {
    this.due.push({ at: this.now, seq: ++this.first, fn });
  }

  /** How many things are still to happen. */
  pending(): number {
    return this.due.length;
  }

  private take(until: number): Due | undefined {
    let best = -1;
    for (let i = 0; i < this.due.length; i++) {
      const d = this.due[i]!;
      if (d.at > until) continue;
      const b = this.due[best];
      if (!b || d.at < b.at || (d.at === b.at && d.seq < b.seq)) best = i;
    }
    return best < 0 ? undefined : this.due.splice(best, 1)[0];
  }

  /** `ms` pass: everything due in them happens, in order. */
  advance(ms: number): void {
    if (++this.moves > MOVES) throw new Error(`the clock was moved on ${MOVES} times: what is waited for never comes`);
    const end = this.now + ms;
    // (What a scene did itself since the clock was moved on last.)
    for (const fn of [...this.ends]) fn();
    let left = AT_ONCE;
    for (let d = this.take(end); d; d = this.take(end)) {
      // (One thing brings the next, and no time passes: a tab would stand still for ever, and a test took all the memory there is.)
      if (d.at > this.now) left = AT_ONCE;
      else if (!left--) throw new Error(`more than ${AT_ONCE} things happened at one moment: it never ends`);
      if (d.at > this.now) this.onMoment?.();
      this.now = d.at;
      d.fn();
      for (const fn of [...this.ends]) fn();
    }
    if (end > this.now) this.onMoment?.();
    this.now = end;
  }

  /** Time runs until nothing is left to happen. */
  drain(limit = 100_000): void {
    for (const fn of [...this.ends]) fn();
    for (let d = this.take(Infinity); d; d = this.take(Infinity)) {
      if (!limit--) throw new Error('the model of Gmail never comes to rest');
      if (d.at > this.now) this.onMoment?.();
      this.now = d.at;
      d.fn();
      for (const fn of [...this.ends]) fn();
    }
    this.onMoment?.();
  }
}
