/**
 * An email that is in the inbox by its own word alone, as the core has it: a
 * tab was opened on it, and no list has shown it yet. It is the email being
 * read, and where it stands among the others nobody knows.
 * (On Gmail's page: lib/screen/startPaged.test.ts.)
 */
import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Core } from './core';
import { DEFAULT_PANEL } from './panel';
import { byId, INBOX, SEARCH, type Facts } from './types';

const row = (id: string): Facts => mail(id, [], { unread: true });
/** The first page of the inbox is known, and the email `x` is up, which stands on another. */
function up() {
  const core = new Core(() => DEFAULT_PANEL);
  const rows = (ids: string, complete = false, asked = false, list = INBOX) => core.loaded(list as typeof INBOX, core.mail.tick(), ids.split(' ').map(row), complete, asked);
  rows('a b c');
  core.loaded(byId(['x']), core.mail.tick(), [{ ...row('x'), unread: false }], false);
  core.entered('x');
  const says = () => `${core.rows().join(' ')}, reads ${core.view.open}, cursor ${core.view.cursor}`;
  return { core, rows, says };
}

describe('an email whose place in the inbox is not known', () => {
  it('is the one being read, below all that is known, until a list has it', () => {
    const { core, rows, says } = up();
    expect([says(), core.view.guest]).toEqual(['a b c x, reads x, cursor x', null]);
    rows('d e');
    expect(says()).toBe('a b c d e x, reads x, cursor x');
    rows('f x g');
    expect(says()).toBe('a b c d e f x g, reads x, cursor x');
    core.move(-1);
    expect(core.view.open).toBe('f');
  });

  it('is not placed by a search: what stands next to it there need not be what stands next to it in the inbox', () => {
    const { rows, says } = up();
    rows('a x c', false, true, `${SEARCH}in:anywhere` as typeof INBOX);
    expect(says()).toBe('a b c x, reads x, cursor x');
  });

  it('has no next one and none before it, and no step is made from it by itself', () => {
    const { core, says } = up();
    expect([core.beyond(1), core.beyond(-1)]).toEqual([null, null]);
    core.move(-1);
    core.move(1);
    expect(says()).toBe('a b c x, reads x, cursor x');
  });

  it('closed, it keeps the cursor, and has its row once a page with it is read', () => {
    const { core, rows, says } = up();
    expect(core.astray, 'while it is read').toBeNull();
    core.close();
    expect([says(), core.astray]).toEqual(['a b c x, reads null, cursor x', 'read']);
    rows('d e');
    expect([says(), core.astray]).toEqual(['a b c d e x, reads null, cursor x', 'read']);
    rows('f x g');
    expect([says(), core.astray]).toEqual(['a b c d e f x g, reads null, cursor x', null]);
  });

  it('closed, it is as unknown as it was before once nothing more is to come of the inbox, or nobody waits for it: the cursor is on the first row', () => {
    for (const end of [
      ({ rows }: ReturnType<typeof up>) => rows('a b c d', true, true),
      ({ rows }: ReturnType<typeof up>) => rows('a b c d', false, true),
      ({ rows, core }: ReturnType<typeof up>) => (rows('a b c d'), core.giveUp()),
    ]) {
      const w = up();
      w.core.close();
      end(w);
      expect([w.says(), w.core.astray, w.core.facts('x')?.inbox ?? false]).toEqual(['a b c d, reads null, cursor a', null, false]);
    }
    // (A read that was cut short before it saw anything is made again.)
    const { core, says } = up();
    core.close();
    core.loaded(INBOX, core.mail.tick(), [], false, true);
    expect(says()).toBe('a b c x, reads null, cursor x');
  });

  it('gone from the list, the row that took its place by the inbox as it was noted has the cursor', () => {
    const note = (ids: string) => ids.split(' ').map((id) => ({ id, labels: [], unread: false, labelColors: {} }));
    // (The one below it. Of the last one the one above. With none from below it there yet, or not in the note: the first.)
    for (const [ids, on] of [['a b x c', 'c'], ['a b c x', 'c'], ['a b x y c', 'c'], ['a b c x y', 'a'], ['a b c', 'a']] as const) {
      const core = new Core(() => DEFAULT_PANEL);
      core.takenOut = (id) => id === 'y';
      core.remember(note(ids));
      core.loaded(INBOX, core.mail.tick(), ['a', 'b', 'c'].map(row), false);
      // (Archived in the tab before, which Gmail had done by then.)
      core.entered('x');
      expect([core.view.guest, core.view.open]).toEqual(['x', null]);
      core.view.cursor = null;
      core.close();
      expect([ids, core.view.cursor]).toEqual([ids, on]);
    }
  });

  it('closed, a key about it is about that one and no other, and the user is free to go elsewhere', () => {
    const { core, says } = up();
    core.close();
    expect(core.targets()).toEqual(['x']);
    core.open();
    expect(says()).toBe('a b c x, reads x, cursor x');
    core.close();
    core.show(INBOX);
    expect([says(), core.astray]).toEqual(['a b c, reads null, cursor a', null]);
  });

  it('closed with a change to it that Gmail has yet to be told of, it is still known, and the change is made', () => {
    const { core, says } = up();
    const c = core.act({ type: 'star', on: true })!;
    core.close();
    expect([says(), core.facts('x')!.starred, core.commands.open()]).toEqual(['a b c x, reads null, cursor x', true, [c]]);
  });

  it('archived, it gives way to no other email', () => {
    const { core, says } = up();
    core.act({ type: 'archive' }, 'next');
    expect(says()).toBe('a b c, reads null, cursor a');
    core.undo();
    expect(core.rows()).toEqual(['a', 'b', 'c', 'x']);
  });

  it('another one opened from there is that one', () => {
    const { core, says } = up();
    core.point('b');
    expect(says()).toBe('a b c, reads b, cursor b');
  });

  it('gone on from, it waits for its place, and for as many rows as the user wants to go', () => {
    const { core, rows, says } = up();
    expect([core.onward(1), core.goesOnward, core.view.open]).toEqual([true, true, null]);
    core.move(1);
    rows('d x e');
    expect(says()).toBe('a b c d x e, reads null, cursor x');
    rows('f g');
    expect([says(), core.goesOnward]).toEqual(['a b c d x e f g, reads f, cursor f', false]);
  });

  it('gone on from, it comes up again where the inbox was read and tells no more, and does not where it is gone', () => {
    for (const way of [1, -1] as const) {
      const { core, rows, says } = up();
      core.onward(way);
      rows('a b c', false, true);
      expect(says(), `${way}`).toBe('a b c x, reads x, cursor x');
    }
    const { core, rows, says } = up();
    core.onward(1);
    rows('a b c d', true, true);
    expect(says()).toBe('a b c d, reads null, cursor a');
  });

  it('closed on the way, nothing comes up any more', () => {
    const { core, rows, says } = up();
    core.onward(1);
    core.close();
    rows('a b c d x e', true, true);
    expect([says(), core.goesOnward]).toEqual(['a b c d x e, reads null, cursor x', false]);
  });
});

describe('an email whose place in the inbox is not known, where the inbox was noted the last time', () => {
  const noted = (ids: string) => ids.split(' ').map((id) => ({ id, unread: true, labels: [], labelColors: {} }));

  it('has the next one and the one before it that it had then, and no list is read for them', () => {
    const { core, says } = up();
    core.remember(noted('a b c w x y z'));
    expect([core.beyond(1), core.beyond(-1), core.onward(1), core.onward(-1)]).toEqual(['y', 'w', false, false]);
    core.move(1);
    expect([says(), core.facts('x')]).toEqual(['a b c y, reads y, cursor y', undefined]);
    core.move(1);
    core.move(-1);
    expect(says()).toBe('a b c y, reads y, cursor y');
    core.move(-1);
    core.move(-1);
    expect(says()).toBe('a b c w, reads w, cursor w');
  });

  it('passes over what a page has shown since, but for the last row of those: that one is before it', () => {
    const { core, rows, says } = up();
    core.remember(noted('a b c w x y z'));
    rows('y w');
    expect([core.beyond(1), core.beyond(-1)]).toEqual(['z', 'w']);
    core.move(-1);
    expect(says()).toBe('a b c y w, reads w, cursor w');
    // It goes by where they stand now, not by where they stood in the note.
    const other = up().core;
    other.remember(noted('a c b x y'));
    expect(other.beyond(-1)).toBe('c');
    const third = up().core;
    third.remember(noted('a b x c y'));
    expect(third.beyond(1)).toBe('y');
  });

  it('has none at the end of the note, in a note without it, by more than one row, and on another list', () => {
    const { core } = up();
    core.remember(noted('a b c w x'));
    expect([core.beyond(1), core.onward(1)]).toEqual([null, true]);
    const other = up().core;
    other.remember(noted('a b c w y'));
    expect([other.beyond(1), other.beyond(-1)]).toEqual([null, null]);
    const far = up().core;
    far.remember(noted('a b c w x y z'));
    expect([far.beyond(2), far.beyond(-Infinity)]).toEqual([null, null]);
  });

  it('takes the place it has once a list shows it, and so does the one gone on to', () => {
    const { core, rows, says } = up();
    core.remember(noted('a b c w x y z'));
    core.move(1);
    rows('d w x y z');
    expect(says()).toBe('a b c d w x y z, reads y, cursor y');
  });

  it('archived, it gives way to the one that stood below it, or above the last one', () => {
    const { core, says } = up();
    core.remember(noted('a b c w x y z'));
    core.act({ type: 'archive' }, 'next');
    expect([says(), core.astray]).toEqual(['a b c y, reads y, cursor y', null]);
    core.undo();
    expect([core.view.open, core.facts('x')!.inbox]).toEqual(['y', true]);
    const last = up();
    last.core.remember(noted('a b c w x'));
    last.core.act({ type: 'trash' }, 'next');
    expect(last.says()).toBe('a b c w, reads w, cursor w');
  });

  it('archived with the list to come back, or after it was closed: that one has the cursor, and nobody has seen it yet', () => {
    for (const closed of [false, true]) {
      const { core, rows, says } = up();
      core.remember(noted('a b c w x y z'));
      if (closed) core.close();
      core.act({ type: 'archive' }, closed ? 'next' : 'list');
      expect([says(), core.astray], `${closed}`).toEqual(['a b c y, reads null, cursor y', 'next']);
      rows('d w x y z');
      expect([core.view.cursor, core.astray], `${closed}`).toEqual(['y', null]);
    }
  });

  it('was in the inbox by the note, which is said only of what this tab does not know', () => {
    const { core } = up();
    core.remember(noted('a b c w x y z'));
    expect([core.noted('w'), core.noted('x'), core.noted('q')]).toEqual([expect.objectContaining({ id: 'w', inbox: true, unread: true }), null, null]);
  });
});
