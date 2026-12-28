/**
 * What the user asked for is never lost where the page goes before Gmail was
 * told, or before Gmail's server heard of it, and nothing is done twice: every
 * way a page goes, how long after the key, both layouts, and wherever the next
 * tab comes up. (What is written down and what the next tab makes of it:
 * owed.ts. In a real browser: e2e/v2-left.mjs.)
 *
 * All combinations are 5376, too many for every run: a selection of them that has
 * each value of one thing with most of any other. TIDINGS_LEFT=2/8 runs the
 * second eighth of all.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, labelView, type Facts, type ThreadId } from '../core/types';
import { HOST_ID } from '../engine/column';
import { besideIt, firstTab, nextTab, type Way } from '../fakepage/leaves';
import { owedIn } from '../fakepage/neighbours';
import { gmailLongId } from '../fakepage/page';
import type { SwitchWorld } from '../fakepage/switchWorld';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';
import { HELD_MS } from './told';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null | undefined): string => id?.slice(9) ?? '-';
/** Twelve, on pages of five, all read. Work has the even ones, Bills the last. */
const MAILS: Facts[] = Array.from({ length: 12 }, (_, i) => 12 - i).map((n) => mail(t(n), n === 1 ? ['Bills'] : n % 2 ? [] : ['Work'], { unread: false }));
/** The email it is about, on Gmail's second page, and the one below it. */
const IT = 6;
const NEXT = 5;
const at = (n: number): string => 'inbox/' + gmailLongId(t(n));

const worlds: SwitchWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
const keep = (w: SwitchWorld): SwitchWorld => (worlds.push(w), w);
function key(w: SwitchWorld, k: string, shiftKey = false): void {
  const { doc } = w.gmail;
  const to = doc.activeElement ?? doc.body ?? doc.documentElement;
  for (const type of ['keydown', 'keyup']) to.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, shiftKey, bubbles: true, cancelable: true }) as unknown as Event);
}
const it_ = (w: SwitchWorld): Facts => w.gmail.box.get(t(IT))!;
const face = ({ inbox, unread, starred, labels }: Facts): string => [inbox ? 'in the inbox' : 'archived', unread ? 'unread' : 'read', starred ? 'starred' : '', ...[...labels].sort()].filter(Boolean).join(', ');
const noted = (w: SwitchWorld) => owedIn(w.gmail.doc.defaultView!.localStorage);
/** What Gmail was told of it in these tabs. */
const told = (...all: SwitchWorld[]): string => all.flatMap((w) => w.gmail.did.filter((d) => d.ids.includes(t(IT))).map((d) => d.op.type)).join(', ');
const rows = (w: SwitchWorld): string => [...w.gmail.doc.querySelectorAll(`#${HOST_ID} [${ROW}]`)].map((r) => num(r.getAttribute(ROW)) + (r.classList.contains('btb') ? '*' : '')).join(' ');
/** The email a tab was opened on is up, and in its place. */
function up(w: SwitchWorld): void {
  for (let i = 0; i < 2000 && (!w.tab?.app || w.app.core.view.open === null || w.app.engine.arriving !== null); i++) w.sched.advance(5);
  expect(w.app.core.view.open).not.toBe(null);
}
/** Escape, until no email is up. */
function leaves(w: SwitchWorld): void {
  key(w, 'Escape');
  w.sched.advance(200);
  if (w.app.core.view.open === null && w.app.engine.arriving === null) return;
  w.sched.advance(4000);
  key(w, 'Escape');
  w.sched.advance(200);
}

const KEYS = {
  e: (w: SwitchWorld) => key(w, 'e'),
  // (What the label picker does with Enter.)
  l: (w: SwitchWorld) => void w.app.core.act({ type: 'label', label: 'Bills', on: true }),
  // (Gmail's own menu, with nothing chosen in it.)
  b: (w: SwitchWorld) => key(w, 'b'),
  'Shift+U': (w: SwitchWorld) => key(w, 'U', true),
  s: (w: SwitchWorld) => key(w, 's'),
  z: (w: SwitchWorld) => key(w, 'z'),
  // (Gmail's own Undo is for it no more.)
  'z later': (w: SwitchWorld) => key(w, 'z'),
};
type Key = keyof typeof KEYS;
const WAYS: readonly Way[] = ['anew', 'back', 'closed', 'gone'];
const PLACES = ['there', 'another', 'bundle', 'home'] as const;
const ALL = (Object.keys(KEYS) as Key[]).flatMap((k) =>
  WAYS.flatMap((way) => [0, 10, 30, 100, 400, 1000].flatMap((ms) => [true, false].flatMap((split) => PLACES.flatMap((place) => [false, true].flatMap((two) => [false, true].map((lost) => ({ k, way, ms, split, place, two, lost }))))))),
);
const [part, parts] = (process.env.TIDINGS_LEFT ?? '').split('/').map(Number);
// (89 divides none of the numbers of values: each comes by turns.)
const SOME = ALL.filter((_, i) => (parts ? i % parts === part! - 1 : i % 89 === 3));

describe('the page goes a moment after a key', () => {
  it.each(SOME)('$k, $way after $ms ms, split $split, comes back at $place, two tabs $two, lost by Gmail $lost', ({ k, way, ms, split, place, two, lost }) => {
    const a = keep(firstTab(MAILS, { split, page: 5 }));
    a.sched.advance(20_000);
    const b = two ? keep(besideIt(a, { split, page: 5 })) : null;
    if (b) b.sched.advance(20_000);
    a.app.core.show(INBOX);
    a.app.core.open(t(IT));
    a.sched.advance(3000);
    const want = structuredClone(it_(a));
    if (k === 'z' || k === 'z later') {
      key(a, 'e');
      a.sched.advance(k === 'z' ? 3000 : 60_000);
      expect(it_(a).inbox).toBe(false);
    }
    const before = structuredClone(it_(a));
    KEYS[k](a);
    a.sched.advance(ms);

    const w = keep(nextTab(a, { way, split, page: 5, at: place === 'there' ? at(IT) : place === 'another' ? at(10) : 'inbox', lost: lost ? [before] : [] }));
    if (place === 'bundle') {
      w.sched.advance(700);
      w.app.core.show(labelView('Work'));
    }
    w.sched.advance(5000);
    leaves(w);
    const after = rows(w);
    w.sched.advance(15_000);

    if (k === 'e') want.inbox = false;
    if (k === 'l') want.labels = [...want.labels, 'Bills'];
    if (k === 's') want.starred = true;
    // (It is up once more in the next tab, and read by that.)
    if (k === 'Shift+U') want.unread = place !== 'there';
    expect([face(it_(w)), noted(w).length, told(w, ...(b ? [b] : [])).split(', ').length]).toEqual([face(want), 0, 1]);
    if (k === 'e' && place === 'there') expect(after.split(' ')).toContain(`${NEXT}*`);
    // And so it stays, in every tab.
    const did = told(w, ...(b ? [b] : []));
    w.sched.advance(HELD_MS);
    expect([face(it_(w)), told(w, ...(b ? [b] : []))]).toEqual([face(want), did]);
    if (k === 'e') for (const x of [w, ...(b ? [b] : [])]) expect(x.app.core.rows(INBOX).map(num)).not.toContain(String(IT));
  });
});

/** 20 seconds of a tab, then it is loaded anew on the email, which no list has a row of there: its own page is not read while an email is up. */
function noRow(o: { split?: boolean } = {}): SwitchWorld {
  const first = keep(firstTab(MAILS, { page: 5, ...o }));
  first.sched.advance(20_000);
  const w = keep(nextTab(first, { page: 5, ...o, at: at(IT) }));
  up(w);
  expect(w.app.engine.lastMessage(t(IT))).toBe(null);
  return w;
}

describe('a key on an email that no list has shown in that tab', () => {
  it.each([
    [true, 0],
    [true, 400],
    [false, 0],
    [false, 400],
  ])('split %s, the page gone %i ms later: it is archived by the next tab, and its row does not come back', (split, ms) => {
    const a = noRow({ split });
    const before = structuredClone(it_(a));
    key(a, 'e');
    a.sched.advance(ms);
    const w = keep(nextTab(a, { split, page: 5, way: 'gone', at: at(IT), lost: [before] }));
    up(w);
    leaves(w);
    expect(rows(w).split(' ')).toContain(`${NEXT}*`);
    for (let i = 0; i < 150; i++) {
      w.sched.advance(100);
      expect(rows(w).split(' ').map(parseFloat)).not.toContain(IT);
    }
    expect([it_(w).inbox, told(w), noted(w)]).toEqual([false, 'archive', []]);
  });

  it('it is up, and says itself which its last message is: the next tab does it an hour later too', () => {
    const a = noRow({ split: true });
    key(a, 'e');
    const w = keep(nextTab(a, { split: true, page: 5, way: 'closed', at: 'inbox', later: 3_600_000 }));
    w.sched.advance(20_000);
    expect([it_(w).inbox, told(w), noted(w)]).toEqual([false, 'archive', []]);
  });

  it('with another message in it since it stays in the inbox', () => {
    const a = noRow({ split: true });
    key(a, 'e');
    const w = keep(nextTab(a, { split: true, page: 5, way: 'closed', at: 'inbox' }));
    w.gmail.bump(t(IT));
    w.sched.advance(20_000);
    expect([it_(w).inbox, told(w), noted(w)]).toEqual([true, '', []]);
  });

  it('brought back with z in the next tab, it stays, in the one after that too', () => {
    const a = noRow({ split: true });
    const before = structuredClone(it_(a));
    key(a, 'e');
    a.sched.advance(30);
    let w = keep(nextTab(a, { split: true, page: 5, at: at(IT), lost: [before] }));
    up(w);
    key(w, 'z');
    w.sched.advance(300);
    for (let i = 0; i < 2; i++) {
      w = keep(nextTab(w, { split: true, page: 5, way: 'closed', at: 'inbox' }));
      w.sched.advance(20_000);
      expect([it_(w).inbox, told(w), noted(w)]).toEqual([true, '', []]);
    }
  });

  it('told to Gmail, and lost by that, the change is made again, also where the mail had no row of its own', () => {
    const a = noRow({ split: true });
    const before = structuredClone(a.gmail.box.get(t(3))!);
    a.app.core.actOn([t(3)], { type: 'archive' });
    for (let i = 0; i < 100 && a.gmail.box.get(t(3))!.inbox; i++) a.sched.advance(200);
    a.sched.advance(1000);
    expect([a.gmail.did.length, a.gmail.box.get(t(3))!.inbox, noted(a)]).toEqual([1, false, []]);
    const w = keep(nextTab(a, { split: true, page: 5, way: 'closed', at: 'inbox', lost: [before] }));
    w.sched.advance(15_000);
    expect([w.gmail.box.get(t(3))!.inbox, w.gmail.did.length]).toEqual([false, 1]);
  });

  // (A row by the note of the tab before, with another email up: nothing tells which its last message is.)
  it.each([
    [100_000, false],
    [HELD_MS + 1000, true],
  ])('where nothing says which its last message was, the next tab does it for two minutes: opened %i ms later the mail is in the inbox: %s', (ms, stays) => {
    const a = noRow({ split: true });
    a.app.core.actOn([t(3)], { type: 'archive' });
    expect(noted(a)).toMatchObject([{ id: t(3), last: '' }]);
    const w = keep(nextTab(a, { split: true, page: 5, way: 'closed', at: 'inbox', later: ms }));
    w.sched.advance(15_000);
    expect([w.gmail.box.get(t(3))!.inbox, w.gmail.did.length, noted(w)]).toEqual([stays, stays ? 0 : 1, []]);
  });

  // (Told: Gmail had it archived, its server never heard of it, and the message came to mail that was in the inbox.)
  it.each([
    ['written down only', false],
    ['told to Gmail already', true],
  ])('and a message that came meanwhile, whose mail that was, keeps it in the inbox, unread: %s', (_, tells) => {
    const a = noRow({ split: true });
    const before = structuredClone(a.gmail.box.get(t(3))!);
    a.app.core.actOn([t(3)], { type: 'archive' });
    if (tells) a.sched.advance(20_000);
    expect(a.gmail.did).toHaveLength(tells ? 1 : 0);
    const w = keep(nextTab(a, { split: true, page: 5, way: 'closed', at: 'inbox', lost: [before], later: 5000 }));
    w.gmail.bump(t(3));
    w.sched.advance(30_000);
    expect([w.gmail.box.get(t(3)), w.gmail.did, noted(w), num(w.app.core.rows(INBOX)[0])]).toMatchObject([{ inbox: true, unread: true }, [], [], '3']);
  });
});
