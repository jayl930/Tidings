/**
 * The ticks a change used up. A change made to ticked rows takes their ticks
 * off, as in Gmail. Taken back with z the user is where they were before the
 * key: the rows are ticked again and the cursor is where it was, so that the
 * next key is about the same mail. (Live round 19: two ticked, e, z, e, and
 * the second e archived only the mail under the cursor.)
 *
 * It holds for as long as the ticks would have been there without the
 * change. Whatever takes ticks off (an email that is opened, another
 * bundle), and any tick the user sets or takes off since, ends it.
 *
 * The tick a right click makes on a row, for Gmail's menu, is not the user's
 * (`lend`): it does not come back. With it back, z, j and e archived that
 * mail, and not the one under the cursor.
 */
import type { ThreadId, ViewKey } from './types';

/** The ticks and the cursor as they were before a change, and on which screen. */
export interface Ticked {
  key: ViewKey;
  picked: readonly ThreadId[];
  cursor: ThreadId | null;
}

export class Ticks {
  private used = new Map<number, Ticked>();
  /** What is ticked now was ticked by a right click. */
  private lent = false;

  /** The change `cmd` used up some of these. */
  uses(cmd: number, was: Ticked): void {
    if (!this.lent) this.used.set(cmd, was);
    this.lent = false;
  }

  /** What is ticked now is so for the menu of a right click. */
  lend(): void {
    this.lent = true;
  }

  /** The user has done something else about ticks: no z brings any back. */
  forget(): void {
    this.used.clear();
    this.lent = false;
  }

  /** The change `cmd` is taken back with the screen `key` up: how things were before it. Null: it was about no ticked row, or that is over. */
  back(cmd: number, key: ViewKey): Ticked | null {
    const was = this.used.get(cmd);
    this.used.delete(cmd);
    return was?.key === key ? was : null;
  }
}
