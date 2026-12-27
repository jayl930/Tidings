/**
 * Quick steps from one email to the next (a key held down, or pressed again
 * and again): which emails Gmail is asked for, at which moment, and what is
 * read afterwards. When the keys rest is the screen's to say
 * (lib/screen/reading.ts); here it is `rest`.
 */
import { describe, expect, it } from 'vitest';
import { mail, started, type World } from '../sim/world';
import type { Port } from './port';
import { HOME, INBOX, type Op } from './types';

const ARCHIVE: Op = { type: 'archive' };
const six = () => ['t1', 't2', 't3', 't4', 't5', 't6'].map((id) => mail(id));

/** The emails Gmail was asked for, in order. */
const asked = (w: World) => w.calls.flatMap((c) => (c.type === 'open' ? [c.id] : []));
/** The unread mail, as our list says and as Gmail has it. */
const unread = (w: World) => ({
  ours: w.core.rows().filter((id) => w.core.facts(id)!.unread),
  gmails: w.gmail.query(INBOX).flatMap((f) => (f.unread ? [f.id] : [])),
});
/** The first email is up. */
const reading = (more: Parameters<typeof started>[1] = {}): World => {
  const w = started(six(), more);
  w.core.open('t1');
  w.sched.drain();
  expect(w.runner.showing()).toBe('t1');
  return w;
};

describe('an email the user may only be passing by', () => {
  it('is the one being read, and Gmail is asked for it once the user rests on it, not before', () => {
    const w = reading();
    w.core.move(1, true);
    expect([w.core.view.open, w.core.view.cursor, w.core.passing]).toEqual(['t2', 't2', true]);
    w.sched.advance(5000);
    expect(asked(w)).toEqual(['t1']);
    expect(w.runner.showing()).toBe('t1');
    w.core.rest();
    expect([asked(w), w.core.passing]).toEqual([['t1', 't2'], false]);
    // Said once more it asks for nothing.
    w.core.rest();
    w.sched.drain();
    expect(asked(w)).toEqual(['t1', 't2']);
    expect(w.runner.idle()).toBe(true);
  });

  it('is not read by that: in a run of quick steps only the one it began with and the one it ended on are, for us and for Gmail', () => {
    const w = reading();
    // The first step goes at once.
    w.core.move(1, true);
    w.core.rest();
    // The others while that one is still on its way, and after it came up.
    w.core.move(1, true);
    w.sched.advance(2000);
    expect(w.runner.showing()).toBe('t2');
    w.core.move(1, true);
    w.core.move(1, true);
    w.sched.advance(2000);
    expect(asked(w)).toEqual(['t1', 't2']);
    expect(w.runner.showing()).toBe('t2');
    w.core.rest();
    w.sched.drain();
    expect(asked(w)).toEqual(['t1', 't2', 't5']);
    expect(w.runner.showing()).toBe('t5');
    expect(unread(w)).toEqual({ ours: ['t3', 't4', 't6'], gmails: ['t3', 't4', 't6'] });
  });

  it('archived on Home, the email before it stays up as long as that: Gmail, which would leave it, is told once the user rests', () => {
    const w = started([mail('t1', [], { starred: true }), mail('t2', [], { starred: true }), mail('t3', [], { starred: true })]);
    w.core.show(HOME);
    w.core.open('t1');
    w.sched.drain();
    w.core.act(ARCHIVE, 'next');
    w.core.move(1, true);
    w.sched.advance(5000);
    expect([w.core.view.open, w.runner.showing(), w.gmail.box.get('t1')!.inbox]).toEqual(['t2', 't1', true]);
    w.core.rest();
    w.sched.drain();
    expect([w.core.view.open, w.runner.showing(), w.gmail.box.get('t1')!.inbox]).toEqual(['t2', 't2', false]);
  });

  it('back on the email that is up: Gmail is asked for nothing', () => {
    const w = reading();
    w.core.move(1, true);
    w.core.move(-1, true);
    w.core.rest();
    w.sched.drain();
    expect(asked(w)).toEqual(['t1']);
    expect(w.core.view.open).toBe('t1');
    expect(w.runner.idle()).toBe(true);
  });

  it('e is about the row the cursor is on, not about the email that is still up, and the next one is asked for at once', () => {
    const w = reading();
    w.core.move(1, true);
    w.core.move(1, true);
    const c = w.core.act(ARCHIVE)!;
    expect(c.ids).toEqual(['t3']);
    expect([w.core.view.open, w.core.passing]).toEqual(['t4', false]);
    w.sched.drain();
    expect(asked(w)).toEqual(['t1', 't4']);
    // (Gmail is told once the user is quiet: it would have gone back to its list for that before the next email.)
    expect(c.state).toBe('queued');
    w.runner.quiet(true);
    w.sched.drain();
    expect(w.gmail.query(INBOX).map((f) => f.id)).toEqual(['t1', 't2', 't4', 't5', 't6']);
    expect(w.runner.showing()).toBe('t4');
  });

  it('is one like any other once the user has gone on from it: archived, brought back and next in turn, it opens', () => {
    const w = reading();
    w.core.move(5, true);
    w.core.act(ARCHIVE);
    w.core.rest();
    w.sched.drain();
    expect(w.runner.showing()).toBe('t5');
    w.core.undo();
    w.sched.drain();
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5', 't6']);
    w.core.act(ARCHIVE);
    w.sched.drain();
    expect([w.core.view.open, w.runner.showing()]).toEqual(['t6', 't6']);
  });

  it('a click on its row asks for it at once, and so does a step that is not a quick one', () => {
    const w = reading();
    w.core.move(1, true);
    w.core.open('t2');
    expect(asked(w)).toEqual(['t1', 't2']);
    w.sched.drain();
    w.core.move(1, true);
    w.core.point('t3');
    expect(asked(w)).toEqual(['t1', 't2', 't3']);
    w.sched.drain();
    w.core.move(1);
    expect(asked(w)).toEqual(['t1', 't2', 't3', 't4']);
  });

  it('a step past the last row changes nothing: neither is the last email asked for by it, nor is one that was asked for held back', () => {
    const w = reading();
    w.core.move(5, true);
    w.core.move(1, true);
    expect([w.core.view.open, w.core.passing, asked(w)]).toEqual(['t6', true, ['t1']]);
    w.core.rest();
    w.core.move(1, true);
    expect([w.core.passing, asked(w)]).toEqual([false, ['t1', 't6']]);
  });

  it('the list with no email up knows nothing of it', () => {
    const w = started(six());
    w.core.move(1, true);
    expect([w.core.view.cursor, w.core.view.open, w.core.passing]).toEqual(['t2', null, false]);
  });

  it('bundles are switched off in the middle of a run: the email the user is on still opens', () => {
    const w = reading();
    w.core.move(2, true);
    w.runner.finish();
    w.sched.drain();
    expect(asked(w)).toEqual(['t1', 't3']);
  });

  it('says where a step would lead, and nowhere at either end', () => {
    const w = started(six());
    expect([w.core.beyond(1), w.core.beyond(-1), w.core.beyond(3), w.core.beyond(99)]).toEqual(['t2', null, 't4', 't6']);
    w.core.move(99);
    expect([w.core.beyond(1), w.core.beyond(-1)]).toEqual([null, 't5']);
    expect(started([]).core.beyond(1)).toBeNull();
  });
});

describe('gone on from an email that is still on its way', () => {
  /** Which emails Gmail was to be sent on to, each once. This Gmail does not do it: each request is answered as ever. (`says`: that it does.) */
  const sentOn = (w: World, says = false): Set<string> => {
    const ids = new Set<string>();
    (w.runner as unknown as { port: Port }).port.instead = (id) => (ids.add(id), says);
    return ids;
  };

  it('Gmail is sent on to the one the user rests on, and to none they may only be passing by', () => {
    const w = reading();
    const on = sentOn(w);
    w.core.open('t2');
    w.core.move(1, true);
    expect([...on]).toEqual([]);
    w.core.rest();
    expect([...on]).toEqual(['t3']);
    w.sched.drain();
    expect([w.core.view.open, w.runner.showing(), w.runner.idle()]).toEqual(['t3', 't3', true]);
  });

  it('sent on, it has that one to show: where another one comes up all the same the reading is over, as ever', () => {
    const w = reading();
    const on = sentOn(w, true);
    w.core.open('t2');
    w.core.open('t3');
    w.sched.drain();
    expect([...on, w.core.view.open, w.runner.showing(), w.runner.idle()]).toEqual(['t3', null, null, true]);
  });

  it('not back to the one that is still up', () => {
    const w = reading();
    const on = sentOn(w);
    w.core.open('t2');
    w.core.open('t1');
    w.sched.drain();
    expect([...on, w.runner.showing()]).toEqual(['t1']);
  });

  it('not while a change waits that is about the one that is wanted: that goes before it', () => {
    const w = reading();
    const on = sentOn(w);
    w.core.open('t2');
    w.core.actOn(['t3'], { type: 'star', on: true });
    w.core.open('t3');
    expect([...on]).toEqual([]);
    w.sched.drain();
    expect([w.runner.showing(), w.gmail.box.get('t3')!.starred]).toEqual(['t3', true]);
  });

  /** What Gmail was asked for from here on, in order. */
  const wants = (w: World, from: number): string[] => w.calls.slice(from).map((c) => (c.type === 'act' ? `${c.op.type} ${c.ids}` : c.type === 'open' ? `open ${c.id}` : c.type));

  it('also where a change waits for the one on its way, or for a row that is there: what the user waits to see goes first, and Gmail is told in the next quiet moment', () => {
    for (const id of ['t2', 't5']) {
      const w = reading();
      const on = sentOn(w);
      w.core.open('t2');
      const from = w.calls.length;
      const c = w.core.actOn([id], { type: 'archive' })!;
      w.core.open('t3');
      expect([id, ...on]).toEqual([id, 't3']);
      w.sched.drain();
      // (This Gmail had come to t2 all the same: with that up it is one press.)
      const first = id === 't2' ? ['done', 'archive t2', 'open t3'] : ['queued', 'open t3'];
      expect([id, w.runner.showing(), c.state, ...wants(w, from)]).toEqual([id, 't3', ...first]);
      w.runner.quiet(true);
      w.sched.drain();
      expect([id, w.runner.showing(), c.state, w.gmail.box.get(id)!.inbox, ...wants(w, from + 1)]).toEqual([id, 't3', 'done', false, ...(id === 't2' ? ['open t3'] : ['archive t5', 'open t3'])]);
    }
  });

  it('also where the one on its way has no row in Gmail’s list: it is told by its id then', () => {
    const w = reading();
    const on = sentOn(w);
    const { port } = w.runner as unknown as { port: Port };
    const kept = port.kept.bind(port);
    port.kept = (ids) => kept(ids).filter((id) => id !== 't2');
    w.core.open('t2');
    w.core.act({ type: 'star', on: true });
    w.core.open('t3');
    expect([...on]).toEqual(['t3']);
    w.sched.drain();
    expect(w.runner.showing()).toBe('t3');
    w.runner.quiet(true);
    w.sched.drain();
    expect([w.runner.showing(), w.gmail.box.get('t2')!.starred]).toEqual(['t3', true]);
  });

  it('not where it was deleted: that is written down for no other tab, so Gmail is told on the way', () => {
    for (const id of ['t2', 't5']) {
      const w = reading();
      const on = sentOn(w);
      w.core.open('t2');
      w.core.actOn([id], { type: 'trash' });
      w.core.open('t3');
      expect([id, ...on]).toEqual([id]);
      w.sched.drain();
      expect([id, w.runner.showing(), w.gmail.box.get(id)!.trash]).toEqual([id, 't3', true]);
    }
    // (With no row it can be told nowhere but there.)
    const w = reading();
    const on = sentOn(w);
    const { port } = w.runner as unknown as { port: Port };
    const kept = port.kept.bind(port);
    port.kept = (ids) => kept(ids).filter((id) => id !== 't2');
    w.core.open('t2');
    w.core.actOn(['t2'], { type: 'trash' });
    w.core.open('t3');
    expect([...on]).toEqual([]);
  });
});

describe('an email that was asked for and never came up', () => {
  it('is not read, neither for us nor for Gmail', () => {
    const w = started(six(), { habits: { refused: 1 } });
    w.core.open('t2');
    w.sched.drain();
    expect(asked(w)).toEqual(['t2']);
    expect(w.core.view.open).toBeNull();
    expect(unread(w)).toEqual({ ours: ['t1', 't2', 't3', 't4', 't5', 't6'], gmails: ['t1', 't2', 't3', 't4', 't5', 't6'] });
  });
});
