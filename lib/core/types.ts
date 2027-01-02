/**
 * The core: what Tidings knows about the mail and what it has asked Gmail to
 * do.
 *
 * Everything under lib/core is plain TypeScript: no DOM, no timers, no
 * clock. It runs the same in a unit test as in Gmail's tab, and "later" is
 * always an event that comes in, never a wait in here. lib/structure.test.ts
 * keeps it that way.
 */

/** Gmail's id of a conversation, as on the open email's heading (no leading #). */
export type ThreadId = string;

/**
 * What a conversation's row says. It has the fields of RowData (bundles) and
 * of RowFacts (Home sections), so the functions written for those take it.
 */
export interface Facts {
  id: ThreadId;
  inbox: boolean;
  unread: boolean;
  starred: boolean;
  /** Which star, as Gmail's has: spells it. Null when the row only says "Starred". */
  star?: string | null;
  /** Null: the row does not say. Gmail has a setting that leaves the markers out, and then no row has one (live, 2026-12-25). */
  important: boolean | null;
  attachment: boolean;
  /** User label paths. */
  labels: string[];
  labelColors: Record<string, string>;
  senders: string[];
  subject: string;
  /**
   * In Trash. Left out when not known: a row of the inbox or of a bundle
   * never is, a conversation looked up by id says which, and one that only
   * went missing from the inbox may be either.
   */
  trash?: boolean;
}

/** One change to a conversation. */
export type Op =
  | { type: 'archive' }
  | { type: 'trash' }
  /** Back to the inbox. `from` says where Gmail has to look for it. */
  | { type: 'inbox'; from: 'archive' | 'trash' }
  | { type: 'label'; label: string; on: boolean }
  | { type: 'read'; on: boolean }
  | { type: 'star'; on: boolean }
  /** Something else about this mail, which we have no name for and which moves nothing in our list (its category, important or not): only that it was made is known. */
  | { type: 'other' };

/**
 * A screen of ours: 'inbox' (all of it), 'nolabel', 'label:<path>' or 'home'.
 * Gmail's list of the same mail goes by the same key.
 */
export type ViewKey = string;
export type ListKey = ViewKey;

/**
 * Not a bundle: the named conversations themselves, looked up by id
 * wherever they are, each row saying whether it is in the inbox and whether
 * it is in Trash. For what the inbox cannot show: the labels of a
 * conversation that is no longer in it, and where a deleted one went.
 */
export const BY_ID = 'id:';
export const byId = (ids: readonly ThreadId[]): ListKey => BY_ID + ids.join(',');

/**
 * What a search of Gmail's finds, by the words a user would type: the one
 * list that is no part of the inbox. Home asks for it, for mail that is not
 * in the inbox any more and still belongs there (it has a star).
 */
export const SEARCH = 'search:';
export const searchOf = (query: string): ListKey => SEARCH + query;

export const INBOX: ListKey = 'inbox';
/** The screen a tab starts on: mail that needs doing, in the sections the user set (home.ts). No list of Gmail's. */
export const HOME: ViewKey = 'home';
export const NO_LABEL: ViewKey = 'nolabel';
export const labelView = (label: string): ViewKey => 'label:' + label;
/** The label a screen is the bundle of. None for a screen that is not one label's. */
export const labelOf = (view: ViewKey): string | null => (view.startsWith('label:') ? view.slice('label:'.length) : null);
/** "View all" of a label's bundle: every conversation with the label, wherever it is but in Trash (allMail.ts). A screen of its own, 'all:<path>'. */
const ALL = 'all:';
export const allView = (label: string): ViewKey => ALL + label;
/** The label a screen shows all mail of. None for any other screen. */
export const allOf = (view: ViewKey): string | null => (view.startsWith(ALL) ? view.slice(ALL.length) : null);
/** "Sent" of a label's bundle: every conversation with the label the user has written in (sentMail.ts). A screen of its own as well, 'sent:<path>'. */
const SENT = 'sent:';
export const sentView = (label: string): ViewKey => SENT + label;
/** The label a screen shows the sent mail of. None for any other screen. */
export const sentOf = (view: ViewKey): string | null => (view.startsWith(SENT) ? view.slice(SENT.length) : null);
/** The label of a screen that has more of it than what is in the inbox: "View all" or "Sent". None for any other. */
export const wideOf = (view: ViewKey): string | null => allOf(view) ?? sentOf(view);
/** What a screen has of the mail of its bundle. */
export type Part = 'inbox' | 'sent' | 'all';
export const partOf = (view: ViewKey): Part => (allOf(view) !== null ? 'all' : sentOf(view) !== null ? 'sent' : 'inbox');
/** The bundle a screen is about, by the key of its own screen: that of "View all" and "Sent" is the label's bundle, of any other the screen itself. */
export const bundleOf = (view: ViewKey): ViewKey => {
  const label = wideOf(view);
  return label === null ? view : labelView(label);
};

/**
 * - queued: not with Gmail yet. Taking it back costs nothing.
 * - running: Gmail is being told right now.
 * - sent: Gmail was told, exactly for `asked`.
 * - checking: Gmail could not be told, or did not say it took it: a fresh
 *   read of the inbox will tell.
 * - done / failed / cancelled: over.
 */
export type CmdState = 'queued' | 'running' | 'sent' | 'checking' | 'done' | 'failed' | 'cancelled';

/** The user pressed an Undo of Gmail's that was for one of several changes (commands.ts, `mayBeUndone`). */
export interface Perhaps {
  /** The others it may have been for. */
  others: readonly number[];
  /** Those of them Gmail had shown to be made by then. */
  made: readonly number[];
  /** When this was said (the counter of what is known of the mail): only a look since then tells. */
  at: number;
  /** It may also have been for something the user had pressed of which nothing had shown yet, and still has not. */
  open: boolean;
  /** Meanwhile a look has shown that Gmail does not have the mail as the key asked. */
  off?: true;
}

export interface Command {
  id: number;
  op: Op;
  /** The conversations it is for: fixed when the key was pressed, never read from Gmail's cursor. */
  ids: ThreadId[];
  state: CmdState;
  /** When its key was pressed (the counter's value, see Mail.now): a look at a conversation after that is news to it. */
  given: number;
  /** How many times telling Gmail was started. */
  tries: number;
  /** When telling Gmail was last started (the counter's value). */
  begun?: number;
  /** And when that was which Gmail last could not be told: a look at the conversation since then has Gmail's refusal beside it (Mail.vouched). */
  balked?: number;
  /** It went once more at once, as Gmail had gone off by itself before it was told: that is no try. */
  again?: true;
  /** How many reads of the inbox were waited for that might have shown whether Gmail had made it on an earlier try, and did not show its mail (Commands.recheck). */
  unshown?: number;
  /** Gmail was told on the last try. */
  told: boolean;
  /** Gmail was told on any try: it may have made the change, or part of it. */
  heard: boolean;
  /** The conversations Gmail was last told about: those of `ids` the change still had to change, or the part of them that went in one go. */
  asked: ThreadId[];
  /** Those Gmail was told about last, whatever was begun since: what its own Undo is for. */
  last?: ThreadId[];
  /**
   * As far as was known then, these of them were that way already as Gmail was
   * told. Gmail's own Undo puts such a one back to what it had, and that is
   * no change: whatever takes this one back goes by id. (And where the user
   * presses that Undo themselves, it is no change for these: byHand.ts.)
   */
  already?: ThreadId[];
  /** Those that were left for later when `asked` went: Gmail was not told about them then, and its answer is not about them. Some may be that way already. */
  later: ThreadId[];
  /** The command this one takes back. */
  undoes?: number;
  /** The command that takes this one back. Such a command is never tried again. */
  undoneBy?: number;
  /** The user pressed an Undo of Gmail's that was for this one or for another: until it is known for which. */
  perhaps?: Perhaps;
  /** It was for this one: it is never tried again either, and nothing is said of it. */
  takenBack?: true;
  /** Conversations Gmail has shown to be as the command left them: they are done with, whatever becomes of the rest. */
  proven: ThreadId[];
  /** Those it was given up for, where it is done for the others: they are no longer among its `ids`. */
  missed?: ThreadId[];
  /**
   * No key gave it. The user sees nothing of it: z does not take it back, and
   * no notice says when it could not be done. 'unread': mail that was unread was
   * opened behind our list, and is made unread again. 'read': the user has read
   * it, and Gmail, which did not mark it by itself, is told.
   */
  mends?: 'unread' | 'read';
  /**
   * It is for mail that came up for the user and that they went on from before
   * they had seen it (Core.unseen). Nobody waits for this: no email that is up is
   * left for it alone (lib/core/runner.ts, "Mail nobody has seen").
   */
  unseen?: true;
  /**
   * The user made it with Gmail itself (byHand.ts): Gmail has it already, and
   * is never told it from here. The number, below zero, that Gmail's side
   * gave it: Gmail's answers to it come under that, and z asks for Gmail's
   * Undo of it under that.
   */
  hand?: number;
  /** One press of theirs made this and others: they have the same number here, and are one change for z. */
  step?: number;
  /**
   * No change of ours puts it back as it was (mail that was snoozed, muted,
   * moved or reported as spam, or a change of which nobody here knows the
   * mail): only Gmail's own Undo does, for as long as that is on offer.
   */
  only?: true;
  /** And that is not on offer any more. */
  lapsed?: true;
  /**
   * Of which mail it is, was never known, and most likely it is of none: a
   * draft that was discarded, a message that was sent, a filter. Our list
   * shows nothing of it. (Not one that is known to have changed mail: 'other'.)
   */
  unnamed?: true;
  /**
   * Those of its mail that Gmail had out of the inbox already as the user
   * did it (a change of ours that is to bring it back still waits): only on
   * our screen it took them out, and what takes it back leaves them there.
   */
  out?: ThreadId[];
}

/** What a read of Gmail says about a command: this conversation is as the command left it, or not. */
export interface Evidence {
  cmd: number;
  id: ThreadId;
  ok: boolean;
}

/**
 * A change of a label that Gmail is known to have made, to one conversation,
 * by the user's own doing. For whoever writes such changes down.
 */
export interface Labelled {
  id: ThreadId;
  label: string;
  /** The label was put on, or taken off. */
  on: boolean;
  /** The labels the conversation had before. */
  before: string[];
  /** The user took an earlier change back. */
  undo: boolean;
}

/** How many conversations there are. `says`: Gmail does not count them, and this is its word for that. */
export type Total = { of: number } | { says: string };
