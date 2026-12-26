/**
 * "Mark read as soon as an email opens" turned off: the row of an email that
 * is up says what Gmail's own list says of it, and the keys that mark mail
 * read and unread, and z, are right about it whatever Gmail has made of it.
 */
import { describe, expect, it } from 'vitest';
import { mail, started, world, type World } from '../sim/world';
import { INBOX, type Op } from './types';

const READ: Op = { type: 'read', on: true };
const UNREAD: Op = { type: 'read', on: false };
const MAILS = [mail('a'), mail('b'), mail('c')];

/** An inbox that was read. `gmail`: whether Gmail marks what it has up as read. */
function off(gmail: 'marks' | 'never'): World {
  const w = started(MAILS, { habits: { staysUnread: gmail === 'never' ? 1 : 0 } });
  w.core.readsAtOnce = () => false;
  return w;
}
const shows = (w: World, id = 'a'): string => (w.core.facts(id)!.unread ? 'unread' : 'read');
const has = (w: World, id = 'a'): string => (w.gmail.box.get(id)!.unread ? 'unread' : 'read');
const until = (w: World, is: () => boolean): void => {
  for (let i = 0; i < 100 && !is(); i++) w.sched.advance(50);
  expect(is()).toBe(true);
};
/** The email `a` is up, and Gmail has done with it what it does. */
function up(w: World): void {
  w.core.open('a');
  until(w, () => w.runner.showing() === 'a');
  w.sched.advance(4000);
}
const close = (w: World): void => (w.core.close(), w.sched.drain());

describe('an email that is up, with "Mark read as soon as an email opens" off', () => {
  it('shows as unread until Gmail\'s list says that it is read, and is read at once where the option is on', () => {
    const on = started(MAILS);
    on.core.open('a');
    until(on, () => on.runner.showing() === 'a');
    expect(shows(on)).toBe('read');

    const w = off('marks');
    up(w);
    expect([shows(w), has(w)]).toEqual(['unread', 'read']);
    close(w);
    expect(shows(w)).toBe('read');
  });

  it('stays unread where Gmail never marks it, and Gmail is told nothing of it', () => {
    const w = off('never');
    up(w);
    close(w);
    expect([shows(w), has(w)]).toEqual(['unread', 'unread']);
    expect(w.calls.filter((c) => c.type === 'act')).toEqual([]);
  });

  it('the same for one the user opened by a way of Gmail\'s own, also where its row is known only later', () => {
    const w = off('never');
    w.runner.handle({ type: 'entered', id: 'a' });
    expect([w.core.view.open, shows(w)]).toEqual(['a', 'unread']);

    const later = world(MAILS);
    later.core.readsAtOnce = () => false;
    later.runner.handle({ type: 'entered', id: 'a' });
    later.core.observed(INBOX, later.core.mail.tick(), MAILS, false);
    expect([later.core.view.open, shows(later)]).toEqual(['a', 'unread']);
  });

  for (const gmail of ['marks', 'never'] as const) {
    it(`Shift+U closes it and it is unread in Gmail, z makes it read again (Gmail ${gmail})`, () => {
      const w = off(gmail);
      up(w);
      expect(w.core.act(UNREAD)).not.toBeNull();
      expect([w.core.view.open, shows(w)]).toEqual([null, 'unread']);
      w.sched.drain();
      expect([shows(w), has(w), w.core.commands.open()]).toEqual(['unread', 'unread', []]);
      w.core.undo();
      expect(shows(w)).toBe('read');
      w.sched.drain();
      expect([shows(w), has(w)]).toEqual(['read', 'read']);
      expect(w.core.failures()).toEqual([]);
    });

    it(`Shift+I shows it as read at once, z as unread, and Gmail has it so in the end (Gmail ${gmail})`, () => {
      const w = off(gmail);
      up(w);
      w.core.act(READ);
      expect([w.core.view.open, shows(w)]).toEqual(['a', 'read']);
      close(w);
      expect([shows(w), has(w)]).toEqual(['read', 'read']);
      w.core.undo();
      expect(shows(w)).toBe('unread');
      w.sched.drain();
      expect([shows(w), has(w)]).toEqual(['unread', 'unread']);
      expect(w.core.failures()).toEqual([]);
    });
  }

  it('marked unread with a button of Gmail\'s it closes like any other, and z is for that', () => {
    const w = off('marks');
    up(w);
    w.core.theirs({ cmd: 1000, op: UNREAD, ids: ['a'] });
    expect([w.core.view.open, shows(w)]).toEqual([null, 'unread']);
    expect(w.core.undo()?.op).toEqual(READ);
  });
});
