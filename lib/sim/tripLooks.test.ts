/** What may be looked at while an email is up, for random use (tripLooks.ts). */
import { describe, expect, it } from 'vitest';
import type { Command, Op } from '../core/types';
import { TripLooks } from './tripLooks';

const command = (op: Op, more: Partial<Command> = {}): Command => ({ id: 1, op, ids: ['a'], state: 'checking', given: 0, tries: 1, told: true, heard: true, asked: ['a'], later: [], proven: [], ...more });
const open = (...cs: Command[]) => ({ open: () => cs });
const ARCHIVE: Op = { type: 'archive' };

describe('a look at one conversation on a trip', () => {
  it('is for a change to it that Gmail was told of and never answered, or could not be told of, and that a look can tell of', () => {
    for (const told of [true, false]) expect(new TripLooks().begins(open(command(ARCHIVE, { told })), 'a')).toBeNull();
    for (const c of [command(ARCHIVE, { state: 'sent' }), command(ARCHIVE, { state: 'queued', told: false }), command(ARCHIVE, { ids: ['b'] }), command(ARCHIVE, { proven: ['a'] }), command({ type: 'star', on: true }), command({ type: 'read', on: true })]) expect(new TripLooks().begins(open(c), 'a')).toMatch(/no change to it/);
  });

  it('is made once for each, where it showed the mail', () => {
    const t = new TripLooks();
    t.begins(open(command(ARCHIVE)), 'a');
    t.ends(false);
    expect(t.begins(open(command(ARCHIVE)), 'a')).toBeNull();
    t.ends(true);
    expect(t.begins(open(command(ARCHIVE)), 'a')).toMatch(/once more/);
    expect(t.begins(open(command(ARCHIVE), command({ type: 'trash' }, { id: 2 })), 'a')).toBeNull();
  });

  it('or for what an earlier tab left to be done, as often as that takes', () => {
    const t = new TripLooks();
    t.isLeft('a');
    for (let i = 0; i < 2; i++) expect([t.begins(open(), 'a'), t.ends(true)]).toEqual([null, undefined]);
  });

  it('and Gmail goes to its list alone once for each change it never answered, whatever that is', () => {
    const t = new TripLooks();
    expect(t.toList(open(command(ARCHIVE, { state: 'queued' })))).toMatch(/there is no change/);
    expect(t.toList(open(command({ type: 'star', on: true })))).toBeNull();
    expect(t.toList(open(command({ type: 'star', on: true })))).toMatch(/already/);
  });
});
