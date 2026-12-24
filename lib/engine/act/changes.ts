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
import { byToolbar } from './reader';
import { byRow } from './row';
import { byTicks } from './several';
import type { Change } from './way';

/** A kind of change as Gmail has it: read and unread are two, each with a button of its own. */
type Kind = Op['type'] | 'unread';
const kindOf = (op: Op): Kind => (op.type === 'read' && !op.on ? 'unread' : op.type);

// (Not here yet: Delete. Gmail leaves its reader by itself after that too.)
const CHANGES: Partial<Record<Kind, Change>> = {
  archive: { row: byRow('archive'), several: byTicks('archive'), reader: byToolbar('archive'), parts: true, leaves: true },
  // (An email that is up has no "Mark as read": Gmail marks it by itself.)
  read: { row: byRow('read'), several: byTicks('read'), reader: null, parts: false, leaves: false },
  unread: { row: byRow('unread'), several: byTicks('unread'), reader: byToolbar('unread'), parts: true, leaves: false },
  // (By Gmail's label menu. A row has no button for it: one conversation is ticked like several.)
  label: { row: labelRows, several: labelRows, reader: labelReader, parts: false, leaves: false },
};

/** What is known of this kind of change. None: nothing known here makes it. */
export const changeOf = (op: Op): Change | null => CHANGES[kindOf(op)] ?? null;
