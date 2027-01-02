/**
 * What Gmail is asked for a bundle the user goes to before the inbox was read
 * (bundleFirst.ts), on its way through the runner and the model of Gmail: when
 * that goes, what waits for it, and that it goes once.
 */
import { describe, expect, it } from 'vitest';
import { mail, world, type World, type WorldOptions } from '../sim/world';
import { DEFAULT_HOME, homeQuery } from './home';
import type { Noted } from './lastInbox';
import { allView, HOME, INBOX, NO_LABEL, searchOf, type Facts } from './types';

const HOMES = searchOf(homeQuery(DEFAULT_HOME));
/** Pages of three. "Far" is on the last two only, "Near" all on the first, "Both" on the first and the third. */
const MAILS = [mail('n1', ['Near']), mail('b1', ['Both']), mail('x1'), mail('f1', ['Far']), mail('w1', ['Work/a']), mail('w2', ['Work/b']), mail('f2', ['Far']), mail('b2', ['Both']), mail('x2')];
const noted = (mails: readonly Facts[]): Noted[] => mails.map(({ id, unread, labels, labelColors }) => ({ id, unread, labels, labelColors }));
const asked = (w: World, from = 0): string[] => w.calls.slice(from).map((c) => (c.type === 'read' ? (c.list === INBOX ? 'the inbox' : c.list === HOMES ? 'Home' : c.list.replace('search:', '')) : c.type));

/** A tab whose panel has the note of the last time, with Gmail's first page there and the inbox being read. */
function tab(o: WorldOptions = {}, note: readonly Facts[] | null = MAILS): World {
  const w = world(MAILS, { page: 3, ...o });
  if (note) w.core.remember(noted(note));
  w.core.observed(INBOX, w.core.mail.tick(), MAILS.slice(0, 3), false);
  w.core.show(HOME);
  w.runner.refresh();
  return w;
}

describe('a bundle the user goes to before the inbox was read', () => {
  it('has its rows from a search of its own, before the inbox, which is read after it', () => {
    const w = tab();
    w.sched.advance(100);
    w.core.show('label:Far');
    let rows: readonly string[] = [];
    w.core.watch(() => (rows = rows.length ? rows : w.core.rows()));
    w.sched.drain();
    expect(asked(w)).toEqual(['the inbox', 'in:inbox label:far', 'the inbox']);
    // (The first time there were any, all of them were there.)
    expect([rows, w.core.rows(), w.core.readThrough, w.runner.idle()]).toEqual([['f1', 'f2'], ['f1', 'f2'], true, true]);
    expect(w.core.rows(INBOX)).toEqual(MAILS.map((f) => f.id));
  });

  it.each([
    ['some of its mail is on the first page and more is noted', 'label:Both', 'in:inbox label:both'],
    ['it is "No label"', NO_LABEL, 'in:inbox has:nouserlabels'],
  ])('also where %s', (_, key, words) => {
    const w = tab();
    w.core.show(key as never);
    w.sched.drain();
    expect(asked(w)).toEqual(['the inbox', words, 'the inbox']);
  });

  it.each([
    ['a bundle whose mail is all on the first page', (w: World) => w.core.show('label:Near')],
    ['the whole inbox', (w: World) => w.core.show(INBOX)],
    ['Home', (w: World) => w.core.show(HOME)],
  ])('nothing is asked for %s', (_, go) => {
    const w = tab();
    go(w);
    w.sched.drain();
    expect(asked(w)).toEqual(['the inbox']);
  });

  it('nor once the inbox was read, whatever the bundle has', () => {
    const w = tab();
    w.sched.drain();
    for (const key of ['label:Far', 'label:Gone', NO_LABEL] as const) w.core.show(key);
    w.sched.drain();
    expect(asked(w)).toEqual(['the inbox']);
  });

  it('nor for what is there without a note: the rows of the first page are all that is known of it', () => {
    const w = tab({}, null);
    w.core.show('label:Both');
    w.sched.drain();
    expect(asked(w)).toEqual(['the inbox']);
  });

  it('the bundle they go to next is the one that is wanted: the search for the one before is cut short', () => {
    const w = tab();
    w.core.show('label:Far');
    w.sched.advance(130);
    const were = w.hurried;
    w.core.show('label:Both');
    expect(w.hurried).toBe(were + 1);
    w.sched.drain();
    expect(asked(w)).toEqual(['the inbox', 'in:inbox label:far', 'in:inbox label:both', 'the inbox']);
    expect(w.core.rows()).toEqual(['b1', 'b2']);
  });

  it('back on Home, what is on Home is asked for first', () => {
    const w = tab();
    w.core.await(true);
    w.runner.search();
    w.core.show('label:Far');
    w.sched.advance(130);
    w.core.show(HOME);
    w.sched.drain();
    expect(asked(w)).toEqual(['the inbox', 'in:inbox label:far', 'Home', 'the inbox']);
  });

  it('cuts the search for Home short, which is made after the inbox then', () => {
    const w = world(MAILS, { page: 3 });
    w.core.remember(noted(MAILS));
    w.core.show(HOME);
    w.core.await(true);
    w.runner.refresh();
    w.runner.search();
    w.sched.advance(20);
    // (The first look at Gmail's list was not in yet as that was asked for.)
    const from = asked(w).length;
    w.core.show('label:Far');
    w.sched.drain();
    expect(asked(w).slice(from)).toEqual(['in:inbox label:far', 'the inbox', 'Home']);
  });

  it('that search could not be made: it is not made again, and the rows come with the inbox', () => {
    const w = tab();
    w.sched.advance(100);
    w.gmail.habits.refused = 1;
    w.core.show('label:Far');
    w.sched.drain();
    expect(asked(w).filter((x) => x === 'in:inbox label:far')).toHaveLength(1);
    expect([w.core.rows(), w.core.readThrough]).toEqual([['f1', 'f2'], true]);
  });

  it('that search came to nothing, and the inbox is not read to its end either: it is made again after that', () => {
    const w = tab();
    w.sched.advance(100);
    Object.assign(w.gmail.habits, { refused: 1, cutRead: 1 });
    w.core.show('label:Far');
    const searches = (): number => asked(w).filter((x) => x === 'in:inbox label:far').length;
    while (searches() < 1 || asked(w).at(-1) !== 'the inbox') w.sched.advance(10);
    w.gmail.habits.refused = 0;
    while (searches() < 2 || w.core.rows().length < 2) w.sched.advance(10);
    // (Not all of the inbox is known by then. What was cut short is read again later.)
    expect([asked(w), w.core.rows(), w.core.readThrough]).toEqual([['the inbox', 'in:inbox label:far', 'the inbox', 'in:inbox label:far'], ['f1', 'f2'], false]);
    w.gmail.habits.cutRead = 0;
    w.sched.drain();
    expect([searches(), w.core.readThrough]).toEqual([2, true]);
  });

  it('what left the first page before that search was made is back in its place on z', () => {
    const w = tab();
    w.sched.advance(100);
    // (The last row of the page. The bundle that comes on screen after it has mail on a later one.)
    w.core.show('label:Near');
    w.core.actOn(['x1'], { type: 'archive' });
    w.core.show('label:Far');
    w.sched.drain();
    w.core.undo();
    w.sched.drain();
    expect(w.core.rows(INBOX)).toEqual(MAILS.map((f) => f.id));
  });

  it('nor does it count as the one for Home, which is asked for when it is due and not because of this one', () => {
    const w = tab();
    w.core.await(true);
    w.sched.advance(100);
    w.gmail.habits.refused = 1;
    w.core.show('label:Far');
    w.sched.drain();
    expect(asked(w)).toEqual(['the inbox', 'in:inbox label:far', 'the inbox']);
  });

  it('an email they open does not wait for it, and it is made again once that is closed', () => {
    const w = tab();
    w.core.show('label:Both');
    w.sched.advance(130);
    w.core.open('b1');
    w.sched.advance(10_000);
    const reading = asked(w);
    expect(reading.at(-1)).toBe('open');
    w.core.close();
    w.sched.drain();
    expect(asked(w).slice(reading.length)).toEqual(['close', 'in:inbox label:both', 'the inbox']);
  });

  it('with one bundle for each top-level label it asks for the labels below it as well, those the note has', () => {
    const w = tab({ grouping: { hidden: ['Work/b'], nested: 'parent' } });
    w.core.show('label:Work');
    w.sched.drain();
    expect(asked(w)[1]).toBe('in:inbox (label:work OR label:work-a)');
    expect(w.core.rows()).toEqual(['w1']);
  });

  it('"View all" has a search of its own', () => {
    const w = tab({ grouping: { hidden: [], nested: 'leaf', pinned: ['Far'] } });
    w.core.show(allView('Far'));
    w.sched.drain();
    expect(asked(w)).toEqual(['the inbox', 'label:far', 'the inbox']);
  });

  it('waits until it is known how the user has the bundles', () => {
    const w = tab();
    w.runner.hold(true);
    w.core.show('label:Far');
    w.sched.advance(5_000);
    expect(asked(w)).toEqual(['the inbox']);
    w.runner.hold(false);
    w.sched.drain();
    expect(w.core.rows()).toEqual(['f1', 'f2']);
  });
});
