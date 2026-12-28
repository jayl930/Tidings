/**
 * Many conversations changed in one go by way of a search that has them
 * together (gather.ts), against the model of Gmail: which search that is,
 * what goes that way and what does not, z and an email in the middle of it.
 */
import { describe, expect, it } from 'vitest';
import { ALL_HABITS, NO_HABITS, type Habits } from '../sim/fakeGmail';
import { mail, started, type World } from '../sim/world';
import { canGather, FROM, GATHERS, OTHERS, searchFor, togetherOn } from './gather';
import { searchOf, labelView, type Facts } from './types';

const WORK = labelView('Work');
/** An inbox of `n` conversations, `of` of them Work's: every third or so, all over its pages. */
const scattered = (n = 240, each = 3): Facts[] => Array.from({ length: n }, (_, i) => mail('t' + (i + 1), [i % each === 1 ? 'Work' : 'News']));
const idsOf = (mails: readonly Facts[], label: string): string[] => mails.filter((f) => f.labels[0] === label).map((f) => f.id);
const start = (mails: readonly Facts[], habits: Partial<Habits> = NO_HABITS, seed = 1, gathers = true): World => {
  const w = started(mails, { page: 50, seed, habits, gathers });
  w.core.show(WORK, 'panel');
  return w;
};
const inbox = (w: World): string[] => w.gmail.order.filter((id) => w.gmail.box.get(id)!.inbox);
/** What Gmail was asked for since the call `from`: how many conversations each time, those that went by a search in brackets. */
const asked = (w: World, from: number): string => w.calls.slice(from).flatMap((c) => (c.type === 'act' ? [c.among ? `[${c.ids.length}]` : String(c.ids.length)] : c.type === 'undo' ? ['undo'] : [])).join(' ');
/** Time passes until that is so: how long it took, ms. (What never comes is said, or a mistake that has it go round for ever takes the tests with it.) */
const until = (w: World, so: () => boolean, step = 10): number => {
  const at = w.sched.now;
  while (!so()) {
    if (w.sched.now - at > 600_000) throw new Error('it never came to that');
    w.sched.advance(step);
  }
  return w.sched.now - at;
};
/** How long it takes until nothing is left to tell, ms. */
const takes = (w: World): number => until(w, () => !w.core.commands.open().length, 20);

describe('the search that has them together', () => {
  const known = (mails: readonly Facts[]) => ({ all: () => mails.map((f) => f.id), believed: (id: string) => mails.find((f) => f.id === id) });
  const a = mail('a', ['Work', 'All']);
  const b = mail('b', ['Work', 'All', 'Social']);
  const c = mail('c', ['All', 'Work/Later']);
  const others = (n: number, label: string, more: Partial<Facts> = {}): Facts[] => Array.from({ length: n }, (_, i) => mail('o' + i, [label], more));

  it('is for the label all of them have, and the fewest others', () => {
    const mails = [a, b, c, ...others(3, 'All')];
    expect(searchFor(['a', 'b'], known(mails))).toBe(searchOf('in:inbox label:work'));
    expect(searchFor(['a', 'b', 'c'], known(mails))).toBe(searchOf('in:inbox label:all'));
  });

  it('is for the labels under one top-level label where they have none in common, as in a bundle made of those', () => {
    const [x, y, z] = [mail('x', ['Jobs/One']), mail('y', ['Jobs/Two', 'News']), mail('z', ['Jobs'])];
    expect(searchFor(['x', 'y', 'z'], known([x, y, z]))).toBe(searchOf('in:inbox (label:jobs OR label:jobs-one OR label:jobs-two)'));
  });

  it('for the way back is for the label alone, wherever the mail is, however much of it there is', () => {
    const mails = [mail('w', ['Work', 'All'], { inbox: false }), mail('v', ['Work', 'All'], { inbox: false }), ...others(OTHERS + 5, 'Work', { inbox: false }), mail('m', ['All'])];
    expect(searchFor(['w', 'v'], known(mails), { type: 'inbox', from: 'archive' })).toBe(searchOf('label:all'));
    expect(searchFor(['w', 'v'], known(mails.slice(0, -1).map((f) => ({ ...f, labels: ['Work'] }))), { type: 'inbox', from: 'archive' })).toBe(searchOf('label:work'));
    // (Mail in Trash is found by a search that says so, and by no other.)
    expect(searchFor(['w', 'v'], known(mails.map((f) => ({ ...f, trash: f.id !== 'm' }))), { type: 'inbox', from: 'trash' })).toBe(searchOf('in:anywhere label:all'));
    expect([canGather({ type: 'inbox', from: 'archive' }), canGather({ type: 'inbox', from: 'trash' }), canGather({ type: 'star', on: true })]).toEqual([true, true, false]);
  });

  it('is none for mail with no label, or none in common, or in a category alone, or that is not known', () => {
    const mails = [a, mail('n'), mail('m', ['News']), mail('s', ['Social']), mail('p', ['Social'])];
    for (const ids of [['n'], ['a', 'n'], ['a', 'm'], ['s', 'p'], ['a', 'gone']]) expect(searchFor(ids, known(mails)), ids.join()).toBeNull();
  });

  it('is none where it would find many others of the inbox: they could be on its further pages', () => {
    const mails = (n: number, more: Partial<Facts> = {}) => known([mail('w', ['Work']), mail('v', ['Work']), ...others(n, 'Work', more)]);
    expect(searchFor(['w', 'v'], mails(OTHERS))).not.toBeNull();
    expect(searchFor(['w', 'v'], mails(OTHERS + 1))).toBeNull();
    // (What is archived it does not find.)
    expect(searchFor(['w', 'v'], mails(OTHERS + 1, { inbox: false }))).not.toBeNull();
  });
});

describe("the page of a search that has them together, for a menu of Gmail's", () => {
  const known = (mails: readonly Facts[]) => ({ all: () => mails.map((f) => f.id), believed: (id: string) => mails.find((f) => f.id === id) });
  /** 1 to 12, where only these have a label. */
  const box = (labels: Record<number, string[]>): Facts[] => Array.from({ length: 12 }, (_, i) => mail(String(i + 1), labels[i + 1] ?? []));
  const on = (mails: Facts[], ...ns: number[]): string | null => {
    const it = togetherOn(ns.map(String), mails.map((f) => f.id), known(mails), 4);
    return it && `${it.list.replace(/^search:/, '')} ${it.pages.join()}`;
  };

  it('goes by where they stand in the inbox, with the page beside it named as well', () => {
    const mails = box({ 1: ['A'], 5: ['A'], 9: ['A'], 10: ['A'], 11: ['A'], 12: ['A', 'B'], 2: ['B'] });
    expect([on(mails, 1, 10), on(mails, 11, 12), on(mails, 1, 12), on(mails, 2, 12)]).toEqual(['in:inbox label:a 1,2', 'in:inbox label:a 2,1', null, 'in:inbox label:b 1']);
  });

  it('is that of the mail with no label where none of them has one: a category is none', () => {
    const mails = box({ 1: ['A'], 2: ['A'], 3: ['A'], 4: ['Social'], 5: ['A'], 6: ['A'] });
    expect([on(mails, 4, 9), on(mails, 10, 12), on(mails, 4, 12)]).toEqual(['in:inbox has:nouserlabels 1,2', 'in:inbox has:nouserlabels 2,1', null]);
    // (One of them has a label: no search is known to have both.)
    expect(on(mails, 4, 5)).toBeNull();
  });
});

describe('a bundle of 80 conversations all over five pages of the inbox', () => {
  it('is cleared that way with nothing set: it was seen to work on real Gmail', () => {
    expect(GATHERS).toBe(true);
    const mails = scattered();
    const w = started(mails, { page: 50 });
    w.core.show(WORK, 'panel');
    const from = w.calls.length;
    w.core.clear({ type: 'archive' });
    w.sched.drain();
    expect(asked(w, from)).toBe('[80] [30]');
  });

  it('archived or deleted as a whole: gone at once, Gmail told of 50 and then of 30, and of no other mail', () => {
    for (const type of ['archive', 'trash'] as const) {
      const mails = scattered();
      const [w, old] = [start(mails), start(mails, NO_HABITS, 1, false)];
      const from = w.calls.length;
      w.core.clear({ type });
      old.core.clear({ type });
      expect(w.core.rows(WORK)).toEqual([]);
      const [ms, before] = [takes(w), takes(old)];
      expect([ms < 8000, before > 40_000], `${ms}ms, and ${before}ms before`).toEqual([true, true]);
      expect(asked(w, from)).toBe('[80] [30]');
      w.sched.drain();
      expect([inbox(w), w.core.failures()]).toEqual([idsOf(mails, 'News'), []]);
      expect(w.gmail.did.map((d) => d.ids.length)).toEqual([50, 30]);
      expect(idsOf(mails, 'Work').every((id) => !!w.gmail.box.get(id)!.trash === (type === 'trash'))).toBe(true);
    }
  });

  it("40 of them fit on one page: one change, and z is Gmail's own Undo, right after it and once Gmail has said so", () => {
    for (const ms of [2500, 3000, 4000]) {
      const mails = scattered(240, 6);
      const w = start(mails);
      const from = w.calls.length;
      w.core.clear({ type: 'archive' });
      w.sched.advance(ms);
      w.core.undo();
      expect(w.core.rows(WORK), `${ms}ms`).toEqual(idsOf(mails, 'Work'));
      w.sched.drain();
      expect([asked(w, from), inbox(w).length, w.core.failures()], `${ms}ms`).toEqual(['[40] undo', 240, []]);
    }
  });

  it('z before Gmail was told calls the search off: nothing is told, and nothing else is asked', () => {
    for (const ms of [0, 200, 900]) {
      const mails = scattered(240, 6);
      const w = start(mails);
      const from = w.calls.length;
      w.core.clear({ type: 'archive' });
      w.sched.advance(ms);
      w.core.undo();
      expect(w.core.rows(WORK), `${ms}ms`).toEqual(idsOf(mails, 'Work'));
      expect(takes(w), `${ms}ms`).toBeLessThanOrEqual(140);
      expect([w.hurried, asked(w, from), w.gmail.did, inbox(w).length, w.core.failures()], `${ms}ms`).toEqual([1, '[40]', [], 240, []]);
    }
  });

  // (The Undo that is asked for a minute later Gmail has no more.)
  it.each(['archive', 'trash'] as const)("z for one that was told in parts: Gmail's own Undo for the last of them, and one search for the others: %s", (type) => {
    for (const [ms, how] of [[0, '[80] [30] undo [50]'], [60_000, '[80] [30] undo [80] [30]']] as const) {
      const mails = scattered();
      const w = start(mails);
      const from = w.calls.length;
      w.core.clear({ type });
      takes(w);
      w.sched.advance(ms);
      w.core.undo();
      expect(w.core.rows(WORK)).toEqual(idsOf(mails, 'Work'));
      expect(takes(w)).toBeLessThan(8000);
      expect([asked(w, from), inbox(w), w.core.failures()]).toEqual([how, mails.map((f) => f.id), []]);
    }
  });

  it('z while the second part is on its way: that is called off, and the first is taken back', () => {
    const mails = scattered();
    const w = start(mails);
    const from = w.calls.length;
    w.core.clear({ type: 'archive' });
    until(w, () => w.gmail.did.length > 0 && w.core.commands.open()[0]?.state === 'running');
    w.core.undo();
    expect(w.core.rows(WORK)).toEqual(idsOf(mails, 'Work'));
    w.sched.drain();
    // (Gmail's own Undo is for the part it was told, though another one was begun since.)
    expect(asked(w, from)).toBe('[80] [30] undo');
    expect([w.gmail.did.map((d) => `${d.op.type} ${d.ids.length}`), inbox(w), w.core.failures()]).toEqual([['archive 50', 'inbox 50'], mails.map((f) => f.id), []]);
  });

  it('z too late to call the first part off: Gmail is told of that one and never of the others, and brings it back', () => {
    const mails = scattered();
    const w = start(mails);
    // (Its button is pressed at that very moment: that it is wanted for something else changes nothing any more.)
    w.gmail.hurry = () => {};
    w.core.clear({ type: 'archive' });
    w.sched.advance(300);
    expect([w.core.commands.open()[0]?.state, w.gmail.did]).toEqual(['running', []]);
    w.core.undo();
    w.sched.drain();
    expect([w.gmail.did.map((d) => `${d.op.type} ${d.ids.length}`), inbox(w), w.core.rows(WORK).length, w.core.failures()]).toEqual([['archive 50', 'inbox 50'], mails.map((f) => f.id), 80, []]);
  });

  it('z at any moment brings all of it back, and what Gmail was not told yet it is never told', () => {
    for (const ms of [0, 300, 1000, 2000, 3000, 4000, 5000, 6000, 60_000]) {
      const mails = scattered();
      const w = start(mails);
      w.core.clear({ type: 'archive' });
      w.sched.advance(ms);
      w.core.undo();
      expect(w.core.rows(WORK), `${ms}ms`).toEqual(idsOf(mails, 'Work'));
      w.core.watch(() => expect(w.core.rows(WORK).length, `${ms}ms`).toBe(80));
      const told = w.gmail.did.flatMap((d) => d.ids).length;
      w.sched.drain();
      expect([inbox(w), w.core.failures()], `${ms}ms`).toEqual([mails.map((f) => f.id), []]);
      // (What was with Gmail at that moment it may be told all the same: a page of it at most.)
      expect(w.gmail.did.filter((d) => d.op.type === 'archive').flatMap((d) => d.ids).length, `${ms}ms`).toBeLessThanOrEqual(told + 50);
    }
  });

  it('a second one behind it does not wait for the inbox, which is read again for the first', () => {
    const mails = Array.from({ length: 240 }, (_, i) => mail('t' + (i + 1), [['News', 'Work', 'Play'][i % 3]!]));
    const gone = (w: World, label: string) => until(w, () => idsOf(mails, label).every((id) => !w.gmail.box.get(id)!.inbox));
    const w = start(mails);
    w.core.clear({ type: 'archive' });
    const first = gone(w, 'Work');
    w.sched.drain();
    // (As where the inbox has changed in a way nobody can tell, or the user is back on the tab.)
    w.runner.refresh();
    w.sched.advance(200);
    const from = w.calls.length;
    w.core.show(labelView('Play'), 'panel');
    w.core.clear({ type: 'archive' });
    expect([w.calls.at(-1)?.type, w.hurried]).toEqual(['read', 1]);
    expect(gone(w, 'Play')).toBeLessThan(first + 1000);
    w.sched.drain();
    // (That read is made after it.)
    expect([asked(w, from), w.calls.at(-1)?.type, inbox(w), w.core.failures()]).toEqual(['[80] [30]', 'read', idsOf(mails, 'News'), []]);
  });

  it('an email asked for in the middle of it comes first: the search is cut short, and made once that email is left', () => {
    const mails = scattered();
    const w = start(mails);
    w.core.clear({ type: 'archive' });
    w.sched.advance(300);
    const from = w.calls.length;
    w.core.open('t1');
    expect(until(w, () => w.gmail.opened === 't1')).toBeLessThan(1100);
    expect(w.hurried).toBe(1);
    w.sched.advance(20_000);
    expect([asked(w, from), w.gmail.did]).toEqual(['', []]);
    w.core.close();
    w.sched.drain();
    expect([asked(w, from), inbox(w), w.core.failures()]).toEqual(['[80] [30]', idsOf(mails, 'News'), []]);
  });

  // (What is archived waits for the email anyway, also a single one. What is deleted goes first where it is at hand, but not a part of what goes together.)
  it.each(['archive', 'trash'] as const)('an email asked for before Gmail was told anything of it comes first: it does not wait for those of the bundle that are at hand (%s)', (type) => {
    const mails = scattered();
    const w = start(mails);
    // (Gmail has a star to see to as the bundle is cleared, and the email is asked for before that is done.)
    w.core.actOn(['t4'], { type: 'star', on: true }, 'list');
    const from = w.calls.length;
    w.core.clear({ type });
    w.core.open('t1');
    expect(w.gmail.kept(idsOf(mails, 'Work')).length, 'some of them are rows of its first page').toBeGreaterThan(10);
    until(w, () => w.gmail.opened === 't1');
    w.sched.advance(20_000);
    expect(w.calls.slice(from).map((c) => c.type)).toEqual(['open']);
    w.core.close();
    w.sched.drain();
    expect([asked(w, from), inbox(w), w.core.failures()]).toEqual(['[80] [30]', idsOf(mails, 'News'), []]);
  });

  it('nothing comes of the search: the change goes the way it went before, and all of it is made', () => {
    const mails = scattered(240, 6);
    const w = start(mails, { ...NO_HABITS });
    w.gmail.finds = () => [];
    const from = w.calls.length;
    w.core.clear({ type: 'archive' });
    w.sched.drain();
    expect([inbox(w), w.core.failures()]).toEqual([idsOf(mails, 'News'), []]);
    expect(asked(w, from).split(' ').filter((n) => n.startsWith('['))).toEqual(['[40]']);
  });

  it('what is at hand goes at once as before, and so do a few that are not', () => {
    const mails = [...Array.from({ length: 50 }, (_, i) => mail('t' + (i + 1), [i < 10 ? 'Work' : 'News'])), ...Array.from({ length: 50 }, (_, i) => mail('u' + (i + 1), [i < FROM - 1 ? 'Work' : 'News']))];
    const w = start(mails);
    const from = w.calls.length;
    w.core.clear({ type: 'archive' });
    w.sched.drain();
    expect(asked(w, from)).toBe('10 2');
    expect(inbox(w)).toEqual(idsOf(mails, 'News'));
  });

  it('with every habit Gmail has the screen shows in the end what Gmail has, and no other mail is touched', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const mails = scattered(240, seed % 2 ? 3 : 6);
      const w = start(mails, ALL_HABITS, seed);
      w.core.clear({ type: 'archive' });
      if (seed % 3 === 0) w.sched.advance(seed * 300), w.core.undo();
      w.sched.drain();
      const left = inbox(w).filter((id) => idsOf(mails, 'Work').includes(id));
      expect([w.core.rows(WORK), idsOf(mails, 'News').every((id) => w.gmail.box.get(id)!.inbox)], `seed ${seed}`).toEqual([left, true]);
      if (left.length && seed % 3) expect(w.core.failures().length, `seed ${seed}`).toBeGreaterThan(0);
    }
  });
});
