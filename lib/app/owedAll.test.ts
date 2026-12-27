/**
 * Whatever the user has done and Gmail was not told of yet, when the tab is
 * closed or loaded anew: the next tab does it (lib/app/owed.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Core } from '../core/core';
import { DEFAULT_PANEL } from '../core/panel';
import type { Facts, ThreadId } from '../core/types';
import { gmailLongId } from '../fakepage/page';
import { ALONE, owedIn, owedNotesIn, storeOf } from '../fakepage/neighbours';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { Owed } from './owed';
import { OWED_KEY, OwedNotes, readNote } from './owedNotes';

const t = (n: number): ThreadId => 'thread-f:' + n;
/** The note of an older version, which had one for all tabs. */
const KEY = `${OWED_KEY}:u0`;
const MAILS: Facts[] = [6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? ['Work'] : []));

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
function tab(mails: readonly Facts[] = MAILS, o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(mails, { split: true, quirks: { bySelf: 0 }, ...o });
  worlds.push(w);
  return w;
}
const store = (w: AppWorld): Storage => w.gmail.doc.defaultView!.localStorage;
const noted = (w: AppWorld): string[] => owedIn(store(w)).map(({ id, op }) => `${op.type} ${id.slice(9)}`);
function key(w: AppWorld, ...keys: string[]): void {
  const { doc } = w.gmail;
  for (const k of keys) for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
const box = (w: AppWorld, n: number): Facts => w.gmail.box.get(t(n))!;
const inbox = (w: AppWorld): string => w.gmail.query('inbox').map((f) => f.id.slice(9)).join(' ');
const rows = (w: AppWorld): string => w.app.core.rows('inbox').map((id) => id.slice(9)).join(' ');
const did = (w: AppWorld): string => w.gmail.did.map((d) => `${d.op.type} ${d.ids.map((id) => id.slice(9)).join(' ')}`).join(', ');

/** The email 6 is up beside the list. */
function reads(o: AppWorldOptions = {}): AppWorld {
  const w = tab(MAILS, o);
  w.sched.advance(10_000);
  w.app.core.open(t(6));
  w.sched.advance(2000);
  expect(w.gmail.opened).toBe(t(6));
  return w;
}
/** That tab is gone without a word, and the next one is opened: on Gmail's mailbox as it is by then, and what the browser holds. */
function next(w: AppWorld, meanwhile: (box: Map<ThreadId, Facts>) => void = () => {}, o: AppWorldOptions = {}): AppWorld {
  const mails = w.gmail.order.map((id) => ({ ...w.gmail.box.get(id)! }));
  const stored = owedNotesIn(store(w));
  const byId = new Map(mails.map((f) => [f.id, f]));
  meanwhile(byId);
  return tab(mails.map((f) => byId.get(f.id)!), { stored, ...o });
}
/** e e, and z z behind it, an email up all the time: Gmail has archived one or both by then. */
function broughtBack(): AppWorld {
  const w = reads();
  key(w, 'e');
  // (The next one is seen before it goes.)
  w.sched.advance(2500);
  key(w, 'e');
  w.sched.advance(1000);
  expect(inbox(w)).toBe('4 3 2 1');
  key(w, 'z');
  w.sched.advance(100);
  key(w, 'z');
  expect(rows(w)).toBe('6 5 4 3 2 1');
  return w;
}

describe('what Gmail was not told of when the tab went', () => {
  it('two emails archived and brought back with one up: both are back in the inbox, and nothing else is changed', () => {
    const before = broughtBack();
    expect(noted(before)).toEqual(['inbox 5', 'inbox 6']);
    const w = next(before);
    w.sched.advance(20_000);
    expect([inbox(w), rows(w), noted(w)]).toEqual(['6 5 4 3 2 1', '6 5 4 3 2 1', []]);
    expect([4, 3, 2, 1].map((n) => box(w, n))).toEqual(MAILS.slice(2));
    expect(did(w)).toBe('inbox 5, inbox 6');
  });

  it('mail nobody has read is unread afterwards', () => {
    const before = reads();
    before.app.core.actOn([t(3)], { type: 'archive' });
    before.app.core.close();
    before.sched.advance(3000);
    expect(inbox(before)).toBe('6 5 4 2 1');
    before.app.core.open(t(6));
    before.sched.advance(8000);
    before.app.core.undo();
    expect(noted(before)).toEqual(['inbox 3']);
    const w = next(before);
    w.sched.advance(20_000);
    expect([inbox(w), box(w, 3).unread, w.app.core.facts(t(3))!.unread, noted(w)]).toEqual(['6 5 4 3 2 1', true, true, []]);
  });

  it('it stands there from the key on, and until Gmail has done it, also in the next tab', () => {
    const w = next(broughtBack());
    let seen = 0;
    for (let ms = 0; ms < 20_000 && inbox(w) !== '6 5 4 3 2 1'; ms += 20) {
      for (const n of [5, 6]) if (!inbox(w).includes(`${n}`)) expect(noted(w), `after ${ms}ms`).toContain(`inbox ${n}`);
      seen++;
      w.sched.advance(20);
    }
    expect(seen).toBeGreaterThan(10);
    w.sched.advance(3000);
    expect(noted(w)).toEqual([]);
  });

  it('deleted elsewhere since, archived again with a new message in it, or brought back elsewhere: that was the later word', () => {
    for (const [what, meanwhile, bumps] of [
      ['deleted', (b: Map<ThreadId, Facts>) => b.set(t(5), { ...b.get(t(5))!, trash: true }), false],
      ['another message, and archived', () => {}, true],
    ] as const) {
      const w = next(broughtBack(), meanwhile);
      if (bumps) {
        w.gmail.bump(t(5));
        w.gmail.elsewhere(t(5), { type: 'archive' });
      }
      w.sched.advance(30_000);
      expect([what, inbox(w), !!box(w, 5).trash, noted(w)]).toEqual([what, '6 4 3 2 1', !bumps, []]);
    }
    const w = next(broughtBack(), (b) => b.set(t(5), { ...b.get(t(5))!, inbox: true }));
    w.sched.advance(20_000);
    expect([did(w).includes('5'), inbox(w)]).toEqual([false, '6 5 4 3 2 1']);
  });

  it('taken back out of Trash it is written down, deleted it is not: the mail is there still', () => {
    const w = reads();
    // (Somebody is at the keys.)
    w.app.runner.quiet(false);
    w.app.core.actOn([t(3)], { type: 'trash' });
    expect(noted(w)).toEqual([]);
    w.app.core.undo();
    w.app.core.actOn([t(2)], { type: 'archive' });
    w.app.core.actOn([t(2)], { type: 'trash' });
    // (Archived first, it is to be out of the inbox all the same.)
    expect(noted(w)).toEqual(['archive 2']);
    const n = next(w);
    n.sched.advance(20_000);
    expect([box(n, 2).inbox, !!box(n, 2).trash, inbox(n)]).toEqual([false, false, '6 5 4 3 1']);

    const over = tab(MAILS.map((f) => (f.id === t(4) ? { ...f, inbox: false, trash: true } : f)), { stored: { [KEY]: JSON.stringify([{ id: t(4), msg: n.gmail.lastOf(t(4)), op: { type: 'inbox', from: 'trash' }, unread: true }]) } });
    over.sched.advance(20_000);
    expect([inbox(over), box(over, 4).unread, noted(over)]).toEqual(['6 5 4 3 2 1', true, []]);
  });

  it('read, unread, a star, a label: our list shows it from its first row on, and Gmail has it soon after', () => {
    const before = reads();
    const { core } = before.app;
    core.actOn([t(5)], { type: 'read', on: true });
    core.actOn([t(4)], { type: 'star', on: true });
    core.actOn([t(4), t(2)], { type: 'label', label: 'Work', on: true });
    core.actOn([t(1)], { type: 'label', label: 'Work', on: false });
    expect(noted(before)).toEqual(['read 5', 'star 4', 'label 4', 'label 2', 'label 1']);
    const w = next(before);
    const as = (f: Facts | undefined): string => (f ? `${f.unread ? 'unread' : 'read'} ${f.starred ? 'star ' : ''}${f.labels}` : 'unknown');
    const want = ['read Work', 'unread star Work', 'unread Work', 'unread Work', 'unread '];
    let first = '';
    for (let ms = 0; ms < 10_000; ms += 10) {
      w.sched.advance(10);
      const now = [5, 4, 3, 2, 1].map((n) => as(w.app.core.facts(t(n))));
      if (now.includes('unknown')) continue;
      first ||= `${ms}`;
      expect(now, `after ${ms}ms, first after ${first}ms`).toEqual(want);
    }
    expect(first).not.toBe('');
    w.sched.advance(20_000);
    expect([5, 4, 3, 2, 1].map((n) => as(box(w, n)))).toEqual(want);
    expect(noted(w)).toEqual([]);
  });

  it('a label on mail that is out of the inbox', () => {
    const w = tab(MAILS.map((f) => (f.id === t(4) ? { ...f, inbox: false } : f)), { stored: { [KEY]: JSON.stringify([{ id: t(4), msg: broughtBack().gmail.lastOf(t(4)), op: { type: 'label', label: 'Work', on: true }, unread: true }]) } });
    w.sched.advance(20_000);
    expect([box(w, 4).labels, box(w, 4).inbox, box(w, 4).unread, noted(w)]).toEqual([['Work'], false, true, []]);
  });

  it('a label and a star taken off, on mail that is out of the inbox: the star comes off as well, though the note about the label says first how it is', () => {
    // (Random use, 917: the star was taken for off already, and forgotten with the note.)
    // (With no search for Home: that finds the star, where it is there before the look at the mail.)
    const home = { settings: { home: [{ id: 'important', name: 'Important', query: 'is:important in:inbox' }] } };
    const before = tab(MAILS.map((f) => (f.id === t(3) ? { ...f, starred: true } : f)), home);
    before.sched.advance(10_000);
    before.app.core.actOn([t(3)], { type: 'archive' });
    before.sched.advance(6000);
    before.app.core.open(t(6));
    before.sched.advance(2000);
    before.app.runner.quiet(false);
    before.app.core.actOn([t(3)], { type: 'label', label: 'Work', on: false });
    before.app.core.actOn([t(3)], { type: 'star', on: false });
    expect(noted(before)).toEqual(['label 3', 'star 3']);
    expect([box(before, 3).inbox, box(before, 3).starred]).toEqual([false, true]);
    const w = next(before, undefined, home);
    w.sched.advance(40_000);
    expect([box(w, 3).labels, box(w, 3).starred, box(w, 3).inbox, noted(w)]).toEqual([[], false, false, []]);
  });

  it('of several changes to one thing only the last is written down, and nothing of one that was taken back in time', () => {
    const w = reads();
    const { core } = w.app;
    core.actOn([t(4)], { type: 'star', on: true });
    core.actOn([t(4)], { type: 'star', on: false });
    core.actOn([t(3)], { type: 'archive' });
    core.undo();
    core.actOn([t(2)], { type: 'archive' });
    expect(owedIn(store(w)).map(({ id, op }) => [id, op])).toEqual([[t(4), { type: 'star', on: false }], [t(2), { type: 'archive' }]]);
  });

  it('z in the next tab is about what the user did there', () => {
    const before = reads();
    before.app.core.actOn([t(2)], { type: 'archive' });
    before.app.core.actOn([t(4)], { type: 'read', on: true });
    const w = next(before);
    while (!w.app.core.rows('inbox').length) w.sched.advance(10);
    expect(rows(w)).toBe('6 5 4 3 1');
    key(w, 'z');
    expect([rows(w), w.app.core.facts(t(4))!.unread]).toEqual(['6 5 4 3 1', false]);
    w.app.core.actOn([t(6)], { type: 'archive' });
    w.sched.advance(8000);
    key(w, 'z');
    key(w, 'z');
    w.sched.advance(20_000);
    expect([inbox(w), box(w, 4).unread]).toEqual(['6 5 4 3 1', false]);
  });

  it('the email that goes on being read comes back by z, after what was done in this tab', () => {
    const before = tab(MAILS, { home: true });
    before.sched.advance(10_000);
    for (const n of [4, 3]) before.app.core.actOn([t(n)], { type: 'star', on: true });
    before.sched.advance(8000);
    before.app.core.open(t(4));
    before.sched.advance(2000);
    key(before, 'e');
    expect([before.app.core.view.open, noted(before)]).toEqual([t(4), ['archive 4']]);
    const w = next(before, undefined, { home: true, at: 'inbox/' + gmailLongId(t(4)) });
    while (!w.app.core.rows('inbox').length) w.sched.advance(10);
    // (Before Gmail has the email up, the user archives another.)
    w.app.core.actOn([t(1)], { type: 'archive' });
    w.sched.advance(8000);
    expect([w.app.core.view.open, rows(w)]).toEqual([t(4), '6 5 3 2']);
    key(w, 'z');
    expect(rows(w)).toBe('6 5 3 2 1');
    key(w, 'z');
    expect([rows(w), w.app.core.view.open]).toEqual(['6 5 4 3 2 1', t(4)]);
  });

  it('what is no note of ours is passed over, and what an older version wrote is an archive', () => {
    const last = broughtBack().gmail.lastOf(t(3));
    const odd = [null, 7, { id: t(1) }, { id: t(1), msg: 'x' }, { id: t(1), msg: 'x', op: { type: 'trash' } }, { id: t(1), msg: 'x', op: { type: 'label', label: 'Work' } }, { id: t(1), msg: 'x', op: { type: 'inbox', from: 'spam' } }, { id: t(3), last }];
    const w = tab(MAILS, { stored: { [KEY]: JSON.stringify(odd) } });
    w.sched.advance(20_000);
    expect([did(w), noted(w)]).toEqual(['archive 3', []]);
    const none = tab(MAILS, { stored: { [KEY]: 'x' } });
    none.sched.advance(10_000);
    expect([did(none), rows(none)]).toEqual(['', '6 5 4 3 2 1']);
  });

  it('it has an end: of very many the newest are written down', () => {
    const many = Array.from({ length: 700 }, (_, i) => mail(t(1000 - i)));
    const kept = new Map<string, string>();
    const core = new Core(() => DEFAULT_PANEL);
    const owed = new Owed(core, { unsure: () => false, lookFor: () => {}, refresh: () => {} }, () => 'm', new OwedNotes(() => storeOf(kept), 'u0', ALONE, () => 1), { now: () => 1, after: () => () => {} });
    core.watch(() => owed.look());
    core.loaded('inbox', core.mail.tick(), many, true);
    core.actOn(many.map((f) => f.id), { type: 'star', on: true });
    const all = readNote(kept.get(`${OWED_KEY}:u0:${ALONE.name}`)!);
    expect([all.length, all.at(-1)!.id]).toEqual([500, many.at(-1)!.id]);
  });
});
