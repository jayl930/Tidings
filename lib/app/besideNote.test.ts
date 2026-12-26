/**
 * F5 on an email of a further page of the inbox, and then j or k: the email
 * next to it comes up at once, as the inbox was noted down in the tab before
 * (lib/core/lastInbox.ts). Gmail loads no list for that, and the email never
 * makes way for our list. (With nothing noted the inbox is read first:
 * lib/screen/startPaged.test.ts.)
 */
import { describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { STAGE } from '../engine/column';
import { gmailLongId } from '../fakepage/page';
import { switchWorld, type SwitchWorld } from '../fakepage/switchWorld';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? 'none').replace('thread-f:', '');
const m = (n: number, labels: string[] = [], more: Partial<Facts> = {}): Facts => mail(t(n), labels, { unread: true, ...more });
/** Eight in the inbox, on pages of three. */
const MAILS = [m(8), m(7, ['Work']), m(6), m(5), m(4, ['Work']), m(3), m(2), m(1)];

const doc = (w: SwitchWorld): Document => w.gmail.doc;
function key(w: SwitchWorld, k: string): void {
  const win = doc(w).defaultView!;
  for (const type of ['keydown', 'keyup']) doc(w).body.dispatchEvent(new win.KeyboardEvent(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
/** What stands where, as it changes: the stage of our screen, the email in it, and where Gmail is. */
const sight = (w: SwitchWorld): string => {
  const { onShow, opened } = w.gmail;
  return `${doc(w).documentElement.getAttribute(STAGE)}: ${onShow === 'reader' ? num(opened) : onShow === 'other' ? 'another view' : onShow === null ? 'nothing yet' : 'no email'}`;
};
function watch(w: SwitchWorld): string[] {
  const seen: string[] = [];
  w.sched.onMoment = () => {
    const now = sight(w);
    if (now !== seen.at(-1)) seen.push(now);
  };
  return seen;
}
/** A tab that was up for a while, and the same tab after F5 on the email `on`. `now`: the mailbox by then. */
function anew(on: number, o: { split?: boolean; now?: Facts[]; noted?: Facts[] } = {}): SwitchWorld {
  const { split = true, now = MAILS, noted = MAILS } = o;
  const before = switchWorld(noted, { page: 3, split });
  before.sched.advance(20_000);
  before.dispose();
  const w = switchWorld(now, { page: 3, split, beside: before, at: 'inbox/' + gmailLongId(t(on)) });
  w.sched.advance(10_000);
  expect(w.app.core.view.open).toBe(t(on));
  return w;
}
const reads = (w: SwitchWorld): string => `reads ${num(w.app.core.view.open)}, cursor ${num(w.app.core.view.cursor)}`;

describe.each([
  ['alone on show', false, 'read'],
  ['in the split layout', true, 'read-split'],
])('the email next to one of a further page, right after F5, %s', (_, split, stage) => {
  it.each([
    ['j', 3],
    ['k', 5],
  ])('%s brings it up at once: our list never stands alone, and no list is read for it', (k, to) => {
    const w = anew(4, { split });
    const seen = watch(w);
    const from = w.gmail.address;
    key(w, k);
    w.sched.advance(400);
    expect(reads(w)).toBe(`reads ${to}, cursor ${to}`);
    w.sched.advance(20_000);
    expect(seen.filter((s, i) => i === 0 || s !== seen[i - 1])).toEqual([`${stage}: 4`, `${stage}: ${to}`]);
    expect([from, w.gmail.address]).toEqual(['inbox/' + gmailLongId(t(4)), 'inbox/' + gmailLongId(t(to))]);
    // It is read now, as every email that comes up, and no other is.
    expect(MAILS.filter((f) => !w.gmail.box.get(f.id)!.unread).map((f) => num(f.id))).toEqual([to, 4].sort((a, b) => b - a).map(String));
    w.dispose();
  });

  it('and so on, key by key, and what is done to one is done to that one', () => {
    const w = anew(4, { split });
    const seen = watch(w);
    for (const k of ['j', 'j']) {
      key(w, k);
      w.sched.advance(3000);
    }
    expect(reads(w)).toBe('reads 2, cursor 2');
    key(w, 's');
    w.sched.advance(5000);
    expect(seen).toEqual([`${stage}: 4`, `${stage}: 3`, `${stage}: 2`]);
    expect(MAILS.filter((f) => w.gmail.box.get(f.id)!.starred).map((f) => num(f.id))).toEqual(['2']);
    key(w, 'Escape');
    w.sched.advance(20_000);
    expect(w.app.core.rows('inbox').map(num).join(' ')).toBe('8 7 6 5 4 3 2 1');
    w.dispose();
  });
});

describe('what was next to it the last time', () => {
  it('and is known not to be there any more is passed over', () => {
    // 5 has a new message since: it is on the first page now, above.
    const w = anew(4, { now: [m(5), m(8), m(7, ['Work']), m(6), m(4, ['Work']), m(3), m(2), m(1)] });
    key(w, 'k');
    w.sched.advance(3000);
    expect(reads(w)).toBe('reads 6, cursor 6');
    // From there it is the last row of the first page: that one is known to stand above it.
    key(w, 'k');
    w.sched.advance(3000);
    expect(reads(w)).toBe('reads 7, cursor 7');
    w.dispose();
  });

  it('says itself what it is, once it is up: the note is of the time before', () => {
    const w = anew(4, { now: MAILS.map((f) => (f.id === t(3) ? { ...f, labels: ['Bills'] } : f)) });
    key(w, 'j');
    w.sched.advance(5000);
    expect([reads(w), w.app.core.facts(t(3))!.labels, w.app.core.facts(t(3))!.unread]).toEqual(['reads 3, cursor 3', ['Bills'], false]);
    w.dispose();
  });

  it('nobody knows where the note does not have the email itself: the inbox is read, and the empty pane stays where the email comes up', () => {
    const w = anew(4, { noted: MAILS.filter((f) => f.id !== t(4)) });
    const seen = watch(w);
    key(w, 'j');
    w.sched.advance(30_000);
    expect(reads(w)).toBe('reads 3, cursor 3');
    expect(seen.map((s) => s.split(':')[0]).filter((s, i, all) => s !== all[i - 1])).toEqual(['list-split', 'read-split']);
    w.dispose();
  });

  it('is nowhere below the last one of the note', () => {
    const w = anew(1);
    key(w, 'j');
    w.sched.advance(30_000);
    expect(w.app.core.rows('inbox').map(num).join(' ')).toBe('8 7 6 5 4 3 2 1');
    expect(w.app.engine.broken).toBe(false);
    w.dispose();
  });
});
