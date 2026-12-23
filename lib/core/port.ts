/**
 * What the core asks of Gmail, and what Gmail tells it. Two things speak
 * it: the engine (the only code that touches Gmail's page) and the model of
 * Gmail the tests run against (lib/sim).
 *
 * One request at a time: the runner makes the next one when the last was
 * answered. How long to wait for Gmail is the port's business: the core
 * only hears what happened.
 *
 * `stamp` (from Mail.tick) goes with every request that can make Gmail
 * load a list: the rows of that list are reported with it, also when Gmail
 * redraws the list later by itself. It says how old the rows can be.
 */
import type { Facts, ListKey, Op, ThreadId } from './types';

export interface Port {
  /**
   * These conversations are at hand in what Gmail shows right now (rows of
   * its list, or the email it has open): `act` on them loads nothing.
   */
  near(ids: readonly ThreadId[]): boolean;
  /**
   * Do `op` to exactly these conversations, found by id, loading a list
   * that holds them when they are not at hand. Answered by 'told', or by
   * 'refused' when they could not be found or Gmail's ticks could not be
   * made to match them. 'told' comes at the very moment Gmail is told,
   * before any 'rows' or 'opened' that shows what the change did. After it
   * comes 'acked' when Gmail shows it did it (its notice, or the row
   * itself), or 'silent' when nothing shows in time.
   */
  act(cmd: number, op: Op, ids: readonly ThreadId[], stamp: number): void;
  /**
   * Press Gmail's own Undo to take back the command `of`. Answered as act
   * is; 'refused' when Gmail's Undo is not surely for that command any more.
   */
  undo(cmd: number, of: number): void;
  /**
   * Load a list afresh and report all of it: answered by 'rows' with this
   * stamp and `asked`. For conversations asked for by id (byId), each row
   * says where the conversation is: `inbox` and `trash` are both set.
   */
  read(list: ListKey, stamp: number): void;
  /**
   * Show this conversation in Gmail's reader. `list` is the bundle the user
   * is in: Gmail may have to load it first. Answered by 'opened' with
   * `asked`, naming another conversation or none when it could not be shown.
   */
  open(id: ThreadId, list: ListKey, stamp: number): void;
  /** Leave the reader, back to the list. Answered by 'opened' with `asked`. */
  close(): void;
}

export type PortEvent =
  | { type: 'told'; cmd: number }
  | { type: 'refused'; cmd: number }
  /** `undo`: Gmail's notice for it is up and carries Gmail's own Undo. */
  | { type: 'acked'; cmd: number; undo: boolean }
  | { type: 'silent'; cmd: number }
  /**
   * What a list of Gmail's shows. `stamp` is that of the request that
   * loaded the list, also when Gmail redraws it later by itself: such rows
   * can be old news. `complete`: these are all its rows (only ever said of
   * the inbox and of a bundle's list). `asked`: this answers a `read`.
   */
  | { type: 'rows'; list: ListKey; stamp: number; rows: Facts[]; complete: boolean; asked: boolean }
  /**
   * The conversation Gmail's reader shows now, or none. `asked`: this
   * answers `open` or `close`. Gmail also leaves the reader by itself, as
   * when the open email is archived.
   */
  | { type: 'opened'; id: ThreadId | null; asked: boolean };
