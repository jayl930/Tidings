/**
 * Gmail is sent on from a search before its list is in, and that list comes up
 * all the same, under the address of the next one (whichList.ts): whatever is
 * asked for is answered with its own list, at whatever moment. The page is
 * lib/fakepage's.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { PortEvent } from '../core/port';
import { searchOf, type Facts, type ThreadId } from '../core/types';
import { NO_QUIRKS } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { GmailPort } from './gmailPort';
import { wordsAt } from './whichList';

const t = (n: number): ThreadId => 'thread-f:' + n;
const old = { inbox: false, unread: false };
/** Work has six conversations, two of them in the inbox. Taxes has one there, with a star, and one that is archived. */
const MAILS: Facts[] = [
  mail(t(9), ['Work'], { subject: 'pottery' }),
  mail(t(8), ['Taxes'], { starred: true }),
  mail(t(7), ['Work']),
  mail(t(6), [], { important: true }),
  mail(t(5), ['Work'], old),
  mail(t(4), ['Taxes'], old),
  mail(t(3), ['Work'], { ...old, starred: true }),
  mail(t(2), ['Work'], old),
  mail(t(1), ['Work'], old),
];
const [WORK, ALL, TAXES, HOME, NONE] = ['in:inbox label:work', 'label:work', 'in:inbox label:taxes', '(is:starred) OR (is:important in:inbox)', 'in:inbox label:nothing'];
/** What each finds, with those in the inbox marked, and how long it takes: as short as was measured, and as long. */
const LISTS: Record<string, { finds: string; ms: [number, number] }> = {
  [WORK]: { finds: '9* 7*', ms: [570, 780] },
  [TAXES]: { finds: '8*', ms: [570, 780] },
  [NONE]: { finds: '', ms: [570, 780] },
  [ALL]: { finds: '9* 7* 5 3 2 1', ms: [1212, 1400] },
  [HOME]: { finds: '8* 6* 3', ms: [1400, 2300] },
};

let end = (): void => {};
/** The pages of a test are let go of only once the event loop has gone round. */
afterEach(() => (end(), new Promise<void>((done) => setTimeout(done, 0))));

function scene() {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(1), { ...NO_QUIRKS, bySelf: 0 }, DEFAULT_GROUPING);
  for (const f of MAILS) gmail.box.set(f.id, f), gmail.order.push(f.id);
  gmail.overtaken = true;
  let said: PortEvent[] = [];
  let stamp = 0;
  const engine = new GmailPort(gmail.env, (ev) => void said.push(ev), () => ++stamp);
  gmail.start();
  engine.start();
  sched.drain();
  end = () => (engine.stop(), gmail.dispose());
  /** How long each search takes, one after the other. */
  let times: number[] = [];
  gmail.searchAfter = () => times.shift();
  return {
    sched,
    engine,
    gmail,
    takes: (...ms: number[]) => void (times = ms),
    asks(words: string, page?: number): void {
      said = [];
      engine.read(searchOf(words), ++stamp, page);
      sched.advance(0);
    },
    /** Something else is waited for: Gmail is sent home, and on to that in the same moment. */
    goesOn(words: string, page?: number): void {
      engine.hurry();
      for (let i = 0; !said.some((e) => e.type === 'rows' && e.stamp === stamp); i++) {
        if (i > 9) throw new Error('it did not give way');
        sched.advance(0);
      }
      this.asks(words, page);
    },
    /** What the last one that was asked for is answered with, and how long that takes. */
    answer(): [string, number] {
      const from = sched.now;
      for (;;) {
        const ev = said.find((e) => e.type === 'rows' && e.asked && e.stamp === stamp);
        if (ev?.type === 'rows') return [ev.rows.map((f) => f.id.replace('thread-f:', '') + (f.inbox ? '*' : '')).join(' ') + (ev.complete ? '' : ' and more'), sched.now - from];
        if (sched.now - from > 20_000) throw new Error('it was never answered');
        sched.advance(1);
      }
    },
  };
}

describe('a list that comes up under the address of the next one', () => {
  const names = Object.keys(LISTS);
  const pairs = names.flatMap((a) => names.filter((b) => b !== a).map((b) => [a, b] as const));

  it.each(pairs)('is not taken for that: from %s to %s', (a, b) => {
    for (const ms of LISTS[a]!.ms) {
      // (Up to the very moment it would have been in.)
      for (const after of [1, ms * 0.3, ms * 0.6, ms - 100, ms - 20, ms - 1].map(Math.round)) {
        const s = scene();
        s.takes(ms, LISTS[b]!.ms[0], LISTS[b]!.ms[0]);
        s.asks(a);
        s.sched.advance(after);
        s.goesOn(b);
        expect(s.answer()[0], `${ms} ms, sent on after ${after}`).toBe(LISTS[b]!.finds);
        end();
        end = () => {};
      }
    }
  });

  it('is not taken for that either where its rows cannot say whose they are, for it is there too soon', () => {
    for (const left of [1, 5, 50, 300, 700]) {
      const s = scene();
      s.takes(1_400, 1_212);
      s.asks('subject:pottery');
      s.sched.advance(1_400 - left);
      s.goesOn(ALL);
      expect(s.answer()[0], `${left} ms before it is there`).toBe(LISTS[ALL]!.finds);
      end();
      end = () => {};
    }
  });

  it('costs no time where the rows tell, and where it does not come', () => {
    for (const comes of [true, false]) {
      const s = scene();
      s.gmail.overtaken = comes;
      s.takes(700, 1212);
      s.asks(WORK);
      s.sched.advance(690);
      s.goesOn(ALL, 1);
      const [rows, ms] = s.answer();
      // (Its count is there a moment after its rows.)
      expect([rows, ms < 1300]).toEqual([LISTS[ALL]!.finds, true]);
      end();
      end = () => {};
    }
  });
});

describe('the words of a search, by its address', () => {
  it('are there with a page of it too, and nowhere else', () => {
    expect(['search/in%3Ainbox+label%3Awork', 'search/label%3Awork/p2', 'all', 'inbox/p2', 'search/%'].map(wordsAt)).toEqual(['in:inbox label:work', 'label:work', null, null, null]);
  });
});
