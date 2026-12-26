/**
 * The search for what is on Home, on its way through the runner and the
 * model of Gmail: when it goes, what goes before it, and what its answer
 * says of mail the user changes meanwhile.
 */
import { describe, expect, it } from 'vitest';
import { mail, started, world, type World } from '../sim/world';
import { DEFAULT_HOME, homeQuery } from './home';
import { HOME, INBOX, searchOf } from './types';

const SEARCH = searchOf(homeQuery(DEFAULT_HOME));
/** Two starred ones, of which o1 was archived long ago. */
const some = () => [mail('t1'), mail('s1', [], { starred: true }), mail('o1', [], { starred: true, inbox: false }), mail('t2')];
const asked = (w: World, from = 0): string[] => w.calls.slice(from).map((c) => (c.type === 'read' ? (c.list === INBOX ? 'the inbox' : c.list === SEARCH ? 'the search' : c.list) : c.type));

describe('the search for what is on Home', () => {
  it('goes after the inbox, and what it finds is on Home', () => {
    const w = world(some());
    w.runner.search();
    w.runner.refresh();
    w.core.show(HOME);
    w.sched.drain();
    // (Nothing else was asked for when it was: it went at once.)
    expect(asked(w)).toEqual(['the search', 'the inbox']);
    expect(w.core.rows()).toEqual(['s1', 'o1']);
    const v = world(some());
    v.runner.refresh();
    v.runner.search();
    expect(v.runner.idle()).toBe(false);
    v.sched.drain();
    expect(asked(v)).toEqual(['the inbox', 'the search']);
    expect([v.runner.idle(), v.core.rows(HOME)]).toEqual([true, ['s1', 'o1']]);
  });

  it('waits until what the user did has gone to Gmail, and until no email is being read', () => {
    const w = started(some());
    const from = w.calls.length;
    w.core.act({ type: 'star', on: true });
    w.runner.search();
    w.core.point('t2');
    w.core.act({ type: 'star', on: true });
    w.sched.drain();
    expect(asked(w, from)).toEqual(['act', 'act', 'the search']);
    expect(w.core.rows(HOME)).toEqual(['t1', 's1', 'o1', 't2']);
    w.core.open('t1');
    w.sched.drain();
    const reading = w.calls.length;
    w.runner.search();
    w.sched.advance(60_000);
    expect(asked(w, reading)).toEqual([]);
    w.core.close();
    w.sched.drain();
    expect(asked(w, reading)).toEqual(['close', 'the search']);
  });

  // (It takes Gmail off the page that shows what came of the change.)
  it.each([
    ["Gmail's word on it", {}, ['act', 'the search']],
    ['a look at the inbox, where Gmail neither says so nor takes the row away', { noNotice: 1, keptRow: 1 }, ['act', 'the inbox', 'the search']],
  ])('and until it is certain that Gmail did it: %s', (_, habits, calls) => {
    const owed: number[] = [];
    const w = started(some(), { habits, before: (call, at) => void (call.type === 'read' && call.list === SEARCH && owed.push(at.core.commands.open().length)) });
    const from = w.calls.length;
    w.core.act({ type: 'archive' });
    w.runner.search();
    w.sched.drain();
    expect([asked(w, from), owed]).toEqual([calls, [0]]);
  });

  it('is one at a time, and one more for however many were asked for meanwhile', () => {
    const w = started(some());
    const from = w.calls.length;
    for (let i = 0; i < 5; i++) w.runner.search();
    w.sched.drain();
    expect(asked(w, from)).toEqual(['the search', 'the search']);
  });

  it('that was cut short for an email is made again once that is closed and nothing else waits', () => {
    const w = started(some());
    w.sched.drain();
    const from = w.calls.length;
    w.runner.search();
    w.sched.advance(20);
    w.core.open('t1');
    w.sched.advance(10_000);
    expect(asked(w, from)).toEqual(['the search', 'open']);
    expect([w.runner.idle(), w.core.rows(HOME)]).toEqual([false, ['s1']]);
    // What the user does goes first.
    w.core.close();
    w.core.act({ type: 'star', on: true });
    w.sched.drain();
    expect(asked(w, from)).toEqual(['the search', 'open', 'close', 'act', 'the search']);
    expect([w.runner.idle(), w.core.rows(HOME)]).toEqual([true, ['t1', 's1', 'o1']]);
  });

  it('is not made at all when no section can hold mail that is outside the inbox', () => {
    const w = started(some());
    w.set({ home: [{ id: 'a', name: 'Starred', query: 'is:starred in:inbox' }] });
    const from = w.calls.length;
    w.runner.search();
    w.sched.drain();
    expect([asked(w, from), w.runner.idle(), w.core.rows(HOME)]).toEqual([[], true, ['s1']]);
  });

  it('takes nothing back that the user did while it was on its way', () => {
    const w = started(some());
    w.core.show(HOME);
    w.runner.search();
    // Gmail is told of it after the search was asked for, and the row the search finds may be from before.
    w.core.point('s1');
    w.core.act({ type: 'star', on: false });
    w.sched.drain();
    expect([w.core.rows(), w.core.bundles()[0]!.total, w.gmail.box.get('s1')!.starred, w.core.facts('s1')!.starred]).toEqual([['s1', 'o1'], 1, false, false]);
    // Out of sight and back, only what fits is there.
    w.core.show(INBOX);
    w.core.show(HOME);
    expect(w.core.rows()).toEqual(['o1']);
  });

  it('one that does not come through changes nothing: what the last one found stands', () => {
    const w = started(some());
    w.runner.search();
    w.sched.drain();
    w.gmail.elsewhere('o1', { type: 'star', on: false });
    // (It is refused once, as Gmail refuses anything now and then.)
    w.gmail.habits.refused = 1;
    w.runner.search();
    w.sched.drain();
    expect([w.core.rows(HOME), w.runner.idle()]).toEqual([['s1', 'o1'], true]);
    w.runner.search();
    w.sched.drain();
    expect(w.core.rows(HOME)).toEqual(['s1']);
  });
});

describe('that search while Home has nothing to show', () => {
  /** A tab that starts on Home: its search and the inbox are both due. */
  const start = (more: Parameters<typeof world>[1] = {}): World => {
    const w = world(some(), more);
    w.core.show(HOME);
    w.core.await(true);
    w.runner.hold(true);
    w.runner.refresh();
    w.runner.search();
    return w;
  };

  it('goes before the inbox, once it is known what there is to ask', () => {
    const w = start();
    w.sched.advance(5_000);
    expect([asked(w), w.core.waiting, w.runner.idle()]).toEqual([[], true, false]);
    w.runner.hold(false);
    w.sched.drain();
    expect([asked(w), w.core.waiting, w.core.rows(), w.runner.idle()]).toEqual([['the search', 'the inbox'], false, ['s1', 'o1'], true]);
  });

  it('goes after the inbox where the user has gone to a bundle meanwhile', () => {
    const w = start();
    w.core.show(INBOX);
    w.runner.hold(false);
    w.sched.drain();
    expect(asked(w)).toEqual(['the inbox', 'the search']);
  });

  it('goes at once where the user is back on Home while the inbox is read, and the inbox is read again after it', () => {
    const w = start();
    w.core.show(INBOX);
    w.runner.hold(false);
    w.sched.advance(20);
    expect(asked(w)).toEqual(['the inbox']);
    w.core.show(HOME);
    w.sched.drain();
    expect([asked(w), w.core.waiting, w.core.rows(), w.runner.idle()]).toEqual([['the inbox', 'the search', 'the inbox'], false, ['s1', 'o1'], true]);
  });

  it('is made once more after the inbox where nothing came of it, and not a third time', () => {
    const w = start({ habits: { refused: 1 } });
    w.runner.hold(false);
    w.sched.drain();
    expect(asked(w).slice(0, 3)).toEqual(['the search', 'the inbox', 'the search']);
    expect([asked(w).filter((x) => x === 'the search').length, w.core.waiting]).toEqual([2, false]);
  });

  it('has come to nothing, and is asked for anew meanwhile: the inbox goes first all the same', () => {
    const w = start({ habits: { refused: 1 } });
    w.runner.hold(false);
    w.sched.advance(20);
    expect(asked(w)).toEqual(['the search']);
    // (The user presses Refresh, or is back on the tab.)
    w.runner.search();
    w.sched.drain();
    expect(asked(w).slice(0, 3)).toEqual(['the search', 'the inbox', 'the search']);
    expect([asked(w).filter((x) => x === 'the search').length, w.core.waiting]).toEqual([2, false]);
  });

  it('is not made again and again while the inbox cannot be read either: once after a read of it', () => {
    const w = start({ habits: { cutRead: 1 } });
    // (Gmail is on another view: neither can be made, and both are answered with nothing.)
    const hear = w.runner.handle.bind(w.runner);
    w.runner.handle = (ev) => hear(ev.type === 'rows' ? { ...ev, rows: [], complete: false } : ev);
    w.runner.hold(false);
    w.sched.advance(60_000);
    const went = asked(w);
    expect(went.slice(0, 3)).toEqual(['the search', 'the inbox', 'the search']);
    expect([went.length > 3, went.filter((x, i) => x === 'the search' && went[i - 1] === x), w.core.waiting]).toEqual([true, [], true]);
  });

  it('cut short for an email it goes first again, and nothing the user does waits for what is not known yet', () => {
    const w = start();
    w.runner.hold(false);
    w.sched.advance(20);
    w.core.loaded(INBOX, w.core.mail.tick(), some().filter((f) => f.inbox), false);
    w.core.show(INBOX);
    w.core.open('t1');
    w.sched.advance(5_000);
    expect(asked(w)).toEqual(['the search', 'open']);
    w.runner.hold(true);
    w.core.show(HOME);
    w.sched.advance(5_000);
    expect(asked(w)).toEqual(['the search', 'open', 'close']);
    w.runner.hold(false);
    w.sched.drain();
    expect(asked(w)).toEqual(['the search', 'open', 'close', 'the search', 'the inbox']);
    expect(w.core.rows()).toEqual(['s1', 'o1']);
  });
});
