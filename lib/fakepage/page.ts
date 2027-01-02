/**
 * Gmail's page, as much of it as the engine deals with, for tests: a
 * mailbox, and a page drawn from it the way Gmail draws its own. The
 * document it is drawn in, the tab it is in and the clock it goes by are
 * handed to it: in a unit test a document without a browser and time the
 * test moves (testPage.ts), so that a run repeats exactly from its seed;
 * in a browser test the tab's own (e2e/v2/gmail.ts).
 *
 * Every habit below was seen on real Gmail (2026-12-23, five rounds of
 * checks), with the times measured there:
 * - Views are siblings in one container; the one on show has role=main.
 *   The first page of the inbox is kept (hidden) while an email or another
 *   page is on show, and nothing in it changes meanwhile. Any other page is
 *   built anew each time (1-1.9s) and thrown away 0.5s after it was left.
 *   Gmail keeps the old view on screen until the new one is in.
 * - Gmail's address decides: 'inbox', 'inbox/p2', 'inbox/<id of an email>'.
 *   Sent to the short id a row carries, Gmail shows the email and then
 *   writes its own long id into the address, as a new step in the tab's
 *   history. An id it does not know changes nothing on the page.
 * - Refresh (mouse down and up on it; a click alone does nothing) brings
 *   the list up to date: Gmail's server answers after 0.4-0.7s, the rows
 *   change 0.1-0.23s later, and the "Loading…" notice, which may show
 *   before or after that, goes away 0.08-0.2s after the rows. A second
 *   press meanwhile is ignored.
 * - A change made elsewhere reaches the list on show by itself only now
 *   and then, seconds later: a row that left is taken out, the next one
 *   is added at the page's end, a new one is put in as a new row, one that
 *   only changed is changed in place. Gmail's count over the list moves a
 *   moment apart from the rows, and on a page just loaded it may still be
 *   the old one.
 * - An email that is opened becomes read by itself, at once or seconds
 *   later; its row in the kept list only shows that 0.3-0.5s after the
 *   list is back (52-65ms after an email opened by its id, 2026-12-25).
 * And, seen on 2026-12-24:
 * - The page is a row: Gmail's menu, two empty elements, the one column
 *   with everything else, the side panel.
 * - In the split layout a list and the pane beside it share the width by
 *   a ratio Gmail writes on each of them (where the user left the
 *   divider), and Gmail's script marks the list as a narrow one a moment
 *   after it drew it.
 * - The tab has no title until Gmail has something to show. The button
 *   that says whose mail it is comes with Gmail's top bar, no sooner.
 * - A tab opened with no address at all shows the inbox, and Gmail writes
 *   no address for it.
 * And what Gmail's own buttons do (2026-12-23, batch 4; 2026-12-22 for the
 * notice):
 * - Every row carries its buttons (Archive, Delete, Mark as read or Mark
 *   as unread, Snooze), on show only under the mouse; a click alone works
 *   them. The row leaves the list (or changes in place) 0.05-0.3s later,
 *   the next conversation is added at the page's end, and the count moves
 *   with it.
 * - The reader's toolbar stands over Gmail's views, not in the reader's
 *   own. Its buttons take the mouse going down and up. After Archive,
 *   Delete or Mark as unread Gmail leaves the reader for its list, 0.13s
 *   later.
 * - Gmail's notice (bottom left, outside its column) comes 0.13-0.4s
 *   after a change, offering Undo for that one change, in place of
 *   whatever notice was up; it goes after some ten seconds, and when
 *   Refresh is pressed. Each offer is an element of its own. Undo (a click
 *   alone) puts the conversation back where it was in 0.05-0.13s, as a
 *   new row, and the notice then says so, with no Undo in it.
 * And of ticked rows (2026-12-24; 2026-12-20 for rows that come back ticked):
 * - A click on a row's tick box ticks it and unticks it, at once. The
 *   list's toolbar then has the groups of Archive, Delete, Mark as read and
 *   Mark as unread in place of Refresh's, which is back in the same task as
 *   the last untick. They take the mouse going down and up, and act on every
 *   ticked row, with one notice and one Undo for all of them.
 * - Of Mark as read and Mark as unread only one is on show: "unread" when
 *   every ticked row is read, else "read". The other has display:none
 *   itself, its group stays on show. They change places 47-60ms after the
 *   ticks, or what the ticked rows say, changed. At the first tick after
 *   the list was drawn both are on show, for some 25ms.
 * - With a second row ticked a press on Snooze right behind it brings no
 *   menu, and one 600ms later does (seen through what our own presses
 *   brought, 2026-12-26). The button says so itself (round 23): it has
 *   aria-disabled="true", which turns to "false" 85 to 110ms after the ticks,
 *   and sooner the first time after a load. A press meanwhile is lost. When it
 *   begins to say so was not seen, and that More and Move to are the same is a
 *   guess. `greys` has the others do it too, or none of them.
 * - Marked read or unread that way, the rows stay ticked, also when Undo
 *   takes it back. Archived, they leave, and Undo brings them back ticked
 *   one time and not ticked another. (Deleted ones are taken to do the same.)
 * - With the list left right after the press, the change is made and the
 *   notice stays. Once the archived rows then stood in the list as before,
 *   still ticked (`staysPut`: here until the list is loaded again).
 * - In the split layout a click on a row that opens its email takes all
 *   ticks off. Rows ticked with an email up stay ticked.
 * And of a conversation opened by its id behind the inbox (2026-12-24):
 * - '#all/<its long id>' shows it in Gmail's reader wherever it is, also
 *   archived or in Trash, 0.1-1.07s after the address is set. Where it is
 *   only its chips tell: "Inbox", "Trash", or neither. At times they say
 *   what was before the last change (`oldChips`).
 * - For an id it does not know Gmail goes to '#all' after 0.06s.
 * - What it has up gets the browser's focus. (An email that is opened to be
 *   read gets it as well: here it does not.) Back on the inbox a row of the
 *   list gets it (2026-12-25).
 * - Letters typed in the search box and not sent are gone after it
 *   (2026-12-25). When exactly was not seen: here they can go at any step of
 *   the way, there and back.
 * - That reader has "Move to Inbox", which the one under '#inbox/<id>'
 *   has not. Its notice, with an Undo, comes 28-62ms after the press. The
 *   chip does not follow.
 * - Gmail then always leaves for '#all' by itself (2026-12-25): 107-132ms
 *   after the press where its list of all mail was on show before in this
 *   tab, else not before 2.3-2.5s after the email came up. (Archive and
 *   Delete are taken to be the same.) After "Mark as unread" it is 71-89ms.
 * - Told to go somewhere else in the same step as such a press, or in the
 *   next, Gmail mostly leaves for '#all' all the same (3 of 4). Told so 50ms
 *   after it or later it does as it is told, and stays there: also where that
 *   is the same email, which is a new view then. (Between those two nothing
 *   was measured: here it can be lost up to HOLD_MS.)
 * - Mail that was unread is read from the moment it came up there, also where
 *   it is left in that very step (18 of 18). But "Mark as unread" does nothing
 *   in the step in which it comes up: Gmail stays, and the mail ends up read
 *   (6 of 6). 40ms later it works (9 of 9), and for mail that was read before
 *   it does at once (12 of 12). Here the time in between is left to chance,
 *   and an email of the inbox is taken to be the same.
 * - Back at '#inbox' the kept list has the row at its old place, without a
 *   Refresh.
 * - Sent to another email while the one before was still being loaded, Gmail
 *   can have that one up all the same, with its address in the place of the
 *   later one, and stays there (2026-12-26: '#all/X', then '#inbox/Y' 40 to
 *   50ms later, 2 of 2; and an earlier time not). When it does is not known:
 *   here it can at any time, also with the later one up already or with the
 *   list back (`comesLate`), and writes its address over the step it is on or
 *   adds one of its own.
 * - Told to go somewhere else before it has left by itself, Gmail can go to
 *   '#all' all the same, long after (2026-12-26, 1 of 9: the change some 3.2s
 *   after the email was up, which stood beside our list again by then). Not
 *   seen: when exactly, from where, and whether to '#all' alone. Here it can at
 *   any time up to 3s after such a press, or after an email came up under '#all',
 *   and now and then it is another list (`wanders`). Not from the very email
 *   that has come up, where it took no press there: it was never seen to leave
 *   one it was told nothing of. And not soon after a hand of
 *   the user's on its page: whose doing it is nobody could tell then.
 * - Taken back with Undo while an email was up, a conversation once was
 *   missing from the kept list for more than 9s after the reader closed
 *   (`keptOut`).
 * - With an email up, its own Undo has Gmail build that email anew, and be back
 *   at it where it was sent on meanwhile; and an email that comes up once more
 *   is built twice (rebuilt.ts, live rounds 23 and 25).
 * - Brought back by its id, a conversation that has had no row in this tab does
 *   not get one in the kept list: it is there after the next Refresh. So it is
 *   after a reload, for mail the tab before had brought back (live round 24,
 *   three of three: neither at once nor 143s later. In two of them the row
 *   stood in that list in the end, out of sight. `newRows` has it come at once).
 *   It is counted all the same, over the list (not looked at live).
 * And of stars (2026-12-23, 2026-12-24):
 * - One click on the star of a row puts the yellow one on. The star itself
 *   changes 24 to 90ms later (2026-12-26), what it is called only after some
 *   2.1s. There is no notice, and so no Undo.
 * - Some 2.1s after a star was put on Gmail takes it off in the row and
 *   puts it back: for 65 to 73ms in its list, for 280ms with an email open.
 * - A click on a star that is on, and Gmail's key s, do the same (2026-12-26).
 *   What that is goes by the time since the last press on that very star,
 *   whichever of the two it was: sooner than some 2s after it the next kind of
 *   star comes, and after the last kind none ("Not starred", yellow, "red-bang",
 *   "Not starred"). Later than that a star of any kind goes off at once. That is
 *   the habit 'soon' (`sKey`). Where the user has set Gmail to use one kind
 *   (`kinds`) the two are the same. The other habits are harsher ones, for
 *   nothing of ours may go by this one alone.
 * - Gmail's own keys are off unless the user turned them on (`keys`). With
 *   them on, s is about the row Gmail's cursor is on, and about no other: the
 *   ticks are nothing to it (2026-12-26). The cursor, which shows only then,
 *   comes to a row a moment after its box was clicked.
 * - The menu under More has "Add star" and "Remove star", for the ticked rows:
 *   the one that does not apply is there and not shown. Remove star takes a star
 *   of any kind off, also pressed from script: 59 to 65ms later, with a notice
 *   and its Undo after 88 to 96 (2026-12-26). Both are there over an email in
 *   the reader too, with the same icons (1.0.512).
 * - With an email up in the reader, s is about that one: the star in the
 *   head of the message changes at once, the conversation's row, out of
 *   sight, 0.18s later. No notice there either. Of several messages
 *   (`messages`, which a scene sets) it is about the last one here
 *   (`current`), and a click on a star in a head does what it does on a
 *   row: neither was looked up yet.
 * - Some 2.1s after that Gmail draws the star in the head again as it was
 *   before, and 43ms later as it is (26 on 2026-12-25, 43 on 2026-12-26).
 * - A star in a head has a mark of its own beside that of its kind (byM), and
 *   one that is not on has no mark at all: a row's says aXw there.
 *
 * And of a search (2026-12-23, 2026-12-24; search.ts has what the words find):
 * - '#search/<words>' brings a list like the inbox's, 1.21-1.32s after the
 *   address is set, 1.4-2.3s the first time (now and then sooner or later:
 *   `oddSearch`): a new one each time, thrown away once it is left. Its rows
 *   are as the mailbox is at that moment, and each says in a chip of Gmail's
 *   own whether its mail is in the inbox ("Inbox") or in Trash; archived
 *   mail has neither. Plain words of the search are marked in them.
 * - Only the first page of what it finds is there. Its count says how many
 *   there are, or "many" (`many`), and is there with the rows or a moment
 *   after them. A search that finds nothing says so, and one that would find
 *   mail in Trash says that (2026-12-08).
 * - The search box in the top bar shows the words meanwhile (searchBox.ts).
 * - Its rows can be ticked and its toolbar works on them as over the inbox,
 *   also with Gmail's column out of sight (live 2026-12-25, round 18). The
 *   search for the mail of the inbox with a label has all of its rows at once
 *   0.57-0.78s after its address is set. The notice for an Archive there
 *   comes 32-60ms after the press, the rows leave after 0.8s, and with Gmail
 *   back on its inbox before that the notice stays, and its Undo works.
 * - Gmail keeps copies of the rows ticked there in the page, out of sight and
 *   ticked (two mails made six), and has toolbars with an Archive button out
 *   of sight too. Where in the page was not written down: here they stand in
 *   the list's own view, the hardest place for whoever works with it. Move to
 *   Inbox stands beside Archive there.
 * - Harsher than that on purpose: rows archived there stand there as before
 *   until it is searched for again (`foundStays`); the notice of it goes as
 *   the search is left, with its Undo (`noteGoes`); its boxes do not take a
 *   click (`deafFound`); some of the mail of the inbox that has the label is
 *   not among its rows (`missed`).
 * - Not looked up, and so either way: a search made soon after a change has
 *   the mailbox as it is, or as it was before that (`oldFound`: what Gmail
 *   was told it holds back for up to 20s). And its further pages.
 *
 * And of labels (labelMenu.ts has the menu): the button stands in the
 * list's toolbar while a row is ticked, beside Move to, and in the reader's.
 * The chip is on the row 0.1-1.2s after the change, and 0.9s after it Gmail
 * draws the rows of its list anew: a tick may go with that (`losesTicks`).
 *
 * Harsher than what was seen, on purpose, where nothing was measured: a
 * click on a tick box may not be taken (`unticked`), and the toolbar may
 * have its buttons only a moment after the tick (`slowBar`); ticks stay
 * in a list that is not on show, and on a row that is drawn anew; a
 * row's own button takes the ticked rows along; the
 * notice may take up to 1.8s here; of two changes made within a moment
 * only the second may get its notice; a press may not be taken at all
 * (`dropped`); a change may get no notice (`noNotice`); a notice that
 * went may leave its words, and its Undo, in the page out of sight; the
 * buttons of a row do nothing while its list is not the view on show;
 * Gmail may write its '#all' over the step it is on or add one of its own;
 * the list of '#all' may show for a moment although the address is the
 * inbox's again (`lateAll`).
 */
import { inView, type Grouping } from '../core/bundles';
import { onlyInbox } from '../core/home';
import { applyOp, CATEGORIES, inverse, isNoop } from '../core/ops';
import type { PortEvent } from '../core/port';
import { BY_ID, INBOX, SEARCH, type Facts, type ListKey, type Op, type ThreadId } from '../core/types';
import { messagesIn } from '../engine/browser';
import type { Wheel } from '../engine/env';
import { NOTICE_FOR } from '../sim/fakeGmail';
import type { Truth } from '../sim/truth';
import { GmailsOwn } from './hands';
import { LabelMenu, type MenuHabits, type MenuPage } from './labelMenu';
import { MessageWindow } from './message';
import { MoveMenu } from './moveMenu';
import { MenuNumbers } from './numbers';
import { addTabs, categoryAt, cutBy, gather, spread, type Parts } from './parts';
import { OwnLists } from './ownLists';
import { PaneAgain } from './paneAgain';
import { LoadsAhead } from './ahead';
import { LATE, Rebuilds } from './rebuilt';
import { ReplyBoxes } from './replyBox';
import { RowMenu } from './rowMenu';
import { finds, plainWords, searchPage, searchWords } from './search';
import { SearchBox } from './searchBox';
import { Settings } from './settings';
import type { Tab } from './tab';
import { ListBar, listBar, olderIs, type SplitKind } from './toolbar';
import { mouseDown } from './userHand';
import { Windows } from './windows';

/** The time Gmail's page goes by. */
export interface Clock {
  /** Milliseconds, from wherever the clock began. */
  readonly now: number;
  /** `fn` runs `ms` from now. */
  after(ms: number, fn: () => void): void;
  /** `fn` runs before whatever else is due at this very moment (Sched.next). Left out: a browser's own clock has no such thing, and what is in the page there is told by the browser itself. */
  next?(fn: () => void): void;
  /** These run at the end of each thing that happens (Sched.ends). Left out: as above. */
  readonly ends?: Set<() => void>;
}

/** A change Gmail's Undo is offered for. `binned`: those that Move to Inbox took out of Trash. Undone, they are back there. */
interface Offered {
  op: Op;
  ids: ThreadId[];
  ticked: boolean;
  undone?: () => void;
  binned?: ReadonlySet<ThreadId>;
}

/** How often (0 to 1) each of the page's habits shows. */
export interface Quirks extends MenuHabits {
  /** An email asked for by its id does not come up. */
  refused: number;
  /** An email that is opened stays unread. */
  staysUnread: number;
  /** A further page of the inbox shows, when it comes, the count Gmail had before. */
  oldCount: number;
  /** After Refresh, Gmail draws the cells of its rows once more, saying nothing new. */
  redraw: number;
  /** "Loading…" is still up for a moment after a page has come. */
  lingers: number;
  /** A further page of the inbox, or a search, does not come. */
  stalls: number;
  /** A press of Refresh is not taken: nothing loads, and "Loading…" never shows. */
  deaf: number;
  /**
   * How readily a change made elsewhere reaches the list on show by itself:
   * 1 as on the real thing (now and then, seconds later), 0 never, so that
   * a test decides when (`catchUp`).
   */
  bySelf: number;
  /** A press on one of Gmail's buttons that changes mail is not taken: nothing happens. */
  dropped: number;
  /** No notice comes for a change. */
  noNotice: number;
  /** A click on a row's tick box is not taken. */
  unticked: number;
  /** All buttons of the list's toolbar that we press say for a moment that they cannot be, once several rows are ticked (`greys`). */
  allGrey: number;
  /** The list's toolbar shows the buttons for ticked rows only a moment after a row was ticked. */
  slowBar: number;
  /** Rows archived by their ticks still stand in the list, ticked, when it was left before they went and is back on show. */
  staysPut: number;
  /** A conversation Undo brought back while an email was up is missing from the kept list for some ten seconds more, or until that is loaded again. */
  keptOut: number;
  /** The list of '#all' comes on show although the address is the inbox's again, for as long as that takes to be back. */
  lateAll: number;
  /** An email Gmail was sent on from before it was in comes up all the same, and has its address back. */
  comesLate: number;
  /** Gmail goes to a list of its own that nobody asked for, up to 3s after it was told to change an email under '#all', or had one up there. */
  wanders: number;
  /**
   * Gmail lets the address of an email of the inbox go by that comes within SWALLOWS_MS of that of another under '#all':
   * nothing comes of it (live round 24, 4 of 49 quick openings; that it is so was read from the times). Not among the
   * habits of random use, whose seeds would all go another way for it.
   */
  swallows: number;
  /** When Gmail draws its list anew after a change to labels, the ticks in it are gone. */
  losesTicks: number;
  /** The chips in the head of a conversation opened behind the inbox say where it was, and which labels it had, before the last change to that. */
  oldChips: number;
  /** A search comes sooner or later than usual: 0.5-3s after its address is set. */
  oddSearch: number;
  /** The count over a search says "many" where it finds more than one page. */
  many: number;
  /** Rows archived or deleted in the list of a search stand there as before. */
  foundStays: number;
  /** The notice for that goes as the search is left. */
  noteGoes: number;
  /** A tick box in the list of a search does not take a click. */
  deafFound: number;
  /** A search for the mail of the inbox with a label does not have a conversation that is that way. */
  missed: number;
  /** A search for a label finds what it would have found before the changes of the last 20s to where mail is. */
  oldFound: number;
}

/** So soon after it was sent to an email under '#all' Gmail may let the next address go by (`swallows`). */
const SWALLOWS_MS = 400;

/** Two labels within this get one notice, that of the second (seen at 23 and 29ms, live round 26). */
const NEAR_MS = 100;
/** So long the head of the email shows a label that was taken back already (28ms, seen once). */
const ECHO_MS = 28;
/** The inline style Gmail's notice has while it is not on show (live 2026-12-24). */
const UNSEEN = 'position: relative; top: -10000px;';

export const NO_QUIRKS: Quirks = { refused: 0, staysUnread: 0, oldCount: 0, redraw: 0, lingers: 0, stalls: 0, deaf: 0, bySelf: 1, dropped: 0, noNotice: 0, unticked: 0, allGrey: 0, slowBar: 0, staysPut: 0, keptOut: 0, lateAll: 0, comesLate: 0, wanders: 0, swallows: 0, losesTicks: 0, oldChips: 0, oddSearch: 0, many: 0, foundStays: 0, noteGoes: 0, deafFound: 0, missed: 0, oldFound: 0, lateMenu: 0, oldMenu: 0, menuBack: 0, stuckMenu: 0 };
export const ALL_QUIRKS: Quirks = { refused: 0.05, staysUnread: 0.1, oldCount: 0.4, redraw: 0.3, lingers: 0.3, stalls: 0.02, deaf: 0.02, bySelf: 1, dropped: 0.04, noNotice: 0.15, unticked: 0.05, allGrey: 0.3, slowBar: 0.2, staysPut: 0.3, keptOut: 0.15, lateAll: 0.2, comesLate: 0.3, wanders: 0.15, swallows: 0, losesTicks: 0.3, oldChips: 0.1, oddSearch: 0.1, many: 0.5, foundStays: 0.5, noteGoes: 0.3, deafFound: 0.03, missed: 0.03, oldFound: 0.3, lateMenu: 0.1, oldMenu: 0.3, menuBack: 0.1, stuckMenu: 0.1 };

/** So soon after a press that makes Gmail leave an email for its list of all mail, being told to go somewhere else may be lost on it. */
export const HOLD_MS = 50;

/** A list as the page holds it: one page of the inbox. */
interface ListView {
  el: HTMLElement;
  page: number;
  /** The conversations of its rows, top to bottom, and each one's row. */
  order: ThreadId[];
  trs: Map<ThreadId, HTMLElement>;
  /** The conversations whose rows are ticked. */
  ticked: Set<ThreadId>;
  /** The conversation whose row Gmail's cursor is on. Null: none has it, or Gmail's keys are off. */
  cursor: ThreadId | null;
  /** The toolbar has yet to show the buttons for ticked rows. */
  late: boolean;
  /** Which of Mark as read and Mark as unread is on show, by its number. 0: both, as the toolbar was drawn. */
  mark: 0 | 1 | 2;
  /** The two are about to change places: the number of that turn. 0: they are not. */
  turn: number;
  /** How many rows were ticked when the toolbar was last seen to, until when a press on a button of it that opens a menu is lost, and which time this is. */
  many: number;
  settles: number;
  greyed: number;
  /** What each row says, as it was last drawn. */
  said: Map<ThreadId, string>;
  /** The box and the menus of its toolbar. */
  bar: ListBar;
  /** How many conversations had been put at the top of Gmail's order when the rows were last drawn. */
  at: number;
  /** The count last written over it. */
  total: number;
}

type Shown = 'home' | 'aside' | 'reader' | 'other' | null;

/** For so long after a second row was ticked, or one more, a list's toolbar opens no menu, ms (from and to): the first time after a load, and every other time. */
const FIRST_SETTLES_MS = [20, 60] as const;
const SETTLES_MS = [85, 111] as const;
/** Which of them do: those that open a menu, but for Labels, or every one we press. */
const GREYED = { menus: '[act="290"], .nf, .ns', all: '[act="290"], .nf, .ns, .mw, [act="7"], [act="8"], [act="9"], [act="10"], [act="1"], [act="2"], [act="95"]' };

const CONSONANTS = 'BCDFGHJKLMNPQRSTVWXZbcdfghjklmnpqrstvwxz';
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** The short id of a conversation: 16 hex digits, the number of a 'thread-f:<number>' id where the id is one. */
export function legacyOf(id: ThreadId): string {
  const n = /^thread-f:(\d+)$/.exec(id);
  if (n) return BigInt(n[1]!).toString(16).padStart(16, '0');
  return [...id].map((c) => c.charCodeAt(0).toString(16)).join('').padStart(16, '0').slice(-16);
}

/**
 * The long id Gmail writes into its address: for an id of Gmail's make
 * ('thread-f:<number>'), 'f:<number>' in base 64, read as one number and
 * written with 40 consonants for digits.
 */
export function gmailLongId(id: ThreadId): string {
  const m = /^thread-(.+)$/.exec(id);
  if (!m) return 'FMfcgz' + legacyOf(id).replace(/\d/g, (d) => CONSONANTS[Number(d)]!);
  const text = btoa(m[1]!).replace(/=+$/, '');
  let n = 0n;
  for (const ch of text) n = n * 64n + BigInt(BASE64.indexOf(ch));
  let out = '';
  for (; n > 0n; n /= 40n) out = CONSONANTS[Number(n % 40n)] + out;
  return out;
}

/** The icons in Gmail's buttons that anyone goes by. */
const ICONS: Record<string, string> = { Labels: 'asb ', 'Move to': 'ase ' };
/** A group of buttons in Gmail's toolbar: each with Gmail's number for it (some have none), its class and its name. */
const group = (buttons: [act: string, cls: string, title: string][], more = ''): string =>
  `<div class="G-Ni J-J5-Ji"${more}>${buttons.map(([act, cls, title]) => `<div class="T-I J-J5-Ji ${cls} T-I-ax7 mA"${act ? ` act="${act}"` : ''} role="button" tabindex="0"${title === 'Labels' ? ' aria-haspopup="true"' : ''} title="${title}"><div class="asa"><div class="${ICONS[title] ?? ''}T-I-J3 J-J5-Ji"></div></div></div>`).join('')}</div>`;
/** The two that open a menu, side by side in every toolbar. They have no number. */
const MENUS: [act: string, cls: string, title: string][] = [
  ['', 'T-I-Js-IF ns L3', 'Move to'],
  ['', 'T-I-Js-Gs mw L3', 'Labels'],
];
/** The buttons Gmail has for an email, the same over its reader and over a split list with an email beside it (live, 2026-12-16). */
const ACTIONS =
  group([['7', 'lR', 'Archive'], ['9', 'nN', 'Report spam'], ['10', 'nX', 'Delete']]).replace('G-Ni', 'G-Ni G-aE') +
  group([['2', 'bvt', 'Mark as unread'], ['290', 'fake-snooze', 'Snooze'], ['95', 'fake-tasks', 'Add to Tasks']]).replace('G-Ni', 'G-Ni G-aE') +
  group([...MENUS, ['358', 'fake-automate', 'Automate']]);
const MORE = group([['', 'nf', 'More']]);
/** Stands beside Archive over the list of a search, in the same group (live 2026-12-25). Its number is that of the reader's. */
const INBOX_BUTTON = '<div class="T-I J-J5-Ji fake-inbox mA T-I-ax7" act="8" role="button" tabindex="0" title="Move to Inbox"><div class="asa"><div class="T-I-J3 J-J5-Ji"></div></div></div>';
/** The words ask for the mail of the inbox with a label, or with one of some. */
const forLabel = (words: string): boolean => /^\(?in:inbox \(?label:/.test(words);
/** For anything with a label. */
const ofLabel = (words: string): boolean => /\blabel:/.test(words);

/** The kinds of star a user can set Gmail to use, twelve at the most, in the order a click goes through them. Null: the plain yellow one. */
const STARS = [null, 'blue-star', 'red-bang', 'green-check', 'red-star', 'orange-star', 'green-star', 'purple-star', 'yellow-bang', 'orange-guillemet', 'blue-info', 'purple-question'] as const;
/** Pressed again sooner than this after the last press on it, a star goes on to the next kind (`sKey`). (2128ms and more took it off at once.) */
const SOON_MS = 2_000;
/** A star shows what was done to it so long after the press, ms (from and to), and is called so only after this. */
const STAR_MS = [24, 90] as const;
const CALLED_MS = [2_050, 2_150] as const;
/** The mark of a star of another kind than the yellow one. (Only that of "red-bang" was seen. Each has a picture of its own, so each is taken to have a mark of its own.) */
const kindClass = (star: string): string => (star === 'red-bang' ? 'xg' : `fake-${star}`);
/** What Gmail calls the star of a conversation. */
const starClass = (on: boolean, f: Facts): string => (on ? `T-KT ${f.star ? kindClass(f.star) : 'T-KT-Jp'}` : 'aXw T-KT');
const starName = (f: Facts): string => (f.starred ? (f.star ? `Starred with "${f.star}"` : 'Starred') : 'Not starred');

const sig = (f: Facts): string => JSON.stringify([f.unread, f.starred, f.star ?? null, f.important, f.attachment, f.labels, f.labelColors, f.senders, f.subject]);
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
/** The change takes a conversation out of the inbox: its row leaves the list for it. */
const takesOut = (op: Op): boolean => op.type === 'archive' || op.type === 'trash';
/** What the pane of the split layout has in it while no email is open. */
const NO_EMAIL = '<div class="aia"><div><div class="nH ao8">No conversations selected</div></div></div>';
const quoted = (s: string): string => `"${s}"`;
/** (Gmail shows its inbox for no address at all, and writes none.) */
const cleanHash = (hash: string): string => hash.replace(/\?.*$/, '') || 'inbox';

export class FakePage implements Truth {
  readonly box = new Map<ThreadId, Facts>();
  readonly order: ThreadId[] = [];
  readonly did: { cmd: number; op: Op; ids: ThreadId[] }[] = [];
  /** What it was told to do and did not take (`dropped`). */
  readonly ignored: { op: Op; ids: ThreadId[] }[] = [];
  opened: ThreadId | null = null;
  emit: (ev: PortEvent) => void = () => {};
  self: (id: ThreadId, op: Op) => void = () => {};
  quiet: (id: ThreadId) => boolean = () => true;
  knownUnread: (id: ThreadId) => boolean = () => true;
  readonly behind = new Map<ThreadId, boolean>();
  /** (A row that shows how it is ends that.) */
  readonly misled = { has: (id: ThreadId): boolean => this.lied.has(id) && this.behind.has(id) };
  private lied = new Set<ThreadId>();
  /** How many more messages a conversation got since the start. */
  private more = new Map<ThreadId, number>();
  /** The numbers of messages count up with the time (`numbered`). */
  private inTime = false;
  /** The conversation Gmail's reader has up under '#all/<id>': opened behind the inbox, not to be read (`opened` is the one that is). */
  visited: ThreadId | null = null;
  /** The email the user asked for last: it is the one being read also where it comes up under '#all/<id>'. Whoever asks the engine for an email sets it. */
  wanted: ThreadId | null = null;
  /** What the reader has up came up under '#all/<id>'. */
  private afar = false;

  /** What the engine runs in, where the page is not in a browser: there the engine has the browser itself. */
  readonly env: Wheel;
  /** How many times Refresh was pressed and taken. */
  presses = 0;
  /** Gmail is set to show its lists with the reading pane beside them. Set before the page starts. */
  split = false;
  /** Gmail splits the inbox, into tabs or into sections (parts.ts). Null: it is one list. Set before the page starts. */
  divided: Parts | null = null;
  /** Gmail's setting "Don't show markers": no row says whether its mail is important. (Its searches know all the same.) Set before the page starts. */
  unmarked = false;
  /** A further page of a search comes up in the view its first page has. (Not looked up on real Gmail. Its pages of the inbox are views of their own.) */
  oneView = false;
  /** How the split layout shares the width between the list and the pane: where the user left the divider. */
  share = { list: 39.4107, pane: 60.5893 };
  /** The tab's title goes with the view on show, as on the real thing. Off: it stays the inbox's, and a scene writes what it wants there (`retitle`). */
  titles = false;
  /** The numbers in its menu, from the moment a scene asks for them (`numbers.start()`). */
  readonly numbers: MenuNumbers;
  /** The address the page is signed in with, as its account button says once Gmail has drawn. Null: the page never says. */
  account: string | null = null;
  /** Gmail's own keys are turned on in its settings. */
  keys = false;
  /**
   * With them on, Gmail's cursor is on the first row of the inbox from the moment that is there, and goes on to the row
   * that takes its place when its own leaves. Else a j has to bring it. (Both were seen on the real thing, and the
   * cursor going on.)
   */
  marksFirst = false;
  /** How many kinds of star the user has set Gmail to use. */
  kinds = 1;
  /**
   * What Gmail's key s, and a click on it, make of a star that is on, where
   * there are several kinds. 'soon', as on real Gmail: the next kind, and after
   * the last one none, for as long as the last press on it was a moment ago
   * (SOON_MS), and none at once after that. 'round': the next kind however long
   * ago that was, and after the last one none. 'ring': as 'soon', but the last
   * kind is followed by the first. 'off': none, whatever kind it is.
   */
  sKey: 'soon' | 'round' | 'ring' | 'off' = 'soon';
  /** Its notice for a change comes this long after the press (ms, from and to): often much later than on real Gmail, which has the one for a label in its reader up in 60 to 120 (live 2026-12-24). */
  noticeMs: [number, number] = [80, 1800];
  /** A label is at the subject of the email that is up, or gone from there, this long after the press (ms, from and to): on real Gmail after 24 to 44 (live round 14). */
  chipMs: [number, number] = [50, 400];
  /**
   * The server's answer to a label is in so long after the press, ms, and Gmail draws the head of the email as that has
   * it: the label it was told of, though that was taken back since, for `ECHO_MS`. Null: it does not. That real Gmail
   * does so was read from the times of one z (lib/engine/headLabels.ts), so only a scene that asks for it has it.
   */
  labelEcho: number | null = null;
  /** Its rows show a change this long after the press (ms, from and to). */
  rowsMs: [number, number] = [50, 300];
  /** Which buttons over a list say for a moment that they cannot be pressed, once several rows are ticked. (Snooze does. The other menus are taken to.) */
  greys: 'none' | 'menus' | 'all' = 'menus';
  /** They begin to say so this long after the tick at the most, ms. (Not seen yet. 0: with the tick itself.) */
  greysMs = 12;
  /** How often its toolbar was at that since the page was loaded. */
  private settles = 0;
  /** Gmail's cursor stays on a row whose box is unticked again. (Taken to be so, not looked up yet: a scene has it the other way.) */
  cursorStays = true;
  /**
   * The command Gmail is being told right now: whoever asks the engine for
   * a change sets it, and what a press of a button then does to the
   * mailbox is written down under it (`did`).
   */
  get cmd(): number {
    return this.telling;
  }
  set cmd(n: number) {
    this.telling = n;
    this.asked = null;
    this.starTaken = null;
  }
  private telling = 0;
  /** The conversations that command is about, where whoever asked says so: it is made whole once each of them shows it. */
  asked: readonly ThreadId[] | null = null;
  /** The command "Mark as unread" is pressed for in the email that is up, where that goes in the same step as another one's button. */
  also: number | null = null;
  /** Gmail takes the presses for a star of this asking, or none of them: a change to several is not made in part. Null: that is still to be seen. */
  private starTaken: boolean | null = null;
  /** When the star of a conversation was last pressed. */
  private starAt = new Map<ThreadId, number>();
  /** What the star of a conversation is still called, a moment after it changed. */
  private starCalled = new Map<ThreadId, string>();
  /** Conversations of several messages: which of them have a star. All others are one message. */
  readonly messages = new Map<ThreadId, boolean[]>();
  /** Which message of several Gmail's keys are about in the reader. */
  current = -1;
  /** The stars in the reader are of a make nobody has looked up. */
  strangeHeads = false;
  /** The numbers of the events of the key that is being pressed. */
  private strokes = '';
  /** Gmail's lists beside the inbox, and the keys it has for them. */
  readonly own: OwnLists;
  /** Gmail opens the last email of its split pane again by itself, where a scene turns that on. */
  readonly paneAgain: PaneAgain;
  /** The list the email in the reader was opened from, when it is one of those: Back leads there. */
  private from: string | null = null;

  private views: HTMLElement;
  private notice: HTMLElement;
  /** The reader's toolbar: over Gmail's views, with its buttons while an email is up. */
  private bar: HTMLElement;
  /** Gmail's notice of what it did, and the change its Undo would take back while it offers one. */
  private toast: HTMLElement;
  private offer: (Offered & { link: HTMLElement }) | null = null;
  /** Conversations an Undo brings back whose rows were ticked when they left: they come back ticked. */
  private backTicked = new Set<ThreadId>();
  /** Changes Gmail made whose rows have not all shown it yet, by command, and the conversations still to show it. */
  private unseen = new Map<number, { op: Op; ids: Set<ThreadId> }>();
  /** Conversations archived by their ticks: their rows may stay in a list that was left before they went. */
  private mayStay = new Set<ThreadId>();
  /** Counts the times Mark as read and Mark as unread were set to change places. */
  private turns = 0;
  /** What was pressed that no user could have pressed: a button that is hidden, anything of a list that is not on show. */
  readonly outOfSight: string[] = [];
  /** The commands Gmail gave a sign of. */
  private signs = new Set<number>();
  /** Gmail was told to archive the email in its reader, to delete it or to mark it unread, and is about to leave it by itself. */
  get leaving(): boolean {
    return this.parts || (this.shown === 'reader' && !!this.departing && this.reader === this.departing.from);
  }
  private parts = false;
  /** The view of an email up under '#all/<id>' that Gmail is about to leave so, and since when. `held`: it was told to go somewhere else meanwhile, and that is lost on it. */
  private departing: { from: HTMLElement | null; since: number; held: boolean } | null = null;
  /** How many notices there were so far. (One may be gone again within the moment it came in.) */
  noticesShown = 0;
  /** The last label that is to get a notice: when it was put on or taken off, and whether another one came so soon after it that it gets none. */
  private lastLabel: { at: number; passed: boolean } | null = null;
  /** Each notice gets a number: one that another took the place of does nothing more. */
  private notes = 0;
  /** Each change that is to get a notice gets a number, and the time its notice is due. */
  private changes = 0;
  private noteAt = 0;
  /** Each conversation as it was before the last change to where it is or to its labels. */
  private before = new Map<ThreadId, Facts>();
  /** Conversations Gmail changed at a press of one of its buttons, whose rows do not show it yet: in the list on show, and in the kept first page. */
  private acted = new Set<ThreadId>();
  private actedHome = new Set<ThreadId>();
  private home: ListView | null = null;
  private aside: ListView | null = null;
  private reader: HTMLElement | null = null;
  /** They are what is on show. */
  private atSettings = false;
  /** Gmail's settings. */
  readonly settings: Settings;
  /** What Gmail opens over its page. */
  readonly windows: Windows;
  /** Gmail's other views (Sent, a label), by address: kept once drawn, as Gmail keeps its lists. */
  private others = new Map<string, HTMLElement>();
  /** A further page of a search shows the first one. (Not looked up on real Gmail: what it shows for a page after the last.) */
  pageless = false;
  /** What it says over a search that finds nothing. (In another language something else.) */
  noMatch = 'No messages matched your search. Try using search options such as sender, date, size and more.';
  /** The list of the search that is on show, or was last. */
  private found: HTMLElement | null = null;
  /** A search was made before in this tab: the next one is quicker. */
  private searched = false;
  /** Gmail's search box, and whether it is written once more when the view of Gmail's address is in. */
  readonly search: SearchBox;
  /** The box of a reply under the email in the reader. */
  readonly replies: ReplyBoxes;
  /** Gmail's window for a new message, at the corner. */
  readonly message: MessageWindow;
  /** The address as Gmail went by it last. */
  private written = '';
  private rewrites = false;
  /** Gmail's address was a conversation's, by its id, or the list of all mail it goes to from there, until the last step. */
  private far = false;
  private shown: Shown = null;
  /** Each navigation gets a number: one that was overtaken by the next does nothing more. */
  private nav = 0;
  /** A Refresh is on its way. */
  refreshing = false;
  /** How many loads have "Loading…" up. */
  private loads = 0;
  /** The count last written over a list. */
  private lastTotal = 0;
  /** Conversations put at the top of Gmail's order (new mail, a new reply): the turn at which each was, last. */
  private topped = new Map<ThreadId, number>();
  private tops = 0;
  /** Emails Gmail has loaded once: they open faster the next time. */
  private loaded = new Set<ThreadId>();
  /** Conversations Gmail changed by itself whose row in the kept list does not show it yet. */
  private selfChanged = new Set<ThreadId>();
  /** When each conversation was last changed from outside. */
  private outsideAt = new Map<ThreadId, number>();
  /** The kept list gets a row at once for mail brought back that had none in this tab. */
  newRows = false;
  /** The conversations a row was drawn of in this tab. */
  private drew = new Set<ThreadId>();
  /** Back in the inbox, and missing from the kept list all the same (`keptOut`). */
  private out = new Set<ThreadId>();
  /** The email in the reader: when it came up, how long after that "Mark as unread" does nothing (it was unread), and whether Gmail is still to mark it as read. */
  private came = { at: 0, deaf: 0, marks: true };
  /** Conversations Gmail has as read only because they were opened behind the inbox: whoever did that has to see to it. */
  private quietly = new Set<ThreadId>();

  /** The labels Gmail has besides those on the mail, and the ones its menu shows only when they are searched for. */
  labels: string[] = [];
  /** The colours of a label, of the chip and of its text, on whichever mail it is. (A label without any: grey, or what the mail says of it.) */
  tints: Record<string, readonly [back: string, text: string]> = {};
  /** In a tab opened on an email, in the split layout, Gmail loads its list beside the email, out of sight. (Not on the real thing: `listBeside`.) */
  listComes = false;
  tucked = new Set<string>();
  /** The category of a conversation that is in one. */
  readonly category = new Map<ThreadId, string>();
  /** What was before the last change to a conversation's labels: Gmail's menu may go by that for a while. */
  private were = new Map<ThreadId, { labels: readonly string[]; category: string | undefined; at: number }>();
  /** Gmail's label menu: one for the list, another for the reader. */
  private listMenu: LabelMenu;
  private readerMenu: LabelMenu;
  private moveMenu: MoveMenu;
  /** What Gmail's own buttons and keys do that no command of ours stands for. */
  readonly gmails: GmailsOwn;
  /** Its menu for a right click on a row. */
  readonly rowMenu: RowMenu;
  /** What is pressed right now is pressed by the user's own hand (`byUser`). */
  private users = false;
  /** The scene has our screen open Gmail's menu Move to for the user. Else nothing of ours presses that button. */
  moves = false;

  private watchers = new Set<{ node: Node; fn: () => void; due: boolean }>();
  private attrs = new Set<{ node: Element; name: string; fn: (was: string | null) => void }>();
  private hashers = new Set<() => void>();
  private sizers = new Set<() => void>();

  /**
   * `pageSize`: how many rows of the inbox Gmail shows at a time (100 at
   * most on the real thing). 0: all of them, on one page.
   */
  constructor(
    private sched: Clock,
    private rand: () => number,
    /** Gmail's habits. A scene may give it others on the way. */
    public quirks: Quirks,
    readonly grouping: Grouping,
    readonly pageSize: number,
    /** The page itself: the document Gmail draws in. */
    readonly doc: Document,
    /** The tab the page is in: its address and its history. */
    readonly tab: Tab,
  ) {
    tab.onMove(() => this.moved());
    doc.body.innerHTML = `
      <div class="vY nq"><div class="vX UC" style="display: none;"><div class="J-J5-Ji"><div class="UD"></div><div class="vh"><div class="J-J5-Ji">Loading...</div></div></div></div></div>
      <div class="tVu25"><div class="nH"><div class="nH"><div class="nH"><div class="w-asV bbg aiw"><div><div id=":ns"><div class="b8 UC" aria-live="assertive" aria-atomic="true" role="alert" style="${UNSEEN}"><div class="J-J5-Ji"><div class="UD"></div><div class="vh"></div><div class="UB"></div></div></div></div></div></div></div></div></div></div>
      <div class="nH aqk aql bkL">
        <div class="aeN" role="navigation">${['inbox', 'starred', 'sent', 'drafts', 'spam', 'trash'].map((h) => `<a class="J-Ke n0" href="https://mail.google.com/mail/u/0/#${h}">${h[0]!.toUpperCase() + h.slice(1)}</a>`).join('')}</div>
        <div class="aqn aIH"></div><div class="aqn arL"></div>
        <div class="nH bkK"><div class="nH"><div class="nH ar4 z"><div><div class="aeH"></div><div class="AO"><div class="Tm"><div class="aeF"><div class="nH" id="views"></div></div></div></div></div></div></div></div>
        <div class="nH"></div>
      </div>`;
    this.views = doc.getElementById('views')!;
    this.preload = new LoadsAhead(sched);
    this.numbers = new MenuNumbers({
      doc,
      now: () => this.sched.now,
      after: (ms, fn) => this.sched.after(ms, fn),
      all: () => this.box.values(),
      changedAt: (id) => this.outsideAt.get(id),
      inInbox: (f) => this.listed(f),
      touch: (el) => this.touch(el),
      retitle: () => this.shown === 'home' && this.entitleInbox(),
    });
    this.views.removeAttribute('id');
    this.views.addEventListener('click', (e) => this.beside(e));
    this.replies = new ReplyBoxes({ doc, after: (ms, fn) => this.sched.after(ms, fn), touch: (el) => this.touch(el), note: (words, undone) => this.note(words, { op: { type: 'read', on: true }, ids: [], ticked: false, undone }) });
    this.message = new MessageWindow({ doc, keys: () => this.keys, after: (ms, fn) => this.sched.after(ms, fn), at: () => this.address, write: (address) => this.tab.go(address, false, false), ours: () => this.tab.by() !== 'page' && this.tab.by() !== 'user' });
    this.paneAgain = new PaneAgain({
      after: (ms, fn) => this.sched.after(ms, fn),
      between: (lo, hi) => this.between(lo, hi),
      there: () => this.shown === 'home',
      open: (id, still) => this.intoPane(this.home!.el, this.home!.el.querySelector('.Nr.Nm > .Nu.S3')!, this.box.get(id)!, still),
      empty: () => {
        const v = this.home!;
        this.replies.left();
        v.el.querySelector('.Nu.S3')!.innerHTML = NO_EMAIL;
        this.bars(v);
        this.touch(v.el);
      },
    });
    this.search = new SearchBox(doc, (words) => this.go('search/' + encodeURIComponent(words).replace(/%20/g, '+'), true, false), { keys: () => this.keys, after: (ms, fn) => this.sched.after(ms, fn) });
    // Gmail's own menu: a click on an entry goes there, and nowhere when Gmail is there already.
    doc.querySelector('.aeN')!.addEventListener('click', (e) => {
      const to = (e.target as Element).closest('a')?.getAttribute('href')?.split('#')[1];
      e.preventDefault();
      if (to !== undefined && to !== this.address) this.visit(to);
    });
    this.notice = doc.querySelector<HTMLElement>('body > div.vY')!;
    this.bar = doc.querySelector<HTMLElement>('div.aeH')!;
    this.toast = doc.querySelector<HTMLElement>('div.b8.UC')!;
    for (const type of ['keydown', 'keypress', 'keyup'] as const) doc.addEventListener(type, (e) => this.typed(e));
    doc.addEventListener('click', (e) => {
      const star = (e.target as Element | null)?.closest?.('.adn [data-star]');
      if (!star) return;
      const all = this.heads();
      if (all.includes(star)) this.headStar(all.indexOf(star));
      else this.outOfSight.push('a star in the reader');
    });
    this.own = this.ownLists();
    this.windows = new Windows({ doc, keys: () => this.keys });
    this.settings = new Settings({
      doc,
      after: (ms, fn) => this.sched.after(ms, fn),
      keys: () => this.keys,
      save: (keys) => {
        this.keys = keys;
        this.visit('inbox');
      },
      touch: (el) => this.touch(el),
      relabel: (as) => {
        for (const [id, f] of this.box) if (f.labels.some((l) => as(l) !== l)) this.box.set(id, { ...f, labels: f.labels.map(as).filter((l) => l !== null) });
      },
    });
    const menus = this.menuPage();
    this.listMenu = new LabelMenu(menus, () => this.tickedRows());
    this.readerMenu = new LabelMenu(menus, () => {
      const up = this.visited ?? this.opened;
      return this.shown === 'reader' && up !== null ? [up] : [];
    }, true);
    this.moveMenu = new MoveMenu(menus);
    this.gmails = new GmailsOwn({
      doc,
      after: menus.after,
      between: menus.between,
      mail: () => this.mailUp(),
      leaves: (words, ids) => this.lone(words, ids),
      says: (words) => this.note(words, null),
      marks: (important, ids) => this.importance(important, ids),
      facts: (id) => this.box.get(id)!,
      stars: (on, ids) => this.starsByMenu(on, ids),
      reads: (on, ids) => this.readByMenu(on, ids),
      moveTo: () => this.moveTo(),
      restyled: menus.restyled,
    });
    this.rowMenu = new RowMenu({
      doc,
      after: menus.after,
      between: menus.between,
      ticked: () => this.tickedRows().map((id) => ({ id, unread: this.box.get(id)!.unread })),
      labels: menus.labels,
      has: (id, label) => menus.has(id, label, false),
      does: (op) => this.byUser(() => void this.does(op, this.tickedRows(), true)),
      mutes: () => this.lone('Conversation muted.', this.tickedRows()),
      move: menus.move,
      tasks: () => this.note('Added to Tasks.', null),
      restyled: menus.restyled,
      snooze: () => this.gmails.snooze.press(),
    });
    // The x of a label at the subject takes it off.
    doc.addEventListener('click', (e) => {
      const name = (e.target as Element | null)?.closest?.('.hO')?.closest('.ahR')?.querySelector('.hN')?.getAttribute('data-name');
      const id = this.shown === 'reader' ? this.opened : null;
      if (name && id !== null && this.box.get(id)?.labels.includes(name)) this.does({ type: 'label', label: name, on: false }, [id]);
    });
    // The buttons of Gmail's toolbars take the browser's focus as the mouse goes down on them.
    // (The browser does it: not where someone tells it to leave that.)
    doc.addEventListener('mousedown', (e) => e.defaultPrevented || (e.target as Element | null)?.closest?.<HTMLElement>('.T-I[role="button"][tabindex]')?.focus());
    this.env = {
      doc,
      hash: () => this.address,
      go: (hash, push, theirs) => {
        // (By a door of ours all the same: an entry of our menu, pressed with an email still on its way.)
        if (theirs) this.turnedAway();
        this.go(hash, !!push, !theirs, true);
      },
      mine: () => this.tab.mine(),
      rewind: () => this.tab.rewind(),
      takeBack: (hash, step) => this.tab.takeBack(hash, step),
      atop: () => this.tab.atop(),
      held: () => this.tab.held(),
      spare: () => this.tab.spare(),
      parts: () => this.tab.parts(),
      steps: this.tab.steps,
      by: () => this.tab.by(),
      after: (ms, fn) => {
        let on = true;
        this.sched.after(ms, () => on && fn());
        return () => {
          on = false;
        };
      },
      now: () => this.sched.now,
      // (A frame every 16ms, counted from the asking.)
      frame: (fn) => this.env.after(16, () => fn(this.sched.now)),
      watch: (node, fn) => {
        const w = { node, fn, due: false };
        this.watchers.add(w);
        return () => this.watchers.delete(w);
      },
      // (Told by the page's own document too: nobody here has to say what of a menu another one is.)
      popups: (els, fn) => {
        let heard = false;
        const { ends } = this.sched;
        const seen = new doc.defaultView!.MutationObserver(() => (ends ? void (heard = true) : fn()));
        seen.observe(doc.body, { childList: true });
        for (const el of els) seen.observe(el, { childList: true, subtree: true, attributes: true, characterData: true });
        const tell = (): void => {
          if (!seen.takeRecords().length && !heard) return;
          heard = false;
          this.told(() => ends!.has(tell) && fn());
        };
        ends?.add(tell);
        return () => {
          ends?.delete(tell);
          seen.disconnect();
        };
      },
      // (What changed is told by the page's own document, as in a browser. When it is told is as for `watch`.)
      follow: (node, fn) => {
        const seen = new doc.defaultView!.MutationObserver((changes) => void heard.push(...changes));
        let heard: MutationRecord[] = [];
        const latest = (): MutationRecord[] => {
          const now = [...heard, ...seen.takeRecords()];
          heard = [];
          return now;
        };
        seen.observe(node, { childList: true, subtree: true, attributes: true, characterData: true });
        const stop = this.env.watch(node, () => fn(latest()));
        return {
          latest,
          stop: () => {
            seen.disconnect();
            stop();
          },
        };
      },
      attr: (node, name, fn) => {
        const a = { node, name, fn };
        this.attrs.add(a);
        return () => this.attrs.delete(a);
      },
      // (Nothing has a size where this page is not in a browser: a test that gives it a layout says when it changed, `resized`.)
      sizes: (_, fn) => (this.sizers.add(fn), () => void this.sizers.delete(fn)),
      hands: () => ({ ...this.hands }),
      onHash: (fn) => {
        this.hashers.add(fn);
        return () => this.hashers.delete(fn);
      },
    };
  }

  /** What the browser says of the user's hands (Env.hands). A test that has a finger on the screen, or a press in a frame, says so here. */
  readonly hands = { touch: false, pressed: false };

  /** What has a size on this page may have another one now. (A browser says so before it paints.) */
  resized(): void {
    for (const fn of [...this.sizers]) fn();
  }

  /**
   * Whoever follows the address hears of a new one in the very call that writes it (popstate), and a moment later once
   * more (hashchange): so Chromium does it, for location.replace and for location.hash alike (tried in 159). A step back
   * or forward is told later, both times. Off, a new address is told later too: for whoever wants to see what hangs on it.
   */
  tellsAtOnce = true;

  /** What Gmail's column has on show: the first page of the inbox, a further one, an email, something else of Gmail's, or nothing yet. */
  get onShow(): 'home' | 'aside' | 'reader' | 'other' | null {
    return this.shown;
  }

  /** Gmail's address after the '#'. */
  get address(): string {
    return this.tab.address();
  }

  /**
   * While an email is on show at a step the engine wrote, the browser's
   * Back leads to the list: the step below is the inbox. (Or a further page
   * of it: a read of the inbox stood there as the browser's Forward took
   * Gmail off it. Our list stands in front of that one too, and the engine
   * has Gmail back on the first page. Or a step that holds a screen of ours,
   * whatever Gmail was sent to over it.)
   */
  backLeadsToList(): boolean {
    if (this.shown !== 'reader' || !this.tab.mine()) return true;
    if (this.tab.holdsBelow()) return true;
    const below = this.tab.below();
    return below !== null && /^inbox(\/p\d+)?$/.test(cleanHash(below));
  }

  /** The tab is opened on its address: Gmail loads. */
  start(): void {
    this.straight = /^(inbox|all)\/(?!p\d+$)./.test(cleanHash(this.address));
    this.route(true);
  }

  /** The browser lets go of the page. */
  dispose(): void {}

  /** Gmail has the mail as it was in the tab before, of which this one is the same loaded anew. Nothing is drawn yet. */
  goesOnFrom(was: FakePage): void {
    for (const id of was.order) this.box.set(id, was.box.get(id)!);
    this.order.push(...was.order);
    for (const [id, n] of was.more) this.more.set(id, n);
    for (const [id, all] of was.messages) this.messages.set(id, all);
    for (const [id, name] of was.category) this.category.set(id, name);
    [this.keys, this.kinds, this.sKey] = [was.keys, was.kinds, was.sKey];
    this.inTime = was.inTime;
  }

  /**
   * The newest mail has the highest number, as on real Gmail, where the
   * numbers of messages count up with the time: the mail there is by now, and
   * whatever comes in. (Left out, mail has the number a test names it by, in
   * whatever order that is.)
   */
  numbered(): void {
    this.inTime = true;
    for (const id of [...this.order].reverse()) this.newest(id);
  }

  /** The last message of this one is the newest there is. */
  private newest(id: ThreadId): void {
    const number = (x: ThreadId): number => Number('0x' + this.lastOf(x));
    this.more.set(id, Math.max(...this.order.map(number)) + 1 - Number('0x' + legacyOf(id)));
  }

  /** The last message of a conversation, as a row of Gmail's says it. */
  lastOf(id: ThreadId): string {
    return (BigInt('0x' + legacyOf(id)) + BigInt(this.more.get(id) ?? 0)).toString(16);
  }

  // ---- the world outside (as the model of Gmail has it) ----

  near(ids: readonly ThreadId[], op?: Op): boolean {
    // (On its way somewhere else, by its address or in a moment by itself, nothing Gmail still has on show is at hand.)
    const at = cleanHash(this.address);
    const page = /^inbox(?:\/p(\d+))?$/.exec(at);
    // (And "Move to Inbox", which is there over an email that is not in the inbox, makes Gmail leave the email under the
    // eyes of whoever reads it: that is for when they are done with it.)
    if (this.opened !== null) return !page && !this.outgoing && !this.leaving && ids.every((id) => id === this.opened) && !(op?.type === 'read' && op.on) && op?.type !== 'inbox';
    const v = this.list();
    return !!v && !!page && v.page === Number(page[1] ?? 1) && ids.every((id) => v.trs.has(id));
  }

  kept(ids: readonly ThreadId[]): ThreadId[] {
    return ids.filter((id) => this.home?.trs.has(id));
  }

  /** Gmail's address names another email than the one it still has up: which of the two its buttons are about from then on was not looked up. */
  get outgoing(): boolean {
    const one = /^(?:inbox|all)\/(.+)$/.exec(cleanHash(this.address))?.[1];
    return this.opened !== null && one !== undefined && one !== gmailLongId(this.opened) && one !== legacyOf(this.opened);
  }

  /** Gmail's address is that of its list, and the email is still up: the list comes a moment later. */
  get closing(): boolean {
    return this.opened !== null && /^inbox(?:\/p\d+)?$/.test(cleanHash(this.address));
  }

  /** This conversation is asked for, to be read. (Also the one that is still up while Gmail's address is its list's already: it is to come up once more.) */
  wants(id: ThreadId): void {
    const at = cleanHash(this.address);
    this.onceMore = this.opened === id && ![gmailLongId(id), legacyOf(id)].some((name) => at.endsWith('/' + name));
    this.wanted = id;
  }
  private onceMore = false;

  /** The user leaves the reader by a way of Gmail's or the browser's that leads to the list. `byItself`: Gmail's own code does, for a press heard already (its Back button) or for none. */
  back(byItself = false): void {
    if (this.shown !== 'reader') return;
    if (byItself) this.went = this.sched.now;
    else this.hand();
    if (this.from !== null) return this.go(this.from, true, false);
    const below = this.tab.below();
    if (below !== null && cleanHash(below) === 'inbox' && this.rand() < 0.5) this.browserBack(byItself);
    else this.go('inbox', true, false);
  }

  arrive(f: Facts): void {
    this.box.set(f.id, f);
    this.order.unshift(f.id);
    if (this.inTime) this.newest(f.id);
    this.topped.set(f.id, ++this.tops);
    this.later(0.7, f.id);
  }

  elsewhere(id: ThreadId, op: Op): void {
    const f = this.box.get(id);
    if (!f) return;
    this.box.set(id, applyOp(op, f));
    if (op.type === 'read') this.quietly.delete(id);
    this.later(0.5, id);
  }

  bump(id: ThreadId): void {
    const f = this.box.get(id);
    if (!f) return;
    this.box.set(id, { ...f, unread: true, inbox: true, trash: false });
    // (The number of a message counts up with the time: the new one's is higher than that of any mail there is.)
    this.newest(id);
    this.quietly.delete(id);
    this.order.splice(this.order.indexOf(id), 1);
    this.order.unshift(id);
    this.topped.set(id, ++this.tops);
    this.later(0.7, id);
    if (id === this.opened) this.rebuilds.reply(this.lastOf(id));
  }

  vanish(id: ThreadId): void {
    if (!this.box.delete(id)) return;
    this.order.splice(this.order.indexOf(id), 1);
    // The email on show is no more: Gmail goes back to its list, sooner or later, or stays on what it has.
    if (this.opened === id && this.rand() < 0.5) {
      this.sched.after(this.between(100, 1000), () => {
        if (this.opened === id && this.shown === 'reader') this.go('inbox', true, false);
      });
    }
    this.later(0.5, id);
  }

  query(list: ListKey): Facts[] {
    if (list.startsWith(BY_ID)) {
      const ids = list.slice(BY_ID.length).split(',');
      return this.order.filter((id) => ids.includes(id)).map((id) => ({ ...this.box.get(id)!, trash: !!this.box.get(id)!.trash }));
    }
    if (list.startsWith(SEARCH)) return this.order.map((id) => this.box.get(id)!).filter(finds(list.slice(SEARCH.length)));
    return this.order.map((id) => this.box.get(id)!).filter((f) => inView(list, f, this.grouping));
  }

  /**
   * The whole inbox was read, by a read that was asked for at `since`:
   * that says where every conversation is that had not changed after that
   * moment, also one whose row was never drawn. Of mail that no longer
   * exists there is nothing more to say.
   */
  wholeRead(since: number): void {
    for (const id of [...this.behind.keys()]) {
      if ((this.outsideAt.get(id) ?? 0) >= since) continue;
      const f = this.box.get(id);
      // (An inbox in parts is read by its search, which has a row of every conversation that is in it.)
      if (f && !(this.divided && f.inbox)) this.behind.set(id, true);
      else this.behind.delete(id);
    }
  }

  // ---- the user's hands on Gmail and on the browser, for tests ----

  /** Gmail is sent somewhere by its own controls (a link in its sidebar, its Back button): a new step in the history. */
  visit(hash: string): void {
    this.turnedAway();
    this.hand(hash);
    // (Another email that was asked for is not what they are to read any more: up late, it is up for nobody.)
    this.wanted = [...this.box.keys()].find((id) => hash.endsWith('/' + gmailLongId(id))) ?? this.wanted;
    this.go(hash, true, false);
  }

  /** The mouse goes down on something of Gmail's that leads somewhere, as it does for all of that: on the link to it in the menu, where that has one. */
  private hand(to = 'inbox'): void {
    this.went = this.sched.now;
    mouseDown(this.doc.querySelector(`.aeN a[href$="#${to}"]`) ?? this.doc.querySelector('.aeN')!);
  }

  /** When the user last did something with Gmail itself, or with the browser's own Back or Forward. */
  private went = -Infinity;
  /** Gmail took a press that makes it leave the email that is up under '#all'. */
  private pressedHere = false;
  /** How often it was thrown whether Gmail goes off by itself. */
  private thrown = 0;

  /**
   * Gmail may go to a list of its own by itself before long. (Thrown with
   * numbers of its own: a seed goes its way as before in all the rest.)
   * `from`: the email that has just come up, and that it was told nothing of
   * yet. It leaves that one only for a press it took there: seen each time
   * Gmail left by itself, and what the engine goes by.
   */
  private mayWander(from?: ThreadId): void {
    const { wanders } = this.quirks;
    if (!wanders) return;
    const throws = [1, 2, 3].map((n) => {
      let x = Math.imul(Math.floor(this.sched.now * 16) + 1, 0x9e3779b1) ^ Math.imul(this.thrown * 3 + n, 0x85ebca6b);
      x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
      x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
      return ((x ^ (x >>> 15)) >>> 0) / 2 ** 32;
    });
    this.thrown++;
    if (throws[0]! >= wanders) return;
    this.sched.after(50 + throws[1]! * 2950, () => {
      const to = throws[2]! < 0.8 ? 'all' : throws[2]! < 0.9 ? 'inbox' : 'sent';
      // (Soon after a hand of the user's on its page nobody can tell whose doing it is: strays.ts, LIST_MS.)
      // (Nor one that came up behind our list since, for a change to the one before: 1179.)
      const up = this.shown === 'reader' ? (this.visited ?? this.opened) : null;
      if (up !== null && (up === from || up === this.visited) && !this.pressedHere) return;
      if (this.sched.now - this.went <= 5000 || this.shown === 'other' || this.meet?.isConnected || cleanHash(this.address) === to || this.replies.unsaved()) return;
      this.go(to, throws[1]! < 0.5, false);
    });
  }

  /** The browser's Back. (`own`: Gmail's own code goes that way.) It can lead to an email like its Forward. */
  browserBack(own = false): void {
    this.turnedAway();
    this.went = this.sched.now;
    this.tab.back(own);
    if (!own) this.isAt();
  }

  /** The user has gone to a step of the history: an email that is under '#all' there is theirs, and not one opened behind the inbox. */
  private isAt(): void {
    const at = cleanHash(this.address);
    this.wanted = [...this.box.keys()].find((id) => at === 'all/' + gmailLongId(id)) ?? this.wanted;
  }

  /**
   * The user goes somewhere else by themselves. An email they had asked for, and that is not up yet, is not one to be read
   * any more: comes it up all the same (`comesLate`), nobody asked for it, and it is seen by nobody.
   */
  turnedAway(): void {
    if (this.opened !== this.wanted) this.wanted = null;
  }

  /** The browser's Forward. (It can lead to a step at which a conversation was opened behind the inbox: the email comes up as any other, and is the user's.) */
  browserForward(): void {
    this.went = this.sched.now;
    // (On the last step of the tab's history the button does nothing: if Gmail is on its way to an email behind the inbox, that stays behind it.)
    if (this.tab.forward() === false) return;
    this.turnedAway();
    this.isAt();
  }

  /**
   * All that Gmail does from here on takes so many times as long. It is the clock that goes slower, and not the times it
   * throws that get longer: some of those are counted from the press and not from one another, and of two Refreshes one
   * never showed its "Loading…" then. (For the page in a browser: in a unit test the engine goes by the same clock.)
   */
  slower(times: number): void {
    const { sched } = this;
    const usual = sched.after.bind(sched);
    sched.after = (ms, fn) => usual(times * ms, fn);
  }

  /** Gmail loads something of its own for `ms`: its "Loading…" is up meanwhile. */
  busy(ms: number): void {
    this.sched.after(ms, this.loading(0));
  }

  /** Gmail's row, its menu and all that stands right of it, is not on the page before `ms` from now. */
  rowIn(ms: number): void {
    const row = this.doc.querySelector('div.aqk')!;
    const place = row.parentElement!;
    row.remove();
    this.sched.after(ms, () => {
      place.append(row);
      this.touch(place);
    });
  }

  /** Gmail's top bar says whose mail this is: its account button is there (from now on). */
  signIn(address: string): void {
    this.account = address;
    const bar = this.topBar();
    bar.querySelector('a.gb_C')?.remove();
    bar.insertAdjacentHTML('beforeend', `<a class="gb_C" aria-label="Google Account: Some One  \n(${esc(address)})" href="https://accounts.google.com/SignOutOptions"></a>`);
    this.touch(bar);
  }

  /** Gmail's top bar, with its search box. */
  private topBar(): HTMLElement {
    const bar = this.search.form.parentElement ?? this.doc.createElement('header');
    if (bar.isConnected) return bar;
    bar.append(this.search.form);
    // Right of it Gmail's own buttons: Support, the settings (live 2026-12-12).
    bar.insertAdjacentHTML('beforeend', '<div class="gb_Td"><div class="gb_v bGJ"><div class="t6"><div class="zo" role="button" aria-label="Support"></div></div></div><div class="gb_v"><div class="FI"><div class="FH" role="button" aria-label="Settings"></div></div></div></div>');
    this.doc.body.prepend(bar);
    return bar;
  }

  /** Gmail writes what it says in its empty search box (a few seconds after its page came something else than before, live 2026-12-16). As in the browser that is told also where it is the same. */
  hint(text: string): void {
    const box = this.search.input;
    const was = box.placeholder;
    box.placeholder = text;
    this.tell(box, 'placeholder', was);
  }

  /** Gmail writes something else into the tab's title (how much unread mail there is). */
  retitle(text: string): void {
    this.doc.title = text;
    const el = this.doc.querySelector('title');
    if (el) this.touch(el);
  }

  /** Gmail's menu says how much unread mail the inbox has, beside its entry ('' where there is none). */
  menuSays(count: string): void {
    const link = this.doc.querySelector('.aeN a[href$="#inbox"]')!;
    let line = link.closest('.TO');
    if (!line) {
      line = this.doc.createElement('div');
      line.className = 'TO';
      link.before(line);
    }
    line.replaceChildren(link);
    if (count) line.insertAdjacentHTML('beforeend', `<div class="bsU">${count}</div>`);
    this.touch(line);
  }

  /**
   * Gmail writes another preview into a row of the list on show: the same
   * conversation, with nothing changed that anyone goes by. `anew`: in a row
   * made anew in its place.
   */
  reword(id: ThreadId, text: string, anew = false): void {
    const v = this.list();
    const was = v?.trs.get(id);
    if (!v || !was) return;
    const row = anew ? (was.cloneNode(true) as HTMLElement) : was;
    if (anew) was.replaceWith(row), v.trs.set(id, row);
    const preview = row.querySelector('.y2');
    if (!preview) return;
    preview.textContent = ' - ' + text;
    this.touch(v.el);
  }

  /** Gmail brings the list it has on show up to date by itself, now. */
  catchUp(): void {
    const v = this.list();
    if (v && !this.refreshing) this.sync(v);
  }

  /** Gmail's own row of a conversation in the list on show. */
  rowEl(id: ThreadId): HTMLElement | undefined {
    return this.list()?.trs.get(id);
  }

  /** Its row in the first page of the inbox, also while that is kept out of sight. */
  homeRow(id: ThreadId): HTMLElement | undefined {
    return this.home?.trs.get(id);
  }

  /** The conversations whose rows are ticked, in whichever list of Gmail's is in the page. */
  ticks(): ThreadId[] {
    return [...new Set([this.home, this.aside, this.list()])].flatMap((v) => (v ? v.order.filter((id) => v.ticked.has(id)) : []));
  }

  /** Gmail gave a sign that it made this command whole: its notice, every one of its rows in a list on show, or it left the email by itself. */
  signed(cmd: number): boolean {
    return this.signs.has(cmd);
  }

  /** A row in the list on show says how its conversation is now, or was seen to leave the inbox (`left`). */
  private shows(id: ThreadId, left = false): void {
    const f = this.box.get(id);
    for (const [cmd, u] of this.unseen) {
      if (!f || !u.ids.has(id) || (left ? !takesOut(u.op) : !isNoop(u.op, f))) continue;
      u.ids.delete(id);
      if (u.ids.size) continue;
      this.unseen.delete(cmd);
      this.signs.add(cmd);
    }
  }

  // ---- the address ----

  private go(hash: string, push: boolean, ours: boolean, door = ours): void {
    if (hash === this.address) return;
    this.tab.go(hash, push, ours, door);
    if (this.tellsAtOnce) for (const fn of [...this.hashers]) fn();
  }

  /** The tab is at another address or another step: whoever follows the address hears of it, and Gmail goes there. */
  private moved(): void {
    // Told to go somewhere else while it is about to leave an email by itself: that holds, unless it came too soon.
    const { departing } = this;
    if (departing && this.sched.now - departing.since < HOLD_MS && this.chance(0.75)) departing.held = true;
    else this.departing = null;
    for (const fn of this.hashers) this.sched.after(0, () => this.hashers.has(fn) && fn());
    this.message.moved();
    // A window for a new message was opened or closed over what is on show, and that is all.
    const { written } = this;
    this.written = this.address;
    if (messagesIn(written) !== messagesIn(this.address) && cleanHash(written) === cleanHash(this.address)) return;
    const { sentOut } = this;
    const at = cleanHash(this.address);
    this.sentOut = /^all\/./.test(at) ? this.sched.now : -Infinity;
    if (/^inbox\/[^p]/.test(at) && this.sched.now - sentOut <= SWALLOWS_MS && this.chance(this.quirks.swallows)) return void this.nav++;
    this.route(false);
  }
  /** When Gmail was sent to an email under '#all', if that is the last it was sent to. */
  private sentOut = -Infinity;

  /** Gmail goes where its address says. */
  private route(first: boolean): void {
    const me = ++this.nav;
    const when = (ms: number, fn: () => void) => this.sched.after(ms, () => me === this.nav && fn());
    // Gmail has an email up that it had been sent on from, and wrote its address itself: it goes nowhere for that.
    const { wrote } = this;
    this.wrote = null;
    const loaded = (ms: number, fn: (late: boolean) => void) =>
      this.sched.after(ms, () => {
        if (me === this.nav) return fn(false);
        if (this.givenUp.has(me) || !this.chance(this.quirks.comesLate)) return;
        // (Where it had been sent on to is what is given up now.)
        this.givenUp.add(this.nav++);
        fn(true);
        if (cleanHash(this.address) === h) return;
        this.wrote = h;
        this.tab.go(h, this.chance(0.5), false);
      });
    if (!first && this.sched.now < this.deafUntil) return;
    // Something is written under the email that is not saved: the address is another one, and nothing else is. Gmail
    // does not go there later either, once it is saved.
    if (this.shown === 'reader' && this.replies.holds()) return;
    const h = cleanHash(this.address);
    const words = searchWords(h);
    const { far } = this;
    this.far = /^all\/./.test(h) || (far && h === 'all');
    const says = words ?? '';
    const other = this.search.says !== says;
    if (other || this.far || far) {
      this.search.says = says;
      this.rewrites = true;
      // (By the number of the step where no words change: what else is left to chance stays as it was.)
      when(other ? this.between(0, 60) : (me * 13) % 60, () => this.search.write(says));
    }
    if (wrote === h) return;
    if (h === 'inbox') {
      if (this.shown === 'home') return;
      const from = this.shown;
      if (!this.home) {
        // Nothing of the inbox is in the page yet: at the very start, or when the tab was opened on an email.
        if (first && this.firstList === null) return;
        if (!first && this.listAfter === null) return;
        return when(first ? (this.firstList ?? this.between(300, 1500)) : (this.listAfter ?? this.between(200, 400)), () => {
          this.home = this.build(1);
          this.show('home');
        });
      }
      return when(from === 'reader' ? this.between(110, 390) : this.between(30, 200), () => {
        this.show('home');
        if (far) this.toRow();
        if (from === 'reader') this.sched.after(far ? this.between(52, 66) : this.between(300, 500), () => this.local());
        // (By way of another list, too: an email that came up as Gmail was sent on from it to a search was read by that, and its
        // row said "unread" for good. Real Gmail's list keeps up with whatever was done in this tab; how soon after such a way
        // round was not looked up. By the number of the step, not the dice: a run in which it is not so goes its way as before.)
        else if (this.selfChanged.size) this.sched.after(52 + ((me * 13) % 15), () => this.local());
        // Archived by their ticks just before the list was left, the rows may stand there as before.
        for (const id of this.mayStay) {
          if (!this.actedHome.has(id) || this.box.get(id)?.inbox || !this.chance(this.quirks.staysPut)) continue;
          this.acted.delete(id);
          this.actedHome.delete(id);
        }
        this.mayStay.clear();
        // What Gmail itself did to conversations while the list was not on show, the list shows at once or a moment later.
        if (this.actedHome.size) this.sched.after(this.chance(0.5) ? 0 : this.between(1, 500), () => this.settleRows());
      });
    }
    // Another app of Gmail's in the same tab.
    if (/^(calls|chat)(\/|$)/.test(h)) return when(this.appAfter, () => this.showApp());
    const page = /^inbox\/p(\d+)$/.exec(h);
    if (page) {
      // Now and then the page does not come: Gmail stays as it is.
      const said = this.pageAfter?.(Number(page[1]));
      if (said === Infinity || this.chance(this.quirks.stalls)) return;
      const up = this.loading(this.between(100, 400));
      return this.sched.after(said ?? this.between(1000, 1900), () => {
        if (this.chance(this.quirks.lingers)) this.sched.after(this.between(10, 150), up);
        else up();
        if (me !== this.nav) return;
        this.aside = this.build(Number(page[1]));
        this.show('aside');
      });
    }
    const mail = /^inbox\/(.+)$/.exec(h);
    if (mail) {
      const id = [...this.box.keys()].find((t) => legacyOf(t) === mail[1] || gmailLongId(t) === mail[1]);
      // The email on show already (Gmail wrote its own id over the short one).
      if (id !== undefined && this.shown === 'reader' && this.opened === id) return;
      // An id Gmail does not know, or an email it does not get: nothing on the page changes.
      if (id === undefined || this.chance(this.quirks.refused)) return;
      const short = mail[1] === legacyOf(id) && mail[1] !== gmailLongId(id);
      return loaded(this.hasText(id) ? (this.againAfter ?? this.between(130, 200)) : this.firstTime(), (late) => {
        this.read(id, short, false, late);
        this.listBeside();
      });
    }
    const one = OwnLists.email(h);
    const there = one && [...this.box.keys()].find((t) => gmailLongId(t) === one.id);
    if (there) {
      return when(this.between(100, 400), () => {
        this.read(there, false);
        this.from = one.list;
      });
    }
    if (words !== null) {
      if (this.chance(this.quirks.stalls)) return;
      const said = this.searchAfter?.(++this.searches);
      if (said === Infinity) return;
      // (No "Loading…" in the time a search takes: live, with each of four for Home. One that takes longer was not seen.)
      const up = this.loading(2_200 + this.between(100, 400));
      const ms = said !== undefined ? said : this.chance(this.quirks.oddSearch) ? this.between(500, 3000) : forLabel(words) ? this.between(569, 780) : this.searched ? this.between(1212, 1400) : this.between(1400, 2300);
      this.searched = true;
      return this.sched.after(ms, () => {
        up();
        const late = this.overtaken && me > this.foundOn && searchWords(cleanHash(this.address)) !== null;
        if (me !== this.nav && !late) return;
        this.foundOn = me;
        const el = this.results(words, this.pageless ? 1 : searchPage(h));
        if (this.oneView && this.shown === 'other' && this.found?.isConnected) {
          this.sought = null;
          this.found.replaceChildren(...el.childNodes);
          return this.touch(this.found);
        }
        this.found = el;
        this.show('other');
      });
    }
    const any = /^all\/(.+)$/.exec(h);
    if (any) {
      const id = [...this.box.keys()].find((t) => gmailLongId(t) === any[1]);
      // (For an id it does not know Gmail goes to its list of all mail, as it does from there after a change.)
      if (id === undefined) return when(this.between(20, 200), () => this.go('all', this.chance(0.7), false));
      if (this.chance(this.quirks.refused)) return;
      return loaded(this.preload.has(id) ? (this.againAfter ?? this.between(130, 200)) : this.allAfter && this.newAfter ? this.firstTime(this.allAfter) : this.between(97, 1070), (late) => this.read(id, false, true, late));
    }
    // Something else of Gmail's: another list, the settings.
    const late = h === 'all' && this.chance(this.quirks.lateAll);
    this.sched.after(this.between(100, 400), () => {
      if (me === this.nav) return this.show('other');
      if (!late || me !== this.nav - 1 || cleanHash(this.address) !== 'inbox' || this.shown !== 'home') return;
      // Overtaken, and on show for a moment all the same.
      this.show('other', h);
      this.sched.after(this.between(20, 100), () => {
        if (me !== this.nav - 1) return;
        this.show('home');
        this.settleRows();
      });
    });
  }

  /**
   * With a message being written in a window of its own Gmail gives the focus to
   * what it shows, whoever sent it there: at its settings to a link, back at the
   * list to a row. At a search the next time it is who the message goes to
   * (live 2027-01-01, 2 of 2; the caret was out of the window by then, and with
   * the caret in it that was not looked at).
   */
  private caretGoes(what: Exclude<Shown, null>, hash: string, el: HTMLElement): void {
    const { atSettings, message } = this;
    this.atSettings = what === 'other' && hash.startsWith('settings');
    if (!message.text) return;
    if (this.atSettings) el.querySelector<HTMLElement>('.f0')?.focus();
    else if (atSettings) this.toRow();
    else if (searchWords(hash) !== null && !message.holds(this.doc.activeElement)) message.to!.focus();
  }

  /** Back from a conversation it was sent to by its id, Gmail gives the browser's focus to a row of its list. */
  private toRow(): void {
    const tr = this.home?.trs.get(this.home.order[0] ?? '');
    if (!tr) return;
    tr.tabIndex = -1;
    tr.focus();
  }

  /**
   * A tab opened on an email has no list, in the split layout neither: the
   * email stands at the full width, and none came within 15s (live
   * 2026-12-25). It is only loaded once the email is left. With `listComes`
   * Gmail loads it beside the email, out of sight, should it ever do so.
   */
  private listBeside(): void {
    if (!this.split || this.home || !this.listComes) return;
    this.sched.after(this.between(200, 900), () => {
      if (this.home) return;
      this.home = this.build(1);
      this.home.el.style.display = 'none';
      this.views.append(this.home.el);
      this.touch(this.views);
    });
  }

  /**
   * Gmail goes to no address that is set before this moment, and says nothing of it: the address stands there, and the
   * list that was up stays. (Not seen: it is what fits a bundle clicked in the first second and a half of a tab, whose
   * search stood in the address for 8s with nothing coming of it. Live 2026-12-27, round 24, C1, one of 5.)
   */
  deafUntil = 0;
  /** How long this search takes, ms, by its number in this tab (from 1). Infinity: nothing comes of it, and nothing says so. Undefined, or left out: as measured. */
  searchAfter: ((n: number) => number | undefined) | null = null;
  private searches = 0;
  /** The same for a further page of the inbox, by the number of the page. */
  pageAfter: ((n: number) => number | undefined) | null = null;
  /**
   * The list of a search comes on show also where Gmail was sent on to another search before it was in, under the address
   * of that one, and until that one is in. (In the browser that is so for the few ms until Gmail hears that its address
   * changed: lib/engine/whichList.ts. Later than that it was not seen.)
   */
  overtaken = false;
  /** The way (`nav`) that brought the search on show. */
  private foundOn = 0;
  /** When the inbox's list comes in a tab that is opened on it, ms. Null: never (no network, and the page itself from the browser's cache). Left out: after 300 to 1500 ms. */
  firstList: number | null | undefined = undefined;
  /** The same where Gmail goes to the inbox for the first time from something else, ms. Left out: 200 to 400 ms (not measured yet). */
  listAfter: number | null | undefined = undefined;
  /**
   * The email a tab is opened on has its label chips this long after it came up, ms, whether it is up all that time or
   * left and opened again. (Live rounds 18 and 19, F5 on an email of the second page: nothing told that it is in the
   * inbox for 0.6, 1.6 and 2.4s after it was back. That it was the chips that were late is read from that, not seen.)
   */
  chipsAfter = 1_900;
  /**
   * What stands between the head of an email and its text, 88px high, comes this long after the email is up, ms: until
   * then the text stands that much too high. (Live rounds 21 and 22: 50ms for an email that was up before, 73 to 162 for
   * the one a tab was opened on. What it is was not seen.) Null: an email has nothing there. It is an element that is
   * there with the email, and gets its height later.
   */
  headAfter: number | null = null;
  /** The text of an email comes this long after its head, ms (what stands above it is late from then on). 0: with it. */
  textAfter = 0;
  /** The text of these emails, as it is written: "Text" for all others. (With pictures in it: rebuilt.ts, `pictures`.) */
  readonly texts = new Map<ThreadId, string>();
  /** Gmail builds the email it has up anew (rebuilt.ts). */
  readonly rebuilds = new Rebuilds({
    up: () => (this.shown === 'reader' && !this.replies.writing ? this.reader : null),
    after: (ms, fn) => this.sched.after(ms, fn),
    touch: (el) => this.touch(el),
    late: (el, ms) => this.headLate(el, ms),
    back: (fromList, step) => this.isBack(fromList, step),
  });
  /** The tab was opened on an email, and that has not come up yet. */
  private straight = false;
  private chipsAt = 0;
  /** How long an email takes to come up that was up before, ms. Left out: 130 to 200 ms. */
  againAfter: number | undefined = undefined;
  /**
   * How long one takes that is new to the tab, ms, from and to: by its address in the inbox, and under '#all'. Sent on to
   * another new one meanwhile, Gmail has that one so much later than the first (`onAfter`): it loads one after the other.
   * (Live round 23: 501 to 602 by itself, 730 to 1266 where another one was on its way, the longer the sooner Gmail was
   * sent on; one that was up before 103 to 151, whatever was on its way.) Left out: 300 to 1600 ms, and 97 to 1070, by chance.
   */
  newAfter: [number, number] | null = null;
  allAfter: [number, number] | null = null;
  onAfter: [number, number] = [300, 500];
  /** After how long Gmail marks an email it has up as read, ms, by the user's own setting there. Null: by chance. (Never: `staysUnread`.) */
  marksAfter: number | null = null;
  /** From when on, and until when, the last one that is new to the tab is loaded. (Taken to be so, and not seen: one Gmail had not begun with as it was sent on once more is not loaded at all.) */
  private queue = { from: -Infinity, till: -Infinity };

  /** What Gmail loads ahead (ahead.ts). Not before a scene says so (`loadsAhead`): the times of all the others were there first. */
  readonly preload: LoadsAhead;
  get loadsAhead(): boolean {
    return this.preload.on;
  }
  set loadsAhead(on: boolean) {
    this.preload.on = on;
    this.listOnShow();
  }
  /** Gmail has this mail, and need not ask for it. */
  hasText(id: ThreadId): boolean {
    return this.loaded.has(id) || this.preload.has(id);
  }
  /** A list is on show, or none is any more. */
  private listOnShow(): void {
    if (!this.loadsAhead) return this.preload.shows(null);
    const view = this.views.querySelector<HTMLElement>(':scope > [role="main"]');
    const rows = this.shown === 'reader' || !view ? [] : [...view.querySelectorAll('.rows tr.zA [data-thread-id]')];
    const ids = [...new Set(rows.map((el) => el.getAttribute('data-thread-id')!.slice(1)))];
    this.preload.shows(ids.length ? ids : null, this.shown === 'home');
  }

  private firstTime(ms = this.newAfter): number {
    if (!ms) return this.between(300, 1600);
    const { now } = this.sched;
    const { from, till } = this.queue;
    const free = Math.max(now, from > now ? from : till);
    const takes = Math.max(this.between(...ms), free > now ? free - now + this.between(...this.onAfter) : 0);
    this.queue = { from: free, till: now + takes };
    return takes;
  }

  /** How long Gmail takes to show another app of its own, ms. A scene may change it. */
  appAfter = 150;
  /** It takes the place of what holds the views of its mail, and does not stand in there. (How Chat does it nobody has looked at. There is no way back from it here.) */
  appInstead = false;
  /** Meet, as Gmail shows it: in the column of its mail, with no view of its mail on show and none of them marked as such (live, 2026-12-21). */
  private meet: HTMLElement | null = null;

  private showApp(): void {
    const meet = (this.meet ??= this.doc.createElement('div'));
    for (const old of [...this.views.children] as HTMLElement[]) {
      old.removeAttribute('role');
      old.style.display = 'none';
    }
    if (this.shown === 'reader') this.opened = this.visited = null;
    this.bar.innerHTML = '';
    meet.className = 'meet';
    meet.textContent = 'Meet';
    const { parentElement } = this.views;
    if (this.appInstead) this.views.replaceWith(meet);
    else this.views.append(meet);
    this.shown = 'other';
    this.touch(this.appInstead ? parentElement! : this.views);
  }

  /**
   * The user picks another theme in Gmail's quick settings: Gmail swaps a
   * style element in the head of its page (live 2026-12-20, there with a
   * class on its body as well). `css`: what the new one says.
   */
  theme(css: string): void {
    const { head } = this.doc;
    head.querySelector('style.theme')?.remove();
    const el = this.doc.createElement('style');
    el.className = 'theme';
    el.textContent = css;
    head.append(el);
    this.touch(head);
  }

  // ---- views ----

  /** The list on show, if a list is. (Of Gmail's other views only that of a search has rows that can be worked with here.) */
  private list(): ListView | null {
    return this.shown === 'home' ? this.home : this.shown === 'aside' ? this.aside : this.shown === 'other' && this.found?.getAttribute('role') === 'main' ? this.sought : null;
  }
  /** The list of the search that was made last, where it found something, and whether anything was archived or deleted there. */
  private sought: ListView | null = null;
  private soughtFor = false;
  /** Where mail was before its last change to that, and when that was. */
  private lately = new Map<ThreadId, { inbox: boolean; trash: boolean | undefined; at: number }>();
  /** The list of a search has no Move to Inbox (not looked up for every search). */
  noInbox = false;
  /** The count over a search comes so long after its rows (from, to), where a scene says so. */
  countMs: [number, number] | null = null;
  /** What it finds. */
  private foundBy: (f: Facts) => boolean = () => true;
  /** The rows that were archived or deleted there stand there until then. */
  private soughtUntil = 0;

  /** `hash`: which of Gmail's other views, where it is not the one the address names. */
  private show(what: Exclude<Shown, null>, hash = cleanHash(this.address)): void {
    // The tab has no title while Gmail loads: Gmail writes it once it has something to show (seen live, 2026-12-24).
    if (!this.doc.querySelector('title')) this.retitle('Inbox - Gmail');
    if (!this.search.form.isConnected) this.topBar();
    if (this.account !== null && !this.doc.querySelector('header a')) this.signIn(this.account);
    if (this.rewrites) {
      this.rewrites = false;
      this.search.write(this.search.says);
    }
    this.listMenu.leave();
    this.readerMenu.leave();
    this.moveMenu.leave();
    this.home?.bar.leave();
    this.gmails.leave();
    this.rowMenu.leave();
    this.meet?.remove();
    // Gmail leaves a search something was archived in.
    if (this.soughtFor && this.shown === 'other' && this.toast.classList.contains('bAp') && this.chance(this.quirks.noteGoes)) this.unnote();
    this.soughtFor = false;
    const back = what === 'home' && this.shown !== 'home';
    if (what !== 'home' && this.shown === 'home') this.paneAgain.hides();
    // What was on show goes: the first page is kept, hidden; the rest is thrown away.
    for (const old of [...this.views.children] as HTMLElement[]) {
      if (old.getAttribute('role') !== 'main') continue;
      old.removeAttribute('role');
      old.style.display = 'none';
      if (old === this.home?.el || [...this.others.values()].includes(old)) continue;
      if (old.classList.contains('bGI')) this.sched.after(500, () => old.remove());
      else old.remove();
    }
    if (this.shown === 'reader') {
      // (Where another one was up, the one that was asked for is still to come. So is this very one where it was asked for
      // once more on its way out: `wants`.)
      if (what !== 'reader' && this.opened === this.wanted && !this.onceMore) this.wanted = null;
      this.onceMore = false;
      this.opened = this.visited = this.from = null;
      this.replies.left();
      // The reader's toolbar goes with it.
      this.bar.innerHTML = '';
    }
    let el: HTMLElement;
    if (what === 'home') el = this.home!.el;
    else if (what === 'aside') el = this.aside!.el;
    else if (what === 'reader') el = this.reader!;
    else el = (searchWords(hash) !== null && this.found) || this.otherView(hash);
    el.style.display = '';
    el.setAttribute('role', 'main');
    if (el.parentNode !== this.views) this.views.append(el);
    this.own.came(el, this.keys);
    this.caretGoes(what, hash, el);
    if (what === 'home' && this.keys && this.marksFirst && this.home!.cursor === null) this.nextRow(this.home!);
    this.shown = what;
    if (back) this.paneAgain.shows();
    this.listOnShow();
    this.touch(this.views);
    // (The inbox's says how much unread mail there is. A search's is given a number of its own here, to be hard on whoever reads it. An email's comes with it: `read`.)
    if (what === 'home') this.entitleInbox();
    else if (what !== 'reader') this.entitle(searchWords(hash) !== null ? 'Search results (7)' : hash);
  }

  private entitleInbox(): void {
    const n = this.numbers.on ? this.numbers.inbox : this.order.filter((id) => this.listed(this.box.get(id)) && this.box.get(id)!.unread).length;
    this.entitle(`Inbox${n ? ` (${n})` : ''}`);
  }

  /** The tab gets the title of the view that is on show now. */
  private entitle(name: string): void {
    if (this.titles) this.retitle(`${name} - ${this.account ?? 'someone@example.com'} - Gmail`);
  }

  /**
   * What a search finds, as Gmail shows it: a list like the inbox's, made
   * anew each time, with one page of its rows. Nothing in it says what was
   * searched for.
   */
  private results(words: string, page: number): HTMLElement {
    const el = this.listEl();
    if (!this.noInbox) el.querySelector('[act="10"]')!.insertAdjacentHTML('afterend', INBOX_BUTTON);
    const is = finds(words);
    const some = forLabel(words);
    const old = ofLabel(words) && this.chance(this.quirks.oldFound);
    const was = (f: Facts): Facts => {
      const before = old ? this.lately.get(f.id) : undefined;
      return before && this.sched.now - before.at < 20_000 ? { ...f, inbox: before.inbox, trash: before.trash } : f;
    };
    const all = this.order.map((id) => this.box.get(id)!).filter((f) => is(was(f)) && !(some && this.chance(this.quirks.missed)));
    this.sought = null;
    this.foundBy = is;
    const from = this.paged() ? (page - 1) * this.pageSize : 0;
    const rows = this.paged() ? all.slice(from, from + this.pageSize) : page === 1 ? all : [];
    const says = (text: string): string => `<table class="cf TB"><tbody><tr class="TD"><td class="TC">${text}</td></tr></tbody></table>`;
    // Mail in Trash that matches is not found, and the list says that there is some (seen live, 2026-12-08).
    const binned = [...this.box.values()].some((f) => f.trash && !is(f) && is({ ...f, trash: false })) ? says('Some messages in Trash or Spam match your search. <span class="ahf">View messages</span>') : '';
    if (!rows.length) {
      el.querySelector('.rows')!.innerHTML = says(this.noMatch) + binned;
      return el;
    }
    el.querySelector('.rows')!.innerHTML = '<table class="F cf zt" role="grid"><tbody></tbody></table>' + binned;
    const body = el.querySelector('tbody')!;
    const plain = plainWords(words).map((w) => w.replace(/[^\p{L}\p{N}\s]/gu, '\\$&'));
    for (const f of rows) {
      const tr = this.doc.createElement('tr');
      // (No row says "Inbox" where the words ask for mail of the inbox alone. In a category one says that too, before its labels, where the inbox is split by them.)
      const where = f.trash ? 'Trash' : f.inbox && !onlyInbox(words) ? 'Inbox' : undefined;
      const category = this.divided === 'tabs' ? this.category.get(f.id) : undefined;
      this.paint(tr, f, where, category);
      const marked = f.subject.split(new RegExp(`(${plain.join('|')})`, 'iu'));
      if (plain.length) tr.querySelector('.bog > span')!.innerHTML = marked.map((x, i) => (i % 2 ? `<span class="il">${esc(x)}</span>` : esc(x))).join('');
      body.append(tr);
    }
    const trs = [...body.children] as HTMLElement[];
    const v: ListView = { el, page: 0, bar: this.listBar(el, () => v), order: rows.map((f) => f.id), trs: new Map(rows.map((f, i) => [f.id, trs[i]!])), ticked: new Set(), cursor: null, late: false, mark: 0, turn: 0, many: 0, settles: 0, greyed: 0, said: new Map(rows.map((f) => [f.id, sig(f)])), at: this.tops, total: all.length };
    this.wire(v);
    this.sought = v;
    this.outOfUse(el);
    const total = all.length > from + rows.length && this.chance(this.quirks.many) ? 'many' : all.length.toLocaleString('en-US');
    olderIs(el, all.length > from + rows.length);
    const count = (n: string): void => {
      el.querySelector('span.Dj')!.innerHTML = `<span><span class="ts">${from + 1}</span>–<span class="ts">${from + rows.length}</span></span> of <span class="ts">${n}</span>`;
      this.touch(el);
    };
    // The count is there with the rows or a moment later, and may be the one of before for a while: some mail more or less.
    if (this.countMs) this.sched.after(this.between(...this.countMs), () => count(total));
    else if (this.chance(this.quirks.oldCount)) {
      count(String(all.length + 1));
      this.sched.after(this.between(500, 1500), () => count(total));
    } else if (this.chance(0.5)) count(total);
    else this.sched.after(this.between(1, 60), () => count(total));
    return el;
  }

  /** What stands in the view of a search out of sight: a toolbar like the one on show, and room for copies of the rows that are ticked (`copied`). Whoever presses one of its buttons has the wrong one. */
  private outOfUse(el: HTMLElement): void {
    const box = this.doc.createElement('div');
    box.className = 'fake-hidden';
    box.style.display = 'none';
    box.innerHTML = `<div class="G-atb" gh="mtb">${group([['7', 'lR', 'Archive'], ['10', 'nX', 'Delete'], ['8', 'fake-inbox', 'Move to Inbox']])}</div><table class="F cf zt" role="grid"><tbody></tbody></table>`;
    for (const type of ['mousedown', 'click']) box.addEventListener(type, () => this.outOfSight.push('what stands out of sight over a search'));
    el.append(box);
  }
  /** A row was ticked in the list of a search: Gmail has two copies of it, out of sight and ticked, for as long as that view is there. */
  private copied(v: ListView, id: ThreadId): void {
    const body = v.el.querySelector('.fake-hidden tbody');
    if (!body || body.querySelector(`[data-thread-id="#${id}"]`)) return;
    for (let i = 0; i < 2; i++) body.append(v.trs.get(id)!.cloneNode(true));
  }

  /** The mail a search shows, as the mailbox is now: the first page of what it finds. */
  finds(list: ListKey): Facts[] {
    const all = this.query(list);
    return this.paged() ? all.slice(0, this.pageSize) : all;
  }

  /**
   * Another view of Gmail's. The settings are no list. Sent and a label are
   * lists that look just like the inbox's: the same markup, a count from 1,
   * rows of conversations, some of them the inbox's own. Nothing in such a
   * list says which list it is.
   */
  private otherView(hash: string): HTMLElement {
    const kept = this.others.get(hash);
    if (kept) return kept;
    let el: HTMLElement;
    if (hash.startsWith('settings')) {
      // (Its settings are drawn anew each time: they say how things stand.)
      return this.settings.view(hash);
    } else {
      el = this.listEl();
      const label = /^label\/(.+)$/.exec(hash)?.[1];
      const category = categoryAt(hash);
      if (category !== null && this.divided === 'tabs') addTabs(el, hash);
      const all = this.order.map((id) => this.box.get(id)!);
      const some = category !== null ? all.filter((f) => this.category.get(f.id) === category) : label ? all.filter((f) => f.labels.includes(decodeURIComponent(label))) : all.filter((f, i) => !f.inbox || i % 3 === 0);
      const rows = some.slice(0, 5);
      if (rows.length) {
        el.querySelector('.rows')!.innerHTML = '<table class="F cf zt" role="grid"><tbody></tbody></table>';
        const body = el.querySelector('tbody')!;
        for (const f of rows) {
          const tr = this.doc.createElement('tr');
          this.paint(tr, f);
          body.append(tr);
        }
        el.querySelector('span.Dj')!.innerHTML = `<span><span class="ts">1</span>–<span class="ts">${rows.length}</span></span> of <span class="ts">${rows.length}</span>`;
      } else el.querySelector('.rows')!.innerHTML = '<table class="cf TB"><tbody><tr class="TD"><td class="TC">No conversations</td></tr></tbody></table>';
      this.own.adopt(el, hash);
    }
    this.others.set(hash, el);
    return el;
  }

  /** The address Gmail has just written by itself, for an email that came up late (`comesLate`). */
  private wrote: string | null = null;
  /** The numbers of the steps that gave way to one that came up late. */
  private givenUp = new Set<number>();

  /** Gmail builds the email it has up anew, and is at that again: what it had been sent on to meanwhile never comes (rebuilt.ts). */
  private isBack(fromList: boolean, step: boolean): void {
    const at = cleanHash(this.address);
    const id = this.opened;
    if (id === null || !(/^(inbox|all)\/(?!p\d+$)/.test(at) || (fromList && at === 'inbox'))) return;
    const its = (this.afar ? 'all/' : 'inbox/') + gmailLongId(id);
    if (at === its) return;
    this.givenUp.add(this.nav++);
    this.wrote = its;
    this.tab.go(its, step, false);
  }

  /** Gmail shows an email, in full view. `afar`: under '#all/<id>', mostly behind the inbox. `late`: it was sent on from there. */
  private read(id: ThreadId, short: boolean, afar = false, late = false): void {
    const f = this.box.get(id);
    if (!f) return;
    // (An email that is not in the inbox is read under '#all/<id>' too: only who asked for it tells the two apart.)
    // (Nor is the one it has on show already, loaded once more as it was sent back there, another one for that the user has gone on from it.)
    const behind = (afar || late) && this.wanted !== id && this.opened !== id;
    const el = (this.reader = this.doc.createElement('div'));
    el.className = 'nH';
    const old = behind && this.chance(this.quirks.oldChips) ? this.before.get(id) : undefined;
    el.innerHTML = this.emailHtml(f, old ?? f);
    this.said(f, old);
    if (this.straight) this.chipsAt = this.sched.now + this.chipsAfter;
    this.straight = false;
    if (this.sched.now < this.chipsAt) this.chipsLate(el, id);
    if (this.textAfter) this.textLate(el, this.textAfter);
    if (this.headAfter !== null) this.headLate(el, this.textAfter + this.headAfter);
    this.rebuilds.picturesLate(el);
    this.show('reader');
    this.emailSheet();
    this.entitle(f.subject);
    this.afar = afar;
    if (behind) this.visited = id;
    else this.opened = id;
    if (behind) {
      el.tabIndex = -1;
      el.focus();
    }
    this.pressedHere = false;
    if (afar) this.mayWander(id);
    // Opened behind the inbox before, it is read already: from here on by the user.
    if (!behind && this.quietly.delete(id) && !f.unread) this.self(id, { type: 'read', on: true });
    if (this.loaded.has(id)) this.rebuilds.after('again');
    this.loaded.add(id);
    this.toolbar(id);
    this.replies.came(el, id);
    // Gmail writes its own id over the short one, as a new step in the tab's history.
    if (short) {
      this.sched.after(this.between(40, 80), () => {
        if (this.opened === id && cleanHash(this.address) === 'inbox/' + legacyOf(id)) this.go('inbox/' + gmailLongId(id), true, false);
      });
    }
    // (By the number of the step: what else is left to chance stays as it was.)
    const came = (this.came = { at: this.sched.now, deaf: f.unread ? 4 + ((this.nav * 13) % 37) : 0, marks: true });
    // Gmail marks an email read by itself: at once, after a few seconds, or never. One it was sent to by its id, behind our list: always, and in that very step.
    if (behind) return this.markVisited(id, this.knownUnread(id));
    if (this.chance(this.quirks.staysUnread)) return void (f.unread && this.unshown(id));
    // (With the times of real Gmail at once: it was sent there by the address, 18 of 18, live 2026-12-25.)
    const marks = this.between(0, 3200);
    this.sched.after(this.marksAfter ?? (this.newAfter ? 0 : marks), () => came.marks && this.markRead(id));
  }

  /** A style element comes into the head of Gmail's page with every email, and the one of the email before goes. There is nothing in it (live 2026-12-30). */
  private emailSheet(): void {
    const { head } = this.doc;
    head.querySelector('style.email')?.remove();
    const el = this.doc.createElement('style');
    el.className = 'email';
    head.append(el);
    this.touch(head);
  }

  /** What stands above the text of this email is not there yet. */
  private headLate(el: HTMLElement, ms: number): void {
    const part = this.doc.createElement('div');
    part.className = LATE;
    el.querySelector('div.bh')?.before(part);
    this.sched.after(ms, () => {
      // (Not the one from above where Gmail has built the email anew since.)
      const now = el.querySelector<HTMLElement>('.' + LATE);
      if (now) now.style.height = '88px';
      this.touch(el);
    });
  }

  /** The text of this email is not there yet: its messages are not laid out. */
  private textLate(el: HTMLElement, ms: number): void {
    const shown = (display: string): void => el.querySelectorAll<HTMLElement>('div.adn').forEach((message) => (message.style.display = display));
    shown('none');
    this.sched.after(ms, () => {
      shown('');
      this.touch(el);
    });
  }

  /** The head of this email has no chips yet. They come when they are due, as they are by then. */
  private chipsLate(el: HTMLElement, id: ThreadId): void {
    const chips = el.querySelector('h2.hP')!.nextElementSibling!;
    chips.replaceChildren();
    this.sched.after(this.chipsAt - this.sched.now, () => {
      const f = this.box.get(id);
      if (!f || !el.isConnected) return;
      chips.innerHTML = this.headChips(f);
      this.touch(el);
    });
  }

  /** This conversation was opened behind the inbox, and stays on show, for the user has asked for it by now: from here on it is the one being read. */
  stays(id: ThreadId): void {
    if (this.visited !== id) return;
    this.visited = null;
    this.opened = this.wanted = id;
    this.readNow(id);
  }

  /** Gmail opened this one behind the inbox and has it as read since. The user has read it now, or said that it is read: from here on it is so by their doing. */
  private readNow(id: ThreadId): void {
    if (this.quietly.delete(id) && !this.box.get(id)?.unread) this.self(id, { type: 'read', on: true });
  }

  /** What the head of an email says of it: how it is, or how it was before the last change (`old`). Once it has said how it is, it does not go back to that. */
  private said(f: Facts, old: Facts | undefined): void {
    if (!old || this.headChips(old) === this.headChips(f)) {
      if (!old) this.before.delete(f.id);
      this.lied.delete(f.id);
      return;
    }
    this.lied.add(f.id);
    if (old.inbox !== f.inbox) this.behind.set(f.id, false);
    else this.unshown(f.id);
  }

  /** The conversation opened behind the inbox is read from now on, for all Gmail knows. `known`: it was known to be unread. */
  private markVisited(id: ThreadId, known: boolean): void {
    const f = this.box.get(id);
    if (!f?.unread) return;
    this.box.set(id, { ...f, unread: false });
    this.numbers.write();
    this.selfChanged.add(id);
    if (known) this.quietly.add(id);
    else this.self(id, { type: 'read', on: true });
  }

  /**
   * An email as Gmail writes it, in its reader and in the pane of the split
   * layout alike: a row with the subject and its label chips (div.ha) and
   * Gmail's own icons at the right end (div.bHJ), then the messages. A chip is .ahR >
   * .wYeeg > div > .hN, its x in a second .wYeeg (live, 2026-12-23).
   */
  private emailHtml(f: Facts, head: Facts = f): string {
    const chips = this.headChips(head);
    return `<div class="nH g id"><div class="nH a98 iY"><div class="nH"><div class="V8djrc byY"><div class="fake-top"><div class="ha"><h2 class="hP" data-thread-perm-id="${esc(f.id)}" data-legacy-thread-id="${legacyOf(f.id)}">${esc(f.subject)}</h2><div class="J-J5-Ji">${chips}</div></div><div class="bHJ"><div role="button" aria-label="Print all"></div><div role="button" aria-label="In new window"></div></div></div></div><div class="bh" role="list"><div class="h7">${this.starsOf(f).map((on, i, all) => `<div class="adn" data-message-id="m" data-legacy-message-id="${i < all.length - 1 ? `${legacyOf(f.id)}-${i}` : this.lastOf(f.id)}"><span data-star class="${this.headClass(on, f)}" role="button"></span><div class="a3s">${this.texts.get(f.id) ?? 'Text'}</div></div>`).join('')}</div></div></div></div></div>`;
  }

  private headChips(f: Facts): string {
    const chip = (l: string) => `<div class="ahR"><span class="wYeeg"><div><div class="hN" data-name="${esc(l)}">${esc(l.split('/').pop()!)}</div></div></span><span class="wYeeg"><div><div class="hO">x</div></div></span></div>`;
    return [...(f.inbox ? ['Inbox'] : f.trash ? ['Trash'] : []), ...f.labels].map(chip).join('');
  }

  /**
   * In the split layout a click on a row of Gmail's own list puts the email
   * in the pane beside it, a moment later and with the address as it was;
   * the list's toolbar then has the buttons for that email, and Gmail hides
   * Refresh there (live, 2026-12-16). Ours goes by the address, to Gmail's
   * reader. In the usual layout a click brings up Gmail's reader (here without
   * a word to the address, which the real one writes: only how the reader looks
   * is looked at then).
   */
  private beside(e: Event): void {
    const at = e.target as Element | null;
    const tr = at?.closest?.('.Nr > .Nu.tf tr.zA');
    if (!tr || at!.closest('li.bqX, [role="checkbox"], td.apU')) return;
    const f = this.box.get(tr.querySelector('[data-thread-id]')?.getAttribute('data-thread-id')?.slice(1) ?? '');
    const view = tr.closest<HTMLElement>('div.bGI');
    const pane = view?.querySelector('.Nr.Nm > .Nu.S3');
    if (!f || !view) return;
    if (this.own.has(view)) return this.own.open(view, tr);
    if (!pane) return this.sched.after(this.clicked(f.id) ?? this.between(40, 80), () => this.read(f.id, false));
    const v = this.list();
    if (v?.el === view && v.ticked.size) {
      const were = [...v.ticked];
      v.ticked.clear();
      for (const id of were) this.mark(v, id);
      this.bars(v);
      this.touch(view);
    }
    this.intoPane(view, pane, f);
  }

  /** So long after a click on its row an email is up, where Gmail loads ahead: 95 to 157 ms where it has it, 565 to 1047 where not (live round 24, F1 and F2). Null: this page goes by no such thing. */
  private clicked(id: ThreadId): number | null {
    return this.loadsAhead ? (this.hasText(id) ? this.between(95, 157) : this.between(565, 1047)) : null;
  }

  /** `still`: it is the one to come up, also by the time it does. */
  private intoPane(view: HTMLElement, pane: Element, f: Facts, still = () => true): void {
    const ms = this.clicked(f.id);
    // (The email that was there goes before the next one is.)
    if (ms !== null) this.sched.after(this.between(36, 61), () => still() && pane.replaceChildren());
    this.sched.after(ms ?? this.between(40, 80), () => {
      if (!still()) return;
      this.loaded.add(f.id);
      pane.innerHTML = this.emailHtml(f);
      if (this.paneAgain.on && view === this.home?.el) {
        this.replies.came(pane as HTMLElement, f.id);
        return this.paneRead(f.id);
      }
      view.querySelector('.G-tF')!.innerHTML = `${group([['', 'fake-select', 'Select']])}${ACTIONS}${group([['20', 'nu', 'Refresh']], ' style="display: none;"')}${MORE}`;
      this.touch(view);
    });
  }

  /** An email came up in the pane beside the inbox (`paneAgain`): the toolbar is about it, and Gmail has it as read. */
  private paneRead(id: ThreadId): void {
    this.paneAgain.came(id);
    this.bars(this.home!);
    this.touch(this.home!.el);
    this.markRead(id, true);
    this.sched.after(this.between(300, 500), () => this.local());
  }

  /** What Gmail's lists beside the inbox need of this page. */
  private ownLists(): OwnLists {
    /** The pane and the toolbar of a list, as they were before an email came up beside it. */
    const were = new Map<HTMLElement, [pane: string, bar: string]>();
    /** The email that is to come up in it: of several asked for quickly it is the last. */
    const asked = new Map<HTMLElement, ThreadId>();
    /** When the star that was clicked last shows it. */
    let starred = 0;
    const paneOf = (list: HTMLElement): Element | null => list.querySelector('.Nr.Nm > .Nu.S3');
    return new OwnLists({
      doc: this.doc,
      now: () => this.sched.now,
      address: () => cleanHash(this.address),
      visit: (hash) => this.visit(hash),
      list: () => (this.shown === 'other' ? this.views.querySelector<HTMLElement>(':scope > [role="main"]') : null),
      reading: () => (this.shown === 'reader' && this.from !== null ? this.opened : null),
      emailOf: gmailLongId,
      inPane: (list, id) => {
        const pane = paneOf(list);
        const f = this.box.get(id);
        if (!pane || !f) return false;
        if (!were.has(list)) were.set(list, [pane.innerHTML, list.querySelector('.G-tF')!.innerHTML]);
        asked.set(list, id);
        this.intoPane(list, pane, f, () => asked.get(list) === id);
        return true;
      },
      emptied: (list) => {
        const was = were.get(list);
        asked.delete(list);
        if (!was || !were.delete(list)) return;
        paneOf(list)!.innerHTML = was[0];
        list.querySelector('.G-tF')!.innerHTML = was[1];
        this.touch(list);
      },
      facts: (id) => this.box.get(id),
      change: (op, ids) => {
        const was = this.telling;
        this.telling = 0;
        this.does(op, ids, ids.length > 1);
        this.telling = was;
      },
      star: (id, shows) => {
        const f = this.box.get(id);
        if (!f || this.chance(this.quirks.dropped)) return;
        const is = f.starred ? this.turned(f) : applyOp({ type: 'star', on: true }, f);
        if (is.starred) this.starAt.set(id, this.sched.now);
        this.box.set(id, is);
        if (is.starred !== f.starred) this.noted({ type: 'star', on: is.starred }, [id]);
        // (Its row in the inbox says so once that is on show.)
        this.acted.add(id);
        this.actedHome.add(id);
        // (Clicked twice within a moment it shows the one and then the other.)
        starred = Math.max(this.sched.now + this.between(...STAR_MS), starred + 1);
        this.sched.after(starred - this.sched.now, () => shows(starClass(is.starred, is)));
      },
      snooze: (id, button) => this.gmails.snooze.press(button, [id]),
      touch: (el) => this.touch(el),
      search: (words) => this.search.write(words),
    });
  }

  private markRead(id: ThreadId, up = this.opened === id): void {
    const f = this.box.get(id);
    if (!f?.unread) return;
    // The reader was left before Gmail got to it: the email stays unread.
    if (!up || !this.quiet(id)) return this.unshown(id);
    this.box.set(id, { ...f, unread: false });
    this.numbers.write();
    this.self(id, { type: 'read', on: true });
    this.selfChanged.add(id);
  }

  /** Back on the list after an email: the rows of what Gmail itself changed meanwhile are drawn as they are now. */
  private local(): void {
    const v = this.home;
    if (!v || this.shown !== 'home') return;
    let drew = false;
    for (const id of this.selfChanged) {
      const f = this.box.get(id);
      const tr = v.trs.get(id);
      if (!f || !tr || v.said.get(id) === sig(f)) continue;
      this.paint(tr, f);
      v.said.set(id, sig(f));
      // (Archived elsewhere meanwhile, it stands there all the same: where it is, nobody knows.)
      if (f.inbox) this.behind.delete(id);
      drew = true;
    }
    this.selfChanged.clear();
    if (!drew) return;
    // A row drawn anew is still ticked, and shows it.
    for (const id of v.ticked) this.mark(v, id);
    this.bars(v);
    this.touch(v.el);
  }

  // ---- lists ----

  private paged(): boolean {
    return this.pageSize > 0;
  }

  /** It has its place in Gmail's list of the inbox. (With tabs that is the first of them, Primary: mail in no category.) */
  private listed(f: Facts | undefined): boolean {
    return !!f?.inbox && (this.divided !== 'tabs' || !this.category.has(f.id));
  }

  /** The conversations on one page (from 1) of the inbox, as the mailbox is now. */
  private pageOf(page: number): Facts[] {
    const all = this.query(INBOX).filter((f) => this.listed(f));
    // (Each section has its first rows, and the inbox no further pages.)
    if (this.divided && this.divided !== 'tabs') {
      const shown = new Set(cutBy(this.divided, all).flatMap((some) => (this.paged() ? some.slice(0, this.pageSize) : some)));
      return page === 1 ? all.filter((f) => shown.has(f)) : [];
    }
    return this.paged() ? all.slice((page - 1) * this.pageSize, page * this.pageSize) : page === 1 ? all : [];
  }

  /**
   * A list's view as Gmail makes it, without rows yet: its toolbar with Refresh, its count, the place of its table.
   *
   * It carries a class (T1fcme) under which Gmail's style sheet leaves rows that are out of sight undrawn, counted
   * by a guess of their height. A copy of the frame of Gmail's list was seen with it, and Gmail's own list on show
   * without it (live, 2026-12-24); when Gmail's script puts it on and takes it off is not known. Here it stays on:
   * the case in which a copy has to see to its rows itself.
   */
  private listEl(): HTMLElement {
    const el = this.doc.createElement('div');
    el.className = 'bGI nH oy8Mbf S4 T1fcme';
    el.innerHTML = `
      ${listBar()}
      ${
        this.split
          ? `<div class="Nr UI Nm vy"><div class="Nu tf aZ6" style="flex-grow: ${this.share.list}; height: 799px;"><div class="ae4"><div class="Cp"><div class="rows"></div></div></div></div><div class="Nt"></div><div class="Nu S3 aZ6" style="flex-grow: ${this.share.pane}; height: 799px;">${NO_EMAIL}</div></div>`
          : '<div class="Nr UI vy S2"><div class="Nu tf aZ6"><div class="ae4"><div class="Cp"><div class="rows"></div></div></div></div></div>'
      }`;
    // Gmail's script marks a split list narrow a moment after it drew it (seen live, 2026-12-24).
    if (this.split) {
      this.sched.after(this.between(50, 400), () => {
        el.querySelector('.ae4')?.classList.add('Zs');
        this.touch(el);
      });
    }
    return el;
  }

  /** What stands in the toolbar over a page of the inbox, but for the buttons for ticked rows (toolbar.ts). */
  private listBar(el: HTMLElement, list: () => ListView): ListBar {
    return new ListBar(
      {
        doc: this.doc,
        after: (ms, fn) => this.sched.after(ms, fn),
        between: (lo, hi) => this.between(lo, hi),
        rows: () => list().order.map((id) => ({ id, unread: this.box.get(id)!.unread, starred: this.box.get(id)!.starred, ticked: list().ticked.has(id) })),
        tick: (ids) => {
          const v = list();
          const were = [...v.ticked];
          v.ticked = new Set(ids);
          for (const id of new Set([...were, ...ids])) this.mark(v, id);
          this.bars(v, true);
          this.touch(v.el);
        },
        there: () => this.list() === list(),
        readAll: () => void this.does({ type: 'read', on: true }, list().order.filter((id) => this.box.get(id)!.unread)),
        turn: (kind) => this.turnSplit(kind),
        split: () => this.splitKind,
        tool: (name) => void this.toolsUsed.push(name),
        automate: () => {
          const v = list();
          if (!v.ticked.size) return void this.outOfSight.push('Automate, with no row ticked');
          this.automated.push(v.order.filter((id) => v.ticked.has(id)));
          this.onAutomate(el.querySelector<HTMLElement>('[act="358"]')!);
        },
        wrong: (what) => void this.outOfSight.push(what),
      },
      el,
    );
  }

  /** The conversations Automate was pressed for, each time. What it opens is a scene's to say: nobody has looked it up. */
  readonly automated: ThreadId[][] = [];
  onAutomate: (button: HTMLElement) => void = () => {};

  /** Which input tools were turned on, and which kind of split was picked last (toolbar.ts). */
  readonly toolsUsed: string[] = [];
  private horizontal = false;
  get splitKind(): SplitKind {
    return this.split ? 'Vertical split' : this.horizontal ? 'Horizontal split' : 'No split';
  }

  /** The user turns the split layout on, or off, or picks a kind of it: Gmail builds its list anew. */
  turnSplit(kind: SplitKind = this.split ? 'No split' : 'Vertical split'): void {
    if (kind === this.splitKind) return;
    this.split = kind === 'Vertical split';
    this.horizontal = kind === 'Horizontal split';
    this.home?.el.remove();
    this.home = this.build(1);
    if (this.shown === 'home') this.show('home');
  }

  /** The user moves the divider of the split layout (in this tab's Gmail, or in another tab): the lists on the page get the new shares. */
  moveDivider(list: number, pane: number): void {
    this.share = { list, pane };
    for (const tf of this.doc.querySelectorAll<HTMLElement>('.Nr.Nm > .Nu.tf')) {
      tf.style.flexGrow = String(list);
      const s3 = tf.parentElement!.querySelector<HTMLElement>('.Nu.S3');
      if (s3) s3.style.flexGrow = String(pane);
      this.touch(tf);
    }
  }

  /** A page of the inbox, built anew: its rows are as the mailbox is now. */
  private build(page: number): ListView {
    const el = this.listEl();
    if (this.divided === 'tabs') addTabs(el, 'inbox');
    const v: ListView = { el, page, bar: this.listBar(el, () => v), order: [], trs: new Map(), ticked: new Set(), cursor: null, late: false, mark: 0, turn: 0, many: 0, settles: 0, greyed: 0, said: new Map(), at: this.tops, total: 0 };
    this.wire(v);
    this.draw(v);
    this.fresh(v);
    // A further page may come with the count Gmail had before: it is put right a little later, or not while it is on show.
    const stale = page > 1 && this.chance(this.quirks.oldCount);
    this.count(v, stale ? this.lastTotal : undefined);
    if (stale) this.sched.after(this.between(500, 1500), () => v.el.isConnected && this.count(v));
    return v;
  }

  /** The toolbar over a list and what stands in its rows take the mouse. */
  private wire(v: ListView): void {
    const { el } = v;
    // Gmail's buttons take the mouse going down and up on them; a click alone does nothing.
    const button = el.querySelector('[act="20"]')!;
    let down = false;
    button.addEventListener('mousedown', () => (down = true));
    button.addEventListener('mouseup', () => {
      if (down) this.pressed(v);
      down = false;
    });
    this.menuButton(el, this.listMenu, () => this.list() === v && v.ticked.size > 0 && el.querySelector<HTMLElement>('.mw')!.closest<HTMLElement>('.G-Ni')!.style.display !== 'none');
    // The toolbar's buttons for ticked rows, of the same make: one press is for all of them.
    this.gmails.attach(el, () => this.list() === v && v.ticked.size > 0, () => this.sched.now >= v.settles);
    for (const b of el.querySelectorAll<HTMLElement>('[act="7"], [act="10"], [act="1"], [act="2"], [act="8"]')) {
      let held = false;
      b.addEventListener('mousedown', () => (held = true));
      b.addEventListener('mouseup', () => {
        const pressed = held;
        held = false;
        const act = b.getAttribute('act');
        const ids = v.order.filter((id) => v.ticked.has(id));
        if (this.list() !== v || b.style.display === 'none' || b.closest<HTMLElement>('.G-Ni')!.style.display === 'none') return void this.outOfSight.push(`the toolbar's button ${act}`);
        if (!pressed || !ids.length || b.getAttribute('aria-disabled') === 'true') return;
        const op: Op = act === '7' ? { type: 'archive' } : act === '10' ? { type: 'trash' } : act === '8' ? { type: 'inbox', from: 'archive' } : { type: 'read', on: act === '1' };
        this.does(op, ids, true, v === this.sought ? [32, 60] : undefined);
      });
    }
    // A click on a row's tick box.
    el.addEventListener('click', (e) => {
      const tr = (e.target as Element | null)?.closest?.('.oZ-jc')?.closest('tr.zA');
      const id = tr ? [...v.trs].find(([, row]) => row === tr)?.[0] : undefined;
      if (id !== undefined && this.list() !== v) this.outOfSight.push(`the tick box of ${id}`);
      if (id === undefined || this.list() !== v || this.chance(v === this.sought ? this.quirks.deafFound : this.quirks.unticked)) return;
      if (!v.ticked.delete(id)) v.ticked.add(id);
      this.mark(v, id);
      this.bars(v, true);
      this.touch(v.el);
      this.point(v, id);
    });
    // The right button of the mouse on a row ticks it, and brings the menu for the ticked ones.
    el.addEventListener('contextmenu', (e) => {
      const tr = (e.target as Element | null)?.closest?.('tr.zA');
      const id = tr ? [...v.trs].find(([, row]) => row === tr)?.[0] : undefined;
      if (id === undefined) return;
      e.preventDefault();
      if (this.list() !== v) return void this.outOfSight.push(`a right click on the row of ${id}`);
      if (!v.ticked.has(id)) {
        v.ticked.add(id);
        this.mark(v, id);
        this.bars(v, true);
        this.touch(v.el);
      }
      if (v === this.home) this.paneAgain.rightClick();
      this.rowMenu.press((e as MouseEvent).clientX, (e as MouseEvent).clientY);
    });
    // A click on a row's star.
    el.addEventListener('click', (e) => {
      const tr = (e.target as Element | null)?.closest?.('td.apU .T-KT')?.closest('tr.zA');
      const id = tr ? [...v.trs].find(([, row]) => row === tr)?.[0] : undefined;
      if (id === undefined) return;
      if (this.list() === v) this.starClicked(id);
      else this.outOfSight.push(`the star of ${id}`);
    });
    // The buttons a row carries take a click alone.
    el.addEventListener('click', (e) => {
      const li = (e.target as Element | null)?.closest?.('li.bqX');
      const tr = li?.closest('tr.zA');
      const id = tr ? [...v.trs].find(([, row]) => row === tr)?.[0] : undefined;
      // (Not while the list is not on show: with the reader up the real one did nothing at a click there either.)
      if (li && id !== undefined && this.list() !== v) this.outOfSight.push(`a button of the row of ${id}`);
      if (!li || id === undefined || this.list() !== v) return;
      const op: Op | null = li.classList.contains('brq') ? { type: 'archive' } : li.classList.contains('bru') ? { type: 'trash' } : li.classList.contains('brr') ? { type: 'read', on: true } : li.classList.contains('SHFPQe') ? { type: 'read', on: false } : null;
      // (Where other rows are ticked they go along: whether Gmail's own buttons leave them alone was not looked up.)
      if (op) this.does(op, v.order.filter((x) => x === id || v.ticked.has(x)), v.ticked.size > 0);
    });
  }

  /**
   * The rows of a list brought up to date with the mailbox, the way Gmail
   * does it: a row whose conversation left is taken out, one that is new on
   * the page or was put at its top comes as a new row, one that only
   * changed is changed in place. Each row drawn here says how its
   * conversation is right now. A row that stays as it was says so only
   * once the whole list is known to be fresh (`fresh`).
   */
  private draw(v: ListView): void {
    if (this.divided && this.divided !== 'tabs') gather(v.el, v.order, v.trs);
    const want = this.pageOf(v.page);
    const here = new Set(want.map((f) => f.id));
    const moved = (id: ThreadId) => (this.topped.get(id) ?? 0) > v.at;
    const was = v.order;
    // A row taken off the page left the inbox, unless mail that came in above pushed it over the page's end: it was
    // not pushed when a row below it is still in its place, and with the whole inbox on the page none was.
    // That holds for the first page only: a row leaves a further page upwards too, when mail above it goes.
    const whole = want.length === this.query(INBOX).filter((f) => this.listed(f)).length;
    const last = was.reduce((at, id, i) => (here.has(id) && !moved(id) ? i : at), -1);
    if (v.page === 1) for (const [i, id] of was.entries()) if (!here.has(id) && (whole || i < last)) {
      this.shows(id, true);
      // (Of an inbox in parts it may only have gone to another of them.)
      if (this.behind.has(id) && !this.divided) this.behind.set(id, true);
    }

    for (const id of was) {
      if (here.has(id) && !moved(id)) continue;
      v.trs.get(id)!.remove();
      v.trs.delete(id);
      v.said.delete(id);
    }
    let body = v.el.querySelector('table.F tbody');
    if (want.length && !body) {
      v.el.querySelector('.rows')!.innerHTML = '<table class="F cf zt" role="grid"><tbody></tbody></table>';
      body = v.el.querySelector('table.F tbody');
    } else if (!want.length) {
      // Gmail says so when a list is empty.
      v.el.querySelector('.rows')!.innerHTML = '<table class="cf TB"><tbody><tr class="TD"><td class="TC">No new mail!</td></tr></tbody></table>';
      body = null;
    }
    let before: Element | null = body?.firstElementChild ?? null;
    for (const f of want) {
      let tr = v.trs.get(f.id);
      if (!tr) {
        tr = this.doc.createElement('tr');
        this.paint(tr, f);
        v.trs.set(f.id, tr);
        body!.insertBefore(tr, before);
        this.out.delete(f.id);
        this.behind.delete(f.id);
        this.shows(f.id);
      } else {
        if (v.said.get(f.id) !== sig(f)) {
          this.paint(tr, f);
          this.behind.delete(f.id);
          this.shows(f.id);
        }
        before = tr.nextElementSibling;
      }
      v.said.set(f.id, sig(f));
    }
    v.order = want.map((f) => f.id);
    v.at = this.tops;
    this.sections(v);
    for (const id of v.ticked) this.mark(v, id);
    this.bars(v);
    this.touch(v.el);
  }

  /** The rows of an inbox with sections stand in those, each section with its count. */
  private sections(v: ListView): void {
    if (this.divided && this.divided !== 'tabs') spread(v.el, this.divided, v.order.map((id) => this.box.get(id)!), v.trs, cutBy(this.divided, this.query(INBOX)).map((some) => some.length));
  }

  /** A row shows whether it is ticked. */
  private mark(v: ListView, id: ThreadId): void {
    const on = v.ticked.has(id);
    const tr = v.trs.get(id);
    tr?.classList.toggle('btb', id === v.cursor);
    tr?.classList.toggle('x7', on);
    const box = tr?.querySelector('.oZ-jc');
    box?.classList.toggle('T-Jo-Jp', on);
    box?.setAttribute('aria-checked', String(on));
    if (tr && on && v === this.sought) this.copied(v, id);
  }

  /**
   * The list's toolbar has what applies: Refresh while no row is ticked,
   * else the groups of the buttons for ticked rows. `slow`: those may take
   * a moment. Which of Mark as read and Mark as unread is on show in its
   * group follows by itself (`swap`).
   */
  private bars(v: ListView, slow = false): void {
    for (const id of v.ticked) if (!v.trs.has(id)) v.ticked.delete(id);
    // (A row drawn anew still has Gmail's cursor, and one that left hands it on.)
    if (this.marksFirst && v.cursor !== null && !v.trs.has(v.cursor)) v.cursor = this.order.slice(this.order.indexOf(v.cursor)).find((id) => v.trs.has(id)) ?? v.order.at(-1) ?? null;
    if (v.cursor !== null) this.mark(v, v.cursor);
    if (v === this.home) this.paneAgain.look(v.ticked.size, (id) => v.trs.has(id));
    const was = v.el.getAttribute('data-ticks') === 'some';
    // (An email in the pane has the same buttons as ticked rows.)
    const any = (): boolean => v.ticked.size > 0 || (this.paneAgain.on && !!v.el.querySelector('.Nu.S3 h2.hP'));
    const some = any();
    v.bar.says(v.ticked.size, v.trs.size);
    // (Left as it is while nothing is ticked: a scene may have hidden Refresh itself.)
    if (v.ticked.size > 1 && v.ticked.size !== v.many) this.grey(v);
    v.many = v.ticked.size;
    if (!was && !some) return;
    if (some) v.el.setAttribute('data-ticks', 'some');
    else v.el.removeAttribute('data-ticks');
    // (Beside an email that a click opened in the split layout the toolbar has other buttons: `beside`.)
    const show = (button: string, on: boolean): void => {
      const g = v.el.querySelector<HTMLElement>(button)?.closest<HTMLElement>('.G-Ni');
      if (g) g.style.display = on ? '' : 'none';
    };
    show('[act="20"]', !some);
    this.swap(v);
    const rest = (): void => {
      v.late = false;
      for (const act of [7, 10, 1, 2]) show(`[act="${act}"]`, any());
      show('.ns', any());
      show('[act="9"]', any());
      this.touch(v.el);
    };
    if (some && v.late) return;
    if (!some || !slow || was || !this.chance(this.quirks.slowBar)) return rest();
    v.late = true;
    this.sched.after(this.between(10, 250), rest);
  }

  /** For a moment the toolbar takes no press that is for several rows, and its buttons say so. */
  private grey(v: ListView): void {
    const me = ++v.greyed;
    const [lo, hi] = this.settles ? SETTLES_MS : FIRST_SETTLES_MS;
    // (Another moment each time, and none of the page's own dice: every scene that was made before this goes as it went.)
    const turn = this.settles++;
    const ms = lo + ((turn * 7) % (hi - lo));
    v.settles = this.sched.now + ms;
    if (this.greys === 'none') return;
    const buttons = [...v.el.querySelectorAll<HTMLElement>(`[gh="tm"] :is(${(turn * 3) % 10 < this.quirks.allGrey * 10 ? GREYED.all : GREYED[this.greys]})`)];
    const say = (off: boolean) => (): void => {
      if (v.greyed !== me) return;
      for (const b of off ? buttons : v.el.querySelectorAll<HTMLElement>(`[gh="tm"] :is(${GREYED.all})[aria-disabled="true"]`)) {
        this.set(b, 'aria-disabled', String(off));
        const was = b.getAttribute('class');
        if (b.classList.toggle('T-I-JE', off) !== was!.split(' ').includes('T-I-JE')) this.tell(b, 'class', was);
      }
      this.touch(v.el);
    };
    const from = this.greysMs && (turn * 5) % this.greysMs;
    if (from) this.sched.after(from, say(true));
    else say(true)();
    this.sched.after(ms, say(false));
  }

  /**
   * Of Mark as read and Mark as unread the one that applies to the ticked
   * rows comes on show, and the other is hidden itself: a moment after the
   * ticks, or what those rows say, changed. With nothing ticked they stay
   * as they are, in groups that are hidden.
   */
  private swap(v: ListView): void {
    const due = (): 0 | 1 | 2 => {
      const rows = [...v.ticked].map((id) => v.trs.get(id));
      return !rows.length ? v.mark : rows.every((tr) => tr?.classList.contains('yO')) ? 2 : 1;
    };
    if (due() === v.mark) {
      v.turn = 0;
      return;
    }
    const me = (v.turn = ++this.turns);
    this.sched.after(v.mark === 0 ? this.between(20, 30) : this.between(47, 61), () => {
      if (v.turn !== me) return;
      v.turn = 0;
      v.mark = due();
      for (const act of [1, 2]) {
        const b = v.el.querySelector<HTMLElement>(`[gh="tm"] [act="${act}"]`);
        if (b) b.style.display = act === v.mark ? '' : 'none';
      }
      this.touch(v.el);
    });
  }

  /**
   * The list is known to be as the mailbox is (it was just loaded, or Refresh has come back): every row that says what
   * is true says so as of now. That a row stands there says "in the inbox" too: it is not true of a conversation that
   * was archived elsewhere since the rows were drawn (Refresh is over 0.08-0.2s after that).
   */
  private fresh(v: ListView): void {
    for (const id of v.order) {
      const f = this.box.get(id);
      if (f?.inbox && v.said.get(id) === sig(f)) this.behind.delete(id);
    }
  }

  /**
   * One row, as Gmail writes it. A conversation with an attachment has it
   * listed as a chip under the subject (.brd), which makes its row twice as
   * high as the others where the rows are on one line (seen live,
   * 2026-12-24). `where`: the folder a search's row says its conversation is
   * in, in a chip like a label's, before those. (Gmail's clip is in the row
   * too, and hidden where there are such chips: live round 18. How it is
   * hidden was not looked at.)
   */
  private paint(tr: HTMLElement, f: Facts, ...system: (string | undefined)[]): void {
    this.drew.add(f.id);
    tr.className = `zA ${f.unread ? 'zE' : 'yO'}`;
    tr.setAttribute('role', 'row');
    const star = `<span class="${starClass(f.starred, f)}" aria-label="${esc(this.starCalled.get(f.id) ?? starName(f))}" role="button"></span>`;
    const chips = [...system.filter((name) => name !== undefined), ...f.labels.slice().sort((a, b) => a.localeCompare(b))]
      .map((l) => {
        const [back, text] = this.tints[l] ?? [f.labelColors[l] ?? '#ddd', '#666'];
        return `<div class="ar as"><div class="at" title="${esc(l)}" style="background-color: ${back}; border-color: ${back};"><div class="au" style="border-color: ${back};"><div class="av" style="color: ${text};">${esc(l.split('/').pop()!)}</div></div></div></div>`;
      })
      .join('');
    // In an unread conversation only the senders of unread mail are in bold: here, of several senders, the last one.
    const bold = (i: number) => f.unread && i === f.senders.length - 1;
    const senders = f.senders.map((s, i) => `<span class="${bold(i) ? 'zF' : 'yP'}" email="${esc(s.toLowerCase().replace(/\s+/g, '.'))}@example.com" name="${esc(s)}">${esc(s)}</span>`).join(', ');
    const marker = this.unmarked ? '' : `<div class="pG" aria-label="${f.important ? 'Important' : 'Not important'}"></div>`;
    tr.innerHTML = `
      <td class="PF xY"></td>
      <td class="oZ-x3 xY"><div class="oZ-jc T-Jo J-J5-Ji" role="checkbox" aria-checked="false"></div></td>
      <td class="apU xY">${star}</td>
      <td class="WA xY">${marker}</td>
      <td class="yX xY"><div class="yW"><span class="bA4">${senders}</span>${this.replies?.saved.has(f.id) ? ', <span class="boq">Draft</span>' : ''}</div></td>
      <td class="a4W xY"><div class="xS"><div class="xT">${chips ? `<div class="yi">${chips}</div>` : ''}<div class="y6"><span class="bog"><span data-thread-id="#${esc(f.id)}" data-legacy-thread-id="${legacyOf(f.id)}" data-legacy-last-message-id="${this.lastOf(f.id)}"${f.unread ? ' class="bqe"' : ''}>${esc(f.subject)}</span></span></div><span class="y2"> - Text</span></div></div>${f.attachment ? '<div class="brd"><div class="brc" role="link" title="file.pdf"><span class="brg">file.pdf</span></div></div>' : ''}</td>
      <td class="yf xY">${f.attachment ? '<img class="yE" alt="Attachment" style="display: none;">' : ''}</td>
      <td class="xW xY"><span title="Wed, Dec 23"><span${f.unread ? ' class="bq3"' : ''}>Dec 23</span></span></td>
      <td class="bq4 xY"><ul class="bqY" role="toolbar"><li class="bqX brq" data-tooltip="Archive"></li><li class="bqX bru" data-tooltip="Delete"></li><li class="bqX ${f.unread ? 'brr' : 'SHFPQe'}" data-tooltip="${f.unread ? 'Mark as read' : 'Mark as unread'}"></li><li class="bqX brv" data-tooltip="Snooze"></li></ul></td>`;
  }

  /**
   * Gmail's count over a list. `total`: the number to write when it is not
   * the true one. `rows`: how many rows the page has, when that is not what
   * the mailbox would give it now.
   */
  private count(v: ListView, total = this.query(INBOX).filter((f) => this.listed(f)).length, rows = this.pageOf(v.page).length): void {
    // (With sections each has its own, and it is drawn with the rows.)
    if (this.divided && this.divided !== 'tabs') return;
    const from = this.paged() ? (v.page - 1) * this.pageSize + 1 : 1;
    const to = from + rows - 1;
    const dj = v.el.querySelector('span.Dj')!;
    dj.innerHTML = to < from ? '' : `<span><span class="ts">${from}</span>–<span class="ts">${to}</span></span> of <span class="ts">${total.toLocaleString('en-US')}</span>`;
    this.lastTotal = v.total = total;
    olderIs(v.el, to < total);
    this.touch(v.el);
  }

  /** The rows and the count of a list brought up to date, a moment apart from each other. */
  private sync(v: ListView): void {
    // (A search stays as it was made. Not looked up.)
    if (v === this.sought) return;
    const lag = this.chance(0.5) ? this.between(1, 60) : 0;
    const rows = () => this.draw(v);
    const count = () => this.count(v);
    const [first, second] = this.chance(0.5) ? [rows, count] : [count, rows];
    first();
    // Nothing in a list changes while it is not on show.
    if (lag) this.sched.after(lag, () => this.list() === v && second());
    else second();
  }

  // ---- Gmail's own buttons ----

  /**
   * The reader's toolbar, for the email that is up: Back, then the buttons
   * Gmail has for an email. Only Back, Archive, Delete, Mark as unread and
   * Move to Inbox do anything here. The last one is there only for a
   * conversation opened under '#all/<id>'.
   */
  private toolbar(id: ThreadId): void {
    const behind = this.afar;
    const up = (): boolean => this.shown === 'reader' && (this.visited ?? this.opened) === id;
    this.bar.innerHTML = `<div class="G-atb D E"><div class="iH bzn" gh="mtb"><div class="G-tF">${group([['19', 'lS', 'Back to Inbox']])}${ACTIONS}${behind ? group([['8', 'fake-inbox', 'Move to Inbox']]) : ''}${MORE}</div></div></div>`;
    this.menuButton(this.bar, this.readerMenu, up);
    this.gmails.attach(this.bar, up);
    // These take the mouse going down and up on them; a click alone does nothing.
    for (const b of this.bar.querySelectorAll('[act]')) {
      let down = false;
      b.addEventListener('mousedown', () => (down = true));
      b.addEventListener('mouseup', () => {
        const act = down ? b.getAttribute('act') : null;
        down = false;
        if (!up()) return;
        // (From an email under '#all/<id>' Gmail's Back leads to all mail.)
        if (act === '19' && this.replies.refuses()) return;
        if (act === '19') return behind ? this.go('all', true, false) : this.back(true);
        const to: Op = { type: 'inbox', from: this.box.get(id)?.trash ? 'trash' : 'archive' };
        const op: Op | null = act === '7' ? { type: 'archive' } : act === '10' ? { type: 'trash' } : act === '2' ? { type: 'read', on: false } : act === '8' ? to : null;
        // (Not yet, for mail that was unread as it came up a moment ago: nothing comes of the press, and Gmail marks it as read.)
        if (act === '2' && this.also !== null) {
          [this.cmd, this.also] = [this.also, null];
          this.asked = [id];
        }
        if (act === '2' && this.sched.now - this.came.at < this.came.deaf) return void this.ignored.push({ op: op!, ids: [id] });
        if (!op || !this.does(op, [id], false, behind ? [28, 63] : undefined)) return;
        if (act === '2') this.came.marks = false;
        if (behind) return this.departs(id, op);
        // Gmail leaves the email it has just archived, deleted or marked unread, for its list: whichever email its
        // reader has up by then.
        this.partsWith(id);
      });
    }
    this.touch(this.bar);
  }

  private partsWith(id: ThreadId): void {
    this.parts = true;
    const cmd = this.cmd;
    this.sched.after(this.between(100, 160), () => {
      this.parts = false;
      if (this.shown !== 'reader') return;
      if (this.opened === id) this.signs.add(cmd);
      this.back(true);
    });
  }

  // ---- the user's own hand ----

  /** What `fn` presses is pressed by the user: a change that comes of it is theirs (`self`), and no command's (`did`). */
  byUser<T>(fn: () => T): T {
    this.went = this.sched.now;
    const was = this.users;
    this.users = true;
    try {
      return fn();
    } finally {
      this.users = was;
    }
  }

  /** What Gmail's buttons and keys are about: the ticked rows, else the email that is up. */
  mailUp(): ThreadId[] {
    const ticked = this.tickedRows();
    const up = this.shown === 'reader' ? (this.visited ?? this.opened) : null;
    return ticked.length ? ticked : up === null ? [] : [up];
  }

  /** Gmail takes these conversations out of the inbox for something no command of ours stands for, or moves them to another of its tabs. Whatever pressed the button: the user wanted it. */
  private lone(words: string, ids: readonly ThreadId[], op: Op = { type: 'archive' }): void {
    // (Also one that is up behind our list: nothing is ticked for it.)
    const up = this.shown === 'reader' ? (this.visited ?? this.opened) : null;
    this.byUser(() => {
      const takes = this.does(op, ids, up === null, undefined, words) && op.type !== 'label';
      if (takes && up !== null && ids.includes(up)) this.partsWith(up);
    });
  }

  /** Gmail marks these as important, or not: the rows show it a moment later, and its notice has an Undo for that. */
  private importance(important: boolean, ids: readonly ThreadId[]): void {
    const were = ids.map((id) => [id, this.box.get(id)!.important] as const);
    const set = (now: readonly (readonly [ThreadId, boolean | null])[]): void => {
      for (const [id, is] of now) if (this.box.has(id)) this.box.set(id, { ...this.box.get(id)!, important: is });
      this.rowsFollow(ids);
    };
    set(ids.map((id) => [id, important]));
    this.sched.after(this.between(130, 400), () => this.note(`Conversation marked as ${important ? '' : 'not '}important.`, { op: { type: 'archive' }, ids: [], ticked: false, undone: () => set(were) }));
  }

  /** Written down as the command's, or as the user's own doing. */
  private noted(op: Op, ids: ThreadId[]): void {
    if (this.users) for (const id of ids) this.self(id, op);
    else this.did.push({ cmd: this.cmd, op, ids });
  }

  /**
   * Told to change the conversation it has up behind the inbox, Gmail
   * leaves it by itself for '#all', and not for the inbox. It writes that
   * over the step it is on, or adds one of its own. Told to go somewhere
   * else before that, it does not, unless that came too soon (`moved`): then
   * it goes to '#all' whatever it has on show by then.
   */
  private departs(id: ThreadId, op: Op): void {
    const cmd = this.cmd;
    const me = (this.departing = { from: this.reader, since: this.sched.now, held: false });
    this.pressedHere = true;
    this.mayWander();
    // (Its list of all mail takes a while the first time, and is waited for with the email on show.)
    const first = this.others.has('all') ? 0 : this.came.at + this.between(2300, 2500) - this.sched.now;
    this.sched.after(op.type === 'read' ? this.between(71, 90) : Math.max(first, this.between(107, 133)), () => {
      if (this.departing !== me) return;
      this.departing = null;
      if (!me.held && (this.visited ?? this.opened) !== id) return;
      this.signs.add(cmd);
      this.go('all', this.chance(0.7), false);
    });
  }

  /** The mailbox has the change to this conversation. */
  private change(id: ThreadId, op: Op): void {
    const f = this.box.get(id)!;
    if (op.type !== 'read' && op.type !== 'star') this.before.set(id, f);
    if (takesOut(op) || op.type === 'inbox') this.lately.set(id, { inbox: f.inbox, trash: f.trash, at: this.sched.now });
    this.box.set(id, applyOp(op, f));
  }

  /**
   * Gmail makes a change, told to by one of its own buttons: the mailbox
   * has it at once, the rows follow, and its notice comes after that.
   * False when the press was not taken. `ticked`: it was made to the ticked rows, with the list's toolbar.
   * `soon`: its notice comes this soon after the press (from, to).
   */
  private does(op: Op, ids: readonly ThreadId[], ticked = false, soon?: [number, number], says?: string): boolean {
    if (this.chance(this.quirks.dropped)) return void this.ignored.push({ op, ids: [...ids] }), false;
    const changed = ids.filter((id) => {
      const f = this.box.get(id);
      return !!f && !isNoop(op, f);
    });
    if (op.type === 'label') this.labelling(op, changed);
    const binned = new Set(op.type === 'inbox' ? changed.filter((id) => this.box.get(id)!.trash) : []);
    for (const id of changed) this.change(id, op);
    if (op.type === 'read') for (const id of changed) this.quietly.delete(id);
    if (op.type === 'read' && op.on && this.users) for (const id of ids) this.readNow(id);
    if (changed.includes((this.opened ?? this.visited)!) && (op.type === 'label' || op.type === 'read')) this.rebuilds.after(op.type);
    this.noted(op, changed);
    const cmd = this.users ? 0 : this.cmd;
    this.unseen.set(cmd, { op, ids: new Set(ids) });
    if (ticked && takesOut(op)) for (const id of ids) this.mayStay.add(id);
    if (ticked && this.list() === this.sought && this.sought) this.soughtFor = true;
    this.rowsFollow(ids, op.type === 'label' ? this.between(100, 1200) : undefined);
    // (In the list of a search they stand for longer.)
    if (ticked && this.list() === this.sought && this.sought) this.soughtUntil = this.sched.now + this.between(780, 810);
    if (this.chance(this.quirks.noNotice)) return true;
    const mine = ++this.changes;
    // Undo gives back the labels each had: one that had it before keeps it, and mail that was not in the inbox as it was
    // muted or reported does not come to it. (Pressed twice on the email Gmail is leaving, it is as pressed once.)
    const back = op.type === 'label' || (says && !this.leaving) ? changed : [...ids];
    const several = ids.length > 1;
    const words =
      op.type === 'archive'
        ? several ? `${ids.length} conversations archived.` : 'Conversation archived.'
        : op.type === 'trash'
          ? several ? `${ids.length} conversations moved to Trash.` : 'Conversation moved to Trash.'
          : op.type === 'read'
            ? `${several ? `${ids.length} conversations` : 'Conversation'} marked as ${op.on ? 'read' : 'unread'}.`
            : op.type === 'label'
              ? `${several ? `${ids.length} conversations` : 'Conversation'} ${op.on ? `added to ${quoted(op.label)}` : `removed from ${quoted(op.label)}`}.`
              : op.type === 'inbox' ? (several ? `${ids.length} conversations moved to Inbox.` : 'Conversation moved to Inbox.') : 'Done.';
    // Notices come in the order of the changes they are for.
    this.noteAt = Math.max(this.sched.now + this.between(...(soon ?? this.noticeMs)), this.noteAt + 1);
    const label = op.type === 'label' ? this.nextLabel() : null;
    this.sched.after(this.noteAt - this.sched.now, () => {
      // Of two changes made within a moment, only the second may get its notice.
      if (mine !== this.changes && (this.chance(0.5) || label?.passed)) return;
      this.note(says ?? words, { op, ids: back, ticked, binned });
      this.signs.add(cmd);
    });
    return true;
  }

  /** Two labels by the user's hand 23 and 29ms apart had one notice, and it was the second one's (live round 26). (Of two changes of another kind 19ms apart each had its own, one after the other: that is left to chance.) */
  private nextLabel(): { at: number; passed: boolean } {
    const now = this.sched.now;
    if (this.lastLabel && now - this.lastLabel.at <= NEAR_MS) this.lastLabel.passed = true;
    return (this.lastLabel = { at: now, passed: false });
  }

  // ---- stars, and Gmail's own keys ----

  /** Gmail's cursor comes to a row whose box was clicked, a moment later. It shows only where Gmail's keys are on. */
  private point(v: ListView, id: ThreadId): void {
    if (!this.keys) return;
    const go = (to: ThreadId | null): void => {
      const was = v.cursor;
      v.cursor = to;
      for (const x of [was, to]) if (x !== null) this.mark(v, x);
      this.touch(v.el);
    };
    if (!this.cursorStays && !v.ticked.has(id)) return go(null);
    this.sched.after(this.between(10, 50), () => (this.cursorStays || v.ticked.has(id)) && go(v.trs.has(id) ? id : null));
  }

  /** Gmail's cursor goes to the row below the one it is on. */
  private nextRow(v: ListView): void {
    const was = v.cursor;
    v.cursor = v.order[was === null ? 0 : Math.min(v.order.indexOf(was) + 1, v.order.length - 1)] ?? null;
    for (const id of [was, v.cursor]) if (id !== null) this.mark(v, id);
    this.touch(v.el);
  }

  /** Whether Gmail does what it is told of stars at this asking. (Where a scene says always, or never, it may say otherwise halfway.) */
  private takesStars(): boolean {
    const { dropped } = this.quirks;
    if (dropped === 0 || dropped === 1) return !dropped;
    return (this.starTaken ??= !this.chance(dropped));
  }

  /** The mail with the star that a press makes of the one it has. */
  private turned(f: Facts): Facts {
    const at = STARS.indexOf((f.star ?? null) as null) + 1;
    const soon = this.sched.now - (this.starAt.get(f.id) ?? -Infinity) < SOON_MS;
    const steps = this.kinds > 1 && (this.sKey === 'round' || (this.sKey !== 'off' && soon)) && (at < this.kinds || this.sKey === 'ring');
    this.starAt.set(f.id, this.sched.now);
    return steps ? { ...f, starred: true, star: STARS[at % this.kinds]! } : applyOp({ type: 'star', on: false }, f);
  }

  /** Which messages of a conversation have a star, first to last. (It has one as long as any of them has. Put on in its row, it goes to the last.) */
  private starsOf(f: Facts): boolean[] {
    const all = this.messages.get(f.id) ?? [f.starred];
    return all.some(Boolean) === f.starred ? all : all.map((_, i) => f.starred && i === all.length - 1);
  }

  /** The stars in the heads of the email in the reader that is on show. */
  private heads(): Element[] {
    return this.shown === 'reader' ? [...this.reader!.querySelectorAll('.adn [data-star]')] : [];
  }
  private headClass(on: boolean, f: Facts): string {
    return this.strangeHeads ? (on ? 'strange lit' : 'strange') : on ? starClass(on, f).replace('T-KT ', 'T-KT byM ') : 'T-KT';
  }

  /**
   * The star of one message in the reader changes, by Gmail's key or by a
   * click. What it was goes by what is on show there: the head of an
   * email that is up does not follow what is changed elsewhere.
   */
  private headStar(at: number): void {
    const id = this.visited ?? this.opened;
    const f = id === null ? undefined : this.box.get(id);
    if (!f || !this.takesStars()) return;
    const all = this.heads();
    const one = all.at(at)!;
    const lit = (star: Element): boolean => star.className !== this.headClass(false, f);
    const turned = lit(one) ? this.turned(f) : null;
    const next = !!turned?.starred;
    const on = all.map((star) => (star === one ? !turned || next : lit(star)));
    const op: Op = { type: 'star', on: on.some(Boolean) };
    this.called(f);
    if (!turned) this.starAt.set(f.id, this.sched.now);
    this.box.set(f.id, next ? turned : applyOp(op, f));
    if (on.length > 1) this.messages.set(f.id, on);
    if (f.starred !== op.on) this.noted(op, [f.id]);
    this.signs.add(this.cmd);
    const before = one.className;
    one.className = this.headClass(!turned || next, this.box.get(f.id)!);
    this.touch(this.reader!);
    this.headAgain(at, before, one.className);
    this.rebuilds.after('star');
    // The row in the list that is kept: also when that is on show again by then.
    this.acted.add(f.id);
    this.actedHome.add(f.id);
    this.sched.after(this.between(150, 210), () => {
      const now = this.box.get(f.id);
      const star = this.home?.trs.get(f.id)?.querySelector('.T-KT');
      if (!now || !star) return;
      star.className = starClass(now.starred, now);
      // (That is what the row says from here on: a star that is back on later is drawn again.)
      const said = JSON.parse(this.home!.said.get(f.id)!) as unknown[];
      [said[1], said[2]] = [now.starred, now.star ?? null];
      this.home!.said.set(f.id, JSON.stringify(said));
      this.touch(this.home!.el);
    });
  }

  /** The star a row shows is clicked. */
  private starClicked(id: ThreadId): void {
    const f = this.box.get(id);
    if (!f) return;
    this.stars(!!this.list()!.trs.get(id)!.querySelector('.T-KT.aXw'), [id]);
  }

  /**
   * A key is pressed that nobody took before Gmail. It goes by the numbers
   * of the key's events, each as the browser gives them.
   */
  private typed(e: KeyboardEvent): void {
    this.strokes = e.type === 'keydown' ? `${e.keyCode}` : `${this.strokes} ${e.keyCode}`;
    if (e.type !== 'keyup' || !this.keys) return;
    const typed = /^\d+ (\d+) \d+$/.exec(this.strokes)?.[1];
    if (typed && !(e.target as Element | null)?.closest?.('input, textarea, [contenteditable="true"]') && this.own.typed(String.fromCharCode(Number(typed)))) return;
    if ((e.target as Element | null)?.closest?.('input, textarea, [contenteditable="true"]')) return;
    if (this.strokes === '86 118 86') return this.moveTo();
    if (this.gmails.typed(this.strokes)) return;
    // u closes the email in the pane.
    if (this.strokes === '85 117 85' && this.shown === 'home' && this.paneAgain.on) return void (this.replies.refuses() || this.paneAgain.close());
    // z is its Undo, while that is on offer.
    if (this.strokes === '90 122 90') return this.offer ? this.undoes(this.offer.link) : undefined;
    // On the inbox's list j brings Gmail's cursor to the first row, or to the next.
    if (this.strokes === '74 106 74' && this.shown === 'home') return this.nextRow(this.home!);
    if (this.strokes !== '83 115 83') return;
    const v = this.list();
    if (!v && this.heads().length) return this.headStar(this.current);
    if (!v) return void this.outOfSight.push('the key s');
    // (It is about the row of the cursor, whichever rows are ticked.)
    const id = v.cursor;
    if (id !== null) this.stars(!!v.trs.get(id)!.querySelector('.T-KT.aXw'), [id]);
  }

  /** Gmail puts the yellow star on these conversations, or has whatever star they have go off, or on to the next kind: the rows show it a moment later, and nothing else says so. */
  private stars(on: boolean, ids: readonly ThreadId[]): void {
    if (!this.takesStars()) return;
    const op: Op = { type: 'star', on };
    const changed = ids.filter((id) => {
      const f = this.box.get(id);
      if (!f || isNoop(op, f)) return false;
      this.called(f);
      if (on) this.starAt.set(id, this.sched.now);
      this.box.set(id, on ? applyOp(op, f) : this.turned(f));
      if (on) this.sched.after(2_100, () => this.blink(id));
      return this.box.get(id)!.starred === on;
    });
    // (It has another kind now, and is starred as before.)
    if (!on && ids.some((id) => this.box.get(id)?.starred) && !changed.length) return this.rowsFollow(ids, this.between(...STAR_MS));
    this.did.push({ cmd: this.cmd, op, ids: changed });
    if (!this.unseen.has(this.cmd)) this.unseen.set(this.cmd, { op, ids: new Set(this.asked ?? ids) });
    this.rowsFollow(ids, this.between(...STAR_MS));
  }

  /** "Add star" and "Remove star" in the menu under More: for the ticked rows, or the email that is up, with a notice and its Undo. */
  private starsByMenu(on: boolean, ids: readonly ThreadId[]): void {
    const op: Op = { type: 'star', on };
    const those = ids.filter((id) => !isNoop(op, this.box.get(id)!));
    const were = those.map((id) => this.box.get(id)!);
    if (!this.does(op, ids, this.shown !== 'reader', [88, 97], `${ids.length > 1 ? `${ids.length} conversations` : 'Conversation'} ${on ? '' : 'un'}starred.`)) return;
    for (const f of were) {
      this.called(f);
      this.starAt.set(f.id, this.sched.now);
    }
    // (The stars at the subject follow it: live 2026-12-31. That it takes as long as a row does is a guess.)
    this.sched.after(this.between(59, 65), () => {
      const f = this.shown === 'reader' ? this.box.get((this.visited ?? this.opened)!) : undefined;
      if (!f || !those.includes(f.id)) return;
      this.heads().forEach((star, i) => (star.className = this.headClass(!!this.starsOf(f)[i], f)));
      this.touch(this.reader!);
    });
  }

  /** "Mark as read" and "Mark as unread" there: Gmail leaves the email that is up for the second, as for its own button. */
  private readByMenu(on: boolean, ids: readonly ThreadId[]): void {
    const up = this.shown === 'reader' ? (this.visited ?? this.opened) : null;
    this.byUser(() => {
      if (!this.does({ type: 'read', on }, ids, up === null) || on || up === null) return;
      this.came.marks = false;
      this.partsWith(up);
    });
  }

  /** How often each star in the reader was pressed, by its place among them. */
  private headed = new Map<number, number>();

  /** The server's answer to a star is in: Gmail draws the one in the head anew, first as it was `before`, and then as it `is`. (Not where it was pressed again since.) */
  private headAgain(at: number, before: string, is: string): void {
    const { reader } = this;
    const me = (this.headed.get(at) ?? 0) + 1;
    this.headed.set(at, me);
    this.sched.after(2_100, () => {
      const old = this.reader === reader && this.headed.get(at) === me ? this.heads().at(at) : undefined;
      if (!old || old.className !== is) return;
      const drawn = old.cloneNode(true) as HTMLElement;
      drawn.className = before;
      old.replaceWith(drawn);
      this.touch(reader!);
      this.sched.after(43, () => {
        if (drawn.className === before) drawn.className = is;
        this.touch(reader!);
      });
    });
  }

  /** The star that a row shows goes off for a moment, by itself: in the list on show, or in the one that is kept while an email is up. */
  private blink(id: ThreadId): void {
    const v = this.list();
    const l = v ?? this.home;
    const star = l?.trs.get(id)?.querySelector('.T-KT:not(.aXw)');
    if (!l || !star) return;
    const was = star.className;
    star.className = 'aXw T-KT';
    if (v) this.touch(v.el);
    this.sched.after(v ? 70 : 280, () => {
      // (Taken off within that moment, it does not come back.)
      if ((JSON.parse(l.said.get(id) ?? '[]') as unknown[])[1]) star.className = was;
      const now = this.list();
      if (now) this.touch(now.el);
    });
  }

  /** What a star is called follows the star itself late. `f`: the conversation as it was before its star changed. */
  private called(f: Facts): void {
    const was = this.starCalled.get(f.id) ?? starName(f);
    this.starCalled.set(f.id, was);
    this.sched.after(this.between(...CALLED_MS), () => {
      if (!this.starCalled.delete(f.id)) return;
      const v = this.list() ?? this.home;
      const star = v?.trs.get(f.id)?.querySelector('.T-KT');
      const now = this.box.get(f.id);
      if (!v || !star || !now) return;
      star.setAttribute('aria-label', starName(now));
      this.touch(v.el);
    });
  }

  /** The rows of these conversations show what Gmail did to them 0.05-0.3s later, where a list is on show then; the kept first page once it is on show again. */
  private rowsFollow(ids: readonly ThreadId[], ms = this.between(...this.rowsMs)): void {
    for (const id of ids) {
      this.acted.add(id);
      this.actedHome.add(id);
    }
    this.sched.after(ms, () => this.settleRows());
  }

  // ---- labels ----

  /** The user opens Gmail's menu Move to, with v or with its button (`button`), or closes it that way: for the email that is up, or the ticked rows. */
  moveTo(button = false): void {
    if (this.shown !== 'reader' && !this.tickedRows().length) return;
    this.listMenu.leave();
    this.readerMenu.leave();
    this.moveMenu.press(button);
  }

  /** What Gmail's label menu needs of this page. */
  private menuPage(): MenuPage {
    const { sched } = this;
    return {
      doc: this.doc,
      get now() {
        return sched.now;
      },
      after: (ms, fn) => this.sched.after(ms, fn),
      between: (lo, hi) => this.between(lo, hi),
      chance: (p) => this.chance(p),
      habits: () => this.quirks,
      labels: () => {
        // (A label is still there when the last mail lost it.)
        this.labels = [...new Set([...this.labels, ...[...this.box.values()].flatMap((f) => f.labels)])].sort((x, y) => x.localeCompare(y));
        return [...this.labels, ...CATEGORIES];
      },
      tucked: (label) => this.tucked.has(label),
      has: (id, label, before) => {
        const were = this.were.get(id);
        const old = before && were && this.sched.now - were.at < 600;
        return CATEGORIES.has(label) ? (old ? were.category : this.category.get(id)) === label : ((old ? were.labels : this.box.get(id)?.labels)?.includes(label) ?? false);
      },
      change: (label, on, ids) => void this.does({ type: 'label', label, on }, ids, ids.length > 1),
      byHand: () => this.users,
      wrong: (what) => void this.outOfSight.push(what),
      restyled: (el, was) => this.tell(el, 'style', was),
      move: (to) => this.lone(`Conversation moved to ${quoted(to)}.`, this.mailUp(), CATEGORIES.has(to) ? { type: 'label', label: to, on: true } : { type: to === 'Trash' ? 'trash' : 'archive' }),
    };
  }

  /** The conversations whose rows are ticked in the list on show. */
  private tickedRows(): ThreadId[] {
    const v = this.list();
    return v ? v.order.filter((id) => v.ticked.has(id)) : [];
  }

  /** The buttons Labels and Move to in a toolbar. They take the mouse going down and up on them. `there`: the toolbar is on show for the mail the menu is for. */
  private menuButton(bar: HTMLElement, menu: LabelMenu, there: () => boolean): void {
    for (const b of bar.querySelectorAll<HTMLElement>('.mw, .ns')) {
      let down = false;
      if (b.classList.contains('mw')) menu.has(b);
      b.addEventListener('mousedown', () => (down = true));
      b.addEventListener('mouseup', (e) => {
        const pressed = down;
        down = false;
        if (!there()) this.outOfSight.push(`the toolbar's button ${b.getAttribute('title')}`);
        else if (b.classList.contains('ns') && !this.users && !this.moves) this.outOfSight.push('Move to');
        else if (b.classList.contains('ns')) this.sched.now >= (this.list()?.settles ?? 0) && this.moveTo(true);
        else if (pressed && b.getAttribute('aria-disabled') !== 'true') menu.press(b, { x: (e as MouseEvent).clientX, y: (e as MouseEvent).clientY });
      });
    }
  }

  /** The labels of these conversations change just now, told to or taken back: their email's head shows it soon, and Gmail draws its list anew a while later. */
  private labelling(op: Extract<Op, { type: 'label' }>, ids: readonly ThreadId[]): void {
    for (const id of ids) {
      // (A category is only ever taken off by an Undo: the conversation is back in the one it was in.)
      const category = op.on ? op.label : this.were.get(id)?.category;
      this.were.set(id, { labels: this.box.get(id)!.labels, category: this.category.get(id), at: this.sched.now });
      if (CATEGORIES.has(op.label) && category) this.category.set(id, category);
      else if (CATEGORIES.has(op.label)) this.category.delete(id);
      const draw = (as?: Facts): void => {
        const head = this.shown === 'reader' && (this.opened ?? this.visited) === id ? this.reader!.querySelector('.ha .J-J5-Ji') : null;
        const f = as ?? this.box.get(id);
        if (!head || !f) return;
        head.innerHTML = this.headChips(f);
        this.touch(head);
      };
      this.sched.after(this.between(...this.chipMs), () => draw());
      if (this.labelEcho === null) continue;
      const told = applyOp(op, this.box.get(id)!);
      this.sched.after(this.labelEcho, () => {
        if (this.box.get(id)?.labels.join() === told.labels.join()) return;
        draw(told);
        this.sched.after(ECHO_MS, () => draw());
      });
    }
    this.sched.after(this.between(800, 1000), () => {
      const v = this.list();
      if (v && v !== this.sought && !this.refreshing) this.anew(v);
    });
  }

  /** Gmail draws every row of a list as a new one, saying what it said. */
  private anew(v: ListView): void {
    for (const id of v.order) {
      const f = this.box.get(id);
      if (!f || v.said.get(id) !== sig(f)) continue;
      const tr = this.doc.createElement('tr');
      this.paint(tr, f);
      v.trs.get(id)!.replaceWith(tr);
      v.trs.set(id, tr);
    }
    if (v.ticked.size && this.chance(this.quirks.losesTicks)) {
      const were = [...v.ticked];
      v.ticked.clear();
      for (const id of were) this.mark(v, id);
    }
    for (const id of v.ticked) this.mark(v, id);
    this.bars(v);
    this.touch(v.el);
  }

  private settleRows(): void {
    const v = this.list();
    if (!v || this.refreshing) return;
    if (v === this.sought) return this.soughtRows(v);
    const ids = v === this.home ? new Set([...this.acted, ...this.actedHome]) : this.acted;
    if (ids.size) this.patch(v, [...ids]);
    this.acted.clear();
    if (v === this.home) this.actedHome.clear();
  }

  /** The rows of a search that were archived or deleted there go, or stay as they are. */
  private soughtRows(v: ListView): void {
    if (this.sched.now < this.soughtUntil) return void this.sched.after(this.soughtUntil - this.sched.now, () => this.settleRows());
    for (const id of this.acted) {
      const f = this.box.get(id);
      if (!v.trs.has(id) || (f && this.foundBy(f)) || this.chance(this.quirks.foundStays)) continue;
      v.trs.get(id)!.remove();
      v.trs.delete(id);
      v.order = v.order.filter((x) => x !== id);
    }
    this.acted.clear();
    this.bars(v);
    this.touch(v.el);
  }

  /**
   * The rows of these conversations, in one list, brought up to date with
   * what Gmail did to them itself: a row whose conversation left the inbox
   * is taken out, the page is filled up at its end with the conversation
   * that comes next, one that came back is put in as a new row where it
   * belongs (and the row it pushed off the page's end goes), one that only
   * changed is changed in place. The count moves by as much. Nothing else
   * in the list changes: what happened elsewhere meanwhile is not Gmail's
   * to know yet.
   */
  private patch(v: ListView, ids: readonly ThreadId[]): void {
    // (Kinder than the real thing may be: a list with sections is brought up to date in all of it.)
    if (this.divided && this.divided !== 'tabs') {
      for (const id of ids) if (this.backTicked.delete(id)) v.ticked.add(id);
      return this.draw(v);
    }
    const at = (id: ThreadId) => this.order.indexOf(id);
    const body = () => v.el.querySelector('table.F tbody');
    const size = this.paged() ? this.pageSize : Infinity;
    const full = v.order.length >= size;
    let total = v.total;
    for (const id of ids) {
      const f = this.box.get(id);
      const tr = v.trs.get(id);
      if (tr && !this.listed(f)) {
        // (On a page of several the last row may as well have been pushed off its end, and a further page's rows move up.)
        if (v.page === 1 && (total === v.order.length || v.order[v.order.length - 1] !== id)) this.shows(id, true);
        tr.remove();
        v.trs.delete(id);
        v.said.delete(id);
        v.order = v.order.filter((x) => x !== id);
        total--;
        if (this.behind.has(id) && !this.divided) this.behind.set(id, true);
      } else if (tr && f && v.said.get(id) !== sig(f)) {
        this.paint(tr, f);
        v.said.set(id, sig(f));
        this.behind.delete(id);
        this.shows(id);
      } else if (!tr && f && this.listed(f) && !this.out.has(id)) {
        total++;
        // Where it belongs: before the first row that is older than it. After the last row only on a page with room left.
        const next = v.order.find((x) => at(x) > at(id));
        if (next === undefined && (full || v.page !== 1)) continue;
        if (!this.newRows && !this.drew.has(id)) continue;
        if (!body()) v.el.querySelector('.rows')!.innerHTML = '<table class="F cf zt" role="grid"><tbody></tbody></table>';
        if (this.backTicked.has(id)) v.ticked.add(id);
        const row = this.doc.createElement('tr');
        this.paint(row, f);
        body()!.insertBefore(row, next === undefined ? null : v.trs.get(next)!);
        v.trs.set(id, row);
        v.said.set(id, sig(f));
        v.order.splice(next === undefined ? v.order.length : v.order.indexOf(next), 0, id);
        this.behind.delete(id);
        this.shows(id);
      }
    }
    // (A row that had not left yet when its change was taken back just stays, ticked or not.)
    for (const id of ids) this.backTicked.delete(id);
    // Over its size, the page loses its last rows; under it, it is filled up from the conversations that come next.
    while (v.order.length > size) {
      const last = v.order.pop()!;
      v.trs.get(last)!.remove();
      v.trs.delete(last);
      v.said.delete(last);
    }
    if (full && v.order.length) {
      const end = at(v.order[v.order.length - 1]!);
      for (const id of this.order.slice(end + 1)) {
        if (v.order.length >= size) break;
        const f = this.box.get(id)!;
        if (!this.listed(f) || v.trs.has(id)) continue;
        const row = this.doc.createElement('tr');
        this.paint(row, f);
        body()!.append(row);
        v.trs.set(id, row);
        v.said.set(id, sig(f));
        v.order.push(id);
        this.behind.delete(id);
      }
    }
    if (!v.order.length) v.el.querySelector('.rows')!.innerHTML = '<table class="cf TB"><tbody><tr class="TD"><td class="TC">No new mail!</td></tr></tbody></table>';
    for (const id of v.ticked) this.mark(v, id);
    this.bars(v);
    this.count(v, Math.max(total, 0), v.order.length);
    this.touch(v.el);
  }

  /**
   * Gmail's notice says `words`, in place of whatever it said, in Gmail's
   * own markup (live 2026-12-24). `undo`: with its Undo, for that change.
   * It goes when its button is clicked, else after some ten seconds
   * (NOTICE_FOR), here now and then a little sooner or later.
   */
  private note(words: string, undo: Offered | null): void {
    const me = ++this.notes;
    this.noticesShown++;
    const vh = this.toast.querySelector('.vh')!;
    vh.innerHTML = `<span class="aT"><span class="bAq">${esc(words)}</span></span><div tabindex="0" role="button" class="bBe" aria-label="Close"><div class="bBf"></div></div>`;
    vh.lastElementChild!.addEventListener('click', () => me === this.notes && this.unnote());
    this.offer = null;
    if (undo) {
      // Each offer is an element of its own.
      const link = this.doc.createElement('span');
      link.className = 'ag a8k';
      link.id = 'link_undo';
      link.setAttribute('tabindex', '0');
      link.setAttribute('role', 'link');
      link.setAttribute('idlink', '');
      link.setAttribute('aria-label', 'Undo link');
      link.textContent = 'Undo';
      const offer = this.doc.createElement('span');
      offer.className = 'bAo';
      offer.append('\u00a0\u00a0', link);
      vh.firstElementChild!.append(offer);
      link.addEventListener('click', () => this.undoes(link));
      this.offer = { ...undo, link };
    }
    this.set(this.toast, 'style', '');
    this.set(this.toast, 'class', 'b8 UC bAp');
    this.touch(this.toast);
    this.sched.after(this.between(NOTICE_FOR - 2000, NOTICE_FOR + 1000), () => me === this.notes && this.unnote());
  }

  /** The notice goes. What it said may stay in the page, out of sight (the real one was empty when it was looked at). */
  private unnote(): void {
    this.notes++;
    this.offer = null;
    this.set(this.toast, 'class', 'b8 UC');
    this.set(this.toast, 'style', UNSEEN);
    if (this.chance(0.5)) this.toast.querySelector('.vh')!.innerHTML = '';
    this.touch(this.toast);
  }

  /** Gmail's Undo was pressed: the change it was offered for is taken back, for the conversations that change named. */
  private undoes(link: HTMLElement): void {
    const o = this.offer;
    if (!o || o.link !== link || !this.toast.classList.contains('bAp') || this.chance(this.quirks.dropped)) return;
    o.undone?.();
    const op = inverse(o.op);
    const changed = o.ids.filter((id) => {
      const f = this.box.get(id);
      return !!f && !isNoop(op, f);
    });
    if (op.type === 'label') this.labelling(op, changed);
    // (Each goes back to where it was, in Trash or out of it, whichever button had brought it to the inbox.)
    const to = (id: ThreadId): Op => (o.op.type !== 'inbox' ? op : { type: o.binned?.has(id) ? 'trash' : 'archive' });
    for (const id of changed) this.change(id, to(id));
    if (op.type === 'read') for (const id of changed) this.quietly.delete(id);
    if (op.type === 'read' && op.on && this.users) for (const id of o.ids) this.readNow(id);
    const others = changed.filter((id) => to(id).type !== op.type);
    if (others.length) this.noted(to(others[0]!), others);
    // (Of mail that was deleted for good meanwhile that is not true, and nobody can know until the inbox is read.)
    for (const id of o.ids) if (!this.box.has(id)) this.behind.set(id, false);
    // (Also with nothing to bring back: Gmail says all the same that it did.)
    if (!others.length || others.length < changed.length) this.noted(op, changed.filter((id) => !others.includes(id)));
    const cmd = this.users ? 0 : this.cmd;
    this.unseen.set(cmd, { op, ids: new Set(o.ids) });
    // The notice says so at once, or a moment later: until then the old one is still up, and its Undo does nothing more.
    this.offer = null;
    const me = this.notes;
    const undone = (): void => {
      this.note('Action undone.', null);
      this.signs.add(cmd);
    };
    if (this.chance(0.5)) undone();
    else this.sched.after(this.between(20, 150), () => me === this.notes && undone());
    this.rebuilds.after('undo');
    // Taken back while an email is up, the kept list may not get the rows for a good while.
    if (op.type === 'inbox' && this.shown === 'reader' && this.chance(this.quirks.keptOut)) {
      for (const id of o.ids) this.out.add(id);
      this.sched.after(this.between(9000, 20000), () => {
        for (const id of o.ids) if (this.out.delete(id)) this.actedHome.add(id);
        this.settleRows();
      });
    }
    // Rows archived by their ticks come back ticked, or not: both were seen.
    const ticked = o.ticked && op.type === 'inbox' && this.chance(0.5);
    for (const id of o.ids) {
      this.mayStay.delete(id);
      if (ticked) this.backTicked.add(id);
      this.acted.add(id);
      this.actedHome.add(id);
    }
    this.sched.after(this.between(35, 130), () => this.settleRows());
  }

  // ---- Refresh, and what comes by itself ----

  /** "Loading…" goes up after `ms`; the call it returns takes it down again. */
  private loading(ms: number): () => void {
    let up = false;
    let over = false;
    this.sched.after(ms, () => {
      if (over) return;
      up = true;
      if (++this.loads === 1) this.sign(true);
    });
    return () => {
      over = true;
      if (up && --this.loads === 0) this.sign(false);
    };
  }

  private sign(on: boolean): void {
    this.set(this.notice, 'class', on ? 'vY' : 'vY nq');
    this.set(this.notice.firstElementChild!, 'style', on ? '' : 'display: none;');
  }

  /** Refresh was pressed over a list. */
  private pressed(v: ListView): void {
    // Not while the list is not on show, and not while a Refresh is on its way: Gmail ignores that press.
    if (this.list() !== v || this.refreshing || this.chance(this.quirks.deaf)) return;
    this.refreshing = true;
    this.presses++;
    // Refresh takes the notice that is up away, and its Undo with it.
    if (this.toast.classList.contains('bAp')) this.unnote();
    const answer = this.between(400, 710);
    const rows = answer + this.between(100, 230);
    const hide = rows + this.between(75, 210);
    // The notice may come before the rows, after them, or only for an instant.
    const show = this.chance(0.3) ? this.between(answer - 100, rows) : this.chance(0.5) ? this.between(rows, hide) : hide;
    const down = this.loading(show);
    this.sched.after(rows, () => {
      if (this.list() === v) this.sync(v);
    });
    this.sched.after(hide, () => {
      down();
      this.refreshing = false;
      // The notice goes with the list still on show: whoever pressed knows the list is fresh.
      if (this.list() === v) this.fresh(v);
      // (A star put on or taken off meanwhile stands in its row 0.2 s later, whenever in the Refresh it was pressed: 26 of 26, live 2027-01-01. Of rows that come or go nothing is known.)
      if (this.list() === v) this.patch(v, [...this.acted].filter((id) => v.trs.has(id) && this.listed(this.box.get(id))));
      if (this.chance(this.quirks.redraw)) this.sched.after(this.between(20, 200), () => this.list() === v && this.redraw(v));
    });
  }

  /** Gmail draws the cells of every row once more: the same rows, saying the same. */
  private redraw(v: ListView): void {
    for (const id of v.order) {
      const f = this.box.get(id);
      // Only what the row said already: this is no news.
      if (f && v.said.get(id) === sig(f)) this.paint(v.trs.get(id)!, f);
      this.mark(v, id);
    }
    this.touch(v.el);
  }

  /**
   * A change from outside. Until a row of the conversation shows it,
   * nobody knows of it. Now and then Gmail brings it into the list on show
   * by itself, seconds later.
   */
  private later(p: number, id: ThreadId): void {
    this.behind.set(id, false);
    this.outsideAt.set(id, this.sched.now);
    this.numbers.later();
    if (!this.chance(p * this.quirks.bySelf)) return;
    this.sched.after(this.between(100, 9000), () => this.catchUp());
  }

  /** Gmail did not do what it lets everyone expect of it: how the conversation is, apart from where, is not as anyone knows. */
  private unshown(id: ThreadId): void {
    if (!this.behind.has(id)) this.behind.set(id, true);
  }

  // ---- telling the engine ----

  /** Something in or under `el` changed. */
  private touch(el: Node): void {
    this.numbers.write();
    for (const w of this.watchers) {
      if (w.due || !(w.node === el || w.node.contains(el))) continue;
      w.due = true;
      this.told(() => {
        w.due = false;
        if (this.watchers.has(w)) w.fn();
      });
    }
  }

  /** Whoever watches the page is told at the end of the script that changed it, before any timer or key: so a browser does it. (Told a moment later, they once pressed a button of a row they had not read yet, and took what it had said until then for Gmail's answer.) */
  private told(fn: () => void): void {
    if (this.sched.next) this.sched.next(fn);
    else this.sched.after(0, fn);
  }

  /** An attribute is set, and whoever follows it hears what it was. */
  private set(el: Element, name: string, value: string): void {
    const was = el.getAttribute(name);
    if (was === value) return;
    el.setAttribute(name, value);
    this.tell(el, name, was);
  }
  private tell(el: Element, name: string, was: string | null): void {
    for (const a of this.attrs) if (a.node === el && a.name === name) this.told(() => this.attrs.has(a) && a.fn(was));
  }

  private chance(p: number): boolean {
    return p > 0 && this.rand() < p;
  }

  private between(lo: number, hi: number): number {
    return hi <= lo ? lo : lo + Math.floor(this.rand() * (hi - lo));
  }
}
