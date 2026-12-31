/**
 * Every key that is ours, as the options page and the sheet of keys in the
 * panel list them. A key goes in when it works in the list, in the panel or
 * beside an open email (more.test.ts holds this list against the table of
 * keys; Shift+\ is the switch's own: lib/app/onOff.ts). Those with an option
 * can be turned off on that page (prefs.keysOff); the arrow keys are how the
 * panel works at all, so they stay.
 */
import type { SheetRow } from '../widgets/more';
import type { KeyOption } from './keyTable';

export interface OurKey extends SheetRow {
  /** The option that turns it off. */
  off?: KeyOption;
  /** Longer note for the options page. */
  note?: string;
}

export const OURS: readonly OurKey[] = [
  { keys: ['←'], what: 'Bundles panel', note: 'From Gmail’s list. From an open email: back to the list' },
  { keys: ['↑', '↓'], what: 'Next, previous', note: 'With an email open in the right split: the next or previous email, in the same pane' },
  { keys: ['Space', '⇧Space'], what: 'Scroll the open email', note: 'Right split: a page down or up' },
  { keys: ['→'], what: 'Open', note: 'A bundle, then the email under the cursor' },
  { off: 'collapse', keys: ['\\'], what: 'Collapse panel' },
  { keys: ['⇧\\'], what: 'Bundles on/off', note: 'Same as the layers button in Gmail’s top bar. Off = plain Gmail' },
  { off: 'archiveBundle', keys: ['e'], what: 'Archive bundle', note: 'In the panel: every conversation in the bundle under the cursor, with Undo' },
  { off: 'trashBundle', keys: ['d'], what: 'Trash bundle', note: 'In the panel: every conversation in the bundle under the cursor, with Undo' },
  { off: 'viewAll', keys: ['v'], what: 'View all', note: 'In a pinned bundle: every conversation with its label, archived too. Again: back to the bundle. On an open email or ticked rows, v is Gmail’s Move to' },
  { off: 'viewSent', keys: ['⇧v'], what: 'View sent', note: 'In a pinned bundle: the conversations with its label that you wrote in. Again: back to the bundle' },
  { off: 'archiveRow', keys: ['e'], what: 'Archive the row under the cursor', note: 'Gmail’s e needs a ticked row; this one doesn’t' },
  { off: 'deleteRow', keys: ['d', '#'], what: 'Delete the row under the cursor', note: 'Or the open email. Gmail’s # needs a ticked row; this one doesn’t' },
  { keys: ['z'], what: 'Undo', note: 'The last change' },
  { off: 'label', keys: ['l'], what: 'Labels', note: 'On the row under the cursor or the open email: type to find a label, Enter adds or takes it off' },
  { off: 'pin', keys: ['p'], what: 'Pin', note: 'In the panel' },
  { off: 'refresh', keys: ['r'], what: 'Refresh', note: 'In the panel. Asks Gmail for new mail' },
];
