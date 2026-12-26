/**
 * What a test knows that the code under test does not: Gmail's mailbox
 * itself, and the world outside (new mail, another device, the user's hand
 * on Gmail's own controls). Both stand-ins for Gmail offer it: the model
 * that speaks the Port (fakeGmail.ts) and the page the engine is run
 * against (lib/fakepage). The rules of the random test are written against
 * this, so they hold for either.
 */
import type { PortEvent } from '../core/port';
import type { Facts, ListKey, Op, ThreadId } from '../core/types';

export interface Truth {
  /** The mailbox itself: what the screen is compared with. */
  readonly box: Map<ThreadId, Facts>;
  /** Which of Gmail's categories a conversation is in, for those that are in one. Left out: the stand-in has no categories. */
  readonly category?: ReadonlyMap<ThreadId, string>;
  /** Newest first. */
  readonly order: ThreadId[];
  /** Every change Gmail made for us, in order. */
  readonly did: { cmd: number; op: Op; ids: ThreadId[] }[];
  /**
   * Gmail gave a sign that it made all of this command: a notice for it, or
   * its rows in the list on show left or were drawn anew. Left out: the
   * stand-in does not keep count.
   */
  signed?(cmd: number): boolean;
  /** The email in Gmail's reader. */
  opened: ThreadId | null;
  /** That email is on its way out: Gmail's address is that of its list by now. Left out: the stand-in has no such moment. */
  readonly closing?: boolean;
  /** Where what Gmail says goes: a test puts itself in between to listen. */
  emit: (ev: PortEvent) => void;
  /** Gmail changed the mailbox by itself (an opened email became read). */
  self: (id: ThreadId, op: Op) => void;
  /** Asked before Gmail changes a conversation by itself: false keeps it as it is. */
  quiet: (id: ThreadId) => boolean;
  /**
   * Asked as a conversation is opened by its id behind the list, before
   * Gmail marks it as read: it is known that it is unread. Then it has to be
   * unread again. Else (it became unread elsewhere, or Gmail left it unread
   * when it was read) nobody could tell, and that it is read from now on
   * goes down as Gmail's own doing (`self`).
   */
  knownUnread: (id: ThreadId) => boolean;
  /**
   * Conversations that are not as Gmail has let anyone know. True: where it
   * is (in the inbox or not) is as Gmail let know, the rest is not.
   */
  readonly behind: Map<ThreadId, boolean>;
  /**
   * Conversations that said how they were before the last change to them
   * when they were last opened by their ids: whoever looked was told
   * wrong. Left out: the stand-in never does that.
   */
  readonly misled?: Pick<ReadonlySet<ThreadId>, 'has'>;
  /** These conversations are at hand in what Gmail shows right now, for this change where one is named: not every change has a way of its own in Gmail's reader. */
  near(ids: readonly ThreadId[], op?: Op): boolean;
  /** Those of these conversations that are rows of the first page of the inbox, as Gmail has it on show or keeps it. */
  kept(ids: readonly ThreadId[]): ThreadId[];
  /** The user leaves the reader with Gmail's own Back button. */
  back(): void;
  /** New mail. */
  arrive(f: Facts): void;
  /** A change made somewhere else: another device, a filter. */
  elsewhere(id: ThreadId, op: Op): void;
  /** A new reply: the conversation goes to the top, unread, and back in the inbox. */
  bump(id: ThreadId): void;
  /** Deleted for good somewhere else. */
  vanish(id: ThreadId): void;
  /** The mail a list of Gmail's holds right now, in Gmail's order. */
  query(list: ListKey): Facts[];
}
