/**
 * Gmail's own blink of a star. Some 2.1s after a star was put on, Gmail
 * takes it off in the conversation's row and puts it back: for 65 to 73ms
 * in its list, for 280ms with an email open (live 2026-12-24). Taken at its
 * word the star would go off and on again on our screen as well, and with
 * it whatever goes by it.
 *
 * So a star Gmail was told of is steady for a while. Once its row has shown
 * it, the row saying the opposite counts only when it has said so for some
 * time; back before that, nothing was. The same for a star that was taken
 * off and shows once more. (Until the row has shown it, it is merely behind,
 * and is read as it is: it is the proof that Gmail did what it was told.)
 */
import type { ThreadId } from '../core/types';
import type { Row } from './dom';
import type { Loop } from './loop';

/** For how long after Gmail was told of a star its row may take that back for a moment. */
export const BLINK_MS = 5_000;
/** How long the row has to say the opposite before that counts. */
export const STAYS_MS = 400;

/** A star Gmail was told of. */
interface Star {
  on: boolean;
  /** When Gmail was told. */
  at: number;
  /** The row as it showed what Gmail was told. None: it has not yet. */
  shown: Row | null;
  /** The row says the opposite now, and whether it has for long enough. */
  other: { due: boolean; stop(): void } | null;
}

export class Blinks {
  private stars = new Map<ThreadId, Star>();

  constructor(private loop: Loop) {}

  stop(): void {
    for (const s of this.stars.values()) s.other?.stop();
    this.stars.clear();
  }

  /**
   * Gmail was told, just now, to put a star on these conversations, or to
   * take it off. Null: it is about to be told something else of them. (Their
   * rows may show that before it counts as told: it is no blink then.)
   */
  told(ids: readonly ThreadId[], on: boolean | null): void {
    for (const id of ids) {
      this.stars.get(id)?.other?.stop();
      this.stars.delete(id);
      if (on !== null) this.stars.set(id, { on, at: this.loop.env.now(), shown: null, other: null });
    }
  }

  /** Rows as they were just read, with the star of each as it is but for a blink. */
  steady(rows: Row[]): Row[] {
    return this.stars.size ? rows.map((r) => this.look(r)) : rows;
  }

  private look(r: Row): Row {
    const s = this.stars.get(r.id);
    if (!s) return r;
    const over = this.loop.env.now() - s.at > BLINK_MS;
    if (r.facts.starred === s.on) {
      s.other?.stop();
      s.other = null;
      s.shown = r;
      if (over) this.stars.delete(r.id);
      return r;
    }
    if (s.other?.due || (!s.other && over)) {
      this.stars.delete(r.id);
      return r;
    }
    if (!s.shown) return r;
    if (!s.other) {
      const other = {
        due: false,
        stop: this.loop.env.after(STAYS_MS, () => {
          other.due = true;
          // Looked at once more, as the row stands then.
          this.loop.reread();
        }),
      };
      s.other = other;
    }
    return { ...r, facts: { ...r.facts, starred: s.on, star: s.shown.facts.star ?? null } };
  }
}
