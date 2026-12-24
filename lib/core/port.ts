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
 * draws the list again later by itself. It says how old the rows can be:
 * what Gmail was told after it, they do not show. Rows are reported in
 * three ways. 'rows': a list as it was just loaded for a request, the
 * newest there is. 'page': the list on show as it stands when Gmail has
 * drawn it again by itself, where a row may be as old as the list's stamp.
 * 'news': the rows Gmail drew anew in doing so, which are as of that
 * moment.
 *
 * Gmail's own list stays on the inbox (live 2026-12-23: Gmail keeps that
 * list and shows it again in 0.1s, while a search is thrown away when left
 * and takes 1.5-3s each time). A bundle on our screen is a part of the
 * inbox's rows: Gmail is never asked for a bundle's list.
 */
import type { Facts, ListKey, Op, ThreadId } from './types';

export interface Port {
  /**
   * These conversations are at hand in what Gmail shows right now (rows of
   * the page of its list that is loaded, or the email it has open): `act`
   * on them loads nothing. While Gmail's reader is up only its email is.
   */
  near(ids: readonly ThreadId[]): boolean;
  /**
   * Do `op` to exactly these conversations, found by id, loading a list
   * that holds them when they are not at hand. Answered by 'told', or by
   * 'refused' when they could not be found or Gmail's ticks could not be
   * made to match them. 'told' comes at the very moment Gmail is told,
   * before any 'rows' or 'opened' that shows what the change did. After it
   * comes 'acked' when Gmail shows that it did it, or 'silent' when
   * nothing shows in time. What shows it: Gmail's notice with its Undo,
   * where that can only be for this command; a row Gmail drew anew since
   * that says so, or its list telling that the conversation was taken out;
   * Gmail leaving its reader by itself after a change to the email in it.
   * Never a row as it stood before, and never a row that is merely no
   * longer on its page.
   */
  act(cmd: number, op: Op, ids: readonly ThreadId[], stamp: number): void;
  /**
   * Press Gmail's own Undo to take back the command `of`: at once where
   * Gmail offers it for that command, else as soon as it does, for as long
   * as Gmail's notice for that command may still be on its way. Answered as
   * act is; 'refused' when Gmail's Undo is not surely for that command, or
   * no longer.
   */
  undo(cmd: number, of: number): void;
  /**
   * Load a list afresh and report all of it: answered by 'rows' with this
   * stamp and `asked`. The inbox (INBOX) is read through all its pages. For
   * conversations asked for by id (byId), each row says where the
   * conversation is: `inbox` and `trash` are both set.
   */
  read(list: ListKey, stamp: number): void;
  /**
   * Show this conversation in Gmail's reader, found by its id: no list is
   * loaded for it. Answered by 'opened' with `asked`, naming another
   * conversation or none when it could not be shown.
   */
  open(id: ThreadId): void;
  /** Leave the reader, back to the list. Answered by 'opened' with `asked`. */
  close(): void;
}

export type PortEvent =
  | { type: 'told'; cmd: number }
  | { type: 'refused'; cmd: number }
  /** `undo`: Gmail's notice for it is up and carries Gmail's own Undo. (Said for whoever follows what Gmail does: the core does not go by it.) */
  | { type: 'acked'; cmd: number; undo: boolean }
  | { type: 'silent'; cmd: number }
  /**
   * The rows of a list Gmail has just loaded for the request made with
   * `stamp`: nothing newer is known of those conversations. `complete`:
   * these are all the rows of the inbox (only ever said of the inbox; one
   * page of several is not all of it). `asked`: this answers a `read`.
   */
  | { type: 'rows'; list: ListKey; stamp: number; rows: Facts[]; complete: boolean; asked: boolean }
  /**
   * The list Gmail has on show, as it stands now that Gmail has drawn it
   * again by itself. `stamp` is still that of the request that loaded it:
   * a row in it may be as old as that, and is old news where something
   * newer is known. `complete` as for 'rows'.
   */
  | { type: 'page'; list: ListKey; stamp: number; rows: Facts[]; complete: boolean }
  /**
   * Rows Gmail drew just now by itself: new on its page, put at its top,
   * or saying something else than they did. They are as of this moment.
   * The 'page' reported just before holds them too, and gives them their
   * place among the others.
   */
  | { type: 'news'; list: ListKey; rows: Facts[] }
  /**
   * The conversation Gmail's reader shows now, or none. `asked`: this
   * answers `open` or `close`. Gmail also leaves the reader by itself, as
   * when the open email is archived or a list is loaded: that comes without
   * `asked`, and the email is opened again when it is still being read.
   */
  | { type: 'opened'; id: ThreadId | null; asked: boolean }
  /**
   * The user left Gmail's reader through Gmail's own controls (its Back
   * button, the browser's Back): the email is gone from it or on its way
   * out, and reading is over.
   */
  | { type: 'left' }
  /**
   * Gmail took these conversations out of the inbox it has on show, just
   * now, and not because mail above them pushed them to its next page:
   * they are not in the inbox.
   */
  | { type: 'gone'; ids: ThreadId[] }
  /**
   * The inbox changed in a way the rows on show cannot tell (Gmail's count
   * of it moved, a row left its page for no reason we know): it has to be
   * read again.
   */
  | { type: 'stale' };
