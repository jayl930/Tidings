import { describe, expect, it } from 'vitest';
import { applyOp, aspect, CATEGORIES, inverse, isNoop, verdict } from './ops';
import type { Facts, Op } from './types';

const f = (more: Partial<Facts> = {}): Facts => ({
  id: 't1',
  inbox: true,
  unread: true,
  starred: false,
  important: false,
  attachment: false,
  labels: ['A'],
  labelColors: {},
  senders: ['S'],
  subject: 'S',
  ...more,
});

const ops: Op[] = [
  { type: 'archive' },
  { type: 'trash' },
  { type: 'label', label: 'B', on: true },
  { type: 'label', label: 'A', on: false },
  { type: 'read', on: true },
  { type: 'star', on: true },
];

describe('applyOp', () => {
  it('archive takes a conversation out of the inbox, delete puts it in Trash', () => {
    expect(applyOp({ type: 'archive' }, f())).toMatchObject({ inbox: false });
    expect(applyOp({ type: 'trash' }, f())).toMatchObject({ inbox: false, trash: true });
    expect(applyOp({ type: 'trash' }, f({ inbox: false }))).toMatchObject({ inbox: false, trash: true });
  });

  it('back to the inbox, from the archive and from Trash', () => {
    expect(applyOp({ type: 'inbox', from: 'archive' }, f({ inbox: false }))).toMatchObject({ inbox: true, trash: false });
    expect(applyOp({ type: 'inbox', from: 'trash' }, f({ inbox: false, trash: true }))).toMatchObject({ inbox: true, trash: false });
  });

  it('labels, read and star', () => {
    expect(applyOp({ type: 'label', label: 'B', on: true }, f()).labels).toEqual(['A', 'B']);
    expect(applyOp({ type: 'label', label: 'A', on: false }, f()).labels).toEqual([]);
    expect(applyOp({ type: 'read', on: true }, f()).unread).toBe(false);
    expect(applyOp({ type: 'read', on: false }, f({ unread: false })).unread).toBe(true);
    expect(applyOp({ type: 'star', on: true }, f()).starred).toBe(true);
  });

  it("one of Gmail's categories is no label of the conversation's: nothing shows it, there is always something to tell Gmail, and no look says it was not done", () => {
    for (const label of CATEGORIES) {
      const op: Op = { type: 'label', label, on: true };
      const a = f();
      expect([applyOp(op, a) === a, isNoop(op, a), verdict(op, a), aspect(op)]).toEqual([true, false, true, 'category']);
    }
    // A label of the user's under such a name is a label like any other.
    expect([applyOp({ type: 'label', label: 'Work/Social', on: true }, f()).labels, aspect({ type: 'label', label: 'Work/Social', on: true })]).toEqual([['A', 'Work/Social'], 'label:Work/Social']);
  });

  it('gives the very same object back when nothing changes, and never changes the one it was given', () => {
    const a = f();
    const copy = structuredClone(a);
    for (const op of ops) applyOp(op, a);
    expect(a).toEqual(copy);
    expect(applyOp({ type: 'label', label: 'A', on: true }, a)).toBe(a);
    expect(applyOp({ type: 'read', on: false }, a)).toBe(a);
    expect(applyOp({ type: 'star', on: false }, a)).toBe(a);
    expect(applyOp({ type: 'inbox', from: 'archive' }, a)).toBe(a);
    expect(isNoop({ type: 'archive' }, f({ inbox: false }))).toBe(true);
    expect(isNoop({ type: 'archive' }, a)).toBe(false);
  });
});

describe('inverse', () => {
  it('takes each change back', () => {
    for (const op of ops) {
      const before = f();
      const after = applyOp(op, before);
      expect(after).not.toBe(before);
      const back = applyOp(inverse(op), after);
      expect({ ...back, trash: !!back.trash, star: back.star ?? null }).toEqual({ ...before, trash: false, star: null });
    }
  });

  it('knows where to look for a conversation it brings back', () => {
    expect(inverse({ type: 'archive' })).toEqual({ type: 'inbox', from: 'archive' });
    expect(inverse({ type: 'trash' })).toEqual({ type: 'inbox', from: 'trash' });
    expect(inverse({ type: 'inbox', from: 'trash' })).toEqual({ type: 'trash' });
    expect(inverse({ type: 'inbox', from: 'archive' })).toEqual({ type: 'archive' });
  });
});

describe('verdict', () => {
  it('a row that shows the change says done, one that does not says not done', () => {
    for (const op of ops) {
      expect(verdict(op, f())).toBe(false);
      expect(verdict(op, applyOp(op, f()))).toBe(true);
    }
  });

  it('archived is all "not in the inbox" says: whether it was deleted is not known from that', () => {
    const missing = f({ inbox: false });
    expect(verdict({ type: 'archive' }, missing)).toBe(true);
    expect(verdict({ type: 'inbox', from: 'trash' }, missing)).toBe(false);
    expect(verdict({ type: 'trash' }, missing)).toBe(null);
  });

  it('a deleted conversation is judged by a look that says where it is', () => {
    expect(verdict({ type: 'trash' }, f({ inbox: false, trash: true }))).toBe(true);
    expect(verdict({ type: 'trash' }, f({ inbox: false, trash: false }))).toBe(false);
    // In the inbox it is not in Trash, whatever else the row leaves out.
    expect(verdict({ type: 'trash' }, f())).toBe(false);
  });
});

describe('aspect', () => {
  it('archive, delete and back to the inbox are about the same thing; each label is its own', () => {
    expect(aspect({ type: 'archive' })).toBe(aspect({ type: 'trash' }));
    expect(aspect({ type: 'archive' })).toBe(aspect({ type: 'inbox', from: 'archive' }));
    expect(aspect({ type: 'label', label: 'A', on: true })).toBe(aspect({ type: 'label', label: 'A', on: false }));
    expect(aspect({ type: 'label', label: 'A', on: true })).not.toBe(aspect({ type: 'label', label: 'B', on: true }));
    expect(aspect({ type: 'read', on: true })).not.toBe(aspect({ type: 'star', on: true }));
  });
});
