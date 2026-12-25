/**
 * A tab on a Gmail that shows no importance markers in its rows: Home has
 * the important mail all the same, by its search, and new mail comes to it
 * as soon as a search can tell.
 */
import { describe, expect, it } from 'vitest';
import { isSearch } from '../core/home';
import { HOME, type Facts, type ListKey, type Op } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { HELD_MS } from './homeSearch';

const t = (n: number): string => 'thread-f:' + n;
const m = (n: number, more: Partial<Facts> = {}): Facts => mail(t(n), [], { unread: false, ...more });
const MAILS = [m(9), m(8, { important: true, unread: true }), m(7, { starred: true }), m(6, { important: true }), m(5), m(4, { important: true, inbox: false })];

function tab(o: AppWorldOptions = {}, mails: readonly Facts[] = MAILS): { w: AppWorld; asked: number[] } {
  const w = appWorld(mails, { home: true, unmarked: true, quirks: { bySelf: 0 }, ...o });
  const read = w.app.engine.read.bind(w.app.engine);
  const asked: number[] = [];
  w.app.engine.read = (list: ListKey, stamp: number) => {
    if (isSearch(list)) asked.push(w.sched.now);
    read(list, stamp);
  };
  return { w, asked };
}
/** New mail comes in, and the number in the tab's title goes up. */
let titles = 0;
function comes(w: AppWorld, ...mails: Facts[]): void {
  for (const f of mails) w.gmail.arrive(f);
  w.gmail.retitle(`Inbox (${++titles}) - Gmail`);
}
const cards = (w: AppWorld): string[] => w.app.core.groups(HOME)!.map((c) => `${c.name}: ${c.ids.map((id) => id.slice(9)).join(' ')}`);
/** The rows on screen, by their numbers. */
const drawn = (w: AppWorld): string => [...w.gmail.doc.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => r.getAttribute('data-tidings-row')!.slice(9)).join(' ');
const until = (w: AppWorld, so: () => boolean): void => {
  const from = w.sched.now;
  while (!so()) {
    if (w.sched.now - from > 60_000) throw new Error('that never came to be');
    w.sched.advance(10);
  }
};

describe('Home on a Gmail without importance markers', () => {
  it('has the important mail of the inbox as soon as it shows anything, in its own card, in the panel and in what is kept for the next tab', () => {
    const { w } = tab();
    until(w, () => !w.app.core.waiting);
    w.sched.advance(100);
    expect([cards(w), drawn(w)]).toEqual([['Starred: 7', 'Important: 8 6'], '7 8 6']);
    const { total, unread } = w.app.core.bundles()[0]!;
    expect([total, unread]).toEqual([3, 1]);
    expect(JSON.parse(w.gmail.doc.defaultView!.localStorage.getItem('gb-home-shape')!)).toEqual([{ n: 'Starred', c: 1, u: 0 }, { n: 'Important', c: 2, u: 1 }]);
    w.dispose();
  });

  it('has new important mail once Gmail was asked again, and none that is not', () => {
    const { w, asked } = tab();
    w.sched.advance(HELD_MS * 2);
    expect(asked.length, 'nothing new, nothing asked').toBe(1);
    w.app.core.show('nolabel');
    const at = w.sched.now;
    comes(w, m(11, { important: true, unread: true }), m(12));
    w.sched.advance(10_000);
    expect(asked.length).toBe(2);
    expect(asked[1]! - at).toBeLessThan(5_000);
    expect(cards(w)).toEqual(['Starred: 7', 'Important: 11 8 6']);
    // It was told of both: it is not asked again and again.
    w.sched.advance(HELD_MS * 3);
    expect(asked.length).toBe(2);
    w.dispose();
  });

  it('is asked again not sooner than 20 s after the last time, and not for mail with markers', () => {
    const { w, asked } = tab();
    until(w, () => !w.app.core.waiting);
    w.app.core.show('nolabel');
    comes(w, m(11, { important: true }));
    w.sched.advance(HELD_MS - 5_000);
    w.app.core.move(1);
    expect(asked.length).toBe(1);
    w.sched.advance(25_000);
    w.app.core.move(-1);
    w.sched.advance(5_000);
    // (The first was asked for as the tab started, and Gmail was there a second later.)
    expect(asked[1]!).toBeGreaterThanOrEqual(HELD_MS);
    expect(cards(w)[1]).toBe('Important: 11 8 6');
    w.dispose();
    const marked = tab({ unmarked: false });
    marked.w.sched.advance(HELD_MS * 2);
    marked.w.app.core.show('nolabel');
    comes(marked.w, m(11, { important: true }));
    marked.w.sched.advance(HELD_MS * 2);
    expect([marked.asked.length, cards(marked.w)[1]]).toEqual([1, 'Important: 11 8 6']);
    marked.w.dispose();
  });

  it('is not taken in by a search that goes by how the mail was before the last key: a star just taken off', () => {
    const { w, asked } = tab();
    w.sched.advance(HELD_MS * 2);
    // Gmail's server hears of a change late: until then its search finds the mail by its star.
    const finds = w.gmail.finds.bind(w.gmail);
    const off: Op = { type: 'star', on: false };
    let late = true;
    w.gmail.finds = (list) => [...finds(list), ...(late && isSearch(list) ? [w.gmail.box.get(t(7))!] : [])];
    w.app.core.actOn([t(7)], off);
    w.sched.advance(2_000);
    w.app.core.show('nolabel');
    w.wake();
    w.app.core.show(HOME);
    w.wake();
    w.sched.advance(10_000);
    expect(cards(w)).toEqual(['Important: 8 6']);
    late = false;
    w.sched.advance(HELD_MS * 3);
    expect(asked.length).toBeGreaterThan(2);
    expect(cards(w)).toEqual(['Important: 8 6']);
    w.dispose();
  });

  it('leaves the number of "No label" as Gmail has it (in:inbox has:nouserlabels), whatever chips the rows of its search have', () => {
    const inboxOnly = { settings: { home: [{ id: 'important', name: 'Important', query: 'is:important in:inbox' }] } };
    const mails = [...MAILS, m(3, { important: true, labels: ['Work'] })];
    for (const o of [inboxOnly, {}, { divided: 'tabs' as const, categories: { [t(8)]: 'Updates', [t(6)]: 'Social' } }]) {
      const { w, asked } = tab(o, mails);
      w.sched.advance(HELD_MS);
      expect(asked.length).toBeGreaterThan(0);
      const entries = w.app.core.bundles().filter((b) => b.kind !== 'home');
      expect(entries.map((b) => [b.key, b.total])).toEqual([['label:Work', 1], ['nolabel', 5]]);
      expect(cards(w).at(-1)).toBe('Important: 8 6 3');
      w.dispose();
    }
  });
});
