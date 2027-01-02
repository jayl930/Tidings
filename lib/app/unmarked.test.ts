/**
 * A tab on a Gmail that shows no importance markers in its rows: Home has
 * the important mail all the same, by its search, and new mail comes to it
 * as soon as a search can tell.
 */
import { describe, expect, it } from 'vitest';
import { isSearch } from '../core/home';
import { HOME, type Facts, type ListKey } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { PACE_MS } from './homeSearch';
import { HELD_MS } from './told';

const t = (n: number): string => 'thread-f:' + n;
const m = (n: number, more: Partial<Facts> = {}): Facts => mail(t(n), [], { unread: false, ...more });
const MAILS = [m(9), m(8, { important: true, unread: true }), m(7, { starred: true }), m(6, { important: true }), m(5), m(4, { important: true, inbox: false })];

/**
 * `late`: Gmail's server hears of a change late, and until then a search
 * finds this conversation all the same, for the star it had. (Its row shows
 * none by then.) Such a search is answered here in the engine's place, a
 * second after it is asked.
 */
interface Tab {
  w: AppWorld;
  asked: number[];
  late: string | null;
}
function tab(o: AppWorldOptions = {}, mails: readonly Facts[] = MAILS): Tab {
  const w = appWorld(mails, { home: true, unmarked: true, quirks: { bySelf: 0 }, ...o });
  const { engine, runner } = w.app;
  const read = engine.read.bind(engine);
  const s: Tab = { w, asked: [], late: null };
  engine.read = (list: ListKey, stamp: number) => {
    if (isSearch(list)) s.asked.push(w.sched.now);
    if (!isSearch(list) || s.late === null) return read(list, stamp);
    const rows = [...w.gmail.finds(list), w.gmail.box.get(s.late)!].map((f) => ({ ...f, important: null }));
    w.sched.after(1_000, () => runner.handle({ type: 'rows', list, stamp, rows, complete: true, asked: true }));
  };
  return s;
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
    w.sched.advance(PACE_MS * 2);
    expect(asked.length, 'nothing new, nothing asked').toBe(1);
    w.app.core.show('nolabel');
    const at = w.sched.now;
    comes(w, m(11, { important: true, unread: true }), m(12));
    w.sched.advance(10_000);
    expect(asked.length).toBe(2);
    expect(asked[1]! - at).toBeLessThan(5_000);
    expect(cards(w)).toEqual(['Starred: 7', 'Important: 11 8 6']);
    // It was told of both: it is not asked again and again.
    w.sched.advance(PACE_MS * 3);
    expect(asked.length).toBe(2);
    w.dispose();
  });

  it('is asked at once for mail that comes right after a search, though nothing happens after that, and not for mail with markers', () => {
    const { w, asked } = tab();
    until(w, () => !w.app.core.waiting && !w.app.core.resorting);
    w.app.core.show('nolabel');
    w.sched.advance(5_000);
    expect([asked.length, w.sched.now < PACE_MS - 5_000]).toEqual([1, true]);
    const at = w.sched.now;
    comes(w, m(11, { important: true }));
    w.sched.advance(5_000);
    expect([asked.length, asked[1]! - at < 3_000, cards(w)[1]]).toEqual([2, true, 'Important: 11 8 6']);
    w.dispose();
    const marked = tab({ unmarked: false });
    marked.w.sched.advance(PACE_MS * 2);
    marked.w.app.core.show('nolabel');
    comes(marked.w, m(11, { important: true }));
    marked.w.sched.advance(PACE_MS * 2);
    expect([marked.asked.length, cards(marked.w)[1]]).toEqual([1, 'Important: 11 8 6']);
    marked.w.dispose();
  });

  it('is asked again 20 s after a search that came to nothing, though nothing happens meanwhile, and not before', () => {
    const { w, asked } = tab();
    w.sched.advance(PACE_MS * 2);
    w.app.core.show('nolabel');
    const { engine, runner } = w.app;
    const { read } = engine;
    engine.read = (list: ListKey, stamp: number) => {
      if (!isSearch(list)) return read.call(engine, list, stamp);
      asked.push(w.sched.now);
      engine.read = read;
      w.sched.after(100, () => runner.handle({ type: 'rows', list, stamp, rows: [], complete: false, asked: true }));
    };
    comes(w, m(11, { important: true }));
    w.sched.advance(PACE_MS - 1_000);
    w.app.core.move(1);
    expect(asked.length).toBe(2);
    w.sched.advance(6_000);
    expect([asked.length, asked[2]! - asked[1]! >= PACE_MS - 5_000, cards(w)[1]]).toEqual([3, true, 'Important: 11 8 6']);
    w.dispose();
  });

  it('is not taken in by a search that goes by how the mail was before the last key: a star just taken off', () => {
    const s = tab();
    const { w, asked } = s;
    w.sched.advance(PACE_MS * 2);
    s.late = t(7);
    w.app.core.actOn([t(7)], { type: 'star', on: false });
    w.sched.advance(2_000);
    w.app.core.show('nolabel');
    w.wake();
    w.app.core.show(HOME);
    w.wake();
    w.sched.advance(10_000);
    expect(cards(w)).toEqual(['Important: 8 6']);
    s.late = null;
    w.sched.advance(HELD_MS * 2);
    expect(asked.length).toBeGreaterThan(2);
    expect(cards(w)).toEqual(['Important: 8 6']);
    w.dispose();
  });

  it('nor in the first seconds of a tab: a star taken off right away does not make the mail important', () => {
    const s = tab();
    const { w, asked } = s;
    until(w, () => !w.app.core.waiting);
    s.late = t(7);
    w.app.core.actOn([t(7)], { type: 'star', on: false });
    w.sched.advance(2_000);
    // (Asked again by the user, before Gmail need have told its server.)
    w.app.runner.refresh();
    w.app.runner.search();
    w.sched.advance(5_000);
    expect([asked.length, w.sched.now < PACE_MS]).toEqual([2, true]);
    w.app.core.show('nolabel');
    w.app.core.show(HOME);
    expect(cards(w)).toEqual(['Important: 8 6']);
    w.dispose();
  });

  it('has important mail whose star was taken off under Important, once the search can know of that, and asks no more then', () => {
    const { w, asked } = tab({}, MAILS.map((f) => (f.id === t(7) ? { ...f, important: true } : f)));
    w.sched.advance(PACE_MS * 2);
    expect(cards(w)).toEqual(['Starred: 7', 'Important: 8 6']);
    w.app.core.actOn([t(7)], { type: 'star', on: false });
    w.app.core.show('nolabel');
    /** The user goes on, for that long: each step is a moment at which it is seen that something is due. */
    const goesOn = (ms: number): void => {
      for (let at = 0; at < ms; at += 1_000) {
        w.app.core.move(at % 2_000 ? -1 : 1);
        w.sched.advance(1_000);
      }
    };
    // (Gmail's server may not know of it yet: the search would only find the mail for its star, and is not asked.)
    const before = asked.length;
    goesOn(HELD_MS - 10_000);
    expect([asked.length, cards(w)]).toEqual([before, ['Important: 8 6']]);
    goesOn(PACE_MS * 2);
    expect([asked.length, cards(w)]).toEqual([before + 1, ['Important: 8 7 6']]);
    const { length } = asked;
    goesOn(PACE_MS * 4);
    expect(asked.length).toBe(length);
    w.dispose();
  });

  it('leaves the number of "No label" as Gmail has it (in:inbox has:nouserlabels), whatever chips the rows of its search have', () => {
    const inboxOnly = { settings: { home: [{ id: 'important', name: 'Important', query: 'is:important in:inbox' }] } };
    const mails = [...MAILS, m(3, { important: true, labels: ['Work'] })];
    for (const o of [inboxOnly, {}, { divided: 'tabs' as const, categories: { [t(8)]: 'Updates', [t(6)]: 'Social' } }]) {
      const { w, asked } = tab(o, mails);
      w.sched.advance(PACE_MS);
      expect(asked.length).toBeGreaterThan(0);
      const entries = w.app.core.bundles().filter((b) => b.kind !== 'home');
      expect(entries.map((b) => [b.key, b.total])).toEqual([['label:Work', 1], ['nolabel', 5]]);
      expect(cards(w).at(-1)).toBe('Important: 8 6 3');
      w.dispose();
    }
  });
});
