import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Core } from './core';
import { DEFAULT_PANEL } from './panel';
import { HOME, INBOX, labelView, NO_LABEL, type Op } from './types';

const ARCHIVE: Op = { type: 'archive' };

/** A core that has seen an inbox of t1..t5, t1 and t2 and t4 labelled A. */
function core(): Core {
  const c = new Core(() => DEFAULT_PANEL);
  c.observed(INBOX, c.mail.tick(), [mail('t1', ['A']), mail('t2', ['A']), mail('t3'), mail('t4', ['A']), mail('t5')], true);
  return c;
}

describe('the cursor', () => {
  it('is on the first row of a list, and moves within it', () => {
    const c = core();
    expect(c.view.cursor).toBe('t1');
    c.move(1);
    expect(c.view.cursor).toBe('t2');
    c.move(10);
    expect(c.view.cursor).toBe('t5');
    c.move(-10);
    expect(c.view.cursor).toBe('t1');
  });

  it('goes to the first row of another bundle', () => {
    const c = core();
    c.move(4);
    c.show(labelView('A'));
    expect(c.rows()).toEqual(['t1', 't2', 't4']);
    expect(c.view.cursor).toBe('t1');
  });

  it('goes to the row below when its row leaves, to the one above at the bottom, and nowhere in an empty list', () => {
    const c = core();
    c.show(labelView('A'));
    c.move(1);
    c.act(ARCHIVE);
    expect(c.view.cursor).toBe('t4');
    c.act(ARCHIVE);
    expect(c.view.cursor).toBe('t1');
    // The whole inbox, emptied: there is no row to be on, and nothing for a key to act on.
    c.show(INBOX);
    for (let i = 0; i < 3; i++) c.act(ARCHIVE);
    expect(c.rows()).toEqual([]);
    expect(c.view.cursor).toBeNull();
    expect(c.act(ARCHIVE)).toBeNull();
  });

  it('stays on its row when other rows come and go', () => {
    const c = core();
    c.move(2);
    c.observed(INBOX, c.mail.tick(), [mail('t0'), mail('t2', ['A']), mail('t3'), mail('t5')], true);
    expect(c.rows()).toEqual(['t0', 't2', 't3', 't5']);
    expect(c.view.cursor).toBe('t3');
  });

  it('is on the mail that came back after z', () => {
    const c = core();
    c.move(1);
    c.act(ARCHIVE);
    c.move(2);
    c.undo();
    expect(c.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(c.view.cursor).toBe('t2');
  });
});

describe('what a key acts on', () => {
  it('is the row under the cursor, fixed when the key is pressed', () => {
    const c = core();
    c.move(1);
    const cmd = c.act(ARCHIVE)!;
    c.move(2);
    expect(cmd.ids).toEqual(['t2']);
  });

  it('is the ticked rows when there are any, in list order, and the ticks are used up', () => {
    const c = core();
    c.pick('t4');
    c.pick('t2');
    expect(c.act(ARCHIVE)!.ids).toEqual(['t2', 't4']);
    expect(c.view.picked).toEqual([]);
    expect(c.view.cursor).toBe('t1');
  });

  it('forgets the tick of a row that left by itself', () => {
    const c = core();
    c.pick('t2');
    c.pick('t3');
    c.observed(INBOX, c.mail.tick(), [mail('t1', ['A']), mail('t3'), mail('t4', ['A']), mail('t5')], true);
    expect(c.view.picked).toEqual(['t3']);
  });

  it('is the email being read, wherever the cursor was before', () => {
    const c = core();
    c.open('t3');
    expect(c.view.cursor).toBe('t3');
    expect(c.act(ARCHIVE)!.ids).toEqual(['t3']);
  });

  it('is the email that was opened, whatever was ticked before: opening one takes the ticks off, however it is opened', () => {
    for (const open of [(c: Core) => c.open(), (c: Core) => c.open('t3'), (c: Core) => (c.open('t2'), c.pick('t4'), c.open('t3')), (c: Core) => (c.open('t2'), c.pick('t4'), c.point('t3'))]) {
      const c = core();
      c.move(2);
      c.pick('t1');
      c.pick('t5');
      open(c);
      expect([c.view.open, c.view.picked]).toEqual(['t3', []]);
      expect(c.act(ARCHIVE)!.ids).toEqual(['t3']);
    }
    // Nothing was opened: the ticks stay. So they do where only the cursor goes to another row.
    const c = core();
    c.pick('t1');
    c.open('t9');
    c.point('t2');
    expect([c.view.open, c.view.cursor, c.view.picked]).toEqual([null, 't2', ['t1']]);
  });

  it('is the rows ticked while an email is up: going on to the next email or the one before keeps them, and the email stays up', () => {
    const c = core();
    c.open('t1');
    c.pick('t2');
    c.pick('t5');
    c.move(2);
    c.move(1);
    c.move(-1);
    expect([c.view.open, c.view.picked]).toEqual(['t3', ['t2', 't5']]);
    expect(c.act(ARCHIVE)!.ids).toEqual(['t2', 't5']);
    expect([c.view.open, c.view.picked, c.rows()]).toEqual(['t3', [], ['t1', 't3', 't4']]);
  });

  it('ticks can only be put on rows of the list on screen', () => {
    const c = core();
    c.show(labelView('A'));
    c.pick('t3');
    expect(c.view.picked).toEqual([]);
  });
});

describe('a change to given conversations', () => {
  const label = (label: string, on: boolean): Op => ({ type: 'label', label, on });

  it('is about them and nothing else, whatever is ticked, open or under the cursor', () => {
    const c = core();
    c.move(1);
    c.pick('t3');
    const cmd = c.actOn(['t4', 't5'], ARCHIVE)!;
    expect(cmd.ids).toEqual(['t4', 't5']);
    expect(c.rows()).toEqual(['t1', 't2', 't3']);
    // Not about the row that is ticked, nor the one under the cursor: both are as they were.
    expect([c.view.cursor, c.view.picked]).toEqual(['t2', ['t3']]);
    c.open('t1');
    expect(c.actOn(['t3'], ARCHIVE)!.ids).toEqual(['t3']);
    expect(c.view.open).toBe('t1');
  });

  it('uses up the ticks of the conversations it is about, those it had nothing to change on too', () => {
    const c = core();
    for (const id of ['t1', 't3', 't5']) c.pick(id);
    // (t1 has the label already.)
    expect(c.actOn(['t1', 't3'], label('A', true))!.ids).toEqual(['t3']);
    expect(c.view.picked).toEqual(['t5']);
    // Nothing to change on any of them: nothing happened, and the ticks stay.
    expect(c.actOn(['t5'], label('A', false))).toBeNull();
    expect(c.view.picked).toEqual(['t5']);
  });

  it('takes the cursor and the reading along as a key does: on to the next row, to the next email, or back to the list', () => {
    const c = core();
    c.move(1);
    c.actOn(['t2', 't3'], ARCHIVE);
    expect(c.view.cursor).toBe('t4');
    c.open('t4');
    c.actOn(['t4'], ARCHIVE);
    expect(c.view.open).toBe('t5');
    const d = core();
    d.open('t2');
    d.actOn(['t2'], ARCHIVE, 'list');
    expect([d.view.open, d.view.cursor]).toEqual([null, 't3']);
    // Marked unread, the email being read closes.
    const e = new Core(() => DEFAULT_PANEL);
    e.observed(INBOX, e.mail.tick(), [mail('t1', [], { unread: false }), mail('t2')], true);
    e.open('t1');
    e.actOn(['t1'], { type: 'read', on: false });
    expect(e.view.open).toBeNull();
  });

  it('is taken back by z, a change at a time', () => {
    const c = core();
    c.actOn(['t3', 't5'], label('B', true));
    c.actOn(['t3', 't5'], label('C', true));
    c.undo();
    expect(['t3', 't5'].map((id) => c.facts(id)!.labels)).toEqual([['B'], ['B']]);
    c.undo();
    expect(['t3', 't5'].map((id) => c.facts(id)!.labels)).toEqual([[], []]);
  });

  it('is known beforehand to take one of them out of the list on screen, by the rule that makes the list', () => {
    const c = core();
    // In the whole inbox no label does.
    expect(c.takesOut(['t1', 't3'], label('A', false))).toBe(false);
    expect(c.takesOut(['t1'], ARCHIVE)).toBe(true);
    c.show(labelView('A'));
    expect(c.takesOut(['t1'], label('A', false))).toBe(true);
    expect(c.takesOut(['t1'], label('B', true))).toBe(false);
    expect(c.takesOut(['t1'], label('B', false))).toBe(false);
    // A row that is not in that list cannot leave it.
    expect(c.takesOut(['t3'], label('A', false))).toBe(false);
    c.show(NO_LABEL);
    expect(c.takesOut(['t3', 't5'], label('B', true))).toBe(true);
    // Asking changed nothing.
    expect(c.rows()).toEqual(['t3', 't5']);
  });

  it('leaves mail in a bundle that holds it by another label, and in "No label" under a label that is no bundle', () => {
    const c = new Core(() => ({ ...DEFAULT_PANEL, nested: 'parent', hidden: ['Quiet'] }));
    c.observed(INBOX, c.mail.tick(), [mail('t1', ['P/a', 'P/b']), mail('t2', ['P/a']), mail('t3')], true);
    c.show(labelView('P'));
    expect(c.takesOut(['t1'], label('P/a', false))).toBe(false);
    expect(c.takesOut(['t1', 't2'], label('P/a', false))).toBe(true);
    c.show(NO_LABEL);
    expect(c.takesOut(['t3'], label('Quiet', true))).toBe(false);
  });
});

describe('reading', () => {
  it('the next email opens when the one being read is archived, and the reader closes after the last', () => {
    const c = core();
    c.show(labelView('A'));
    c.open();
    expect(c.view.open).toBe('t1');
    c.act(ARCHIVE);
    expect(c.view.open).toBe('t2');
    c.move(1);
    expect(c.view.open).toBe('t4');
    c.act(ARCHIVE);
    expect(c.view.open).toBe('t2');
    c.act(ARCHIVE);
    expect(c.view.open).toBeNull();
    // (The bundle is empty: the next one is on screen, and none of its emails was opened for it.)
    expect(c.view.key).toBe(NO_LABEL);
    expect(c.view.cursor).toBe('t3');
  });

  it('the reading is over when the email being read is archived and the list was asked for: the cursor is on the row below', () => {
    const c = core();
    c.show(labelView('A'));
    c.open();
    c.act(ARCHIVE, 'list');
    expect(c.rows()).toEqual(['t2', 't4']);
    expect(c.view.open).toBeNull();
    expect(c.view.cursor).toBe('t2');
    // A change that leaves the email in the list: it stays up.
    c.open();
    c.act({ type: 'star', on: true }, 'list');
    expect(c.view.open).toBe('t2');
    // Another row archived by its tick: the email being read stays up.
    c.pick('t4');
    c.act(ARCHIVE, 'list');
    expect(c.rows()).toEqual(['t2']);
    expect(c.view.open).toBe('t2');
    // The last one of the bundle: the next bundle is on screen, with no email up.
    c.act(ARCHIVE, 'list');
    expect(c.view.open).toBeNull();
    expect(c.view.key).toBe(NO_LABEL);
    expect(c.view.cursor).toBe('t3');
  });

  it('z while reading brings the mail back to the list and leaves the reader where it is', () => {
    const c = core();
    c.open();
    c.act(ARCHIVE);
    c.undo();
    expect(c.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(c.view.open).toBe('t2');
    expect(c.view.cursor).toBe('t2');
  });

  it('the reader closes when the email being read is marked unread: left up, Gmail would read it again at once', () => {
    const c = new Core(() => DEFAULT_PANEL);
    c.observed(INBOX, c.mail.tick(), [mail('t1', [], { unread: false }), mail('t2', [], { unread: false })], true);
    c.open();
    c.act({ type: 'read', on: false });
    expect(c.facts('t1')!.unread).toBe(true);
    expect(c.view.open).toBeNull();
    expect(c.view.cursor).toBe('t1');
    // Another change to the email being read, or another email marked unread by its tick: the reader stays.
    c.open();
    c.act({ type: 'star', on: true });
    c.pick('t2');
    c.act({ type: 'read', on: false });
    expect(c.facts('t2')!.unread).toBe(true);
    expect(c.view.open).toBe('t1');
  });

  it('the cursor and the open email are always the same row', () => {
    const c = core();
    c.open('t2');
    c.point('t4');
    expect([c.view.cursor, c.view.open]).toEqual(['t4', 't4']);
    c.close();
    expect([c.view.cursor, c.view.open]).toEqual(['t4', null]);
  });
});

describe('the panel', () => {
  const keys = (c: Core) => c.bundles().map((b) => b.key);
  /** An inbox of two mails in A, one in B, three in C and one without a label. */
  const five = (more: Partial<typeof DEFAULT_PANEL> = {}): Core => {
    const c = new Core(() => ({ ...DEFAULT_PANEL, ...more }));
    c.loaded(INBOX, c.mail.tick(), [mail('a1', ['A']), mail('b1', ['B']), mail('c1', ['C']), mail('a2', ['A']), mail('c2', ['C']), mail('c3', ['C']), mail('n1')], true, true);
    return c;
  };

  it('lists Home first, then the bundles with their counts, and not the whole inbox', () => {
    const c = five();
    c.act({ type: 'star', on: true });
    expect(c.bundles().map((b) => [b.key, b.kind, b.total, b.unread])).toEqual([
      [HOME, 'home', 1, 1],
      [labelView('C'), 'label', 3, 3],
      [labelView('A'), 'label', 2, 2],
      [labelView('B'), 'label', 1, 1],
      [NO_LABEL, 'nolabel', 1, 1],
    ]);
    // With nothing read yet there is Home alone, with nothing on it.
    expect(new Core(() => DEFAULT_PANEL).bundles().map((b) => [b.key, b.total, b.done])).toEqual([[HOME, 0, false]]);
  });

  it('a step shows the next entry down or up, the cursor on its first row, and stops at the ends', () => {
    const c = five();
    c.show(HOME);
    c.step(1);
    expect([c.view.key, c.rows(), c.view.cursor]).toEqual([labelView('C'), ['c1', 'c2', 'c3'], 'c1']);
    c.step(2);
    expect([c.view.key, c.view.cursor]).toEqual([labelView('B'), 'b1']);
    c.step(5);
    expect(c.view.key).toBe(NO_LABEL);
    c.step(1);
    expect(c.view.key).toBe(NO_LABEL);
    c.step(-9);
    expect(c.view.key).toBe(HOME);
    c.step(-1);
    expect(c.view.key).toBe(HOME);
  });

  it('from the whole inbox, which has no entry, the first step lands on the first one', () => {
    for (const [by, key] of [[1, HOME], [-1, HOME], [2, labelView('C')]] as const) {
      const c = five();
      expect([c.view.key, c.bundles().some((b) => b.key === INBOX)]).toEqual([INBOX, false]);
      c.step(by);
      expect(c.view.key).toBe(key);
    }
  });

  it('a step from a screen the panel does not list counts from its first entry', () => {
    const c = five();
    c.show(labelView('Nothing'));
    c.step(1);
    expect(c.view.key).toBe(labelView('C'));
    c.show(labelView('Nothing'));
    c.step(-1);
    expect(c.view.key).toBe(HOME);
  });

  it('a step leaves the ticks and the email of the screen before behind', () => {
    const c = five();
    c.show(HOME);
    c.step(1);
    c.pick('c2');
    c.open('c2');
    c.step(1);
    expect([c.view.key, c.view.picked, c.view.open, c.view.cursor]).toEqual([labelView('A'), [], null, 'a1']);
    // At the end nothing changes, and what is ticked stays ticked.
    c.step(9);
    c.pick('n1');
    c.step(1);
    expect(c.view.picked).toEqual(['n1']);
  });

  it('the keys are with the list until they are sent to the panel, and whatever is done to a row brings them back', () => {
    const c = five();
    expect(c.view.zone).toBe('list');
    for (const back of [() => c.move(1), () => c.point('c1'), () => c.pick('c1'), () => c.open('c1'), () => c.zone('list'), () => c.show(labelView('A'), 'list')]) {
      c.zone('panel');
      expect(c.view.zone).toBe('panel');
      back();
      expect(c.view.zone).toBe('list');
    }
    // Going through the bundles leaves them where they are.
    c.zone('panel');
    c.step(1);
    c.show(labelView('B'));
    expect(c.view.zone).toBe('panel');
  });

  it('with the keys in the panel no email is being read', () => {
    const c = five();
    c.open('a1');
    c.zone('panel');
    expect([c.view.open, c.view.cursor]).toEqual([null, 'a1']);
  });

  it('when the bundle on screen has nothing left, the next one down comes on screen', () => {
    const c = five();
    c.show(labelView('A'));
    c.act(ARCHIVE);
    expect(c.view.key).toBe(labelView('A'));
    c.act(ARCHIVE);
    expect([c.view.key, c.view.cursor]).toEqual([labelView('B'), 'b1']);
    // The emptied bundle is no longer listed.
    expect(keys(c)).toEqual([HOME, labelView('C'), labelView('B'), NO_LABEL]);
  });

  it('at the bottom of the panel it is the nearest one above, and the whole inbox when no bundle has anything left', () => {
    const c = five({ showNoLabel: false });
    c.show(labelView('B'));
    c.act(ARCHIVE);
    expect(c.view.key).toBe(labelView('A'));
    c.pick('a1');
    c.pick('a2');
    c.act(ARCHIVE);
    expect(c.view.key).toBe(labelView('C'));
    for (let i = 0; i < 3; i++) c.act(ARCHIVE);
    expect([c.view.key, c.rows()]).toEqual([INBOX, ['n1']]);
  });

  it('a pinned bundle with nothing left stays listed, and is passed over on the way on', () => {
    const c = five({ pinned: ['B', 'A'] });
    expect(keys(c)).toEqual([HOME, labelView('B'), labelView('A'), labelView('C'), NO_LABEL]);
    c.show(labelView('A'));
    c.act(ARCHIVE);
    c.act(ARCHIVE);
    expect(c.view.key).toBe(labelView('C'));
    c.show(labelView('B'));
    c.act(ARCHIVE);
    // A is listed still, with nothing in it: the screen goes past it.
    expect(keys(c)).toContain(labelView('A'));
    expect(c.view.key).toBe(labelView('C'));
  });

  it('counts only unread mail as left when the user set it so', () => {
    const c = new Core(() => ({ ...DEFAULT_PANEL, countMode: 'unread' as const }));
    c.loaded(INBOX, c.mail.tick(), [mail('a1', ['A']), mail('b1', ['B'], { unread: false }), mail('c1', ['C'])], true, true);
    c.show(labelView('A'));
    c.act(ARCHIVE);
    // B has mail, all of it read: it does not count as having something left.
    expect(c.view.key).toBe(labelView('C'));
  });

  it('goes on as well when Gmail took the last mail out, and when the settings no longer make it a bundle', () => {
    const c = five();
    c.show(labelView('B'));
    c.observed(INBOX, c.mail.tick(), [mail('a1', ['A']), mail('c1', ['C']), mail('a2', ['A']), mail('c2', ['C']), mail('c3', ['C']), mail('n1')], true);
    expect(c.view.key).toBe(NO_LABEL);
    let hidden: string[] = [];
    const d = new Core(() => ({ ...DEFAULT_PANEL, hidden }));
    d.loaded(INBOX, d.mail.tick(), [mail('a1', ['A']), mail('b1', ['B'])], true, true);
    d.show(labelView('A'));
    hidden = ['A'];
    d.regroup();
    expect(d.view.key).toBe(labelView('B'));
  });

  it('a bundle shown with nothing in it stays on screen: nothing ran out', () => {
    const c = five({ pinned: ['Z'] });
    c.show(labelView('Z'));
    c.move(1);
    c.act({ type: 'star', on: true });
    expect([c.view.key, c.rows()]).toEqual([labelView('Z'), []]);
  });

  it('the bundles stay in the order they had when the inbox was read, whatever their counts do', () => {
    const c = five();
    expect(keys(c)).toEqual([HOME, labelView('C'), labelView('A'), labelView('B'), NO_LABEL]);
    c.show(labelView('C'));
    c.act(ARCHIVE);
    c.act(ARCHIVE);
    // C has one left now, A two: by the counts A would stand first.
    expect(keys(c)).toEqual([HOME, labelView('C'), labelView('A'), labelView('B'), NO_LABEL]);
    // Mail read later by itself (the tab was looked at again) does not sort them either.
    c.loaded(INBOX, c.mail.tick(), [mail('b2', ['B']), mail('b3', ['B']), mail('b4', ['B']), mail('a1', ['A']), mail('b1', ['B']), mail('c3', ['C']), mail('a2', ['A']), mail('n1')], true);
    expect(keys(c)).toEqual([HOME, labelView('C'), labelView('A'), labelView('B'), NO_LABEL]);
    // A bundle that is new goes in after the one it follows by the counts.
    c.loaded(INBOX, c.mail.tick(), [mail('d1', ['D']), mail('d2', ['D']), mail('d3', ['D']), mail('b2', ['B']), mail('b3', ['B']), mail('b4', ['B']), mail('a1', ['A']), mail('b1', ['B']), mail('c3', ['C']), mail('a2', ['A']), mail('n1')], true);
    expect(keys(c)).toEqual([HOME, labelView('C'), labelView('A'), labelView('B'), labelView('D'), NO_LABEL]);
  });

  it('they are sorted by their counts until the inbox was first read for the asking, and again after the user asked for it', () => {
    const c = new Core(() => DEFAULT_PANEL);
    // Gmail's first page, as it stood when the tab opened: nothing was asked for yet.
    c.observed(INBOX, c.mail.tick(), [mail('a1', ['A']), mail('b1', ['B'])], false);
    expect(keys(c)).toEqual([HOME, labelView('A'), labelView('B'), NO_LABEL].filter((k) => k !== NO_LABEL));
    c.loaded(INBOX, c.mail.tick(), [mail('a1', ['A']), mail('b1', ['B']), mail('b2', ['B'])], false);
    expect(keys(c)).toEqual([HOME, labelView('B'), labelView('A')]);
    // Another page Gmail loaded by itself: still by the counts, nothing is held yet.
    c.loaded(INBOX, c.mail.tick(), [mail('a3', ['A']), mail('a2', ['A']), mail('a1', ['A']), mail('b1', ['B']), mail('b2', ['B'])], false);
    expect(keys(c)).toEqual([HOME, labelView('A'), labelView('B')]);
    c.loaded(INBOX, c.mail.tick(), [mail('a1', ['A']), mail('b1', ['B']), mail('b2', ['B'])], true);
    expect(keys(c)).toEqual([HOME, labelView('B'), labelView('A')]);
    // The read that was asked for: from here on the order holds.
    c.loaded(INBOX, c.mail.tick(), [mail('a1', ['A']), mail('b1', ['B']), mail('b2', ['B'])], true, true);
    c.loaded(INBOX, c.mail.tick(), [mail('a3', ['A']), mail('a2', ['A']), mail('a1', ['A']), mail('b1', ['B']), mail('b2', ['B'])], true, true);
    expect(keys(c)).toEqual([HOME, labelView('B'), labelView('A')]);
    c.resort();
    expect(keys(c)).toEqual([HOME, labelView('B'), labelView('A')]);
    c.loaded(INBOX, c.mail.tick(), [mail('a3', ['A']), mail('a2', ['A']), mail('a1', ['A']), mail('b1', ['B']), mail('b2', ['B'])], true, true);
    expect(keys(c)).toEqual([HOME, labelView('A'), labelView('B')]);
  });
});

describe('a bundle cleared as a whole', () => {
  const keys = (c: Core) => c.bundles().map((b) => b.key);
  const [A, B, C] = ['A', 'B', 'C'].map(labelView) as [string, string, string];
  /** An inbox of two mails in A, one in B, three in C and two without a label: in the panel C, A, B, "No label". */
  function five(more: Partial<typeof DEFAULT_PANEL> = {}, goesOn: () => boolean = () => true): Core {
    const c = new Core(() => ({ ...DEFAULT_PANEL, ...more }), goesOn);
    c.loaded(INBOX, c.mail.tick(), [mail('a1', ['A']), mail('b1', ['B']), mail('c1', ['C']), mail('a2', ['A']), mail('c2', ['C']), mail('n1'), mail('c3', ['C']), mail('n2')], true, true);
    return c;
  }
  const TRASH: Op = { type: 'trash' };

  it('is one change to every conversation in it, whatever is ticked or under the cursor, and the next bundle is on screen with the keys where they were', () => {
    for (const zone of ['panel', 'list'] as const) {
      const c = five();
      c.show(C, 'list');
      c.move(1);
      c.pick('c3');
      c.zone(zone);
      const cmd = c.clear(ARCHIVE)!;
      expect([cmd.op, cmd.ids]).toEqual([ARCHIVE, ['c1', 'c2', 'c3']]);
      expect([c.view.key, c.view.cursor, c.view.picked, c.view.zone]).toEqual([A, 'a1', [], zone]);
      // Again and again: each time the bundle that is on screen by then, deleted too.
      expect(c.clear(TRASH)!.ids).toEqual(['a1', 'a2']);
      expect(c.view.key).toBe(B);
      expect(c.clear(ARCHIVE)!.ids).toEqual(['b1']);
      // "No label" is a bundle like the others.
      expect(c.view.key).toBe(NO_LABEL);
      expect(c.clear(ARCHIVE)!.ids).toEqual(['n1', 'n2']);
      expect([c.view.key, c.rows()]).toEqual([INBOX, []]);
    }
  });

  it('is never the whole inbox, nor a screen that is no bundle, nor one with nothing in it', () => {
    const c = five({ pinned: ['Z'] });
    expect(c.clear(ARCHIVE)).toBeNull();
    for (const key of ['home', 'something else']) {
      c.show(key);
      expect(c.clear(ARCHIVE), key).toBeNull();
    }
    c.show(labelView('Z'));
    expect(c.clear(ARCHIVE)).toBeNull();
    expect(c.view.key).toBe(labelView('Z'));
    expect(c.rows(INBOX).length).toBe(8);
  });

  it('closes the email that was read in it, and none of the next bundle comes up', () => {
    const c = five();
    c.show(A);
    c.open('a2');
    c.clear(ARCHIVE);
    expect([c.view.key, c.view.open, c.view.cursor]).toEqual([B, null, 'b1']);
  });

  it('comes back whole with one z, and is on screen again with the cursor on its first row, the keys where they are', () => {
    for (const zone of ['panel', 'list'] as const) {
      const c = five();
      c.show(C, zone);
      c.clear(ARCHIVE);
      c.undo();
      expect([c.view.key, c.rows(), c.view.cursor, c.view.zone]).toEqual([C, ['c1', 'c2', 'c3'], 'c1', zone]);
      expect(c.undo()).toBeNull();
      expect(c.view.key).toBe(C);
    }
  });

  it('bundles cleared one after the other are walked back one with each z', () => {
    const c = five();
    c.show(C, 'panel');
    for (let i = 0; i < 3; i++) c.clear(ARCHIVE);
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      c.undo();
      seen.push(`${c.view.key} ${c.view.cursor}`);
    }
    expect(seen).toEqual([`${B} b1`, `${A} a1`, `${C} c1`]);
    expect(c.rows(INBOX).length).toBe(8);
  });

  it('stands in its old place in the panel once it is back, a bundle that came later too, and with the order not set yet', () => {
    const was = [HOME, C, A, B, NO_LABEL];
    for (const key of [C, A, B]) {
      const c = five();
      expect(keys(c)).toEqual(was);
      c.show(key);
      c.clear(ARCHIVE);
      expect(keys(c)).toEqual(was.filter((k) => k !== key));
      c.undo();
      expect(keys(c)).toEqual(was);
    }
    // D was not there when the inbox was read for the asking: it went in after C, which it follows by the counts.
    const D = labelView('D');
    const c = five();
    c.news(INBOX, [mail('d1', ['D']), mail('d2', ['D'])]);
    const now = keys(c);
    expect(now.indexOf(D)).toBeGreaterThan(0);
    expect(now.at(-1)).toBe(NO_LABEL);
    c.show(D);
    c.clear(ARCHIVE);
    c.undo();
    expect([keys(c), c.view.key]).toEqual([now, D]);
    // Gmail's first page, before the inbox was ever read for the asking: by the counts.
    const e = new Core(() => DEFAULT_PANEL);
    e.observed(INBOX, e.mail.tick(), [mail('a1', ['A']), mail('a2', ['A']), mail('b1', ['B']), mail('n1')], false);
    e.show(A);
    e.clear(ARCHIVE);
    e.undo();
    expect([keys(e), e.view.key]).toEqual([[HOME, A, B, NO_LABEL], A]);
  });
});

describe('z after a change that made the screen go on', () => {
  const [A, B, C] = ['A', 'B', 'C'].map(labelView) as [string, string, string];
  function three(goesOn: () => boolean = () => true): Core {
    const c = new Core(() => DEFAULT_PANEL, goesOn);
    c.loaded(INBOX, c.mail.tick(), [mail('a1', ['A']), mail('a2', ['A']), mail('b1', ['B']), mail('b2', ['B']), mail('c1', ['C'])], true, true);
    return c;
  }

  it('goes back to the bundle whose last row it was, that row under the cursor, whatever the change was', () => {
    const last: ((c: Core) => void)[] = [
      (c) => (c.act(ARCHIVE), c.act(ARCHIVE)),
      (c) => (c.act({ type: 'trash' }), c.act({ type: 'trash' }, 'list')),
      (c) => (c.open(), c.act(ARCHIVE), c.act(ARCHIVE)),
      (c) => (c.act(ARCHIVE), c.act({ type: 'label', label: 'A', on: false })),
    ];
    for (const empty of last) {
      const c = three();
      c.show(A);
      empty(c);
      expect(c.view.key).toBe(B);
      c.move(1);
      c.undo();
      expect([c.view.key, c.rows(), c.view.cursor]).toEqual([A, ['a2'], 'a2']);
      // The change before that one did not make the screen go anywhere.
      c.undo();
      expect([c.view.key, c.rows(), c.view.cursor]).toEqual([A, ['a1', 'a2'], 'a1']);
    }
  });

  it('goes back from the whole inbox too, where the screen is once no bundle has anything left: no entry is marked there, and a step down lands on Home', () => {
    // An inbox that is empty then, and one that holds nothing the panel lists.
    for (const rest of [[], [mail('n1')]]) {
      const c = new Core(() => ({ ...DEFAULT_PANEL, showNoLabel: false }));
      c.loaded(INBOX, c.mail.tick(), [mail('a1', ['A']), mail('a2', ['A']), ...rest], true, true);
      c.show(A, 'panel');
      c.clear(ARCHIVE);
      expect([c.view.key, c.rows(), c.view.zone, c.bundles().map((b) => b.key)]).toEqual([INBOX, rest.map((f) => f.id), 'panel', [HOME]]);
      c.undo();
      expect([c.view.key, c.rows(), c.view.zone]).toEqual([A, ['a1', 'a2'], 'panel']);
      c.clear(ARCHIVE);
      c.step(1);
      expect([c.view.key, c.view.zone]).toEqual([HOME, 'panel']);
    }
  });

  it('stays where the user went, or where they changed something else, and takes the change back all the same', () => {
    const since: [string, (c: Core) => void, string][] = [
      ['another bundle picked', (c) => c.show(C), C],
      ['the same one, clicked', (c) => c.show(B, 'list'), B],
      ['there and back', (c) => (c.show(C), c.show(B)), B],
      ['a step in the panel', (c) => c.step(1), C],
      ['a step in the panel and one back', (c) => (c.step(1), c.step(-1)), B],
      ['a row of the next one archived and taken back', (c) => (c.act(ARCHIVE), c.undo()), B],
      ['a star put on and taken off again', (c) => (c.act({ type: 'star', on: true }), c.undo()), B],
      ['an email being read', (c) => c.open(), B],
      ['rows ticked', (c) => c.pick('b2'), B],
    ];
    for (const [what, more, at] of since) {
      const c = three();
      c.show(A);
      c.clear(ARCHIVE);
      expect(c.view.key).toBe(B);
      more(c);
      const { open, picked } = c.view;
      c.undo();
      expect([c.view.key, c.rows(A)], what).toEqual([at, ['a1', 'a2']]);
      expect([c.view.open, c.view.picked], what).toEqual([open, picked]);
    }
    // What is no going about something else: the cursor moved, the keys taken to the panel, an email read and closed again, new mail.
    for (const still of [(c: Core) => c.move(1), (c: Core) => c.zone('panel'), (c: Core) => (c.open(), c.close()), (c: Core) => c.news(INBOX, [mail('b9', ['B'])])]) {
      const c = three();
      c.show(A);
      c.clear(ARCHIVE);
      still(c);
      c.undo();
      expect(c.view.key).toBe(A);
    }
  });

  it('goes back also where Gmail took the last mail out of the next bundle meanwhile, and stays where none of the mail is back', () => {
    const c = three();
    c.show(A);
    c.clear(ARCHIVE);
    c.left(['b1', 'b2']);
    expect(c.view.key).toBe(C);
    c.undo();
    expect(c.view.key).toBe(A);
    // The mail that was cleared is no bundle's any more by then.
    let hidden: string[] = [];
    const d = new Core(() => ({ ...DEFAULT_PANEL, hidden }));
    d.loaded(INBOX, d.mail.tick(), [mail('a1', ['A']), mail('b1', ['B'])], true, true);
    d.show(A);
    d.clear(ARCHIVE);
    hidden = ['A'];
    d.regroup();
    d.undo();
    expect(d.view.key).toBe(B);
  });

  it('says of itself where the screen went, whether it was all of a bundle, and whether it was the way back', () => {
    const c = three();
    expect(c.passage).toBeNull();
    c.show(A);
    c.act(ARCHIVE);
    // A bundle that is picked is no going on, and neither is a row that leaves others behind.
    expect(c.passage).toBeNull();
    c.act(ARCHIVE);
    const first = c.passage;
    expect(first).toEqual({ from: A, to: B, whole: false, back: false });
    c.clear(ARCHIVE);
    expect(c.passage).toEqual({ from: B, to: C, whole: true, back: false });
    c.undo();
    const back = c.passage;
    expect(back).toEqual({ from: C, to: B, whole: true, back: true });
    // Whatever happens next that is none is not a new one.
    c.move(1);
    c.act({ type: 'star', on: true });
    expect(c.passage).toBe(back);
    c.left(['b1', 'b2']);
    expect(c.passage).toEqual({ from: B, to: C, whole: false, back: false });
  });

  it('is said before anybody hears of the change', () => {
    const c = three();
    const seen: unknown[] = [];
    c.show(A);
    c.watch(() => seen.push(`${c.view.key} ${c.passage?.from}`));
    c.clear(ARCHIVE);
    expect(seen).toEqual([`${B} ${A}`]);
  });
});

describe('with going on to the next bundle turned off', () => {
  const A = labelView('A');
  /** Two mails in A, one of B. */
  function stays(settings: Partial<typeof DEFAULT_PANEL> = {}): Core {
    const c = new Core(() => ({ ...DEFAULT_PANEL, ...settings }), () => false);
    c.loaded(INBOX, c.mail.tick(), [mail('a1', ['A']), mail('a2', ['A']), mail('b1', ['B'])], true, true);
    c.show(A);
    return c;
  }

  it('the screen stays on the emptied bundle, whichever way it got empty, and z brings the rows back into it', () => {
    const empty: ((c: Core) => void)[] = [(c) => void c.clear(ARCHIVE), (c) => (c.act(ARCHIVE), c.act(ARCHIVE)), (c) => (c.open(), c.act(ARCHIVE), c.act(ARCHIVE)), (c) => c.left(['a1', 'a2'])];
    empty.forEach((by, i) => {
      const c = stays();
      by(c);
      expect([c.view.key, c.rows(), c.view.cursor, c.view.open]).toEqual([A, [], null, null]);
      // Nothing is left for the key to be about.
      expect(c.clear(ARCHIVE)).toBeNull();
      if (i === empty.length - 1) return;
      c.undo();
      expect([c.view.key, c.view.cursor]).toEqual([A, c.rows()[0]]);
      expect(c.rows()).toContain('a2');
      expect(c.passage).toEqual({ from: A, to: A, whole: i === 0, back: true });
    });
  });

  it('goes by what is set at that moment', () => {
    let on = false;
    const c = new Core(() => DEFAULT_PANEL, () => on);
    c.loaded(INBOX, c.mail.tick(), [mail('a1', ['A']), mail('b1', ['B']), mail('c1', ['C'])], true, true);
    c.show(A);
    c.clear(ARCHIVE);
    expect(c.view.key).toBe(A);
    on = true;
    c.show(labelView('B'));
    c.clear(ARCHIVE);
    expect(c.view.key).toBe(labelView('C'));
  });
});

describe('watchers', () => {
  it('hear of every change, and stop when asked to', () => {
    const c = core();
    let n = 0;
    const stop = c.watch(() => n++);
    c.move(1);
    c.act(ARCHIVE);
    expect(n).toBe(2);
    stop();
    c.move(1);
    expect(n).toBe(2);
  });

  it('failures are handed out once', () => {
    const c = core();
    const cmd = c.act(ARCHIVE)!;
    c.commands.failures.push(cmd);
    expect(c.failures()).toEqual([cmd]);
    expect(c.failures()).toEqual([]);
  });
});
