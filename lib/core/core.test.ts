import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { DEFAULT_GROUPING } from './bundles';
import { Core } from './core';
import { INBOX, labelView, type Op } from './types';

const ARCHIVE: Op = { type: 'archive' };

/** A core that has seen an inbox of t1..t5, t1 and t2 and t4 labelled A. */
function core(): Core {
  const c = new Core(() => DEFAULT_GROUPING);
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
    c.act(ARCHIVE);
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

  it('ticks can only be put on rows of the list on screen', () => {
    const c = core();
    c.show(labelView('A'));
    c.pick('t3');
    expect(c.view.picked).toEqual([]);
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
    const c = new Core(() => DEFAULT_GROUPING);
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
