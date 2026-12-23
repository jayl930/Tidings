/**
 * What each change does to a conversation's facts. The screen shows these
 * the moment a key is pressed; Gmail catches up through the command queue.
 */
import type { Facts, Op } from './types';

/** `f` after `op`. The very same object when the change changes nothing. */
export function applyOp(op: Op, f: Facts): Facts {
  switch (op.type) {
    case 'archive':
      return f.inbox ? { ...f, inbox: false } : f;
    case 'trash':
      return f.inbox || !f.trash ? { ...f, inbox: false, trash: true } : f;
    case 'inbox':
      return !f.inbox || f.trash ? { ...f, inbox: true, trash: false } : f;
    case 'label': {
      if (f.labels.includes(op.label) === op.on) return f;
      return { ...f, labels: op.on ? [...f.labels, op.label] : f.labels.filter((l) => l !== op.label) };
    }
    case 'read':
      return f.unread === !op.on ? f : { ...f, unread: !op.on };
    case 'star':
      return f.starred === op.on ? f : { ...f, starred: op.on, star: op.on ? (f.star ?? null) : null };
  }
}

/** Nothing for Gmail to do: the conversation is already that way. */
export const isNoop = (op: Op, f: Facts): boolean => applyOp(op, f) === f;

/**
 * What a look at a conversation, taken after Gmail was told, says about the
 * change: done (true), not done (false), or nothing at all (null) when the
 * look cannot show it. Only "in Trash" can be out of sight: a conversation
 * in the inbox is not in Trash, one looked up by itself says where it is,
 * and one that is merely missing from the inbox says neither.
 */
export function verdict(op: Op, seen: Facts): boolean | null {
  switch (op.type) {
    case 'archive':
      return !seen.inbox;
    case 'trash':
      return seen.inbox ? false : (seen.trash ?? null);
    case 'inbox':
      return seen.inbox;
    case 'label':
      return seen.labels.includes(op.label) === op.on;
    case 'read':
      return seen.unread !== op.on;
    case 'star':
      return seen.starred === op.on;
  }
}

/**
 * What of a conversation a change is about: where it is, one label, read or
 * not, the star. Two changes to the same thing: the later one decides.
 */
export function aspect(op: Op): string {
  switch (op.type) {
    case 'archive':
    case 'trash':
    case 'inbox':
      return 'place';
    case 'label':
      return 'label:' + op.label;
    case 'read':
      return 'read';
    case 'star':
      return 'star';
  }
}

/** The change that takes `op` back. */
export function inverse(op: Op): Op {
  switch (op.type) {
    case 'archive':
      return { type: 'inbox', from: 'archive' };
    case 'trash':
      return { type: 'inbox', from: 'trash' };
    case 'inbox':
      return op.from === 'trash' ? { type: 'trash' } : { type: 'archive' };
    case 'label':
      return { type: 'label', label: op.label, on: !op.on };
    case 'read':
      return { type: 'read', on: !op.on };
    case 'star':
      return { type: 'star', on: !op.on };
  }
}
