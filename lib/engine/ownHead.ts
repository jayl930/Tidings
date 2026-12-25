/**
 * An email the user went to by one of Gmail's own ways, and that no list has
 * shown so far: a tab opened on an email of the inbox that stands on a further
 * page than Gmail's first. No page is loaded while it is up, so no row says
 * whose mail it is. Its own head does: Gmail draws the chip "Inbox" there for
 * mail that is in the inbox, and none for mail that was archived, also under
 * the inbox's address (live 2026-12-24).
 *
 * - The core is told what the head says as of a look at that conversation, so
 *   that it is the email being read like any other. Where it stands among the
 *   others that does not say (Mail.isAdrift).
 * - Only where nothing else tells: of mail that has a row, or that all of the
 *   inbox was read without, a chip may be behind (peek.ts).
 * - Only under an address of the inbox. What the user opened in another of
 *   Gmail's lists is Gmail's.
 * - And only once our list can be there (`ready`). Until then a view of Gmail's
 *   own is all there is to show.
 */
import { byId, type Facts, type ThreadId } from '../core/types';
import { cleanHash, headOf, type Where } from './dom';
import type { Loop } from './loop';
import { seenIn, type Peeking } from './peek';

export class OwnHead {
  /** What the last such email that was up says of itself. */
  private says: Facts | null = null;
  /** The one the user is on, as long as the core was not told what it says. */
  private due: ThreadId | null = null;

  constructor(
    private loop: Loop,
    private tools: Peeking,
    private tick: () => number,
    private ready: () => boolean,
  ) {}

  /** At each look. */
  look(w: Where): void {
    if (w.at !== 'reader' || !cleanHash(this.loop.env.hash()).startsWith('inbox/')) return;
    if ((this.says?.id !== w.id || this.due === w.id) && this.unknown(w.id) && headOf(w.view)?.inbox) this.says = seenIn(w.view, w.id, this.tools);
    // (Gmail may draw the chips a moment after the rest.)
    if (this.due === w.id) this.tell(w.id);
  }

  /** The user is on this email: the core is told what is known of it by that. */
  tell(id: ThreadId): void {
    this.due = id;
    const { says } = this;
    if (says?.id !== id || !this.unknown(id) || !this.ready()) return;
    this.due = null;
    this.loop.say({ type: 'rows', list: byId([id]), stamp: this.tick(), rows: [says], complete: false, asked: false });
  }

  /** It is in the inbox, by its own word and by nothing else: Gmail is sent to it under the inbox's address, like to any other of the inbox. */
  holds(id: ThreadId): boolean {
    return this.says?.id === id && this.unknown(id);
  }

  private unknown(id: ThreadId): boolean {
    const { inbox } = this.tools;
    return !inbox.row(id) && inbox.has(id) === null;
  }
}
