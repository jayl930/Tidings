/**
 * The ticks a change used up. A change made to ticked rows takes their ticks
 * off, as in Gmail. Taken back with z the user is where they were before the
 * key: the rows are ticked again and the cursor is where it was, so that the
 * next key is about the same mail. (Live round 19: two ticked, e, z, e, and
 * the second e archived only the mail under the cursor. The structure in use
 * leaves the rows without ticks after z, and takes off those Gmail puts back
 * on, lib/gmail-dom/watch.ts: there every e puts a tick of its own.)
 *
 * It holds for as long as the ticks would have been there without the
 * change. Whatever takes ticks off (an email that is opened, another
 * bundle), and any tick the user sets or takes off since, ends it.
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

  /** The change `cmd` used up some of these. */
  uses(cmd: number, was: Ticked): void {
    this.used.set(cmd, was);
  }

  /** The user has done something else about ticks: no z brings any back. */
  forget(): void {
    this.used.clear();
  }

  /** The change `cmd` is taken back with the screen `key` up: how things were before it. Null: it was about no ticked row, or that is over. */
  back(cmd: number, key: ViewKey): Ticked | null {
    const was = this.used.get(cmd);
    this.used.delete(cmd);
    return was?.key === key ? was : null;
  }
}
