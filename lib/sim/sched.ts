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

export class Sched {
  /** Milliseconds since the run began. */
  now = 0;
  private seq = 0;
  private due: Due[] = [];
  /**
   * Runs whenever the clock is about to move on: everything due at the
   * moment that ends has happened, and this is how things stand for
   * whoever looks. (Between two things that happen at the same moment
   * nobody gets to look.)
   */
  onMoment: (() => void) | null = null;

  /** `fn` runs `ms` from now. */
  after(ms: number, fn: () => void): void {
    this.due.push({ at: this.now + ms, seq: ++this.seq, fn });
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
    const end = this.now + ms;
    for (let d = this.take(end); d; d = this.take(end)) {
      if (d.at > this.now) this.onMoment?.();
      this.now = d.at;
      d.fn();
    }
    if (end > this.now) this.onMoment?.();
    this.now = end;
  }

  /** Time runs until nothing is left to happen. */
  drain(limit = 100_000): void {
    for (let d = this.take(Infinity); d; d = this.take(Infinity)) {
      if (!limit--) throw new Error('the model of Gmail never comes to rest');
      if (d.at > this.now) this.onMoment?.();
      this.now = d.at;
      d.fn();
    }
    this.onMoment?.();
  }
}
