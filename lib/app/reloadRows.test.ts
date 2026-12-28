/**
 * F5 with an email of a further page up, or with the cursor on a row of one
 * (live round 26, F): what stood below Gmail's first page is in our list
 * again as it was noted (lib/core/lastInbox.ts), as soon as that page is
 * there. The cursor is on the row it was on, and is on no other before.
 * In a real browser: e2e/v2-same-screen.mjs.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { HOME, INBOX, labelView, type Facts, type ThreadId, type ViewKey } from '../core/types';
import { HOST_ID } from '../engine/column';
import { owedNotesIn } from '../fakepage/neighbours';
import { gmailLongId } from '../fakepage/page';
import { SECOND_MS, switchWorld, type SwitchOptions, type SwitchWorld } from '../fakepage/switchWorld';
import { ACCOUNT } from '../fakepage/world';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';
import { noteKey } from './inboxNote';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null | undefined): string => id?.slice(9) ?? '-';
/** Twenty, on pages of five. Work has the even ones. */
const MAILS: Facts[] = Array.from({ length: 20 }, (_, i) => 20 - i).map((n) => mail(t(n), n % 2 ? [] : ['Work'], { subject: `About ${n}`, senders: [`Sender ${n}`] }));
const WORK = labelView('Work');
const ALL = MAILS.map((f) => num(f.id)).join(' ');
const EVEN = '20 18 16 14 12 10 8 6 4 2';

const worlds: SwitchWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
function tab(mails: readonly Facts[], o: SwitchOptions): SwitchWorld {
  const w = switchWorld(mails.map((f) => ({ ...f })), { split: true, page: 5, ...o });
  worlds.push(w);
  w.sched.after(SECOND_MS + 100, () => w.gmail.signIn(ACCOUNT));
  return w;
}
function on(key: ViewKey, cursor: number, open: boolean, o: SwitchOptions = {}): SwitchWorld {
  const w = tab(MAILS, o);
  w.sched.advance(20_000);
  w.app.core.show(key);
  w.sched.advance(1_000);
  w.app.core.point(t(cursor));
  if (open) w.app.core.open(t(cursor));
  w.sched.advance(3_000);
  return w;
}
/** F5, with the mailbox as it is then. `but`: archived somewhere else since. */
function anew(was: SwitchWorld, { up = null, but = [], ...o }: SwitchOptions & { up?: number | null; but?: number[] } = {}): SwitchWorld {
  const owed = Object.entries(owedNotesIn(was.gmail.doc.defaultView!.localStorage));
  was.dispose();
  // (The page is gone, and with it whatever Gmail was about to do on it.)
  (was.sched as unknown as { due: unknown[] }).due.length = 0;
  const mails = was.gmail.order.map((id) => ({ ...was.gmail.box.get(id)! }));
  for (const f of mails) if (but.some((n) => f.id === t(n))) f.inbox = false;
  return tab(mails, { anew: was, first: (g) => owed.forEach(([k, v]) => g.doc.defaultView!.localStorage.setItem(k, v)), ...(up === null ? {} : { at: 'inbox/' + gmailLongId(t(up)) }), ...o });
}
function key(w: SwitchWorld, ...keys: string[]): void {
  const { doc } = w.gmail;
  for (const k of keys) for (const type of ['keydown', 'keyup']) (doc.body ?? doc.documentElement).dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
const els = (w: SwitchWorld): HTMLElement[] => [...w.gmail.doc.querySelectorAll<HTMLElement>(`#${HOST_ID} [${ROW}]`)];
const rows = (w: SwitchWorld): string => els(w).map((r) => num(r.getAttribute(ROW)) + (r.classList.contains('btb') ? '*' : '')).join(' ');
const star = (all: string, n: number): string => all.split(' ').map((x) => (x === String(n) ? x + '*' : x)).join(' ');
const at = (w: SwitchWorld): string => `cursor ${num(w.app.core.view.cursor)}, reads ${num(w.app.core.view.open)}`;
/** All our list has shown from now on, each once. */
function film(w: SwitchWorld, ms: number): string[] {
  const seen: string[] = [];
  for (let i = 0; i < ms; i += 5) {
    const now = rows(w);
    if (now && now !== seen.at(-1)) seen.push(now);
    w.sched.advance(5);
  }
  return seen;
}
/** Gmail takes its time for everything. */
const slow = (w: SwitchWorld): void => w.gmail.slower(4);

describe.each([
  ['in the split layout', true],
  ['with the email alone on show', false],
])('F5 with an email of a further page up, %s', (_, split) => {
  it.each([
    ['of a bundle', WORK, 8, EVEN],
    ['of the inbox', INBOX, 3, ALL],
  ])('%s: its row is in our list with the cursor on it, and all others, from the first moment on', (_, view, n, all) => {
    const w = anew(on(view, n, true, { split }), { up: n, split });
    const seen = film(w, 12_000);
    if (split) expect(seen.at(-1)).toBe(star(all, n));
    expect(at(w)).toBe(`cursor ${n}, reads ${n}`);
    // (No further page of Gmail's was read for it.)
    expect(w.app.core.readThrough).toBe(false);
    key(w, 'Escape');
    expect([rows(w), at(w)]).toEqual([star(all, n), `cursor ${n}, reads -`]);
    // Gmail's own rows take the places of the noted ones, and nothing moves.
    expect(film(w, 30_000)).toEqual([star(all, n)]);
    expect(w.app.core.readThrough).toBe(true);
  });

  it('j and k go to the next and to the one before, and e archives and goes on', () => {
    const w = anew(on(WORK, 8, true, { split }), { up: 8, split });
    w.sched.advance(12_000);
    key(w, 'j');
    w.sched.advance(2_000);
    expect(at(w)).toBe('cursor 6, reads 6');
    key(w, 'k');
    w.sched.advance(2_000);
    key(w, 'k');
    w.sched.advance(2_000);
    expect([at(w), num(w.gmail.opened)]).toEqual(['cursor 10, reads 10', '10']);
    key(w, 'e');
    w.sched.advance(6_000);
    // (Alone on show the list is back after e.)
    expect(at(w)).toBe(split ? 'cursor 8, reads 8' : 'cursor 8, reads -');
    key(w, 'Escape');
    w.sched.advance(30_000);
    expect([rows(w), w.gmail.did.map((d) => `${d.op.type} ${d.ids.map(num).join(' ')}`)]).toEqual([star(EVEN.replace('10 ', ''), 8), ['archive 10']]);
  });
});

describe('F5 with an email of a further page up', () => {
  it('a row by the note says who it is from, the subject and its labels, and nothing that the note does not have', () => {
    const was = on(INBOX, 8, true);
    was.gmail.box.get(t(6))!.unread = true;
    const w = anew(was, { up: 8 });
    w.sched.advance(12_000);
    const row = els(w).find((r) => r.getAttribute(ROW) === t(6))!;
    const text = (of: string): string => row.querySelector(of)?.textContent?.trim() ?? 'none';
    expect([text('.yW'), text('.bog'), text('.y2'), text('td.xW'), [...row.querySelectorAll('.at')].map((c) => c.getAttribute('title'))]).toEqual(['Sender 6', 'About 6', '', '', ['Work']]);
    key(w, 'Escape');
    w.sched.advance(30_000);
    const own = els(w).find((r) => r.getAttribute(ROW) === t(6))!;
    expect([own.querySelector('.y2')!.textContent!.trim(), own.querySelector('td.xW')!.textContent!.trim()]).toEqual(['- Text', 'Dec 23']);
  });

  it('the note itself has no more in it than before', () => {
    const w = on(INBOX, 8, true);
    const { rows } = w.kept.get(noteKey(ACCOUNT)) as { rows: object[] };
    expect([rows.length, Object.keys(rows[0]!).sort()]).toEqual([20, ['id', 'important', 'labelColors', 'labels', 'senders', 'subject', 'unread']]);
  });

  it('mail archived elsewhere since has its row until its page is read, then it goes; of the email itself the cursor goes to the next', () => {
    const w = anew(on(WORK, 8, true), { up: 8, but: [8, 4] });
    w.sched.advance(12_000);
    expect(at(w)).toBe('cursor 8, reads 8');
    key(w, 'Escape');
    w.sched.advance(30_000);
    expect([rows(w), w.gmail.did]).toEqual([star('20 18 16 14 12 10 6 2', 6), []]);
  });

  it('F5 twice, one right after the other: as after one', () => {
    const once = anew(on(WORK, 8, true), { up: 8 });
    once.sched.advance(700);
    const w = anew(once, { up: 8 });
    w.sched.advance(12_000);
    expect([rows(w), at(w)]).toEqual([star(EVEN, 8), 'cursor 8, reads 8']);
  });

  it('what was archived right before it, and is lost to Gmail by it, has no row', () => {
    const was = on(WORK, 10, true);
    key(was, 'e');
    was.sched.advance(200);
    expect(at(was)).toBe('cursor 8, reads 8');
    // (Gmail holds what it was told back for a while, and a reload loses it.)
    was.gmail.box.get(t(10))!.inbox = true;
    const w = anew(was, { up: 8 });
    const seen = film(w, 12_000).filter((s) => / 10\*? /.test(s));
    expect([seen, rows(w), at(w)]).toEqual([[], star(EVEN.replace('10 ', ''), 8), 'cursor 8, reads 8']);
    key(w, 'Escape');
    w.sched.advance(40_000);
    expect([w.gmail.box.get(t(10))!.inbox, rows(w)]).toEqual([false, star(EVEN.replace('10 ', ''), 8)]);
  });
});

describe('F5 with no email up', () => {
  it.each([
    [INBOX, 18],
    [INBOX, 9],
    [INBOX, 1],
    [WORK, 12],
    [WORK, 2],
  ])('on %s with the cursor on %i: no other row has it before, and it is on that one as soon as our list has rows', (view, n) => {
    for (const late of [false, true]) {
      const w = anew(on(view, n, false));
      if (late) slow(w);
      const seen = film(w, late ? 90_000 : 30_000);
      expect([...new Set(seen.flatMap((s) => s.split(' ').filter((x) => x.endsWith('*'))))]).toEqual([`${n}*`]);
      expect(seen.at(-1)).toBe(star(view === INBOX ? ALL : EVEN, n));
    }
  });

  it('after e it is on the row that took the place of the archived one', () => {
    const was = on(INBOX, 9, false);
    key(was, 'e');
    was.sched.advance(300);
    const w = anew(was);
    const seen = film(w, 30_000);
    expect(seen.flatMap((s) => s.split(' ').filter((x) => x.endsWith('*'))).filter((x) => x !== '8*')).toEqual([]);
    expect([rows(w), w.gmail.box.get(t(9))!.inbox]).toEqual([star(ALL.replace(' 9 ', ' '), 8), false]);
  });

  it('with nothing noted no row has it until its own is there, and a key of the user\'s goes before', () => {
    for (const k of [null, 'j']) {
      const was = on(INBOX, 3, false);
      was.kept.set(noteKey(ACCOUNT), null);
      const w = anew(was);
      while (!rows(w)) w.sched.advance(5);
      w.sched.advance(100);
      expect(rows(w)).not.toContain('*');
      if (k) key(w, k);
      const seen = film(w, 30_000).flatMap((s) => s.split(' ').filter((x) => x.endsWith('*')));
      expect([...new Set(seen)]).toEqual([k ? '20*' : '3*']);
    }
  });

  it('F5 again before its row was there: it still waits for that one', () => {
    const was = on(INBOX, 3, false);
    was.kept.set(noteKey(ACCOUNT), null);
    const once = anew(was);
    while (!rows(once)) once.sched.advance(5);
    once.sched.advance(100);
    const w = anew(once);
    const seen = film(w, 30_000).flatMap((s) => s.split(' ').filter((x) => x.endsWith('*')));
    expect([...new Set(seen)]).toEqual(['3*']);
  });

  it('archived elsewhere since: on the one below it', () => {
    const w = anew(on(INBOX, 9, false), { but: [9] });
    w.sched.advance(30_000);
    expect(at(w)).toBe('cursor 8, reads -');
  });
});

