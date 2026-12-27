/**
 * What goes on in the mailbox while there is no tab, in random use
 * (reload.ts): what counts as somebody's word, and what as nothing.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, Op } from '../core/types';
import { mail } from '../sim/world';
import { decided, elsewhereTo, unwritten } from './reload';
import { pageStarted, type PageWorld } from './world';

const ID = 'thread-f:1';
let w: PageWorld | null = null;
afterEach(() => w?.dispose());

/** Somebody does this elsewhere to mail that is like that: whether that was their word, and how it is then. */
function after(is: Partial<Facts>, by: Op): unknown[] {
  w?.dispose();
  w = pageStarted([{ ...mail(ID), ...is }], {});
  const said = decided(w.gmail, ID, by);
  const { inbox, trash } = w.gmail.box.get(ID)!;
  return [said, inbox, !!trash];
}

describe('mail somebody does something to while there is no tab', () => {
  it('archived in the inbox, or brought back to it, is decided on', () => {
    expect(after({}, { type: 'archive' })).toEqual([true, false, false]);
    expect(after({ inbox: false, trash: true }, { type: 'inbox', from: 'trash' })).toEqual([true, true, false]);
  });

  it('in Trash cannot be archived, and archived mail not once more: nobody has decided anything', () => {
    // (Random use, 944 with two pages and more, loaded anew twice: taken for decided, what an earlier tab had left to be brought back out of Trash was not to be done any more, and was.)
    expect(after({ inbox: false, trash: true }, { type: 'archive' })).toEqual([false, false, true]);
    expect(after({ inbox: false }, { type: 'archive' })).toEqual([false, false, false]);
  });

  it('brought back a moment ago is not archived elsewhere, whichever of its notes is looked at', () => {
    // (Random use, 1143, loaded anew twice: by its note of the label it was archived elsewhere, and the next tab brought it back by the other.)
    const back: Op = { type: 'inbox', from: 'archive' };
    const notes = [{ id: ID, op: back }, { id: ID, op: { type: 'label', label: 'B', on: false } as Op }, { id: 'thread-f:2', op: { type: 'read', on: true } as Op }];
    expect([elsewhereTo(notes, ID), elsewhereTo(notes, 'thread-f:2')]).toEqual([back, { type: 'archive' }]);
  });
});

describe('an archive that is kept back as the tab goes', () => {
  it('is written down with the last message of the mail, but for mail the user has archived with Gmail itself since', () => {
    // (Random use, 1092 with two pages and more, loaded anew: e on an email that was read on, then Gmail's own Archive, and the email opened once more.)
    const box = new Map([mail('in'), mail('blank'), mail('none'), mail('out', [], { inbox: false })].map((f) => [f.id, f]));
    const notes = [{ id: 'in', op: { type: 'archive' } as Op, last: 'm1' }, { id: 'blank', op: { type: 'archive' } as Op, last: '' }, { id: 'none', op: { type: 'read', on: true } as Op, last: 'm2' }];
    expect(unwritten(['in', 'blank', 'none', 'out'], notes, box)).toEqual(['blank', 'none']);
  });
});
