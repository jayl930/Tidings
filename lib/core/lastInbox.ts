/**
 * The inbox as it was when this browser last knew all of it, for the panel of
 * a tab that has yet to read it (lib/app/inboxNote.ts keeps the note). The
 * further pages of an inbox take Gmail some seconds, and the panel would
 * change with each: new entries in between, others in other places, numbers
 * that grow (live 2026-12-25: it stood 5 s after the load, and in the
 * structure in use, which starts from the same note, from its first frame).
 *
 * It is a picture for the panel and for the name over our list. That a conversation is in it says nothing of where that is
 * now. No list has a row by it, and no change to mail goes by it: the core
 * has those from what Gmail's pages show in this tab.
 *
 * But for one thing: which email is next to the one that is being read, where
 * the tab was opened on that and no page has shown it yet (F5 on an email of a
 * further page). Gmail loads no list while an email is up, so nothing else
 * tells before it is closed: j took it away and read the inbox for seconds
 * first. What was next to it a moment ago nearly always is, and the user sees
 * which email comes up. That one says itself what it is (lib/engine/ownHead.ts).
 * And that such an email is in the inbox at all: Gmail draws the chip that says
 * so up to 2.4 s after the email, and until then our list would not stand
 * beside it (`facts`).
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

/** What a note says of a conversation, until that says more itself. */
export const factsOf = ({ id, unread, labels, labelColors }: Noted): Facts => ({ id, inbox: true, trash: false, unread, starred: false, star: null, important: null, attachment: false, labels, labelColors, senders: [], subject: '' });

export class LastInbox {
  /** The conversations the user has done something with since. */
  private own = new Set<ThreadId>();

  constructor(private noted: readonly Noted[]) {}

  /** The user has done something with these: they count as they are now. */
  settle(ids: readonly ThreadId[]): void {
    for (const id of ids) this.own.add(id);
  }

  /** The nearest one that stood below this one (above it with `by` -1) and that `may` be gone to. Null: there is none, or it was not in the inbox then. */
  beside(id: ThreadId, by: 1 | -1, may: (id: ThreadId) => boolean): Noted | null {
    const { noted } = this;
    for (let i = noted.findIndex((r) => r.id === id) + by; i - by >= 0 && i >= 0 && i < noted.length; i += by) if (may(noted[i]!.id)) return noted[i]!;
    return null;
  }

  /** All that is known of it by the note, as facts. Null: it was not in the inbox then. */
  facts(id: ThreadId): Facts | null {
    const r = this.noted.find((x) => x.id === id);
    return r ? factsOf(r) : null;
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
