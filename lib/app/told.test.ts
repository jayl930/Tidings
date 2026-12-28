/**
 * What Gmail was told and had not sent to its server yet when the tab was
 * loaded anew: the next tab makes it once more (lib/app/told.ts).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Facts, Op, ThreadId } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { OWED_KEY, readNote, TOLD_KEY } from './owedNotes';
import { HELD_MS } from './told';

const t = (n: number): ThreadId => 'thread-f:' + n;
const MAILS: Facts[] = [6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? ['Work'] : []));
const ALL = '6 5 4 3 2 1';
const ARCHIVE: Op = { type: 'archive' };

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
function tab(o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(o.beside ? [] : MAILS, { split: true, quirks: { bySelf: 0 }, ...o });
  worlds.push(w);
  return w;
}
function begun(): AppWorld {
  const w = tab();
  w.sched.advance(8000);
  return w;
}
const store = (w: AppWorld): Storage => w.gmail.doc.defaultView!.localStorage;
/** What is written down of what Gmail was told. */
const told = (w: AppWorld): string[] =>
  Array.from({ length: store(w).length }, (_, i) => store(w).key(i)!)
    .filter((key) => key.startsWith(TOLD_KEY + ':'))
    .flatMap((key) => readNote(store(w).getItem(key)))
    .map(({ id, op }) => `${op.type} ${id.slice(9)}`);
const box = (w: AppWorld, n: number): Facts => w.gmail.box.get(t(n))!;
const inbox = (w: AppWorld): string => w.gmail.query('inbox').map((f) => f.id.slice(9)).join(' ');
const rows = (w: AppWorld): string => w.app.core.rows('inbox').map((id) => id.slice(9)).join(' ');
const did = (w: AppWorld): string => w.gmail.did.map((d) => `${d.op.type} ${d.ids.map((id) => id.slice(9)).join(' ')}`).join(', ');
/** The user does this in our list, and Gmail makes it. */
function does(w: AppWorld, n: number, op: Op): void {
  w.app.core.actOn([t(n)], op);
  w.sched.advance(3000);
  expect(w.app.core.commands.open()).toEqual([]);
}
/** The tab is loaded anew. `lost`: of these Gmail's server has never heard, and has them as they were. */
function anew(w: AppWorld, ...lost: number[]): AppWorld {
  w.app.stop();
  for (const n of lost) w.gmail.box.set(t(n), MAILS.find((f) => f.id === t(n))!);
  w.sched.advance(1000);
  return tab({ beside: w });
}

describe('what Gmail was told a moment ago', () => {
  it('and has lost with the tab is made once more by the next one, and its list is right from its first row on', () => {
    const w = begun();
    does(w, 3, ARCHIVE);
    does(w, 2, { type: 'star', on: true });
    does(w, 5, { type: 'read', on: true });
    does(w, 4, { type: 'label', label: 'Work', on: true });
    expect(told(w)).toEqual(['archive 3', 'star 2', 'read 5', 'label 4']);
    const next = anew(w, 5, 4, 3, 2);
    for (let ms = 0; ms < 3000; ms += 20) {
      w.sched.advance(20);
      expect(rows(next), `after ${ms}ms`).not.toContain('3');
    }
    w.sched.advance(10_000);
    expect([inbox(next), rows(next)]).toEqual(['6 5 4 2 1', '6 5 4 2 1']);
    expect([box(next, 2).starred, box(next, 5).unread, box(next, 4).labels]).toEqual([true, false, ['Work']]);
    expect(did(next).split(', ').sort()).toEqual(['archive 3', 'label 4', 'read 5', 'star 2']);
  });

  it('and has sent is left at that: nothing is told again, and no mail is looked at for it', () => {
    const w = begun();
    does(w, 4, { type: 'label', label: 'Work', on: true });
    does(w, 4, ARCHIVE);
    does(w, 2, { type: 'star', on: true });
    const next = anew(w);
    const looks = vi.spyOn(next.app.runner, 'lookFor');
    w.sched.advance(15_000);
    expect([did(next), inbox(next), told(next), looks.mock.calls]).toEqual(['', '6 5 3 2 1', [], []]);
  });

  it('mail that was brought back and is out of the inbox again is looked at, and comes back', () => {
    const w = begun();
    does(w, 3, ARCHIVE);
    w.app.core.undo();
    w.sched.advance(3000);
    expect([inbox(w), told(w)]).toEqual([ALL, ['inbox 3']]);
    // (Gmail had sent the archive, and not what took it back.)
    w.app.stop();
    w.gmail.box.set(t(3), { ...box(w, 3), inbox: false });
    const next = tab({ beside: w });
    w.sched.advance(20_000);
    expect([inbox(next), rows(next), did(next).includes('inbox 3'), box(next, 3).unread]).toEqual([ALL, ALL, true, true]);
  });

  it('is over after two minutes: a tab that is opened later goes by what it finds', () => {
    const w = begun();
    does(w, 3, ARCHIVE);
    w.app.stop();
    w.gmail.box.set(t(3), MAILS[3]!);
    w.sched.advance(HELD_MS);
    const next = tab({ beside: w });
    w.sched.advance(15_000);
    expect([did(next), inbox(next), rows(next), told(next)]).toEqual(['', ALL, ALL, []]);
  });

  it('is over after two minutes also in the tab itself: nothing stays written down', () => {
    const w = begun();
    does(w, 3, ARCHIVE);
    w.sched.advance(HELD_MS / 2);
    does(w, 2, ARCHIVE);
    expect(told(w)).toEqual(['archive 3', 'archive 2']);
    w.sched.advance(HELD_MS / 2);
    expect(told(w)).toEqual(['archive 2']);
    w.sched.advance(HELD_MS / 2);
    expect([told(w), store(w).length ? Array.from({ length: store(w).length }, (_, i) => store(w).key(i)).filter((k) => k!.startsWith(TOLD_KEY)) : []]).toEqual([[], []]);
  });

  it('is not made again where the mail has another message by then', () => {
    const w = begun();
    does(w, 3, ARCHIVE);
    w.app.stop();
    w.gmail.bump(t(3));
    const next = tab({ beside: w });
    w.sched.advance(15_000);
    expect([did(next), rows(next)]).toEqual(['', '3 6 5 4 2 1']);
  });

  it('is no more once somebody has decided otherwise: here, elsewhere, or by opening the mail', () => {
    const w = begun();
    does(w, 3, { type: 'star', on: true });
    does(w, 3, { type: 'star', on: false });
    does(w, 2, ARCHIVE);
    does(w, 1, { type: 'read', on: false });
    does(w, 4, { type: 'read', on: true });
    does(w, 4, { type: 'read', on: false });
    // The mail 2 is brought back on a phone, and this tab hears of it.
    w.gmail.elsewhere(t(2), { type: 'inbox', from: 'archive' });
    w.app.runner.refresh();
    w.sched.advance(5000);
    w.app.core.open(t(4));
    w.sched.advance(3000);
    expect(told(w)).toEqual(['star 3']);
    // While the later word is on its way it is the one that counts.
    w.app.runner.quiet(false);
    w.app.runner.quiet = () => {};
    w.app.core.actOn([t(3)], { type: 'star', on: true });
    expect(told(w)).toEqual([]);
  });

  it('with a second tab there: the one that stays makes it, once', () => {
    const w = begun();
    const other = tab({ beside: w });
    w.sched.advance(8000);
    does(w, 3, ARCHIVE);
    w.app.stop();
    w.gmail.box.set(t(3), MAILS[3]!);
    w.sched.advance(30_000);
    expect([did(other), inbox(other), rows(other)]).toEqual(['archive 3', '6 5 4 2 1', '6 5 4 2 1']);
  });
});

describe('what Gmail was given, and has not shown yet to have made, as the page goes', () => {
  const OPS: [string, Op][] = [
    ['an archive', ARCHIVE],
    ['mail brought back', { type: 'inbox', from: 'archive' }],
    ['mail marked as unread', { type: 'read', on: false }],
  ];
  /** What is written down as still to be done, and since when Gmail has had it. */
  const notes = (w: AppWorld, what: 'given' | 'at' = 'given'): (number | undefined)[] =>
    Array.from({ length: store(w).length }, (_, i) => store(w).key(i)!)
      .filter((key) => key.startsWith(OWED_KEY + ':'))
      .flatMap((key) => readNote(store(w).getItem(key)))
      .map((o) => o[what]);
  /** Mail 3 as the user finds it, so that `op` changes something. */
  function before(op: Op, o: AppWorldOptions = {}): AppWorld {
    const w = tab(o);
    w.sched.advance(8000);
    // (Read: to be unread again after it was opened by its id would be a note of its own.)
    does(w, 3, { type: 'read', on: true });
    if (op.type === 'inbox') does(w, 3, ARCHIVE);
    w.sched.advance(HELD_MS + 1000);
    expect([told(w), notes(w)]).toEqual([[], []]);
    w.gmail.did.length = 0;
    return w;
  }
  /** The key, until Gmail is given it. */
  function given(w: AppWorld, op: Op): void {
    w.app.core.actOn([t(3)], op);
    for (let ms = 0; !w.gmail.did.length; ms++) {
      expect([ms < 3000, notes(w)]).toEqual([true, [undefined]]);
      w.sched.advance(1);
    }
  }
  /** The tab goes, and Gmail has the mail as `was`: it lost the change, or the user took it back on the phone. */
  function next(w: AppWorld, was: Facts, after: number): AppWorld {
    w.app.stop();
    w.gmail.box.set(t(3), was);
    w.sched.advance(after);
    const n = tab({ beside: w });
    n.gmail.did.length = 0;
    n.sched.advance(20_000);
    return n;
  }

  it.each(OPS)('%s: the moment it was given stands in the note at once', (_, op) => {
    const w = before(op);
    const from = w.app.core.commands.open().length;
    w.app.core.actOn([t(3)], op);
    const [key] = notes(w, 'at');
    const since = w.sched.now;
    while (!w.gmail.did.length) w.sched.advance(1);
    const [at] = notes(w);
    expect([from, w.app.core.commands.open().length]).toEqual([0, 1]);
    expect(Math.abs(at! - key! - (w.sched.now - since))).toBeLessThanOrEqual(1);
  });

  it.each(OPS)('%s: made by the next tab within two minutes, where Gmail does not have it', (_, op) => {
    const w = before(op);
    const was = { ...box(w, 3) };
    given(w, op);
    expect(did(next(w, was, 1000))).toBe(`${op.type} 3`);
  });

  it.each(OPS)('%s: left alone after that: it was taken back elsewhere, most likely', (_, op) => {
    const w = before(op);
    const was = { ...box(w, 3) };
    given(w, op);
    const n = next(w, was, HELD_MS + 1000);
    expect([did(n), notes(n)]).toEqual(['', []]);
  });

  /** Gmail was given it five minutes ago, and has said and shown nothing since: it stays open in a tab that is there all the while. */
  function unanswered(op: Op): { w: AppWorld; was: Facts } {
    const w = before(op);
    const was = { ...box(w, 3) };
    given(w, op);
    w.app.runner.handle = () => {};
    w.sched.advance(5 * 60_000);
    expect([w.app.core.commands.open().length, notes(w).length]).toEqual([1, 1]);
    return { w, was };
  }

  it.each(OPS)('%s that stayed open for minutes in a tab that was there all the while is made by the next one, loaded at once', (_, op) => {
    const { w, was } = unanswered(op);
    expect(did(next(w, was, 1000))).toBe(`${op.type} 3`);
  });

  it('while it is open the note is never older than half a minute, also between two reads of the inbox', () => {
    const w = before(ARCHIVE);
    given(w, ARCHIVE);
    const [from, since] = [notes(w)[0]!, w.sched.now];
    w.app.runner.handle = () => {};
    let oldest = 0;
    for (let s = 0; s < 300; s += 5) {
      w.sched.advance(5000);
      oldest = Math.max(oldest, from + (w.sched.now - since) - notes(w)[0]!);
    }
    expect(oldest).toBeLessThanOrEqual(30_000);
  });

  it.each(OPS)('%s that stayed open for minutes is left alone two minutes after that tab went', (_, op) => {
    const { w, was } = unanswered(op);
    const n = next(w, was, HELD_MS + 1000);
    expect([did(n), notes(n)]).toEqual(['', []]);
  });

  it.each(OPS)('%s that Gmail was never given is made by a tab that is opened hours later', (_, op) => {
    const w = before(op);
    const was = { ...box(w, 3) };
    w.app.core.actOn([t(3)], op);
    expect([w.gmail.did, notes(w)]).toEqual([[], [undefined]]);
    expect(did(next(w, was, 10 * 60 * 60 * 1000))).toBe(`${op.type} 3`);
  });

  it('a press Gmail did not take: the next try has a time of its own, and given up nothing stays written down', () => {
    const w = before(ARCHIVE);
    w.gmail.quirks.dropped = 1;
    w.app.core.actOn([t(3)], ARCHIVE);
    const seen: (number | undefined)[] = [];
    for (let ms = 0; ms < 30_000 && seen.length < 4; ms++) {
      const [now] = notes(w);
      if (!seen.length || now !== seen.at(-1)) seen.push(now);
      w.sched.advance(1);
    }
    expect(seen.map((x) => typeof x)).toEqual(['undefined', 'number', 'number', 'undefined']);
    expect(seen[2]).toBeGreaterThan(seen[1]!);
    expect(notes(w)).toEqual([]);
  });

  it('refused, it was not given: it is still made hours later', () => {
    const w = before(ARCHIVE);
    const was = { ...box(w, 3) };
    given(w, ARCHIVE);
    const { core } = w.app;
    const [c] = core.commands.open();
    core.update((all) => all.retry(c!));
    core.update((all) => all.refused(c!));
    expect([c!.state, c!.heard, notes(w)]).toEqual(['checking', true, [undefined]]);
    expect(did(next(w, was, 10 * 60 * 60 * 1000))).toBe('archive 3');
  });
});
