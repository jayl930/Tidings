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
 *
 * What is no row of that list (it left the inbox, or stands on a further
 * page) is found by its id: Gmail opens the conversation in its reader,
 * behind our list, and is back on the inbox after it. That takes a second
 * or more and holds one conversation at a time. The user sees nothing of
 * it, and it is never told as an email that is up ('opened'). But Gmail
 * marks what it opens as read: that is told ('peeked'), and mail that was
 * unread is the core's to make unread again.
 */
import type { Facts, ListKey, Op, ThreadId, Total } from './types';

/**
 * What Gmail says of an inbox that is not known in full: how many it counts in
 * it (null: it says "many"), and how many it has on a page. `most`: that is as
 * much as is ever read of one, the newest of it. Else the read did not come to
 * its end, and another one may.
 */
export interface Short {
  total: number | null;
  size: number;
  most?: true;
}

/** A page of what a search finds: which one it is (from 1), the numbers Gmail has over it, and the last of them in Gmail's words where it is none ("many"). */
export interface FoundPage {
  n: number;
  /** The number of its last row. 0: nothing is on it. */
  to: number;
  total: number | null;
  says: string;
}

/** A row on a page of a search, and the number of its last message as Gmail has it (hex). */
export type FoundRow = Facts & { last: string | null };
/** Which rows of a page are to be changed. Asked once, in the look that has them. */
export type Picks = (rows: readonly FoundRow[], page: FoundPage) => ThreadId[];

export interface Port {
  /**
   * These conversations are at hand in what Gmail shows right now (rows of
   * the page of its list that is loaded, or the email it has open), for
   * this very change: `act` on them loads nothing. While Gmail's reader is
   * up only its email is, and only for a change the reader has a way for:
   * any other waits for the row in the list. An email that Gmail is about to
   * leave (by itself, for the change before; or the user has gone to another
   * one) is at hand no more.
   */
  near(ids: readonly ThreadId[], op: Op): boolean;
  /**
   * Those of these conversations that are rows of the first page of the
   * inbox, which Gmail keeps while its reader is up: Gmail can be told
   * about any number of them in one go, once its reader is left (0.1-0.4s).
   */
  kept(ids: readonly ThreadId[]): ThreadId[];
  /**
   * Do `op` to exactly these conversations: all of them at hand, or all of
   * them rows Gmail kept, or just one, wherever it is, found by its id.
   * (What such a one shows of itself is reported before anything else, as
   * for a look at it: 'rows', not `asked`.)
   * Answered by 'told', or by 'refused' when they could not be found or
   * Gmail's ticks could not be made to match them. 'told' comes at the very
   * moment Gmail is told, before any 'rows' or 'opened' that shows what the
   * change did. After it
   * comes 'acked' when Gmail shows that it did it, or 'silent' when
   * nothing shows in time. What shows it: Gmail's notice with its Undo,
   * where that can only be for this command; a row Gmail drew anew since
   * that says so, or its list telling that the conversation was taken out;
   * Gmail leaving its reader by itself after a change to the email in it.
   * Never a row as it stood before, and never a row that is merely no
   * longer on its page.
   * `among`: a search (searchOf) that has them together, where they are
   * neither at hand nor all of them rows Gmail kept (gather.ts). They are
   * changed in one go in its list, behind ours: as many of them as are on
   * the first of its pages that has any. (Back into the inbox the same
   * way.) 'told' says which those were, where it was not all. It
   * is 'refused' (`among`) where nothing came of that way.
   */
  act(cmd: number, op: Op, ids: readonly ThreadId[], stamp: number, among?: ListKey): void;
  /**
   * One page of a search is gone through for a job of ours (oldMail.ts in
   * lib/app): what `picks` names of its rows is changed there, in the same
   * visit. Answered as `act` is: 'told' with their ids, or 'refused', with
   * `none` where nothing was picked.
   */
  onPage?(cmd: number, op: Op, list: ListKey, page: number, picks: Picks): void;
  /**
   * Press Gmail's own Undo to take back the command `of` (or the change the
   * user made with Gmail itself that has this number): at once where
   * Gmail offers it for that command, else as soon as it does, for as long
   * as Gmail's notice for that command may still be on its way. Answered as
   * act is; 'refused' when Gmail's Undo is not surely for that command, or
   * no longer.
   */
  undo(cmd: number, of: number): void;
  /**
   * z is pressed. What the user has pressed in Gmail itself within the last
   * moment is told now ('theirs'), before this returns, though nothing has
   * shown yet that Gmail did it: z is about that. Left out: there is no such
   * thing.
   */
  beforeUndo?(): void;
  /**
   * Load a list afresh and report all of it: answered by 'rows' with this
   * stamp and `asked`. The inbox (INBOX) is read through all its pages. A
   * conversation asked for by its id (byId, one at a time) is opened behind
   * our list: its row says where it is (`inbox` and `trash` are both set)
   * and which labels it has, and nothing else that is to be gone by. No
   * row: it could not be looked at. The one that is up as the email being
   * read is looked at right there: nothing is loaded for it.
   * A search (searchOf) is made behind our list, and Gmail is back on the
   * inbox after it (1.5s in all). Its first page is read: each row says how
   * its conversation is, also whether it is in the inbox. `complete`: these
   * are all it finds. No rows and not `complete`: it could not be made.
   * `page` (from 1): that page of it is read in place of the first, and the
   * answer has Gmail's numbers over it. No rows and `complete` is then: there
   * is no such page. Of the inbox only the first can be asked for by itself: it
   * is not `complete` where there are more.
   */
  read(list: ListKey, stamp: number, page?: number): void;
  /**
   * The user waits for something else: a read that is with Gmail ends as
   * soon as it can, with what it has, and is answered as ever (`complete`
   * false). So does a change that Gmail was not told of yet, where telling it
   * takes more than a moment ('refused', `held`). Of a change to several some
   * may be made by then: 'told' says which (`ids`). `now`: it does not get that
   * moment either.
   */
  hurry(now?: boolean): void;
  /**
   * Show this conversation in Gmail's reader, found by its id: no list is
   * loaded for it. Answered by 'opened' with `asked`, naming another
   * conversation or none when it could not be shown. `noted`: no list has
   * shown it, but it was in the inbox the last time. What it says of itself
   * is reported once it is up, as for one the user went to ('entered').
   */
  open(id: ThreadId, noted?: boolean): void;
  /**
   * The email asked for by `open` is still on its way, and the user has gone
   * on from it to this one: Gmail is sent on. True: `open` is answered about
   * this one, and the one before is not waited for. False: not now, or too
   * late. Then `open` is answered as ever. (Where it is left out it is never
   * possible.)
   */
  instead?(id: ThreadId): boolean;
  /** Leave the reader, back to the list. Answered by 'opened' with `asked`. */
  close(): void;
  /**
   * The conversation that is brought back into the inbox by the `act` that is
   * with Gmail is up for that, and Gmail has it as read by now: this one, that
   * makes it unread, goes in the same step, right after the other. (Pressed
   * like that Gmail takes both, live 2026-12-26.) True: it is answered as
   * `act` is, with 'told' or 'refused', right after the other. Refused says
   * nothing but that it was not tried, whatever became of the other. False:
   * not now, or too late: it has to go by itself.
   */
  also(cmd: number, op: Op, id: ThreadId): boolean;
}

export type PortEvent =
  /** `ids`: of these alone, not of all that was asked for (`among` in `act`). The others are still to be told. */
  | { type: 'told'; cmd: number; ids?: ThreadId[] }
  /**
   * `row`: only the way in Gmail's reader was tried, and it came to
   * nothing. The conversation's row in the list has a way of its own, once
   * the reader is left: asked again, the change is made there.
   * `held`: nothing was tried. The email that is up could not be left for
   * it, as what the user writes there is not saved. Or it was hurried. Or the
   * user took Gmail somewhere else themselves before it was told.
   * `among`: only the way by the search came to nothing. The others are left.
   * `rests`: Gmail does not do it at this moment, and does in a while. It is
   * asked for again when 'rested' says so, and nothing else waits for it.
   * `left`: Gmail had been sent to the conversation by its id, and went
   * somewhere else by itself before it was told. That says nothing of the mail.
   * `stuck`: the email it is about cannot be left, as what the user writes
   * there is not saved. (No other opens either.)
   */
  | { type: 'refused'; cmd: number; row?: true; held?: true; among?: true; rests?: true; left?: true; stuck?: true; none?: true }
  /** The change that was refused with `rests` can be asked for again. */
  | { type: 'rested'; cmd: number }
  /** `undo`: Gmail's notice for it is up and carries Gmail's own Undo. (Said for whoever follows what Gmail does: the core does not go by it.) */
  | { type: 'acked'; cmd: number; undo: boolean }
  /** `half`: Gmail did say something, once, for this one and the one it was told in the same step (`also`). Which of the two it was for nobody can say. */
  | { type: 'silent'; cmd: number; half?: true }
  /**
   * Some time (0.4s) has gone by since Gmail was told, and nothing has shown
   * yet that it made the change: whoever waits for that to go on waits no
   * longer. 'acked' or 'silent' still comes.
   */
  | { type: 'slow'; cmd: number }
  /**
   * The rows of a list Gmail has just loaded for the request made with
   * `stamp`: nothing newer is known of those conversations. `complete`:
   * these are all the rows of the inbox (only ever said of the inbox; one
   * page of several is not all of it). `asked`: this answers a `read`, and
   * `page` one that named a page, where that came. `short`: the inbox was
   * not read in full, and the user is to know. (Where it is not too
   * long for that, it is read again all the same after a while.)
   * `apart`: what each row says of its own mail counts, and not the order
   * they stand in (one part of an inbox that Gmail splits). `of`: how many
   * the inbox has by Gmail's count over them, where it is no more than a page.
   */
  | { type: 'rows'; list: ListKey; stamp: number; rows: Facts[]; complete: boolean; asked: boolean; page?: FoundPage; short?: Short; apart?: true; of?: Total }
  /**
   * The list Gmail has on show, as it stands now that Gmail has drawn it
   * again by itself. `stamp` is still that of the request that loaded it:
   * a row in it may be as old as that, and is old news where something
   * newer is known. `complete` as for 'rows', and `of`: said once, as soon as
   * Gmail has written its count.
   */
  | { type: 'page'; list: ListKey; stamp: number; rows: Facts[]; complete: boolean; of?: Total }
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
   * Gmail has this conversation up behind our list, for a change or a look
   * by its id: from now on Gmail has it as read, or will in a moment. Said
   * before the change is told or the look is answered. `late`: it was asked for
   * to be read, or for something that is over, Gmail was sent on from it
   * before it was there, and it came up all the same.
   */
  | { type: 'peeked'; id: ThreadId; late?: true }
  /**
   * The user left Gmail's reader through Gmail's own controls (its Back
   * button, the browser's Back): the email is gone from it or on its way
   * out, and reading is over.
   */
  | { type: 'left' }
  /**
   * The user has this email up in Gmail's reader by one of Gmail's own ways:
   * a tab opened on its address, the browser's Forward, an address typed in.
   * It is on show already, and stays there: nobody here asked for it, and it
   * may be mail that is not in the inbox (see Core.entered).
   */
  | { type: 'entered'; id: ThreadId }
  /**
   * Gmail took these conversations out of the inbox it has on show, just
   * now, and not because mail above them pushed them to its next page:
   * they are not in the inbox.
   */
  | { type: 'gone'; ids: ThreadId[] }
  /**
   * The user changed mail with Gmail itself, just now: one of its buttons,
   * menus or keys. `cmd`: a number of its own, below zero. 'acked' or
   * 'silent' come for it as for a command, and `undo` can be asked for it.
   * `op`: the change, as far as it is one of ours. `only`: it is none, and
   * `op` is what our list shows of it (snoozed or muted, mail leaves the
   * inbox as it does archived). No `ids`: of which mail it is, is not known
   * (yet: said again with the same number, it is). But for 'other', which
   * never has any: it did change mail, and nothing of that shows. `takes`: they pressed
   * Gmail's own Undo for that change, a command's or one of their own (and
   * then `ids` are those it was for, and `op` puts them where they were in
   * Gmail before that change). `stamp`: where it is told a moment after the
   * press, that moment on the core's counter (Mail.tick): what was given here
   * since is newer. `step`: one press made this and others, all with this
   * number: z takes them back together.
   */
  | { type: 'theirs'; cmd: number; op: Op; ids: ThreadId[]; only?: true; takes?: number; stamp?: number; step?: number }
  /** Gmail's own Undo for a change the user made with Gmail itself is not on offer any more, or it is not known which offer is for it. */
  | { type: 'lapsed'; cmd: number }
  /**
   * The user pressed Gmail's own Undo, and it was for one of these changes:
   * nobody can say for which (two were told within a moment, and one notice
   * came). How the mail of all of them is when it is looked at next tells
   * most of the time. `open`: or it was for something else the user had
   * pressed, of which nothing has shown yet. Said again without it once that
   * is known: with the number of that among them, or, where Gmail did
   * nothing of it, with the same ones.
   */
  | { type: 'perhaps'; cmds: number[]; open?: true }
  /**
   * The inbox changed in a way the rows on show cannot tell (Gmail's count
   * of it moved, a row left its page for no reason we know): it has to be
   * read again.
   */
  | { type: 'stale' };
