/**
 * Something that is worked out from other things, and kept for exactly as long
 * as those are the same. The mail is the big one of them: the lists of our
 * screens, the panel's counts and Home are all walks over every conversation
 * that is known, and most keys (the cursor moves, a tick) change none of it.
 *
 * No age and no guess: `from` names all that the work goes by, compared by
 * identity, and what is changed in place has a number there that each change to
 * it raises (Mail.rev). What is left out of `from` is a fault, and the random
 * use of the core looks for it: there each thing that is kept is worked out
 * anew as well every time it is asked for (lib/sim/keptRight.ts).
 */
export class Kept<T> {
  private from: readonly unknown[] = [];
  private is!: T;

  /** `work` has to change nothing, and what it returns is changed by nobody. */
  of(from: readonly [unknown, ...unknown[]], work: () => T): T {
    if (this.from.length !== from.length || from.some((x, i) => x !== this.from[i])) {
      this.is = work();
      this.from = from;
    }
    return this.is;
  }
}
