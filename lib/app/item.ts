/**
 * One value the user's settings are kept in: read once, followed from then
 * on, and changed.
 *
 * The value belongs to others too: the options page, the same code in another
 * tab. So a change never writes down what is remembered here. It is the few
 * fields that change, made from the value as it stands: the value is read
 * again, those fields go over it, and everything else in it stays as it was
 * found, also what this code does not know. Whoever draws by the value goes by
 * the change at once, without waiting for any of that.
 *
 * - Until a change is kept it goes over whatever comes in: a word about the
 *   value as it was before must not take it back for a moment.
 * - One write at a time. What is changed meanwhile goes in the next one.
 * - Two tabs can read the same value and then write one after the other: the
 *   second undoes what the first changed. Both hear of it, each a value that
 *   lacks its own change, and put their change over that once more. (Once
 *   only: of two that change the same field, one has to be the last.)
 * - What could not be read is not written over: the change holds in this tab
 *   and is not kept. A write then would take everything else with it.
 */

/** Where the settings are kept, as the app is handed it. */
export interface Kept {
  /** `fn` gets the value kept under `key`: null when there is none, undefined when it could not be read. */
  read(key: string, fn: (value: unknown) => void): void;
  /** `fn` gets the new value whenever the one under `key` changes, in this tab or in another. Returns the call that stops it. */
  watch(key: string, fn: (value: unknown) => void): () => void;
  /** `value` is kept under `key` from now on, in place of what was there. `done` runs once it is (true), or when it could not be. */
  write(key: string, value: unknown, done: (kept: boolean) => void): void;
}

/**
 * The fields a change gives a value, made from the value as it stands. It
 * can be made more than once, over a value that has it already too: it
 * changes nothing then ("this label is pinned", never "one more label").
 */
export type Change<T> = (now: T) => Partial<T>;

/** Whoever made a change hears whether it was kept. */
export type Told = (kept: boolean) => void;

type Fields = Record<string, unknown>;
export const fields = (v: unknown): Fields => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Fields) : {});
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export class Item<T extends object> {
  /** The value as it stands here: the kept one with the changes that are not kept yet, or the default until it was read. */
  now: T;
  /** It was read, or a change of it came in. */
  known = false;
  /** Where it is kept. Another object each time it is put somewhere: an answer that was asked for before that is nobody's. */
  private at: { key: string } | null = null;
  private unwatch: (() => void) | null = null;
  /** Changes made here that are not kept yet, oldest first. */
  private due: { fn: Change<T>; told?: Told }[] = [];
  /** A write is on its way, from the look at what is kept until the word that it is done. */
  private saving = false;
  /** The last value that came in since that look. None: none did. */
  private came: Fields | null = null;
  /** The last value that came in since ours was written and that lacks a change made here: somebody else's. */
  private without: Fields | null = null;

  /** `as`: a kept value as this code knows it, whatever it lacks as the default. `changed` runs whenever `now` or `known` is another than before. */
  constructor(
    private kept: Kept,
    private as: (value: unknown) => T,
    private changed: () => void,
  ) {
    this.now = as(null);
  }

  /** The value is the one kept under `key` from now on. (What was changed before it had a name goes with it.) */
  under(key: string): void {
    this.leave();
    const at = (this.at = { key });
    // A change that came in meanwhile is newer than what the read brings.
    let got = false;
    const take = (v: unknown): void => {
      if (this.at !== at) return;
      got = true;
      this.take(fields(v));
    };
    this.unwatch = this.kept.watch(key, take);
    this.kept.read(key, (v) => !got && take(v));
    if (this.due.length) this.save();
  }

  /** The value changes, here at once and then where it is kept. */
  change(fn: Change<T>, told?: Told): void {
    this.due.push({ fn, told });
    this.set({ ...this.now, ...fn(this.now) }, this.known);
    this.save();
  }

  /** It is neither followed nor changed any more. */
  leave(): void {
    this.unwatch?.();
    this.unwatch = null;
    if (this.at === null) return;
    this.at = null;
    for (const { told } of this.due.splice(0)) told?.(false);
    this.saving = false;
  }

  private take(v: Fields): void {
    this.came = v;
    const mine = this.over(v);
    if (!same(mine, v)) this.without = v;
    this.set(mine, true);
  }

  private set(v: object, known: boolean): void {
    const next = this.as(v);
    if (known === this.known && same(next, this.now)) return;
    this.now = next;
    this.known = known;
    this.changed();
  }

  /** `v` with the changes that are not kept yet over it. Nothing else in it is touched. */
  private over(v: Fields): Fields {
    return this.due.reduce<Fields>((out, { fn }) => ({ ...out, ...fn(this.as(out)) }), v);
  }

  /** What is due is kept: over the value as it is at this moment. */
  private save(): void {
    const { at } = this;
    if (at === null || this.saving) return;
    this.saving = true;
    this.came = null;
    this.kept.read(at.key, (v) => {
      if (this.at !== at) return;
      // (What came in meanwhile is newer than what the read brings.)
      const was = this.came ?? (v === undefined ? null : fields(v));
      if (was) this.write(at, was, this.due.length, false);
      else this.settle(this.due.length, false);
    });
  }

  /** The first `n` changes that are due go over `was`. `again`: they did already, and somebody else's value came in without them. */
  private write(at: { key: string }, was: Fields, n: number, again: boolean): void {
    const value = this.over(was);
    if (same(value, was)) return this.settle(n, true);
    this.without = null;
    this.kept.write(at.key, value, (kept) => {
      if (this.at !== at) return;
      if (this.without && !again) this.write(at, this.without, n, true);
      else this.settle(n, kept);
    });
  }

  /** The first `n` changes are kept, or cannot be: they are the value's own from now on. */
  private settle(n: number, kept: boolean): void {
    const over = this.due.splice(0, n);
    this.saving = false;
    for (const { told } of over) told?.(kept);
    if (this.due.length) this.save();
  }
}
