/**
 * The panel of a tab that has yet to read the inbox: it lists it as it was
 * the last time (lastInbox.ts). In the app, with the note itself:
 * lib/app/lastInbox.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Core } from './core';
import type { Noted } from './lastInbox';
import { DEFAULT_PANEL, type PanelSettings } from './panel';
import { HOME, INBOX, labelView, type Facts } from './types';

const noted = (id: string, labels: string[] = [], unread = false): Noted => ({ id, labels, unread, labelColors: {} });
/** The last time: B with three, A with two, C with one. */
const LAST = [noted('t1', ['A']), noted('t2', ['B'], true), noted('t3', ['B']), noted('t4', ['C']), noted('t5', ['A']), noted('t6', ['B']), noted('t7')];
/** Now: a new one in D and one more in A came in, one of B is gone, one of C was read. */
const NOW: Facts[] = [mail('n1', ['D']), mail('n2', ['A']), mail('t1', ['A']), mail('t2', ['B'], { unread: false }), mail('t3', ['B'], { unread: false }), mail('t4', ['C'], { unread: false }), mail('t5', ['A']), mail('t7')];

function start(settings: Partial<PanelSettings> = {}) {
  const c = new Core(() => ({ ...DEFAULT_PANEL, ...settings }));
  /** A page of the inbox comes in, or all of it. */
  const reads = (rows: readonly Facts[], whole = false, asked = whole) => c.loaded(INBOX, c.mail.tick(), rows, whole, asked);
  /** The panel without Home: each bundle with its count, and a star where something is unread. */
  const panel = (): string => c.bundles().filter((b) => b.kind !== 'home').map((b) => `${b.name}${b.total}${b.unread ? '*' : ''}`).join(' ');
  return { c, reads, panel };
}

describe('the panel before the inbox was read', () => {
  it('lists it as it was the last time, whatever pages come in, and is put right in one step', () => {
    const { c, reads, panel } = start();
    c.remember(LAST);
    const was = 'B3* A2 C1 No label1';
    expect([panel(), c.inbox().total, c.inbox().unread, c.resorting]).toEqual([was, 7, 1, true]);
    const seen = new Set<string>();
    c.watch(() => seen.add(panel()));
    reads(NOW.slice(0, 4));
    reads(NOW.slice(4, 6));
    expect([...seen]).toEqual([was]);
    reads(NOW, true);
    expect([...seen]).toHaveLength(2);
    // The order of the last time stays, also where the counts say another now, and what is new goes in where it belongs.
    expect(panel()).toBe('B2 A3* D1* C1 No label1*');
    expect([c.inbox().total, c.resorting, c.remembers]).toEqual([8, false, false]);
  });

  it('shows no row by it, and changes no mail by it', () => {
    const { c, reads } = start();
    c.remember(LAST);
    expect([c.rows(INBOX), c.rows(labelView('B')), c.facts('t2')]).toEqual([[], [], undefined]);
    c.show(labelView('B'));
    expect([c.view.cursor, c.act({ type: 'archive' }), c.clear({ type: 'archive' })]).toEqual([null, null, null]);
    reads(NOW.slice(0, 4));
    expect(c.clear({ type: 'archive' })?.ids).toEqual(['t2']);
  });

  it('shows at once what the user does: a count goes down, and a bundle that is emptied goes, but nothing else moves', () => {
    const { c, reads, panel } = start();
    c.remember(LAST);
    reads(NOW.slice(0, 7));
    c.open('t2');
    c.close();
    // (Read by being opened, as Gmail does it: the core heard that it is read.)
    expect(panel()).toBe('B3 A2 C1 No label1');
    c.show(labelView('C'));
    c.act({ type: 'archive' });
    expect(panel()).toBe('B3 A2 No label1');
    c.undo();
    expect(panel()).toBe('B3 A2 C1 No label1');
    c.show(labelView('B'));
    c.act({ type: 'archive' });
    expect(panel()).toBe('B2 A2 C1 No label1');
    c.show(INBOX);
    c.actOn(['t4'], { type: 'label', label: 'E', on: true });
    expect(panel()).toBe('B2 A2 C1 E1 No label1');
  });

  it('lists the bundle on screen with its rows, whatever was noted of it', () => {
    const { c, reads, panel } = start();
    c.remember([noted('t1', ['A']), noted('t4', ['C'])]);
    reads([mail('n3', ['C']), mail('t1', ['A']), mail('t4', ['C'])]);
    c.show(labelView('C'));
    c.actOn(['t4'], { type: 'archive' });
    expect([c.rows(), panel()]).toEqual([['n3'], 'A1 C1*']);
  });

  it('leaves a bundle there that it listed already by rows that came before the note', () => {
    const { c, reads, panel } = start();
    reads(NOW.slice(0, 3));
    expect(panel()).toBe('A2* D1*');
    c.remember(LAST);
    expect(panel()).toBe('B3* D1* A2 C1 No label1');
    reads(NOW, true);
    expect(panel()).toBe('B2 A3* D1* C1 No label1*');
  });

  it('steps taken before it lists anything are made as soon as it does, one after the other, unless the user has gone somewhere else', () => {
    const steps = (by: readonly number[], then: (c: Core) => void = () => {}): string => {
      const { c } = start();
      let due = true;
      c.noteDue = () => due;
      c.show(HOME, 'panel');
      expect(c.stepped(4)).toBeNull();
      for (const n of by) c.step(n);
      expect(c.view.key).toBe(HOME);
      const at = c.stepped(4);
      then(c);
      due = false;
      c.remember(LAST);
      return `${at} ${c.view.key}`;
    };
    expect(steps([1, 1])).toBe('2 label:A');
    expect(steps([-1, 1])).toBe('1 label:B');
    expect(steps([Infinity, -1])).toBe('3 label:C');
    expect(steps([1, 1], (c) => c.show(labelView('C')))).toBe('2 label:C');
    // With the whole inbox on screen the first step leads to the first entry.
    const { c } = start();
    c.step(1);
    expect(c.stepped(4)).toBe(0);
    c.remember(LAST);
    expect(c.view.key).toBe(HOME);
    // And with nothing in the inbox at all there is nothing to wait for.
    const none = start();
    none.c.step(1);
    none.reads([], true);
    expect(none.c.view.key).toBe(HOME);
  });

  it('sorts by the counts of now where the user asks for a refresh', () => {
    const { c, reads, panel } = start();
    c.remember(LAST);
    c.resort();
    reads(NOW, true);
    expect(panel()).toBe('A3* D1* B2 C1 No label1*');
  });

  it('goes by the user\'s settings and pins', () => {
    const set: Partial<PanelSettings> = { pinned: ['C'], hidden: [] };
    const { c, panel } = start(set);
    c.remember(LAST);
    expect(panel()).toBe('C1 B3* A2 No label1');
  });

  it('stands while the reading is cut short for an email that is opened, and is over where there is no more to be read', () => {
    const { c, reads, panel } = start();
    c.remember(LAST);
    reads(NOW.slice(0, 4), false, true);
    expect([panel(), c.readThrough]).toEqual(['B3* A2 C1 No label1', false]);
    c.loaded(INBOX, c.mail.tick(), NOW.slice(0, 6), false, true, undefined, { total: 900, size: 100 });
    expect([panel(), c.readThrough]).toEqual(['B2 A2* D1* C1', true]);
  });

  it('is of no use any more once the inbox was read, nor where nothing was noted', () => {
    const { c, reads, panel } = start();
    c.remember([]);
    expect(c.remembers).toBe(false);
    reads(NOW, true);
    const is = panel();
    c.remember(LAST);
    expect([panel(), c.remembers]).toEqual([is, false]);
  });
});
