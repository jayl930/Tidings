/**
 * For random use (randomRun.ts): what may be looked at while an email is up.
 * Gmail leaves that email for a moment then (a trip: lib/core/runner.ts), and
 * the user has a picture of it. No list is read on the way, whatever waits for
 * one. Gmail goes to the one it keeps and no further only where it was told of
 * a change and never answered, or could not be told of one, once for each. One conversation is looked at by its id for two reasons alone:
 * - an earlier tab left something to be done to it (Runner.lookFor);
 * - Gmail was told of a change to it and never answered, or could not be told, and a look can tell
 *   what came of that: where the mail is, a label. Once for each change and
 *   mail. (One that showed nothing, for the user touched something meanwhile
 *   or the mail did not come up in time, is none.)
 */
import type { Commands } from '../core/commands';
import type { ThreadId } from '../core/types';

export class TripLooks {
  private seen = new Set<string>();
  private left = new Set<ThreadId>();
  private now: string[] = [];

  /** An earlier tab left something to be done to this one. */
  isLeft(id: ThreadId): void {
    this.left.add(id);
  }

  /** On a trip this one is about to be looked at: what is wrong with that, or null. */
  begins(commands: Pick<Commands, 'open'>, id: ThreadId): string | null {
    const silent = commands.open().filter((c) => c.state === 'checking' && c.op.type !== 'read' && c.op.type !== 'star' && c.ids.includes(id) && !c.proven.includes(id));
    this.now = silent.map((c) => `${c.id} ${id}`);
    if (this.left.has(id)) return null;
    if (!silent.length) return `${id} is looked at on a trip, and there is no change to it that Gmail has not answered`;
    return this.now.every((x) => this.seen.has(x)) ? `${id} is looked at on a trip once more for the same change` : null;
  }

  /** On a trip Gmail is sent to its list and no further: what is wrong with that, or null. */
  toList(commands: Pick<Commands, 'open'>): string | null {
    const silent = commands.open().filter((c) => c.state === 'checking' && !this.seen.has(`${c.id} list`));
    for (const c of silent) this.seen.add(`${c.id} list`);
    return silent.length ? null : 'Gmail is sent to its list on a trip, and there is no change it has not answered that it was not sent there for already';
  }

  /** It was looked at, and `shown`. */
  ends(shown: boolean): void {
    if (shown) for (const x of this.now) this.seen.add(x);
    this.now = [];
  }
}
