/**
 * What Gmail was told and had not sent to its server yet when the tab was
 * loaded anew: the next tab makes it once more (lib/app/told.ts).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Facts, Op, ThreadId } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { readNote, TOLD_KEY } from './owedNotes';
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
