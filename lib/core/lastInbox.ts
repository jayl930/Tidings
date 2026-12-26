/**
 * The inbox as it was when this browser last knew all of it, for the panel of
 * a tab that has yet to read it (lib/app/inboxNote.ts keeps the note). The
 * further pages of an inbox take Gmail some seconds, and the panel would
 * change with each: new entries in between, others in other places, numbers
 * that grow (live 2026-12-25: it stood 5 s after the load, and in the
 * structure in use, which starts from the same note, from its first frame).
 *
 * It is a picture for the panel and for the name over our list, and for
 * nothing else. That a conversation is in it says nothing of where that is
 * now. No list has a row by it, and no change to mail goes by it: the core
 * has those from what Gmail's pages show in this tab.
 *
 * It stands as it was noted until the inbox is read, and is put right in one
 * step then. Only what the user does meanwhile shows at once: of a
 * conversation they changed or opened, the panel counts what is known now.
 * And a bundle they cleared is gone from it with all it had (clearing.ts).
 */
import type { Counted } from './panel';
import type { Facts, ThreadId } from './types';

/** A conversation of the inbox, as far as the panel goes by it. */
export interface Noted extends Counted {
  id: ThreadId;
}

export class LastInbox {
  /** The conversations the user has done something with since. */
  private own = new Set<ThreadId>();

  constructor(private noted: readonly Noted[]) {}

  /** The user has done something with these: they count as they are now. */
  settle(ids: readonly ThreadId[]): void {
    for (const id of ids) this.own.add(id);
  }

  /** What the panel counts. `now`: a conversation as this tab knows it. `cleared`: it was in a bundle that was cleared, and counts only as far as this tab knows it. */
  counted(now: (id: ThreadId) => Facts | undefined, cleared: (r: Noted) => boolean = () => false): Counted[] {
    const own = new Map([...this.own].map((id) => [id, now(id)] as const).filter(([, f]) => f));
    const had = new Set(this.noted.map((r) => r.id));
    const rows: (Counted | undefined)[] = this.noted.map((r) => (own.has(r.id) ? own.get(r.id) : cleared(r) ? now(r.id) : r));
    for (const [id, f] of own) if (!had.has(id)) rows.push(f);
    return rows.filter((r): r is Counted => !!r && (r as Partial<Facts>).inbox !== false);
  }
}
