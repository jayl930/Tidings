/**
 * The one table of the changes that can be made to mail: for each kind,
 * how it is made with Gmail (which button of Gmail's does it in a row, in
 * the list's toolbar, in the reader's), and what Gmail does of itself then.
 *
 * A new kind of change is one more line here. Where a button of Gmail's
 * makes it, that is all, with the button's marks in ../dom.ts. Where it
 * takes more (a menu, a star), its ways are a file of their own beside this
 * one, named in its line. A kind with no line is refused.
 */
import type { Op } from '../../core/types';
import { labelReader, labelRows } from './label';
import { byItself, byToolbar } from './reader';
import { byRow } from './row';
import { byTicks } from './several';
import { inReader, putOn, takeOff } from './star';
import type { Change } from './way';

/** A kind of change as Gmail has it: read and unread are two, each with a button of its own, and so are a star put on and one taken off. */
type Kind = Op['type'] | 'unread' | 'unstar';
function kindOf(op: Op): Kind {
  if (op.type === 'read' && !op.on) return 'unread';
  if (op.type === 'star' && !op.on) return 'unstar';
  return op.type;
}

const CHANGES: Partial<Record<Kind, Change>> = {
  archive: { row: byRow('archive'), several: byTicks('archive'), reader: byToolbar('archive'), parts: true, leaves: true, gone: true },
  // (To Gmail's Trash, where its Undo and its Trash view bring it back from. Nothing here deletes mail for good.)
  trash: { row: byRow('trash'), several: byTicks('trash'), reader: byToolbar('trash'), parts: true, leaves: true, gone: true },
  // (No row and no toolbar over a list has it, and neither has the reader an email of the inbox is read in: it is there only for one that was opened by its id.)
  inbox: { row: null, several: null, reader: byToolbar('inbox'), parts: true, leaves: false },
  // (An email that is up has no "Mark as read": Gmail marks it by itself. One with no row at hand is opened by its id for that.)
  read: { row: byRow('read'), several: byTicks('read'), reader: byItself, parts: false, leaves: false },
  unread: { row: byRow('unread'), several: byTicks('unread'), reader: byToolbar('unread'), parts: true, leaves: false },
  // (Gmail gives no notice for a star.)
  star: { row: putOn, several: putOn, reader: inReader, parts: false, leaves: false, quiet: true },
  unstar: { row: takeOff, several: takeOff, reader: inReader, parts: false, leaves: false, quiet: true },
  // (By Gmail's label menu. A row has no button for it: one conversation is ticked like several.)
  label: { row: labelRows, several: labelRows, reader: labelReader, parts: false, leaves: false },
};

/** What is known of this kind of change. None: nothing known here makes it. */
export const changeOf = (op: Op): Change | null => CHANGES[kindOf(op)] ?? null;

/**
 * It has a way in the reader an email of the inbox is read in. (Move to
 * Inbox is there only for one that was opened by its id. And an email the
 * user has up is marked as read by Gmail when it is: where they ask for it
 * all the same, its row is what can be told.)
 */
export const inTheReader = (op: Op): boolean => op.type !== 'inbox' && !(op.type === 'read' && op.on) && !!changeOf(op)?.reader;
