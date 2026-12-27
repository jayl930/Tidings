/**
 * Reading and archiving, e e: the next email comes before what Gmail has to be
 * told. The user archives an email and the next one, which Gmail has still to
 * load, and waits for the third. Gmail went to the second to be told that it is
 * archived, back to its list, and only then on to the third: 2.4s from the second
 * e in the middle, live up to 2.9 (round 25). It goes to the third at once now, and
 * is told of the second a moment later, behind a picture of the third.
 *
 * With the whole of the new structure, on the page made for tests, and with mail
 * that is new to the tab: an email takes half a second to a second to load.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { mail } from '../sim/world';
import { owedNotesIn } from './neighbours';
import { type } from './userHand';
import { appWorld, type AppWorld } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
/** So long Gmail takes for an email it has not loaded yet, ms (live round 24). */
const LOADS: [number, number] = [471, 1047];
/** And so much longer where another one was on its way (the page's `onAfter`), with what Gmail takes to get there. */
const LONGEST = LOADS[1] + 500 + 300;

let worlds: AppWorld[] = [];
afterEach(() => {
  for (const w of worlds) w.dispose();
  worlds = [];
});

/** An inbox of ten, unread, with the first one up and read. */
function reading(seed: number, page = 20) {
  const w = appWorld([10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n), [], { unread: true })), { split: true, seed, page, quirks: { bySelf: 0 } });
  worlds.push(w);
  w.gmail.newAfter = LOADS;
  w.sched.advance(12_000);
  const { core, engine } = w.app;
  const been: string[] = [];
  const s = {
    w,
    core,
    /** The emails Gmail had up, one after the other. */
    been,
    press: (key: string) => type(w.gmail.doc.body, key),
    /** How long it takes until the email the user is on is up, ms. */
    up(limit = 10_000): number {
      const from = w.sched.now;
      while (engine.showing() !== core.view.open && w.sched.now - from < limit) w.sched.advance(5);
      return w.sched.now - from;
    },
    pass: (ms: number) => w.sched.advance(ms),
    /** How it stands with that one in Gmail, and in our list. */
    is: (n: number) => [w.gmail.box.get(t(n))!, core.mail.believed(t(n))!].map((f) => `${f.inbox ? 'inbox' : 'archived'}${f.unread ? ', unread' : ''}`),
    owes: () => core.commands.open().length,
  };
  s.press('Enter');
  s.up();
  w.sched.onMoment = () => {
    const at = w.gmail.opened?.slice(9);
    if (at !== undefined && been.at(-1) !== at) been.push(at);
  };
  s.pass(3000);
  return s;
}

describe('e e, with mail Gmail has still to load', () => {
  it('the third email comes at once, the second never comes up, and both are archived in the first quiet moment', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const s = reading(seed);
      s.press('e');
      s.pass(300);
      s.press('e');
      expect(s.up(), `seed ${seed}`).toBeLessThan(LONGEST);
      s.pass(20);
      expect([s.core.view.open, s.been]).toEqual([t(8), ['10', '8']]);
      // (Three seconds of rest, and Gmail is told.)
      s.pass(6500);
      expect([s.is(10), s.is(9), s.is(8), s.owes()], `seed ${seed}`).toEqual([['archived', 'archived'], ['archived, unread', 'archived, unread'], ['inbox', 'inbox'], 0]);
      expect([s.core.view.open, s.w.app.engine.showing(), s.been]).toEqual([t(8), t(8), ['10', '8']]);
    }
  });

  it('e five times at 0.7s: the last one comes as soon as the third does, and all of it is told', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const s = reading(seed);
      for (let i = 0; i < 5; i++) {
        if (i) s.pass(700);
        s.press('e');
      }
      expect(s.up(), `seed ${seed}`).toBeLessThan(LONGEST);
      s.pass(40_000);
      expect([s.core.view.open, s.owes(), s.is(5), ...[9, 8, 7, 6].map((n) => s.is(n))], `seed ${seed}`).toEqual([t(5), 0, ['inbox', 'inbox'], ...[9, 8, 7, 6].map(() => ['archived, unread', 'archived, unread'])]);
    }
  });

  it('one that has no row on the page Gmail keeps is told by its id, and is unread after it', () => {
    const s = reading(1, 1);
    s.press('e');
    s.pass(300);
    s.press('e');
    expect(s.up()).toBeLessThan(LONGEST);
    s.pass(40_000);
    expect([s.core.view.open, s.owes(), s.is(10), s.is(9)]).toEqual([t(8), 0, ['archived', 'archived'], ['archived, unread', 'archived, unread']]);
  });

  it('z takes back the last one, and z once more the one before it: at once, and once Gmail was told', () => {
    for (const rest of [200, 8000]) {
      const s = reading(2);
      s.press('e');
      s.pass(300);
      s.press('e');
      s.pass(rest);
      s.press('z');
      s.pass(rest);
      expect([rest, s.core.facts(t(9))!.inbox, s.core.facts(t(10))!.inbox]).toEqual([rest, true, false]);
      s.press('z');
      s.pass(45_000);
      expect([rest, s.is(10), s.is(9).map((x) => x.split(',')[0]), s.owes()]).toEqual([rest, ['inbox', 'inbox'], ['inbox', 'inbox'], 0]);
    }
  });

  it('until Gmail is told it is written down for the next tab', () => {
    const s = reading(3);
    s.press('e');
    s.pass(300);
    s.press('e');
    s.up();
    expect([s.is(9)[0], s.owes()]).toEqual(['inbox, unread', 1]);
    expect(Object.values(owedNotesIn(s.w.gmail.doc.defaultView!.localStorage)).join()).toContain(t(9));
  });
});
