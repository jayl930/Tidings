/**
 * "Mark read as soon as an email opens" is on, and Gmail marks what it has up
 * at once, after some seconds, or never (the user's own setting there): an
 * email the user has read is read in Gmail too. Gmail is told so at most
 * once, and not at all where it did it by itself.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts } from '../core/types';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const A = 'thread-f:3';
const B = 'thread-f:2';
const MAILS: Facts[] = [mail(A, ['Work']), mail(B, ['Work']), mail('thread-f:1', ['News'], { unread: false })];

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

/** `marks`: after how long Gmail marks an email it has up, ms. Null: never. */
function start(marks: number | null, split = false, more: Partial<Parameters<typeof appWorld>[1]> = {}): AppWorld {
  const w = appWorld(MAILS, { split, settings: {}, prefs: { markReadOnOpen: true }, quirks: { staysUnread: marks === null ? 1 : 0 }, ...more });
  worlds.push(w);
  w.gmail.marksAfter = marks;
  w.sched.advance(20_000);
  return w;
}
function open(w: AppWorld, id: string, stay: number): void {
  w.app.core.open(id);
  for (let i = 0; i < 200 && w.app.runner.showing() !== id; i++) w.sched.advance(25);
  expect(w.app.runner.showing()).toBe(id);
  w.sched.advance(stay);
}
function key(w: AppWorld, k: string, ms = 0, shiftKey = false): void {
  const { doc } = w.gmail;
  doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }) as unknown as Event);
  w.sched.advance(ms);
}
/** How it is on our screen, and in Gmail. */
const says = (w: AppWorld, id = A) => [w.app.core.facts(id)!.unread, w.gmail.box.get(id)!.unread].map((x) => (x ? 'unread' : 'read')).join(' / ');
/** What Gmail was told of who has read what. */
const told = (w: AppWorld) => w.gmail.did.filter((d) => d.op.type === 'read').map((d) => [d.op.type === 'read' && d.op.on ? 'read' : 'unread', ...d.ids]);

for (const split of [false, true])
  describe(split ? 'beside the list' : 'on the whole screen', () => {
    for (const marks of [0, 1000, 3000, 20_000, null])
      for (const stay of [1000, 5000])
        it(`Gmail marks ${marks === null ? 'never' : `after ${marks} ms`}, and the email is left after ${stay} ms`, () => {
          const w = start(marks, split);
          open(w, A, stay);
          key(w, 'Escape', 15_000);
          expect(says(w)).toBe('read / read');
          const byItself = marks !== null && marks <= stay;
          expect(told(w)).toEqual(byItself ? [] : [['read', A]]);
          w.app.runner.refresh();
          w.sched.advance(15_000);
          expect([says(w), told(w).length, w.app.core.commands.open()]).toEqual(['read / read', byItself ? 0 : 1, []]);
        });

    it('j to the next one: both are read once the list is seen again', () => {
      const w = start(null, split);
      open(w, A, 1500);
      key(w, 'j', 4000);
      expect(w.app.core.view.open).toBe(B);
      expect(says(w)).toMatch(/^read/);
      key(w, 'Escape', 15_000);
      expect([says(w), says(w, B)]).toEqual(['read / read', 'read / read']);
      expect(told(w).map((t) => t[0])).not.toContain('unread');
    });

    it('Shift U after it was read wins, also where Gmail never marked it', () => {
      const w = start(null, split);
      open(w, A, 2000);
      key(w, 'U', 15_000, true);
      expect(says(w)).toBe('unread / unread');
      w.app.runner.refresh();
      w.sched.advance(15_000);
      expect([says(w), told(w).filter((t) => t[0] === 'read')]).toEqual(['unread / unread', []]);
    });

    it('z is for the change before it, and not for the reading', () => {
      const w = start(null, split);
      w.app.core.actOn([B], { type: 'star', on: true });
      w.sched.advance(8000);
      open(w, A, 2000);
      key(w, 'Escape', 15_000);
      expect(says(w)).toBe('read / read');
      key(w, 'z', 15_000);
      expect([says(w), w.gmail.box.get(B)!.starred]).toEqual(['read / read', false]);
    });
  });

it.each([0, 3000, null])('another message comes into it while it is read or right after, Gmail marks after %s ms: that one stays unread', (marks) => {
  for (const [stay, after] of [[2000, 0], [5000, 0], [2000, 300]] as const) {
    const w = start(marks);
    open(w, A, stay);
    if (after) key(w, 'Escape', after);
    w.gmail.bump(A);
    w.sched.advance(300);
    if (!after) key(w, 'Escape');
    w.sched.advance(15_000);
    w.app.runner.refresh();
    w.sched.advance(15_000);
    const is = `after ${stay} ms, the message ${after ? 'after' : 'before'} leaving`;
    // (Gmail itself marks it as long as it has it up.)
    expect([told(w), marks !== null || says(w) === 'unread / unread'], is).toEqual([[], true]);
  }
});

it('with a second tab: it is read in both, and Gmail is told once', () => {
  const w = start(null);
  const other = start(null, false, { beside: w });
  open(w, A, 2000);
  key(w, 'Escape', 15_000);
  other.app.runner.refresh();
  other.sched.advance(15_000);
  expect([says(w), says(other)]).toEqual(['read / read', 'read / read']);
  expect([...told(w), ...told(other)]).toEqual([['read', A]]);
});

it('an email with several messages is read as a whole, once; one that comes later makes it unread again', () => {
  const w = start(null);
  w.gmail.bump(A);
  w.gmail.bump(A);
  w.app.runner.refresh();
  w.sched.advance(15_000);
  open(w, A, 2000);
  key(w, 'Escape', 15_000);
  expect([says(w), told(w)]).toEqual(['read / read', [['read', A]]]);
  w.gmail.bump(A);
  w.app.runner.refresh();
  w.sched.advance(15_000);
  expect([says(w), told(w).length]).toEqual(['unread / unread', 1]);
});
