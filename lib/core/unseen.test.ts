/** Mail that came up for the user and that they went on from before they had seen it: what the core and the queue make of it (Core.unseen, "Mail nobody has seen" in runner.ts). Whoever draws says what was seen: here the test does. */
import { describe, expect, it } from 'vitest';
import type { Facts, Op, ThreadId } from './types';
import { mail, started, type World } from '../sim/world';

const READ: Op = { type: 'read', on: true };
const MAILS = ['a', 'b', 'c', 'd'];

/** An inbox that was read, with somebody who says what was seen. */
function tab(more: Partial<Facts> = {}): World {
  const w = started(MAILS.map((id) => mail(id, [], more)));
  w.core.unseen = new Set();
  return w;
}
const until = (w: World, is: () => boolean): void => {
  for (let i = 0; i < 400 && !is(); i++) w.sched.advance(10);
  expect(is()).toBe(true);
};
/** That email is up. */
function up(w: World, id: ThreadId): void {
  w.core.open(id);
  until(w, () => w.runner.showing() === id);
}
/** Gmail has marked it as read. (With real Gmail that is so as soon as it is up.) */
const marked = (w: World, id: ThreadId): void => until(w, () => !w.gmail.box.get(id)!.unread);
/** `a` came up, and they went on to `b` before they had seen it. `b` they have seen. */
function passed(more: Partial<Facts> = {}): World {
  const w = tab(more);
  up(w, 'a');
  marked(w, 'a');
  up(w, 'b');
  w.core.saw('b');
  w.sched.advance(8000);
  return w;
}
const told = (w: World): string => w.calls.flatMap((c) => (c.type === 'act' ? [`${c.op.type}${c.op.type === 'read' && !c.op.on ? ' off' : ''} ${c.ids.join(' ')}`] : [])).join(', ');
const shows = (w: World, id = 'a'): string => (w.core.facts(id)!.unread ? 'unread' : 'read');
const has = (w: World, id = 'a'): string => (w.gmail.box.get(id)!.unread ? 'unread' : 'read');
const waits = (w: World): string => w.core.commands.open().map((c) => `${c.op.type} ${c.ids.join(' ')}`).join(', ');

describe('an email that came up unread', () => {
  it('shows as unread until it was seen, and is read from then on', () => {
    const w = tab();
    up(w, 'a');
    expect(shows(w)).toBe('unread');
    w.core.saw('a');
    expect([shows(w), w.core.unseen!.size]).toEqual(['read', 0]);
    w.core.close();
    w.sched.drain();
    expect([shows(w), told(w)]).toEqual(['read', '']);
  });

  it('gone on from before that, it is unread again: once no email is up, and not for a quiet moment', () => {
    const w = passed();
    expect([shows(w), has(w), waits(w)]).toEqual(['unread', 'read', 'read a']);
    w.runner.quiet(true);
    w.sched.advance(8000);
    expect([w.runner.away, told(w)]).toEqual([false, '']);
    w.runner.quiet(false);
    w.core.close();
    w.sched.drain();
    expect([shows(w), has(w), told(w), waits(w)]).toEqual(['unread', 'unread', 'read off a', '']);
  });

  it('so is one Gmail was sent on from before it was up, and that it had up all the same: it waits as long', () => {
    const w = tab({ unread: true });
    up(w, 'b');
    w.core.saw('b');
    const late = (id: ThreadId): void => {
      w.gmail.box.set(id, { ...w.gmail.box.get(id)!, unread: false });
      w.runner.handle({ type: 'peeked', id, late: true });
    };
    late('a');
    expect([shows(w), waits(w)]).toEqual(['unread', 'read a']);
    w.runner.quiet(true);
    w.sched.advance(8000);
    expect([w.runner.away, told(w), shows(w)]).toEqual([false, '', 'unread']);
    w.runner.quiet(false);
    w.core.close();
    w.sched.drain();
    expect([shows(w), has(w), told(w), waits(w)]).toEqual(['unread', 'unread', 'read off a', '']);
  });

  it('or where the user has rested for long, or nobody looks at the tab', () => {
    const w = passed();
    w.runner.rested();
    w.sched.advance(8000);
    // (They were not quiet: there is no such rest.)
    expect(told(w)).toBe('');
    w.runner.quiet(true);
    w.runner.rested();
    // (Said once more, it is quiet as before.)
    w.runner.quiet(true);
    w.sched.advance(8000);
    expect([has(w), w.runner.showing()]).toEqual(['unread', 'b']);

    const out = passed();
    out.runner.seen(false);
    out.runner.quiet(true);
    out.sched.advance(8000);
    expect([has(out), out.runner.showing()]).toEqual(['unread', 'b']);
  });

  it('was read before, or nobody says what was seen: then Gmail is told nothing', () => {
    const w = passed({ unread: false });
    w.core.close();
    w.sched.drain();
    expect([shows(w), told(w)]).toEqual(['read', '']);
    const nobody = started(MAILS.map((id) => mail(id)));
    up(nobody, 'a');
    expect(shows(nobody)).toBe('read');
    up(nobody, 'b');
    nobody.core.close();
    nobody.sched.drain();
    expect([shows(nobody), told(nobody)]).toEqual(['read', '']);
  });
});

describe('what the user does with mail that waits to be unread again', () => {
  it('marked as read by them it is read, and Gmail is told nothing; z makes it unread', () => {
    const w = passed();
    expect(w.core.actOn(['a'], READ)).not.toBeNull();
    expect([shows(w), w.core.commands.open().filter((c) => c.mends)]).toEqual(['read', []]);
    w.core.close();
    w.sched.drain();
    // (Whether Gmail has it so nobody has seen yet: it may be told, and never the other thing.)
    expect([shows(w), has(w), told(w).includes('off')]).toEqual(['read', 'read', false]);
    w.core.undo();
    w.sched.drain();
    expect([shows(w), has(w), told(w).endsWith('read off a')]).toEqual(['unread', 'unread', true]);
  });

  it('marked as read, and that taken back before Gmail was told, it waits to be unread again as before', () => {
    const w = passed();
    w.core.actOn(['a'], READ);
    expect(waits(w)).toBe('read a');
    w.core.undo();
    w.sched.advance(100);
    expect([shows(w), waits(w), w.core.commands.open().map((c) => [c.op, c.unseen])]).toEqual(['unread', 'read a', [[{ type: 'read', on: false }, true]]]);
    w.core.close();
    w.sched.drain();
    expect([shows(w), has(w), told(w)]).toEqual(['unread', 'unread', 'read off a']);
  });

  it('opened once more and gone on from again, it is told once', () => {
    const w = passed();
    up(w, 'a');
    expect(shows(w)).toBe('unread');
    w.core.close();
    w.sched.drain();
    expect([shows(w), has(w), told(w)]).toEqual(['unread', 'unread', 'read off a']);
  });

  it('gone on from once more, to another email, it waits as before, and not twice', () => {
    const w = passed();
    up(w, 'a');
    up(w, 'c');
    expect([shows(w), waits(w)]).toEqual(['unread', 'read a']);
  });

  it('opened once more and seen, it is read', () => {
    const w = passed();
    up(w, 'a');
    w.core.saw('a');
    w.core.close();
    w.sched.drain();
    expect([shows(w), told(w), waits(w)]).toEqual(['read', '', '']);
  });

  it('brought back to the inbox it is unread again after that, not before', () => {
    const w = tab();
    up(w, 'a');
    marked(w, 'a');
    w.core.act({ type: 'archive' });
    w.sched.advance(8000);
    const open = w.core.view.open;
    if (open !== null) w.core.saw(open);
    expect(waits(w)).toBe('read a');
    w.core.undo();
    expect(waits(w)).toBe('inbox a, read a');
    w.core.close();
    w.sched.drain();
    expect([shows(w), has(w), w.gmail.box.get('a')!.inbox]).toEqual(['unread', 'unread', true]);
  });
});
