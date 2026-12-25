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
 * view of Gmail's own every key is Gmail's but the few about the panel.
 *
 * Why the keys are as they are:
 * - Our list on show: the arrows and j / k move the cursor, Enter, o and
 *   the right arrow open its email, the left arrow hands the keys to the
 *   panel of bundles, which unfolds if it is folded. So do the arrows down
 *   and up in a bundle with nothing in it, and go on from there.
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
 * - l opens the label picker for the same mail, wherever the keys are, with
 *   an email up too: Gmail does not hear of it then, or its own label menu
 *   would come up as well. From there on every key is the picker's
 *   (picker.ts), until it closes.
 * - z takes the last change back, wherever the keys are. With nothing of
 *   ours to take back it is like any other key.
 * - A letter with Shift is a key of its own: it never moves the cursor.
 * - The keys with the panel: down and j, up and k bring the next bundle
 *   and the one before on screen, Home and End the first and the last;
 *   the right arrow, Enter and Esc hand the keys back to the list.
 * - p in the panel pins the bundle on screen, below the ones pinned before
 *   it, or unpins it: it goes back to its place among the others.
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
 *   So too on the way from one email to the next, while the one before
 *   is still on show (alone on show, the arrows do nothing then: our list
 *   is not there to move in), and for as long as Gmail is on its way.
 * - Gmail's reader shows the email being read: Esc, u and the left arrow
 *   close it, j / k (and the arrows, with our list beside it) go to the
 *   next email. With an email up alone the arrows are Gmail's: they scroll it.
 * - An email the user opened by one of Gmail's own ways, not known to be in
 *   the inbox: the same three close it, and our list is there. Every other
 *   key is Gmail's, for our list has no row that it could be about.
 * - Nothing is left in the inbox: Gmail's own empty list is on show, and the
 *   keys are Gmail's but the few that need no row. z brings the last mail
 *   back, the left arrow hands the keys to the panel, \ folds it.
 */
import type { Core } from '../core/core';
import { HOME, type Op } from '../core/types';
import { targetsOf } from '../core/view';

/** What the keys go by. */
export type KeyMode =
  /** Not our screen: every key is Gmail's. */
  | 'off'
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
  /** The screen went on to another bundle by itself, and its rows have not come in yet: the user has not seen what is under the keys. */
  unseen(): boolean;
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
  /** Does it. False: there was nothing for it to do, and the key is like one that has no entry. */
  does(h: Hands): boolean | void;
}

/** The keys are about mail: every mode but the panel's, and none of Gmail's own views. */
const MAIL: readonly KeyMode[] = ['list', 'coming', 'changing', 'reading', 'reading-split'];
/** An email was asked for: it is up, or on its way. */
const EMAIL: readonly KeyMode[] = ['coming', 'changing', 'reading', 'reading-split'];
/** Our list is in sight and has the keys: there is a row that a key can be about. */
const ROWS: readonly KeyMode[] = ['list', 'coming', 'reading-split'];

/** The mail under the keys is changed, unless the user has not seen it yet. */
const change = (h: Hands, op: Op): void => void (h.unseen() || h.core.act(op, h.beside() ? 'next' : 'list'));

export const KEYS: readonly KeyEntry[] = [
  // ---- the cursor, and the email that goes with it ----
  { keys: ['j'], in: MAIL, repeat: true, what: 'the next row, or the next email', does: (h) => h.core.move(1) },
  { keys: ['k'], in: MAIL, repeat: true, what: 'the row above, or the email before', does: (h) => h.core.move(-1) },
  { keys: ['ArrowDown'], in: ROWS, shift: 'any', repeat: true, what: 'the next row, or the next email', does: (h) => arrow(h, 1) },
  { keys: ['ArrowUp'], in: ROWS, shift: 'any', repeat: true, what: 'the row above, or the email before', does: (h) => arrow(h, -1) },
  { keys: ['o'], in: ['list'], repeat: true, what: "opens the row's email", does: (h) => h.core.open() },
  { keys: ['Enter', 'ArrowRight'], in: ['list'], shift: 'any', repeat: true, what: "opens the row's email", does: (h) => h.core.open() },
  { keys: ['u'], in: [...EMAIL, 'guest'], repeat: true, what: 'closes the email', does: (h) => h.core.close() },
  { keys: ['Escape', 'ArrowLeft'], in: [...EMAIL, 'guest'], shift: 'any', repeat: true, what: 'closes the email', does: (h) => h.core.close() },

  // ---- the mail under the keys ----
  { keys: ['e'], in: MAIL, off: 'archiveRow', what: 'archives', does: (h) => change(h, { type: 'archive' }) },
  { keys: ['d'], in: MAIL, off: 'deleteRow', what: 'deletes', does: (h) => change(h, { type: 'trash' }) },
  { keys: ['#'], in: MAIL, shift: 'any', off: 'deleteRow', what: 'deletes', does: (h) => change(h, { type: 'trash' }) },
  { keys: ['e', 'd'], in: MAIL, shift: 'with', what: 'nothing: with Caps Lock on, Gmail would take it for the key without Shift', does: () => {} },
  { keys: ['i'], in: MAIL, shift: 'with', what: 'marks as read', does: (h) => change(h, { type: 'read', on: true }) },
  { keys: ['u'], in: MAIL, shift: 'with', what: 'marks as unread', does: (h) => change(h, { type: 'read', on: false }) },
  { keys: ['s'], in: MAIL, what: 'puts a star on, or takes it off', does: (h) => star(h) },
  { keys: ['x'], in: ROWS, what: 'ticks the row, or unticks it', does: (h) => tick(h) },
  { keys: ['x'], in: ['panel', 'changing', 'reading'], what: 'nothing: no row is in sight for it', does: () => {} },
  { keys: ['l'], in: ['panel', ...MAIL], off: 'label', what: 'opens the label picker', does: (h) => h.unseen() || h.label() },
  { keys: ['z'], in: ['panel', ...MAIL, 'empty'], what: 'takes the last change back, if there is one', does: (h) => h.core.undo() !== null },

  // ---- the panel of bundles ----
  { keys: ['ArrowLeft'], in: ['list', 'empty'], shift: 'any', repeat: true, what: 'hands the keys to the panel', does: (h) => toPanel(h) },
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
  { keys: ['r'], in: ['panel'], off: 'refresh', what: 'reads the inbox afresh and sorts the bundles by it', does: (h) => h.refresh() },
  { keys: ['\\'], in: ['panel', ...MAIL, 'gmail', 'guest', 'empty'], off: 'collapse', what: 'folds the panel, or unfolds it', does: (h) => h.fold() },

  // ---- the menu at the foot of the panel, and the sheet of keys ----
  { keys: ['ArrowDown'], in: ['menu'], shift: 'any', repeat: true, what: 'the next entry, after the last the first', does: (h) => h.more.step(1) },
  { keys: ['ArrowUp'], in: ['menu'], shift: 'any', repeat: true, what: 'the entry above, before the first the last', does: (h) => h.more.step(-1) },
  { keys: ['Home'], in: ['menu'], shift: 'any', what: 'the first entry', does: (h) => h.more.to(0) },
  { keys: ['End'], in: ['menu'], shift: 'any', what: 'the last entry', does: (h) => h.more.to(-1) },
  { keys: ['Enter', ' '], in: ['menu'], shift: 'any', what: 'does what the entry says', does: (h) => h.more.choose() },
  { keys: ['Escape', 'Tab'], in: ['menu'], shift: 'any', what: 'closes the menu', does: (h) => h.more.close() },
  { keys: ['?'], in: ['panel'], shift: 'any', what: 'opens the sheet of keys', does: (h) => h.more.sheet() },
  { keys: ['?', 'Escape'], in: ['sheet'], shift: 'any', what: 'closes the sheet of keys', does: (h) => h.more.close() },
];

/** The keys go to the panel. Folded to its rail it unfolds: there would be no names to go by. */
function toPanel(h: Hands): void {
  h.unfold();
  h.core.zone('panel');
}

/** The arrows down and up in our list. In a bundle with nothing in it they go on in the panel, from that bundle. (Not from Home while its rows are still to come.) */
function arrow(h: Hands, by: 1 | -1): void {
  if (h.core.view.open !== null || h.core.rows().length) return h.core.move(by);
  if (h.core.view.key === HOME && h.core.waiting) return;
  toPanel(h);
  h.core.step(by);
}

/** x: the tick of the cursor's row, on or off. */
function tick(h: Hands): void {
  const id = h.core.view.cursor;
  if (id !== null) h.core.pick(id);
}

/** s: a star for all of the mail under the keys, or, where each of it has one already, for none of it. */
function star(h: Hands): void {
  const { core } = h;
  const on = targetsOf(core.view, core.rows()).some((id) => !core.facts(id)?.starred);
  change(h, { type: 'star', on });
}

/** Keys that type something and still go on to Gmail from our list: search, compose, compose in a tab of its own (once our d is turned off), Gmail's help, a page down. */
const KEEP = new Set(['/', 'c', 'd', '?', ' ']);
/** Keys that type nothing and that Gmail's list acts on. The others (F5, Tab, Shift by itself) are never taken. */
const NAMED = new Set(['Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'Backspace', 'Delete']);
/** A key Gmail's list could act on. */
const forList = (key: string): boolean => (key.length === 1 ? !KEEP.has(key) : NAMED.has(key));

/** The entry of a key in a mode, among those that are not turned off (`off`: the options that turn keys off). */
export function entryOf(mode: KeyMode, key: string, shift: boolean, off: readonly string[] = []): KeyEntry | undefined {
  return KEYS.find((e) => e.keys.includes(key) && e.in.includes(mode) && (e.shift === 'any' || shift === (e.shift === 'with')) && !(e.off && off.includes(e.off)));
}

/** Something of Gmail's own is in sight: a key with nothing of ours to do is about that. */
const GMAILS: readonly KeyMode[] = ['empty', 'reading', 'reading-split', 'gmail', 'guest'];
/** Something of ours is open over the page: until it closes no key that types something is for what is behind it. */
const OVER: readonly KeyMode[] = ['menu', 'sheet'];
/** A key with nothing of ours to do stops here. Otherwise it goes on to Gmail. (d in the panel is about a bundle also when it is turned off.) */
export const stops = (mode: KeyMode, key: string): boolean => (OVER.includes(mode) && key.length === 1) || (!GMAILS.includes(mode) && forList(key)) || (mode === 'panel' && key === 'd');
