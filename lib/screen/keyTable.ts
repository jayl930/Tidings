/**
 * What every key does while our screen is up: one table, one entry per key
 * (or per few keys that do the same thing). An entry says where the key
 * counts (`in`), whether Shift belongs to it, whether holding it down does
 * it again and again, and which option of the options page turns it off.
 * What takes a key at all (the listeners, keys held down, typing, menus and
 * dialogs) is in keys.ts and knows of no key by name.
 *
 * To add a key: put an entry in KEYS, in the group it belongs to. What it
 * needs to do its work comes to it as `Hands`: add to that what is not
 * there yet, and wire it in lib/app/app.ts. keyTable.test.ts then shows
 * what every mode does with every key, as a list to read and correct, and
 * says so when a key was given two things to do in one mode.
 *
 * A key with no entry in the mode the user is in, or whose option is turned
 * off, follows one rule (`stops`): with an email on show it is Gmail's, for
 * it is about that email. Anywhere else it stops here when Gmail's list
 * could act on it: that list is not on show, and whatever a key did there
 * would be done to a row the user cannot see. (So a key that is turned off
 * does nothing in our list and in the panel, and with an email up Gmail does
 * its own with it, as in the structure in use.) The few keys that have
 * nothing to do with a list go on to Gmail from everywhere (KEEP). Beside a
 * view of Gmail's own its list is on show: every key that has no entry there
 * is Gmail's, and does what it does without us.
 *
 * Why the keys are as they are:
 * - Our list on show: the arrows and j / k move the cursor, Enter, o and
 *   the right arrow open its email, the left arrow hands the keys to the
 *   panel of bundles, which unfolds if it is folded. So do the arrows down
 *   and up in a bundle with nothing in it, and go on from there.
 * - A tab that has just started shows Home's cards in grey for a moment, or
 *   for a few seconds. What asks for a row then (the arrows, j / k, Enter, o,
 *   x) is done once the first rows are there, in the order it was pressed, as
 *   if it had been pressed then. The keys that change mail and l do nothing:
 *   nobody has seen the row they would be about. Nor does what is pressed
 *   after one of them until there are rows: it would be about another row
 *   than the one meant. Gmail gets none of all these: its list may be there
 *   already, out of sight.
 *   The same in a bundle the user goes to before its rows are there, in the
 *   first seconds of a tab (lib/core/bundleFirst.ts): the arrows down and up
 *   handed the keys to the panel there, and Enter did nothing.
 * - The keys that change mail are Gmail's own for it: e archives, #
 *   deletes, Shift+I marks as read, Shift+U as unread. They act on what is
 *   under the keys at that moment (the ticked rows, else the email being
 *   read, else the cursor's row), named by conversation, and Gmail is told
 *   by the core: Gmail itself never gets such a key, not with an email up
 *   either. With our list beside the email (Gmail's split layout) the next
 *   email comes up after the one being read is archived or deleted; where
 *   an email has the screen to itself the list is back, the cursor on the
 *   row below. They do it once, however long the key is held down.
 * - Mail the user has not seen is never changed by a key pressed in a row
 *   of them: after the last row of a bundle the screen goes on to the next
 *   one by itself, and until that one's rows have come in (clear.ts) the
 *   keys that change mail do nothing in the list, l neither.
 * - d deletes too, as in the structure in use. In Gmail it opens a new
 *   message in a tab of its own, which has nothing to do with a list: that
 *   is what it does again once the user turns this key off. (# is then
 *   Gmail's with an email up, and stops at our list.)
 * - With the keys in the panel e and d are about the bundle that is lit
 *   there: e archives all of it, d deletes it, and the next bundle is lit
 *   at once, so that e e e clears one after the other. Once a press,
 *   however long it is held down. Turned off they do nothing there, and
 *   Gmail does not get them: neither its e nor its d has anything to do
 *   with a bundle. The panel has no # (as in the structure in use), and the
 *   other keys that change mail do nothing in it: it shows no row they
 *   could be about.
 * - Shift+E and Shift+D do nothing, and Gmail does not get them: with Caps
 *   Lock on they arrive as a small letter, and Gmail archived the email
 *   that was up (live 2026-12-14, in the structure in use).
 * - s puts a star on the same mail, and takes it off where all of it has
 *   one. Gmail does not hear of this key either, not with an email up: the
 *   core tells it like any other change. As in the structure in use no
 *   option turns it off, and the panel has none.
 * - x ticks the cursor's row and unticks it again, wherever our list is on
 *   show with the keys. The cursor stays where it is. With an email up
 *   alone, or the keys in the panel, there is no row in sight that it could
 *   be about: it does nothing. Esc leaves the ticks as they are, as it does
 *   in the structure in use. The keys that change mail use them up, and
 *   opening an email (Enter, a click on a row) takes them off, as in Gmail.
 *   Rows ticked with an email up beside the list stay ticked as j and k go
 *   on to the next one, and are what e, Shift+I and Shift+U then change.
 * - * and a letter after it tick all of the rows, none, or those of one kind,
 *   as Gmail's own keys do and as the menu of the box in the toolbar does
 *   (select.ts): in our list, also with an email up beside it.
 * - l opens the label picker for the same mail, wherever the keys are, with
 *   an email up too: Gmail does not hear of it then, or its own label menu
 *   would come up as well. From there on every key is the picker's
 *   (picker.ts), until it closes. Where it does not open, for the row was not
 *   seen yet, the letters behind it are no keys of the list: a label was meant.
 * - v is Gmail's "Move to", for the rows that are ticked: its menu opens at
 *   our button for it, as by a click. With an email up Gmail gets the key
 *   itself. With nothing ticked Gmail has nothing for it to do either (the
 *   mail under the cursor is not chosen by that: "No conversations
 *   selected"), and it does nothing. Letters typed before the menu is
 *   there are for its box (replyKeys.ts).
 * - b, !, m, Shift+T and . are Gmail's own too, for the ticked rows: snooze,
 *   report spam, mute, add to Tasks, More. b with nothing ticked is for the
 *   row under the cursor, and Gmail's menu comes up at that row (live
 *   2026-12-25, in the structure in use). The others do nothing then, as in
 *   Gmail, but for More, which marks all as read. With an email up Gmail
 *   gets all of them itself: they are about that email.
 * - y archives as e does, but only what is ticked or up: in Gmail it does
 *   nothing for a row that has just the cursor. As it is no key of ours in
 *   the structure in use, no option turns it off. [ and ] archive the email
 *   that is up and bring up the one below, or the one above, in our order,
 *   also where the email has the screen to itself. Gmail, given the key,
 *   would go by its own list.
 * - + = - and _ go to Gmail for the ticked rows, by its own list behind ours
 *   (lib/engine/act/gmails.ts). + and = mark as important, - as not
 *   important. What _ does with rows is Gmail's to say: its help has it for a
 *   message of an email that is up. With an email up Gmail gets them itself.
 * - The comma puts the keyboard on the toolbar, as Gmail's does on its own.
 *   u with no email up reads the list afresh, as Gmail's u does with its own.
 * - z takes the last change back, wherever the keys are. With nothing of
 *   ours to take back it is like any other key.
 * - A letter with Shift is a key of its own: it never moves the cursor.
 * - The keys with the panel: down and j, up and k bring the next bundle
 *   and the one before on screen, Home and End the first and the last;
 *   the right arrow, Enter and Esc hand the keys back to the list.
 * - p in the panel pins the bundle on screen, below the ones pinned before
 *   it, or unpins it: it goes back to its place among the others.
 * - v shows every conversation with the pinned label whose bundle is on
 *   screen, archived ones too, and then the bundle again: from the list and
 *   from the panel, where the keys stay as they were. With rows ticked, on any
 *   other screen and with an email up it is none of ours. Esc leads back to
 *   the bundle too, from the list and with nothing ticked. (The structure in
 *   use has nothing for it to do there. Anywhere else in our list it does
 *   nothing.) Either way the cursor is on the row it was on in the bundle.
 * - r in the panel is ours: the inbox is read afresh and the bundles, which
 *   keep their order while mail comes and goes, are sorted by it. Anywhere
 *   else r is Gmail's key for a reply.
 * - The menu and the sheet of keys at the foot of the panel take the keys
 *   while they are open, though they never have the browser's focus. ? opens
 *   the sheet from the panel; from the list it is Gmail's own help.
 * - \ folds the panel to its rail and unfolds it, wherever the panel is on
 *   show, and once however long it is held down.
 * - An email asked for and not up yet: only our own keys do anything.
 *   What Gmail would do with a key, it would do to whatever it has up.
 *   (r, a and f are pressed once it is up, and what is typed behind them
 *   is for the box of the reply: replyKeys.ts. That goes for what is
 *   typed behind c as well, wherever that is pressed.)
 *   So too on the way from one email to the next, while the one before
 *   is still on show (alone on show, the arrows do nothing then: our list
 *   is not there to move in), and for as long as Gmail is on its way.
 * - Gmail's reader shows the email being read: Esc, u and the left arrow
 *   close it, j / k (and the arrows, with our list beside it) go to the
 *   next email (reading.ts says how, and what a key held down does). With an
 *   email up alone the arrows scroll it. Space goes a page down in the email,
 *   Shift+Space a page up, in both layouts; at its end they do nothing more.
 *   On a button or a link of the email Space is that one's.
 * - An email the user opened by one of Gmail's own ways, not known to be in
 *   the inbox: the same three close it, and our list is there. Every other
 *   key but d is Gmail's, for our list has no row that it could be about.
 * - Nothing is left in the inbox: Gmail's own empty list is on show, and the
 *   keys are Gmail's but the few that need no row. z brings the last mail
 *   back, the left arrow hands the keys to the panel, \ folds it.
 * - A letter within a second of a plain g is Gmail's "go to", from wherever
 *   it is pressed, and never the key it is by itself (goTo.ts). g i brings
 *   our whole inbox, as the link in Gmail's menu does, also where Gmail's
 *   keys are turned off in its settings.
 *
 * Beside a view of Gmail's own (Sent, Drafts, a label, a search, Trash) the
 * keys are as in the structure in use:
 * - They are Gmail's when such a view comes on show, wherever they were
 *   before (beside.ts). The left arrow hands them to our panel, which lights
 *   the bundle that was on screen last; the right arrow and Esc hand them
 *   back, and Gmail's list stays as it was. The arrows, j, k, Home, End and
 *   Enter there bring a bundle on screen, in the place of Gmail's view; so
 *   do e, d and r, which are about our bundles, as they do what they do.
 *   A key that is about a row does nothing there.
 * - The mail in such a list is none of the core's. What changes it are
 *   Gmail's own keys (e, #, x, s, l, z), and Gmail's own Undo. Its e and #
 *   want a ticked row or an email that is up: with neither they are ours,
 *   and about the row under its cursor. d deletes there too. All three by
 *   Gmail's own buttons (lib/engine/theirs.ts).
 * - Nothing is deleted for good by any key of ours: in Trash and Spam, and
 *   in a search of them, d does nothing, and # does not reach Gmail, whose
 *   Delete is for good there. (In the structure in use # does.) d discards
 *   no draft either.
 * - Down and up move Gmail's cursor, also from where Gmail would take them
 *   for its menu at the left; from a list with nothing in it they go on in
 *   our panel. The right arrow opens the email under the cursor.
 * - An email opened there goes back to that list by Esc, the left arrow and
 *   u, which is Gmail's own key for it: also where its keys are turned off,
 *   and once a reply that is being written is saved. In the list itself u is
 *   Gmail's, and there is nothing to go back from. In the pane of the split layout down and up bring
 *   up the next one.
 *
 * What of Gmail's is open over the page has the keys to itself: a field, a
 * menu, a dialog, the box of a reply, the viewer for attachments
 * (lib/engine/popups.ts). Esc closes that first, and the email with the next.
 */
import type { Core } from '../core/core';
import type { Op, ThreadId } from '../core/types';
import type { KeyAct, KnownAct } from '../engine/act/gmails';
import type { AfterG } from './goTo';
import { forList } from './key';
import type { RowsOf } from './select';

/** What the keys go by. */
export type KeyMode =
  /** Not our screen: every key is Gmail's. */
  | 'off'
  /** Our list is about to be there, or is, and has no rows yet: the first moment of a tab. */
  | 'starting'
  /** Our list, and the email the user has just closed is under the keys, with no row there yet: its place is known once Gmail's page with it is read. */
  | 'rowless'
  /** Our list, no email. */
  | 'list'
  /** Our list, no email, and the keys are with the panel of bundles. */
  | 'panel'
  /** An email was asked for and Gmail's reader does not show it yet: our list is on show, alone or beside the email that was up. */
  | 'coming'
  /** The same with no list of ours on show: Gmail's reader is still up with the email before, alone. */
  | 'changing'
  /** Gmail's reader shows the email being read, alone. */
  | 'reading'
  /** Gmail's reader shows it, with our list beside it. */
  | 'reading-split'
  /** Gmail shows a view of its own (Sent, a search, its settings), with our panel beside it. */
  | 'gmail'
  /** The same, and the user opened an email there: in Gmail's reader, or in the pane beside that list. */
  | 'gmail-email'
  /** The same, and the keys are with our panel. */
  | 'gmail-panel'
  /** Gmail's reader shows an email the user opened by one of Gmail's own ways, which is not known to be in the inbox, with our panel beside it. */
  | 'guest'
  /** Our list has nothing to show, and Gmail's own empty list stands in its place, with our panel beside it. */
  | 'empty'
  /** The menu at the foot of the panel is open, whatever else is on show. */
  | 'menu'
  /** The sheet of keys is. */
  | 'sheet';

/** The options of the options page that turn a key off: the ids the structure in use has for them (lib/keys/catalog.ts). */
export type KeyOption = 'collapse' | 'archiveBundle' | 'trashBundle' | 'viewAll' | 'archiveRow' | 'deleteRow' | 'pin' | 'refresh' | 'label';

/** What the keys do their work with. */
export interface Hands {
  core: Core;
  /** `fn` runs once the first rows of the tab are there. Null: whatever is asked for after this until then does not. */
  later(fn: (() => void) | null): void;
  /** Our list stands beside the email being read: Gmail is in its split layout. */
  beside(): boolean;
  /** The panel folds to its rail, or unfolds. */
  fold(): void;
  /** The panel unfolds, whatever folded it. */
  unfold(): void;
  /** The inbox is read afresh, and the bundles are sorted by what is in them then. */
  refresh(): void;
  /** The bundle on screen is pinned to the top of the panel, or unpinned. */
  pin(): void;
  /** The label picker opens for the mail under the keys. False: there is none. */
  label(): boolean;
  /** The picker was asked for and does not open. What is typed right behind that key was for it, and does nothing until there is a pause (replyKeys.ts). */
  unopened(): void;
  /** Gmail does one of its own things to the ticked rows, by its own menu where it has one. Snooze: to the cursor's row where none is ticked. False: there is nothing it could be about. */
  gmails(act: KnownAct | KeyAct): boolean;
  /** The browser's focus goes to the toolbar over our list. False: there is none. */
  toolbar(): boolean;
  /** These rows of our list are ticked, and no others. */
  tick(which: RowsOf): void;
  /** The screen went on to another bundle by itself, and its rows have not come in yet: the user has not seen what is under the keys. */
  unseen(): boolean;
  /** From row to row and from email to email, and through the email that is up (reading.ts). `again`: the key is held down, and this is one more of it. */
  reading: {
    /** The next row (1) or the one above, and its email while one is being read. */
    step(way: 1 | -1, again: boolean): void;
    /** A page on in the email (1), or back. False: the key is for the button or the link it is pressed on. */
    page(way: 1 | -1): boolean;
    /** The same where Gmail is away from the email for a moment, in the picture of it. */
    pageStill(way: 1 | -1): void;
    /** An arrow in an email that is up alone. False: none is. */
    arrow(way: 1 | -1, again: boolean): boolean;
    /** The mail under the keys was changed. `was`: the email that was being read before. `way`: where the one that is read now stands from it, below (1) or above. */
    changed(was: ThreadId | null, way?: 1 | -1): void;
  };
  /** The whole inbox comes on screen, whatever Gmail shows. */
  inbox(): void;
  /** Gmail's own keys for its list of all mail were pressed (g a): that is where the user wants to be. */
  allMail(): void;
  /** Gmail goes back to its inbox from a view of its own: our list stands there and nowhere else. */
  home(): void;
  /** What Gmail shows in a view of its own (lib/engine/theirs.ts). */
  theirs: {
    /** The key is about that view, not about Gmail's menu at the left. */
    here(): boolean;
    /** It is a list with nothing in it. */
    empty(): boolean;
    /** Gmail's cursor goes a row on, or the next email comes up beside the list. False: Gmail does that by itself. */
    move(by: 1 | -1): boolean;
    /** The email under Gmail's cursor opens. False: there is none. */
    open(): boolean;
    /** The email that is up closes, for the list it was opened from. */
    close(): void;
    /** What Gmail's keys are about goes to Trash, or the row under its cursor, unless it would be deleted for good. */
    remove(): void;
    /** The row under Gmail's cursor is archived, or goes to Trash. False: Gmail's own key is to do it, for rows are ticked or an email is up, or there is no such row. */
    row(act: 'archive' | 'trash'): boolean;
    /** Gmail's own key for deleting deletes for good here. */
    forGood(): boolean;
  };
  /** The menu at the foot of the panel, and the sheet of keys (more.ts). */
  more: {
    /** The sheet opens, or closes. */
    sheet(): void;
    /** What is open closes. */
    close(): void;
    /** So many entries on in the menu, round from the last to the first. */
    step(by: number): void;
    /** The entry `i` of the menu, counted from the first, or from the end (-1: the last). */
    to(i: number): void;
    /** What the entry says is done. */
    choose(): void;
  };
}

export interface KeyEntry {
  /** The keys: a letter by itself (small), any other key by the browser's name of it. */
  readonly keys: readonly string[];
  /** The modes it counts in. */
  readonly in: readonly KeyMode[];
  /**
   * 'with': only with Shift held down. 'any': with it or without (a sign
   * like # too: which keyboards need Shift to type it is not for here to
   * say). Left out: only without.
   */
  readonly shift?: 'with' | 'any';
  /** Held down, it does it again and again. Left out: once, however long it is held down. */
  readonly repeat?: true;
  /** The option that turns it off. */
  readonly off?: KeyOption;
  /** What it does, for whoever reads the list in keyTable.test.ts. */
  readonly what: string;
  /** Does it. `again`: the key is held down, and this is one more of it. False: there was nothing for it to do, and the key is like one that has no entry. */
  does(h: Hands, again: boolean): boolean | void;
}

/** The keys are about mail: every mode but the panel's, and none of Gmail's own views. */
const MAIL: readonly KeyMode[] = ['list', 'coming', 'changing', 'reading', 'reading-split'];
/** They are about mail that is known, whether it has a row in our list yet or not. */
const KNOWN: readonly KeyMode[] = [...MAIL, 'rowless'];
/** No row is there for the keys to go from: they wait for it. */
const WAITING: readonly KeyMode[] = ['starting', 'rowless'];
/** An email was asked for: it is up, or on its way. */
const EMAIL: readonly KeyMode[] = ['coming', 'changing', 'reading', 'reading-split'];
/** Our list is in sight and has the keys: there is a row that a key can be about. */
const ROWS: readonly KeyMode[] = ['list', 'coming', 'reading-split'];

/** Our list is in sight, and stays: rows can be ticked by their kind. */
const TICKING: readonly KeyMode[] = ['list', 'reading-split'];
/** A view of Gmail's own has the keys. */
const THEIRS: readonly KeyMode[] = ['gmail', 'gmail-email', 'guest'];

/** What a key about the mail of a row does where no row has been on show yet. */
const UNSEEN = 'nothing: nobody has seen the row yet; what is pressed after it does not count either until there are rows';

/** The mail under the keys is changed, unless the user has not seen it yet. */
function change(h: Hands, op: Op): void {
  if (h.unseen()) return;
  const was = h.core.view.open;
  h.core.act(op, h.beside() ? 'next' : 'list');
  h.reading.changed(was);
}

/** [ and ]: the mail under the keys is archived, and the email below the one being read comes up (1), or the one above. Where there is none that way it goes as after e. */
function archiveOn(h: Hands, way: 1 | -1): void {
  const { core } = h;
  const was = core.view.open;
  if (h.unseen() || was === null) return;
  const to = core.beyond(way);
  core.act({ type: 'archive' }, h.beside() || to !== null ? 'next' : 'list');
  // (The one below has come up by itself where the row went. The one above, or where the row stays, as on Home, is so many rows away.)
  const rows = core.rows();
  const by = to === null ? -1 : rows.indexOf(to);
  if (by >= 0 && core.view.open !== null && core.view.open !== to) core.move(by - rows.indexOf(core.view.open));
  h.reading.changed(was, way);
}

export const KEYS: readonly KeyEntry[] = [
  // ---- the cursor, and the email that goes with it ----
  { keys: ['j'], in: MAIL, repeat: true, what: 'the next row, or the next email', does: (h, again) => h.reading.step(1, again) },
  { keys: ['k'], in: MAIL, repeat: true, what: 'the row above, or the email before', does: (h, again) => h.reading.step(-1, again) },
  { keys: ['ArrowDown'], in: ROWS, shift: 'any', repeat: true, what: 'the next row, or the next email', does: (h, again) => arrow(h, 1, again) },
  { keys: ['ArrowUp'], in: ROWS, shift: 'any', repeat: true, what: 'the row above, or the email before', does: (h, again) => arrow(h, -1, again) },
  { keys: ['ArrowDown'], in: ['reading'], repeat: true, what: 'scrolls the email down', does: (h, again) => h.reading.arrow(1, again) },
  { keys: ['ArrowUp'], in: ['reading'], repeat: true, what: 'scrolls the email up', does: (h, again) => h.reading.arrow(-1, again) },
  { keys: ['o'], in: ['list', 'rowless'], repeat: true, what: "opens the row's email", does: (h) => h.core.open() },
  { keys: ['Enter', 'ArrowRight'], in: ['list', 'rowless'], shift: 'any', repeat: true, what: "opens the row's email", does: (h) => h.core.open() },
  { keys: ['u'], in: [...EMAIL, 'guest'], repeat: true, what: 'closes the email', does: (h) => h.core.close() },
  { keys: ['Escape', 'ArrowLeft'], in: [...EMAIL, 'guest'], shift: 'any', repeat: true, what: 'closes the email', does: (h) => h.core.close() },

  // ---- the mail under the keys ----
  { keys: ['e'], in: KNOWN, off: 'archiveRow', what: 'archives', does: (h) => change(h, { type: 'archive' }) },
  { keys: ['d'], in: KNOWN, off: 'deleteRow', what: 'deletes', does: (h) => change(h, { type: 'trash' }) },
  { keys: ['#'], in: KNOWN, shift: 'any', off: 'deleteRow', what: 'deletes', does: (h) => change(h, { type: 'trash' }) },
  { keys: ['e', 'd'], in: ['starting', ...KNOWN], shift: 'with', what: 'nothing: with Caps Lock on, Gmail would take it for the key without Shift', does: () => {} },
  { keys: ['y'], in: MAIL, what: 'archives the ticked rows, or the email that is up', does: (h) => (h.core.view.picked.length || h.core.view.open !== null ? change(h, { type: 'archive' }) : undefined) },
  { keys: ['['], in: EMAIL, shift: 'any', what: 'archives, and the email below comes up', does: (h) => archiveOn(h, 1) },
  { keys: [']'], in: EMAIL, shift: 'any', what: 'archives, and the email above comes up', does: (h) => archiveOn(h, -1) },
  { keys: ['i'], in: KNOWN, shift: 'with', what: 'marks as read', does: (h) => change(h, { type: 'read', on: true }) },
  { keys: ['u'], in: KNOWN, shift: 'with', what: 'marks as unread', does: (h) => change(h, { type: 'read', on: false }) },
  { keys: ['s'], in: KNOWN, what: 'puts a star on, or takes it off', does: (h) => star(h) },
  { keys: ['x'], in: ROWS, what: 'ticks the row, or unticks it', does: (h) => tick(h) },
  { keys: ['*'], in: TICKING, shift: 'any', what: 'and a letter after it: ticks all rows, none, or those of one kind', does: () => {} },
  { keys: ['x'], in: ['panel', 'changing', 'reading'], what: 'nothing: no row is in sight for it', does: () => {} },
  { keys: ['l'], in: ['panel', ...KNOWN], off: 'label', what: 'opens the label picker', does: (h) => (h.unseen() ? h.unopened() : h.label()) },
  { keys: ['z'], in: ['starting', 'panel', ...KNOWN, 'empty'], what: 'takes the last change back, if there is one', does: (h) => h.core.undo() !== null },

  // ---- the panel of bundles ----
  { keys: ['ArrowLeft'], in: [...WAITING, 'list', 'empty'], shift: 'any', repeat: true, what: 'hands the keys to the panel', does: (h) => toPanel(h) },
  { keys: ['j'], in: ['panel'], repeat: true, what: 'the next bundle', does: (h) => h.core.step(1) },
  { keys: ['k'], in: ['panel'], repeat: true, what: 'the bundle above', does: (h) => h.core.step(-1) },
  { keys: ['ArrowDown'], in: ['panel'], shift: 'any', repeat: true, what: 'the next bundle', does: (h) => h.core.step(1) },
  { keys: ['ArrowUp'], in: ['panel'], shift: 'any', repeat: true, what: 'the bundle above', does: (h) => h.core.step(-1) },
  { keys: ['Home'], in: ['panel'], shift: 'any', repeat: true, what: 'the first of the panel', does: (h) => h.core.step(-Infinity) },
  { keys: ['End'], in: ['panel'], shift: 'any', repeat: true, what: 'the last of the panel', does: (h) => h.core.step(Infinity) },
  { keys: ['ArrowRight', 'Enter', 'Escape'], in: ['panel'], shift: 'any', repeat: true, what: 'hands the keys back to the list', does: (h) => h.core.zone('list') },
  { keys: ['e'], in: ['panel'], off: 'archiveBundle', what: 'archives the whole bundle on screen', does: (h) => void h.core.clear({ type: 'archive' }) },
  { keys: ['d'], in: ['panel'], off: 'trashBundle', what: 'deletes the whole bundle on screen', does: (h) => void h.core.clear({ type: 'trash' }) },
  { keys: ['p'], in: ['panel'], off: 'pin', what: 'pins the bundle on screen, or unpins it', does: (h) => h.pin() },
  { keys: ['v'], in: ['list', 'panel', 'empty'], off: 'viewAll', what: "moves the ticked rows, by Gmail's own menu, or shows every conversation with the label of the pinned bundle, or the bundle again", does: (h) => (h.core.view.picked.length ? h.gmails('move') : h.core.viewAll()) },
  { keys: ['Escape'], in: ['list', 'empty'], shift: 'any', what: 'in "View all" leads back to the bundle, with no row ticked', does: (h) => h.core.leaveAll() },
  // (Turned off, the key still is Gmail's own for the ticked rows.)
  { keys: ['v'], in: ['starting'], off: 'viewAll', what: 'shows every conversation with the label of the pinned bundle', does: (h) => h.core.viewAll() },
  { keys: ['v'], in: ['list'], what: "moves the ticked rows, by Gmail's own menu", does: (h) => h.gmails('move') },
  { keys: ['b'], in: ['list'], what: "snoozes the ticked rows, or the cursor's, by Gmail's own menu", does: (h) => h.gmails('snooze') },
  { keys: ['!'], in: ['list'], shift: 'any', what: 'reports the ticked rows as spam', does: (h) => h.gmails('spam') },
  { keys: ['m'], in: ['list'], what: 'mutes the ticked rows', does: (h) => h.gmails('mute') },
  { keys: ['t'], in: ['list'], shift: 'with', what: 'adds the ticked rows to Tasks', does: (h) => h.gmails('tasks') },
  { keys: ['.'], in: ['list'], what: "opens the toolbar's More", does: (h) => h.gmails('more') },
  { keys: ['+', '='], in: ['list'], shift: 'any', what: 'marks the ticked rows as important', does: (h) => h.gmails('key:=') },
  { keys: ['-'], in: ['list'], shift: 'any', what: 'marks the ticked rows as not important', does: (h) => h.gmails('key:-') },
  { keys: ['_'], in: ['list'], shift: 'any', what: "is Gmail's own key, for the ticked rows", does: (h) => h.gmails('key:_') },
  { keys: [','], in: ['list'], what: 'puts the keyboard on the toolbar over the list', does: (h) => h.toolbar() },
  { keys: ['u'], in: ['list'], what: 'reads the inbox afresh, as the button Refresh does', does: (h) => h.refresh() },
  { keys: ['r'], in: ['panel'], off: 'refresh', what: 'reads the inbox afresh and sorts the bundles by it', does: (h) => h.refresh() },
  { keys: ['\\'], in: ['starting', 'panel', ...KNOWN, ...THEIRS, 'gmail-panel', 'empty'], off: 'collapse', what: 'folds the panel, or unfolds it', does: (h) => h.fold() },

  // ---- the menu at the foot of the panel, and the sheet of keys ----
  { keys: ['ArrowDown'], in: ['menu'], shift: 'any', repeat: true, what: 'the next entry, after the last the first', does: (h) => h.more.step(1) },
  { keys: ['ArrowUp'], in: ['menu'], shift: 'any', repeat: true, what: 'the entry above, before the first the last', does: (h) => h.more.step(-1) },
  { keys: ['Home'], in: ['menu'], shift: 'any', what: 'the first entry', does: (h) => h.more.to(0) },
  { keys: ['End'], in: ['menu'], shift: 'any', what: 'the last entry', does: (h) => h.more.to(-1) },
  { keys: ['Enter', ' '], in: ['menu'], shift: 'any', what: 'does what the entry says', does: (h) => h.more.choose() },
  { keys: ['Escape', 'Tab'], in: ['menu'], shift: 'any', what: 'closes the menu', does: (h) => h.more.close() },
  { keys: ['?'], in: ['panel'], shift: 'any', what: 'opens the sheet of keys', does: (h) => h.more.sheet() },
  { keys: ['?', 'Escape'], in: ['sheet'], shift: 'any', what: 'closes the sheet of keys', does: (h) => h.more.close() },

  // ---- through the email that is up ----
  { keys: [' '], in: ['reading', 'reading-split'], repeat: true, what: 'a page down in the email', does: (h) => h.reading.page(1) },
  { keys: [' '], in: ['reading', 'reading-split'], shift: 'with', repeat: true, what: 'a page up in the email', does: (h) => h.reading.page(-1) },
  // (Left to the browser it would scroll our list, which is still on show, and take the cursor out of sight.)
  { keys: [' '], in: ['coming'], repeat: true, what: 'a page down in the email, where its picture stands there while Gmail is away from it; nothing where it is not up yet', does: (h) => h.reading.pageStill(1) },
  { keys: [' '], in: ['coming'], shift: 'with', repeat: true, what: 'a page up, likewise', does: (h) => h.reading.pageStill(-1) },

  // ---- beside a view of Gmail's own (Sent, a label, a search, Trash): what is there is done by Gmail's own buttons ----
  { keys: ['ArrowLeft'], in: ['gmail'], repeat: true, what: 'hands the keys to the panel', does: (h) => h.theirs.here() && toPanel(h) },
  { keys: ['ArrowDown'], in: ['gmail'], repeat: true, what: "the next row of Gmail's list, or, with none in it, the next bundle", does: (h) => below(h, 1) },
  { keys: ['ArrowUp'], in: ['gmail'], repeat: true, what: "the row above in Gmail's list, or, with none in it, the bundle above", does: (h) => below(h, -1) },
  { keys: ['ArrowRight'], in: ['gmail'], what: "opens the email under Gmail's cursor", does: (h) => h.theirs.open() },
  { keys: ['ArrowDown'], in: ['gmail-email'], repeat: true, what: "the next email, with Gmail's list beside it", does: (h) => h.theirs.move(1) },
  { keys: ['ArrowUp'], in: ['gmail-email'], repeat: true, what: "the email before, with Gmail's list beside it", does: (h) => h.theirs.move(-1) },
  { keys: ['ArrowLeft', 'Escape', 'u'], in: ['gmail-email'], what: "closes the email: Gmail's list is back that it was opened in", does: (h) => h.theirs.close() },
  { keys: ['d'], in: THEIRS, off: 'deleteRow', what: 'deletes, and does nothing where that would be for good', does: (h) => h.theirs.remove() },
  { keys: ['e'], in: ['gmail'], off: 'archiveRow', what: "archives the row under Gmail's cursor, and is Gmail's own where rows are ticked", does: (h) => h.theirs.row('archive') },
  { keys: ['#'], in: ['gmail'], shift: 'any', off: 'deleteRow', what: "deletes the row under Gmail's cursor, and is Gmail's own where rows are ticked; nothing in Trash and Spam", does: (h) => h.theirs.forGood() || h.theirs.row('trash') },
  { keys: ['#'], in: ['gmail-email', 'guest'], shift: 'any', off: 'deleteRow', what: "nothing in Trash and Spam, and Gmail's own elsewhere", does: (h) => h.theirs.forGood() },
  { keys: ['e', 'd'], in: THEIRS, shift: 'with', what: 'nothing: with Caps Lock on, Gmail would take it for the key without Shift', does: () => {} },
  { keys: ['j'], in: ['gmail-panel'], repeat: true, what: "the next bundle, in the place of Gmail's view", does: (h) => bundle(h, 1) },
  { keys: ['k'], in: ['gmail-panel'], repeat: true, what: "the bundle above, in the place of Gmail's view", does: (h) => bundle(h, -1) },
  { keys: ['ArrowDown'], in: ['gmail-panel'], shift: 'any', repeat: true, what: "the next bundle, in the place of Gmail's view", does: (h) => bundle(h, 1) },
  { keys: ['ArrowUp'], in: ['gmail-panel'], shift: 'any', repeat: true, what: "the bundle above, in the place of Gmail's view", does: (h) => bundle(h, -1) },
  { keys: ['Home'], in: ['gmail-panel'], shift: 'any', repeat: true, what: "the first of the panel, in the place of Gmail's view", does: (h) => bundle(h, -Infinity) },
  { keys: ['End'], in: ['gmail-panel'], shift: 'any', repeat: true, what: "the last of the panel, in the place of Gmail's view", does: (h) => bundle(h, Infinity) },
  { keys: ['Enter'], in: ['gmail-panel'], shift: 'any', what: "the bundle that is lit, in the place of Gmail's view, and the keys go to its list", does: (h) => lit(h, () => h.core.zone('list')) },
  { keys: ['ArrowRight', 'Escape'], in: ['gmail-panel'], shift: 'any', what: "hands the keys back to Gmail's view", does: (h) => h.core.zone('list') },
  { keys: ['e'], in: ['gmail-panel'], off: 'archiveBundle', what: 'archives the whole bundle that is lit', does: (h) => lit(h, () => h.core.clear({ type: 'archive' })) },
  { keys: ['d'], in: ['gmail-panel'], off: 'trashBundle', what: 'deletes the whole bundle that is lit', does: (h) => lit(h, () => h.core.clear({ type: 'trash' })) },
  { keys: ['p'], in: ['gmail-panel'], off: 'pin', what: 'pins the bundle that is lit, or unpins it', does: (h) => h.pin() },
  { keys: ['r'], in: ['gmail-panel'], off: 'refresh', what: "reads the inbox afresh, in the place of Gmail's view", does: (h) => lit(h, () => h.refresh()) },
  { keys: ['?'], in: ['gmail-panel'], shift: 'any', what: 'opens the sheet of keys', does: (h) => h.more.sheet() },
  { keys: ['ArrowLeft', 's', 'x', '#'], in: ['gmail-panel'], shift: 'any', what: 'nothing: the keys are with the panel', does: () => {} },
  { keys: ['e', 'd'], in: ['gmail-panel'], shift: 'with', what: 'nothing: with Caps Lock on, Gmail would take it for the key without Shift', does: () => {} },

  // ---- the first moment of a tab: our list has no rows yet ----
  { keys: ['j'], in: WAITING, repeat: true, what: 'the next row, once there are rows', does: (h) => h.later(() => h.core.move(1)) },
  { keys: ['k'], in: WAITING, repeat: true, what: 'the row above, once there are rows', does: (h) => h.later(() => h.core.move(-1)) },
  { keys: ['ArrowDown'], in: WAITING, shift: 'any', repeat: true, what: 'the next row, once there are rows', does: (h) => h.later(() => arrow(h, 1, false)) },
  { keys: ['ArrowUp'], in: WAITING, shift: 'any', repeat: true, what: 'the row above, once there are rows', does: (h) => h.later(() => arrow(h, -1, false)) },
  { keys: ['o'], in: ['starting'], what: "opens the row's email, once there are rows", does: (h) => h.later(() => h.core.open()) },
  { keys: ['Enter', 'ArrowRight'], in: ['starting'], shift: 'any', what: "opens the row's email, once there are rows", does: (h) => h.later(() => h.core.open()) },
  { keys: ['x'], in: WAITING, what: 'ticks the row, or unticks it, once there are rows', does: (h) => h.later(() => tick(h)) },
  { keys: ['e'], in: ['starting'], off: 'archiveRow', what: UNSEEN, does: (h) => h.later(null) },
  { keys: ['d'], in: ['starting'], off: 'deleteRow', what: UNSEEN, does: (h) => h.later(null) },
  { keys: ['#'], in: ['starting'], shift: 'any', off: 'deleteRow', what: UNSEEN, does: (h) => h.later(null) },
  { keys: ['i', 'u'], in: ['starting'], shift: 'with', what: UNSEEN, does: (h) => h.later(null) },
  { keys: ['s', 'y'], in: ['starting'], what: UNSEEN, does: (h) => h.later(null) },
  { keys: ['l'], in: ['starting'], off: 'label', what: UNSEEN, does: (h) => (h.later(null), h.unopened()) },
];

/** The keys go to the panel. Folded to its rail it unfolds: there would be no names to go by. */
function toPanel(h: Hands): void {
  h.unfold();
  h.core.zone('panel');
}

/** The arrows down and up in our list. In a bundle with nothing in it they go on in the panel, from that bundle. (While Home's rows are still to come they wait for those: `WAITING`.) */
function arrow(h: Hands, by: 1 | -1, again: boolean): void {
  if (h.core.view.open !== null || h.core.rows().length) return h.reading.step(by, again);
  toPanel(h);
  h.core.step(by);
}

/** The arrows down and up beside a view of Gmail's own: its cursor goes on, or, from a list with nothing in it, the panel does. */
function below(h: Hands, by: 1 | -1): boolean {
  if (!h.theirs.here()) return false;
  if (!h.theirs.empty()) return h.theirs.move(by);
  toPanel(h);
  bundle(h, by);
  return true;
}

/** With the keys in the panel beside a view of Gmail's own: the bundle that is lit there comes on screen in its place, and then `fn`. */
function lit(h: Hands, fn: () => void): void {
  h.home();
  fn();
}

/** The same for the bundle `by` entries on. (At either end that is the one that was lit.) */
const bundle = (h: Hands, by: number): void => lit(h, () => h.core.step(by));

/** x: the tick of the cursor's row, on or off. */
function tick(h: Hands): void {
  const id = h.core.view.cursor;
  if (id !== null) h.core.pick(id);
}

/** s: a star for all of the mail under the keys, or, where each of it has one already, for none of it. */
function star(h: Hands): void {
  const { core } = h;
  const on = core.targets().some((id) => !core.facts(id)?.starred);
  change(h, { type: 'star', on });
}

/** The entry of a key in a mode, among those that are not turned off (`off`: the options that turn keys off). */
export function entryOf(mode: KeyMode, key: string, shift: boolean, off: readonly string[] = []): KeyEntry | undefined {
  return KEYS.find((e) => e.keys.includes(key) && e.in.includes(mode) && (e.shift === 'any' || shift === (e.shift === 'with')) && !(e.off && off.includes(e.off)));
}

/** Something of Gmail's own is in sight: a key with nothing of ours to do is about that. */
const GMAILS: readonly KeyMode[] = ['empty', 'reading', 'reading-split', ...THEIRS, 'gmail-panel'];
/** The keys are with the panel: e and d are about a whole bundle there, also where they are turned off. */
const PANELS: readonly KeyMode[] = ['panel', 'gmail-panel'];
/** Something of ours is open over the page: until it closes no key that types something is for what is behind it. */
const OVER: readonly KeyMode[] = ['menu', 'sheet'];
/** A key with nothing of ours to do stops here. Otherwise it goes on to Gmail. */
export const stops = (mode: KeyMode, key: string): boolean => (OVER.includes(mode) && key.length === 1) || (!GMAILS.includes(mode) && forList(key)) || (PANELS.includes(mode) && (key === 'd' || key === 'e'));

/** Escape is for what of Gmail's is open over the page first, wherever the keys are: the email closes with the next one. (Not where something of ours is open over it.) */
export const escapes = (mode: KeyMode): boolean => !OVER.includes(mode);
/** Whether a * and the letter after it (select.ts) are about our list. */
export const ticksRows = (mode: KeyMode): boolean => TICKING.includes(mode);
/** Whether g and what follows it can lead anywhere: not while something of ours is open over the page. */
export const goesFrom = (mode: KeyMode): boolean => !OVER.includes(mode);
/** A key right after a g (goTo.ts) goes on to Gmail: a place from everywhere, a letter that leads nowhere only to a view of Gmail's own, and Escape like any key with nothing of ours to do. */
export const goesOn = (mode: KeyMode, after: AfterG, key: string): boolean => (after === 'over' ? !stops(mode, key) : after !== 'nowhere' || mode === 'empty' || THEIRS.includes(mode));
