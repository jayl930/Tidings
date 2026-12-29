/**
 * Two and more tabs of one browser, with one mailbox: what Gmail was not told
 * of in one of them is that tab's to do as long as it is there, and once it
 * is gone it is done by one of the others, once (lib/app/owedNotes.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { ALONE, owedIn, owedNotesIn, storeOf } from '../fakepage/neighbours';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { OLD_MS, OWED_KEY, OwedNotes, type Owing } from './owedNotes';
import { GRACE_MS } from './tabs';

const t = (n: number): ThreadId => 'thread-f:' + n;
const MAILS: Facts[] = [6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? ['Work'] : []));
const ALL = '6 5 4 3 2 1';

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
function tab(o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(o.beside ? [] : MAILS, { split: true, quirks: { bySelf: 0 }, ...o });
  worlds.push(w);
  return w;
}
/** The user closes it. */
const closed = (w: AppWorld): void => w.app.stop();
const noted = (w: AppWorld): string[] => owedIn(w.gmail.doc.defaultView!.localStorage).map(({ id, op }) => `${op.type} ${id.slice(9)}`);
const box = (w: AppWorld, n: number): Facts => w.gmail.box.get(t(n))!;
const inbox = (w: AppWorld): string => w.gmail.query('inbox').map((f) => f.id.slice(9)).join(' ');
const rows = (w: AppWorld): string => w.app.core.rows('inbox').map((id) => id.slice(9)).join(' ');
const did = (w: AppWorld): string => w.gmail.did.map((d) => `${d.op.type} ${d.ids.map((id) => id.slice(9)).join(' ')}`).join(', ');
function key(w: AppWorld, k: string): void {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
/** The user is at the keys of it, with an email up: nothing of what waits for that goes to Gmail. */
function busy(w: AppWorld, n: number): AppWorld {
  w.app.core.open(t(n));
  w.sched.advance(2000);
  expect(w.gmail.opened).toBe(t(n));
  w.app.runner.quiet(false);
  w.app.runner.quiet = () => {};
  return w;
}
/** A first tab, at rest on its list, and one that was opened after it, the same. */
function two(o: AppWorldOptions = {}): [AppWorld, AppWorld] {
  const a = tab(o);
  a.sched.advance(8000);
  const b = tab({ ...o, beside: a });
  b.sched.advance(8000);
  expect([rows(a), rows(b), did(a) + did(b)]).toEqual([ALL, ALL, '']);
  return [a, b];
}

describe('two tabs of one mailbox', () => {
  it('each writes down its own, and neither what the other has there', () => {
    const [a, b] = two();
    busy(a, 6);
    busy(b, 5);
    a.app.core.actOn([t(3)], { type: 'archive' });
    b.app.core.actOn([t(2)], { type: 'star', on: true });
    a.app.core.actOn([t(1)], { type: 'read', on: true });
    expect(noted(a).sort()).toEqual(['archive 3', 'read 1', 'star 2']);
    expect(Object.keys(owedNotesIn(a.gmail.doc.defaultView!.localStorage))).toHaveLength(2);
    a.sched.advance(60_000);
    // (Both are there: nobody does what is the other's.)
    expect([did(a), did(b), noted(a).length]).toEqual(['', '', 3]);
    b.app.core.close();
    a.sched.advance(5000);
    expect([did(a), did(b), noted(a).sort()]).toEqual(['', 'star 2', ['archive 3', 'read 1']]);
  });

  it('a tab that is loaded leaves alone what the one that is there is about to do', () => {
    const a = tab();
    a.sched.advance(8000);
    busy(a, 6);
    a.app.core.actOn([t(3)], { type: 'archive' });
    const b = tab({ beside: a });
    b.sched.advance(30_000);
    expect([did(a), did(b), rows(b), noted(a)]).toEqual(['', '', ALL, ['archive 3']]);
    a.app.core.close();
    a.sched.advance(5000);
    expect([did(a), did(b), inbox(a), noted(a)]).toEqual(['archive 3', '', '6 5 4 2 1', []]);
    // And with nothing left there is nothing for it to do once that one is closed.
    closed(a);
    b.sched.advance(60_000);
    expect([did(b), inbox(b)]).toEqual(['', '6 5 4 2 1']);
  });

  it('the one that stays does what the one that was closed had left, once, and both lists are right', () => {
    const [a, b] = two();
    busy(a, 6);
    a.app.core.actOn([t(3)], { type: 'archive' });
    a.app.core.actOn([t(4)], { type: 'star', on: true });
    closed(a);
    b.sched.advance(GRACE_MS - 100);
    expect([did(b), noted(b)]).toEqual(['', ['archive 3', 'star 4']]);
    b.sched.advance(10_000);
    expect([did(b).split(', ').sort(), inbox(b), rows(b), box(b, 4).starred, noted(b)]).toEqual([['archive 3', 'star 4'], '6 5 4 2 1', '6 5 4 2 1', true, []]);
    b.sched.advance(60_000);
    expect(b.gmail.did).toHaveLength(2);
  });

  it('two archived and brought back in the one that is closed are back, with the other one there', () => {
    const [a, b] = two();
    busy(a, 6);
    // (Each of them is read by that, and the other tab has not heard of it.)
    for (let i = 0; i < 2; i++) {
      key(a, 'e');
      a.sched.advance(3000);
    }
    expect([5, 6].map((n) => [box(a, n).unread, b.app.core.facts(t(n))!.unread])).toEqual([[false, true], [false, true]]);
    // (Gmail's own Undo is for neither any more.)
    a.sched.advance(60_000);
    expect(inbox(a)).toBe('4 3 2 1');
    b.app.core.freshen();
    b.app.runner.refresh();
    b.sched.advance(5000);
    expect(rows(b)).toBe('4 3 2 1');
    key(a, 'z');
    key(a, 'z');
    expect(noted(a)).toEqual(['inbox 5', 'inbox 6']);
    closed(a);
    b.sched.advance(GRACE_MS + 20_000);
    expect([inbox(b), rows(b), did(b), noted(b)]).toEqual([ALL, ALL, 'inbox 5, inbox 6', []]);
    expect([5, 6].map((n) => box(b, n).unread)).toEqual([false, false]);
  });

  it('the same mail archived and brought back once more, in a tab that is closed after that one, is back once more', () => {
    const a = tab();
    a.sched.advance(8000);
    for (const round of [1, 2]) {
      const b = tab({ beside: a });
      b.sched.advance(8000);
      busy(b, 6);
      key(b, 'e');
      // (Gmail's own Undo is for it no more.)
      b.sched.advance(60_000);
      expect(inbox(b), `round ${round}`).toBe('5 4 3 2 1');
      key(b, 'z');
      expect(noted(b), `round ${round}`).toEqual(['inbox 6']);
      closed(b);
      a.sched.advance(GRACE_MS + 20_000);
      expect([inbox(a), rows(a), noted(a)], `round ${round}`).toEqual([ALL, ALL, []]);
    }
  });

  it('of three, one does it, and not both that stay', () => {
    const [a, b] = two();
    const c = tab({ beside: a });
    c.sched.advance(8000);
    busy(a, 6);
    a.app.core.actOn([t(3)], { type: 'archive' });
    a.app.core.actOn([t(2)], { type: 'label', label: 'Work', on: true });
    closed(a);
    b.sched.advance(GRACE_MS + 20_000);
    expect([...b.gmail.did, ...c.gmail.did].map((d) => d.op.type).sort()).toEqual(['archive', 'label']);
    expect([b, c].filter((w) => w.gmail.did.length)).toHaveLength(1);
    expect([inbox(b), box(b, 2).labels, noted(b)]).toEqual(['6 5 4 2 1', ['Work'], []]);
  });

  it('loaded anew, a tab takes what is its own itself, also with another one there', () => {
    const [a, b] = two();
    busy(a, 6);
    a.app.core.actOn([t(3)], { type: 'archive' });
    closed(a);
    b.sched.advance(1500);
    const again = tab({ beside: b });
    for (let ms = 0; ms < 8000; ms += 20) {
      b.sched.advance(20);
      expect(rows(again).includes('3'), `after ${ms}ms`).toBe(false);
    }
    b.sched.advance(60_000);
    expect([did(again), did(b), inbox(b), noted(b)]).toEqual(['archive 3', '', '6 5 4 2 1', []]);
  });

  it('of two changes to one thing the later one counts, whatever tab it was in', () => {
    const [a, b] = two();
    busy(a, 6);
    a.app.core.actOn([t(3), t(2)], { type: 'star', on: true });
    a.sched.advance(1000);
    // What the user does in the other tab after that: a star on, and off again.
    b.app.core.actOn([t(3)], { type: 'star', on: true });
    b.sched.advance(8000);
    b.app.core.actOn([t(3)], { type: 'star', on: false });
    b.sched.advance(8000);
    const before = b.gmail.did.length;
    closed(a);
    b.sched.advance(GRACE_MS + 20_000);
    expect([box(b, 3).starred, box(b, 2).starred, b.gmail.did.length - before, noted(b)]).toEqual([false, true, 1, []]);
  });

  it('and one made there before that is no word on it', () => {
    const [a, b] = two();
    b.app.core.actOn([t(3)], { type: 'star', on: true });
    b.sched.advance(8000);
    a.app.runner.refresh();
    a.sched.advance(8000);
    busy(a, 6);
    a.app.core.actOn([t(3)], { type: 'star', on: false });
    closed(a);
    b.sched.advance(GRACE_MS + 20_000);
    expect([box(b, 3).starred, noted(b)]).toEqual([false, []]);
  });

  it('what the tab that stays knew of the mail does not count: with another message in it since, or deleted, it is left alone', () => {
    const [a, b] = two({ quirks: { bySelf: 0 } });
    busy(a, 6);
    a.app.core.actOn([t(3), t(2)], { type: 'archive' });
    // (Neither tab has heard of either.)
    b.gmail.bump(t(3));
    b.gmail.elsewhere(t(2), { type: 'trash' });
    closed(a);
    b.sched.advance(GRACE_MS + 30_000);
    expect([did(b), box(b, 3).inbox, !!box(b, 2).trash, noted(b)]).toEqual(['', true, true, []]);
  });

  it('with an email up in the tab that stays it waits for that, and stands written down as long', () => {
    const [a, b] = two();
    busy(a, 6);
    busy(b, 5);
    a.app.core.actOn([t(3)], { type: 'archive' });
    closed(a);
    b.sched.advance(60_000);
    expect([did(b), noted(b), b.gmail.opened]).toEqual(['', ['archive 3'], t(5)]);
    b.app.core.close();
    b.sched.advance(20_000);
    expect([did(b), inbox(b), noted(b)]).toEqual(['archive 3', '6 5 4 2 1', []]);
  });
});

describe('the notes in the storage', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const star = (n: number, at: number): object => ({ id: t(n), msg: 'm', op: { type: 'star', on: true }, at });
  /** What is found by a tab that begins at `now`. */
  function begin(kept: Map<string, string>, now: number, store = storeOf(kept)): { all: Owing[]; notes: OwedNotes } {
    const all: Owing[] = [];
    const notes = new OwedNotes(() => store, 'u0', ALONE, () => now);
    notes.found = (some) => (all.push(...some), notes.write(all));
    notes.start();
    return { all, notes };
  }

  it('of several tabs that are gone are all taken over, and nothing is left of them', () => {
    const kept = new Map([
      [`${OWED_KEY}:u0`, JSON.stringify([{ id: t(1), last: 'm' }])],
      [`${OWED_KEY}:u0:x`, JSON.stringify([star(2, 5)])],
      [`${OWED_KEY}:u0:y`, JSON.stringify([star(3, 6)])],
      ['other', 'thing'],
    ]);
    const { all } = begin(kept, 10);
    expect(all.map(({ id, at }) => [id, at])).toEqual([[t(1), 0], [t(2), 5], [t(3), 6]]);
    expect([...kept.keys()].sort()).toEqual(['other', `${OWED_KEY}:u0:${ALONE.name}`]);
  });

  it('of another account stay, but not for ever', () => {
    const kept = new Map([
      [`${OWED_KEY}:u1`, JSON.stringify([{ id: t(1), last: 'm' }])],
      [`${OWED_KEY}:u1:x`, JSON.stringify([star(2, DAY), star(3, 2 * DAY)])],
      [`${OWED_KEY}:u2:y`, JSON.stringify([star(2, 9 * DAY)])],
    ]);
    begin(kept, 2 * DAY + OLD_MS);
    expect(kept.size).toBe(3);
    const { all } = begin(kept, 2 * DAY + OLD_MS + 1);
    expect([all, [...kept.keys()]]).toEqual([[], [`${OWED_KEY}:u1`, `${OWED_KEY}:u2:y`]]);
  });

  it('that cannot be written down here stay where they are, for the next tab', () => {
    const kept = new Map([[`${OWED_KEY}:u0:x`, JSON.stringify([star(2, 5)])]]);
    const { all } = begin(kept, 10, { ...storeOf(kept), key: (i) => [...kept.keys()][i] ?? null, length: 1, setItem: () => { throw new Error('full'); } });
    expect([all.length, [...kept.keys()]]).toEqual([1, [`${OWED_KEY}:u0:x`]]);
  });

  it('are none where the storage is blocked, and the tab goes on', () => {
    const notes = new OwedNotes(() => { throw new Error('blocked'); }, 'u0', ALONE, () => 1);
    notes.start();
    notes.write([{ id: t(1), last: 'm', op: { type: 'archive' }, at: 1 }]);
    notes.stop();
  });
});
