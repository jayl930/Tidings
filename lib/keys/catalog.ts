/**
 * Every shortcut the extension adds, for the ? sheet and the options page.
 * Keys with an id can be turned off there (prefs.keysOff); the arrow keys
 * are how the panel works at all, so they stay.
 */
import { prefs } from '../state';

export type KeyId = 'collapse' | 'archiveBundle' | 'trashBundle' | 'viewAll' | 'archiveRow' | 'deleteRow' | 'pin' | 'refresh' | 'label';

export interface KeyInfo {
  id?: KeyId;
  keys: string[];
  what: string;
  /** Longer note for the options page. */
  note?: string;
}

export const KEYS: KeyInfo[] = [
  { keys: ['←'], what: 'Bundles panel', note: 'From Gmail’s list, or back from an open email' },
  { keys: ['↑', '↓'], what: 'Next, previous', note: 'With an email open in the right split: the next or previous email, in the same pane' },
  { keys: ['Space', '⇧Space'], what: 'Scroll the open email', note: 'Right split: a page down or up' },
  { keys: ['→'], what: 'Open', note: 'A bundle, then the email under the cursor' },
  { id: 'collapse', keys: ['\\'], what: 'Collapse panel' },
  { keys: ['⇧\\'], what: 'Bundles on/off', note: 'Same as the layers button in Gmail’s top bar. Off = plain Gmail' },
  { id: 'archiveBundle', keys: ['e'], what: 'Archive bundle', note: 'In the panel: every conversation in the bundle under the cursor, with Undo' },
  { id: 'trashBundle', keys: ['d'], what: 'Trash bundle', note: 'In the panel: every conversation in the bundle under the cursor, with Undo' },
  { id: 'viewAll', keys: ['v'], what: 'View all', note: 'In a pinned bundle: every conversation with its label, archived too. Again: back to the inbox. On an open email or ticked rows, v is Gmail’s Move to' },
  { id: 'archiveRow', keys: ['e'], what: 'Archive the row under the cursor', note: 'Gmail’s e needs a ticked row; this one doesn’t' },
  { id: 'deleteRow', keys: ['d', '#'], what: 'Delete the row under the cursor', note: 'Or the open email. Gmail’s # needs a ticked row; this one doesn’t' },
  { id: 'label', keys: ['l'], what: 'Labels', note: 'On the row under the cursor or the open email: type to find a label, Enter adds or takes it off' },
  { id: 'pin', keys: ['p'], what: 'Pin', note: 'In the panel' },
  { id: 'refresh', keys: ['r'], what: 'Refresh', note: 'In the panel. Reads every inbox page' },
];

export function keyOn(id: KeyId): boolean {
  return !prefs.peek().keysOff?.includes(id);
}
