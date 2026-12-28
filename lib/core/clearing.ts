/**
 * A bundle that is cleared before the inbox was read. The panel starts with
 * the numbers of the last time (lastInbox.ts), while only the rows of Gmail's
 * first pages are known. Whoever clears a bundle that says 40 means the 40,
 * and is on the next one a moment later. So what is known of it goes at
 * once, and what the reading brings of it goes with that as it comes to be
 * known: one change, by the ids of the conversations as ever, and one z.
 *
 * Only what was in the inbox at the key. Mail that came in since is not what
 * the key was about, and no row says when it came. Two things together do:
 * - The number of a conversation's last message, which counts up with the
 *   time (lib/engine/parted.ts goes by that as well). It has to be below the
 *   highest one that was known at the key: a message from after that is
 *   above it, and one from the moment before it nobody here has seen.
 * - Its place. What came back into the inbox by itself (it was snoozed) has
 *   the number it had, and stands above mail with a higher one. Such a row
 *   counts as new as the newest below it.
 * Of what a page tells no number for, nothing is known, and it stays.
 *
 * Each conversation is judged once, by the first list of the inbox that shows
 * it. It is over with the reading, with z, with Gmail's own Undo, and where
 * the change could not be made: the rest shows again then.
 */
import { inView, type Grouping } from './bundles';
import type { Counted } from './panel';
import type { Command, Facts, ThreadId, ViewKey } from './types';

/** The number of a conversation's last message, as Gmail's row of it says it (hex). Null: no row says it. */
export type LastMessage = (id: ThreadId) => string | null;

/** Two of them compare as text. */
const even = (n: string): string => n.padStart(20, '0');

/** The highest of those numbers. Null: none is known. */
export function newestOf(ids: readonly ThreadId[], last: LastMessage): string | null {
  return ids.reduce<string | null>((top, id) => {
    const n = last(id);
    return n !== null && (top === null || even(n) > top) ? even(n) : top;
  }, null);
}

/** This message came after the newest of then. */
export const isAfter = (last: string, newest: string): boolean => even(last) > newest;

export class Clearing {
  private knew: Set<ThreadId>;

  /** `knew`: every conversation that was known at the key. `newest`: the highest number among those of the inbox. `by`: what was a bundle then. */
  constructor(
    readonly cmd: Command,
    private key: ViewKey,
    private by: Grouping,
    knew: readonly ThreadId[],
    private newest: string,
  ) {
    this.knew = new Set(knew);
  }

  /** The bundle had this one, going by how it was noted. */
  had(noted: Counted): boolean {
    return inView(this.key, { ...noted, inbox: true } as Facts, this.by);
  }

  /** Rows of the inbox came in, in its order: those of them that go with the bundle. */
  joins(rows: readonly Facts[], last: LastMessage): ThreadId[] {
    const out: ThreadId[] = [];
    let below = '';
    for (const f of [...rows].reverse()) {
      const own = last(f.id);
      if (own !== null && even(own) > below) below = even(own);
      if (this.knew.has(f.id)) continue;
      this.knew.add(f.id);
      if (own !== null && below < this.newest && inView(this.key, f, this.by)) out.unshift(f.id);
    }
    return out;
  }
}
