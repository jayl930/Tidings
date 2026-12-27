/**
 * How soon Home's rows stand at the start of a tab, and that nothing moves
 * them after that, on a page that takes as long as Gmail does: its list
 * 1.3 s after the load began, the first search 1.4 to 2.3 s, a further page
 * of the inbox 1 to 1.9 s (lib/fakepage/page.ts). The two scripts of a tab
 * run one after the other as they do in the browser.
 */
import { describe, expect, it, vi } from 'vitest';
import { HOME, INBOX, NO_LABEL, type Facts } from '../core/types';
import { gmailLongId } from '../fakepage/page';
import { SECOND_MS, switchWorld, type SwitchOptions, type SwitchWorld } from '../fakepage/switchWorld';
import { ACCOUNT } from '../fakepage/world';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';
import { HOME_WAIT_MS, PACE_MS, RULES_MOST_MS, RULES_MS } from './homeSearch';
import { settingsKey } from './stored';

// (Three pages of fifty rows, drawn in full: a scene takes a second or two of the machine.)
vi.setConfig({ testTimeout: 30_000 });

const t = (n: number): string => 'thread-f:' + n;
const num = (ids: readonly string[]): number[] => ids.map((id) => Number(id.slice('thread-f:'.length)));
/** When Gmail has its list there, ms. */
const LIST = 1_300;
/** The longest a first search takes, and a moment to draw what it found. */
const SEARCHED = LIST + 2_300 + 100;
/** `n` conversations in the inbox, the newest first: every tenth has a star, and every tenth is important. */
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => mail(t(1000 - i), i % 3 ? ['Work'] : [], { unread: false, starred: i % 10 === 0, important: i % 10 === 5 }));
/** Starred ones, archived long ago. */
const OLD = [500, 499].map((n) => mail(t(n), [], { starred: true, inbox: false, trash: false }));

/** A tab on Gmail as it loads, and where Gmail was sent meanwhile, each with the time. */
function tab(mails: Facts[], o: SwitchOptions = {}): { w: SwitchWorld; went: () => string[]; at: (address: RegExp) => number } {
  const w = switchWorld(mails, { page: 50, firstList: LIST, ...o });
  const seen: [string, number][] = [];
  const name = (a: string): string => a.replace(/^search\/in%3Ainbox/, 'the inbox').replace(/^search\/.*/, 'the search');
  w.sched.onMoment = () => {
    const a = w.gmail.address;
    if (seen.at(-1)?.[0] !== a) seen.push([a, w.sched.now]);
  };
  return { w, went: () => seen.map(([a]) => name(a)), at: (address) => seen.find(([a]) => address.test(a))![1] };
}
const until = (w: SwitchWorld, so: () => boolean, most = 60_000): number => {
  // (Not before the second script has run: until then there is nothing to ask.)
  if (w.sched.now < SECOND_MS + 5) w.sched.advance(SECOND_MS + 5);
  while (!so()) {
    if (w.sched.now > most) throw new Error('that never came to be');
    w.sched.advance(5);
  }
  return w.sched.now;
};
const drawn = (w: SwitchWorld): number => w.gmail.doc.querySelectorAll(`#tidings-list [${ROW}]`).length;
const home = (w: SwitchWorld): number[] => num(w.app.core.rows(HOME));
/** What the panel says is on Home. */
const count = (w: SwitchWorld): number => w.app.core.bundles()[0]!.total;

describe("Home's rows at the start of a tab", () => {
  it.each<[string, SwitchOptions]>([
    ['an inbox of three pages', {}],
    ['one whose rows do not say what is important', { first: (g) => void (g.unmarked = true) }],
    ['one Gmail has in tabs', { first: (g) => void (g.divided = 'tabs') }],
    ['one Gmail has in sections', { first: (g) => void (g.divided = 'important') }],
    ['with sections of their own, all in the inbox', { settings: { home: [{ id: 'a', name: 'Mine', query: 'is:important in:inbox' }] } }],
    ['in the split layout', { split: true }],
  ])('stand as soon as the first search is through, before the inbox is read, and stay as they are: %s', (_, o) => {
    const { w, went, at } = tab([...box(130), ...OLD], o);
    const up = until(w, () => drawn(w) > 0);
    expect(up).toBeLessThan(SEARCHED);
    expect([at(/^search/) - LIST < 100, went()]).toEqual([true, ['inbox', 'the search', 'inbox']]);
    const first = home(w);
    const own = !!o.settings;
    expect([first.length, count(w), w.app.core.resorting]).toEqual(own ? [13, 13, true] : [28, 28, true]);
    // The rest of the inbox moves nothing.
    const rows = new Set<string>();
    until(w, () => (rows.add(home(w).join(' ')), !w.app.core.resorting));
    w.sched.advance(5_000);
    expect([[...rows], home(w)]).toEqual([[first.join(' ')], first]);
    expect(num(w.app.core.rows(INBOX))).toEqual(num(box(130).map((f) => f.id)));
    // And nothing more is asked for Home, also when the next search could be. (The second time Gmail goes to that search to
    // stand on it, for the mail of Home that its first page does not have: lib/engine/ahead.ts. It stays there. Where the
    // inbox says all that is on Home, that is the inbox's next page.)
    w.sched.advance(PACE_MS + 5_000);
    expect([went().filter((a) => a === 'the search').length, went().at(-1)]).toEqual(own ? [1, 'inbox/p2'] : [2, 'the search']);
    w.dispose();
  });

  it('the whole inbox is known a second or so later than it was with the search after it: the first page is not loaded twice', () => {
    const { w, went } = tab(box(130));
    const known = until(w, () => !w.app.core.resorting);
    expect([went(), w.gmail.presses]).toEqual([['inbox', 'the search', 'inbox', 'inbox/p2', 'inbox/p3', 'inbox'], 1]);
    // (A tab that starts elsewhere asks for the inbox first, and loads its first page before the others and after them.)
    const other = tab(box(130), { at: 'inbox/p2' });
    until(other.w, () => !other.w.app.core.resorting);
    expect(other.w.gmail.presses).toBe(2);
    expect(known).toBeLessThan(8_000);
    // The counts of the bundles and "No label" are those of all of it.
    expect(w.app.core.bundles().find((b) => b.key === NO_LABEL)!.total).toBe(44);
    w.dispose();
    other.w.dispose();
  });

  it('with an inbox of one page and nothing to look for outside it Home waits for no search', () => {
    const { w, went } = tab(box(30), { settings: { home: [{ id: 'a', name: 'Mine', query: 'is:important in:inbox' }] } });
    expect(until(w, () => drawn(w) > 0)).toBeLessThan(LIST + 100);
    w.sched.advance(10_000);
    expect([home(w).length, went()]).toEqual([3, ['inbox']]);
    w.dispose();
  });
});

describe('more of it than the search shows', () => {
  /** Every second one is starred or important: 100 of them, and Gmail shows 50. */
  const many = Array.from({ length: 200 }, (_, i) => mail(t(1000 - i), [], { unread: false, starred: i % 4 === 0, important: i % 4 === 2 }));

  it('comes in at the end of the last card and pushes nothing down; the rest is there when Home comes on screen again', () => {
    const { w } = tab(many);
    until(w, () => drawn(w) > 0);
    expect(home(w)).toHaveLength(50);
    let was = home(w);
    until(w, () => {
      const now = home(w);
      expect(now.slice(0, was.length)).toEqual(was);
      was = now;
      return !w.app.core.resorting;
    });
    const cards = (): number[] => w.app.core.groups(HOME)!.map((c) => c.ids.length);
    // The number in the panel is that of its rows.
    expect([cards(), count(w)]).toEqual([[25, 50], 75]);
    w.sched.advance(5_000);
    expect(cards()).toEqual([25, 50]);
    w.app.core.show(INBOX);
    w.app.core.show(HOME);
    expect([cards(), count(w)]).toEqual([[50, 50], 100]);
    w.dispose();
  });

  it('in one list all of it comes in at the end', () => {
    const { w } = tab(many, { settings: { homeLayout: 'list' } });
    until(w, () => drawn(w) > 0);
    const first = home(w);
    until(w, () => !w.app.core.resorting);
    expect([home(w).slice(0, 50), home(w).length]).toEqual([first, 100]);
    w.dispose();
  });

  it("is not written down as all that is on Home before the inbox was read, and the last tab's count stands off Home until then", () => {
    const { w } = tab(many, { site: { 'gb-home-shape': JSON.stringify([{ n: 'Starred', c: 90, u: 0 }]) } });
    until(w, () => drawn(w) > 0);
    expect(w.site.get('gb-home-shape')).toContain('90');
    until(w, () => !w.app.core.resorting);
    expect(JSON.parse(w.site.get('gb-home-shape')!)).toEqual([{ n: 'Starred', c: 50, u: 0 }, { n: 'Important', c: 50, u: 0 }]);
    w.dispose();
  });

  it('new mail joins at once, also above', () => {
    const { w } = tab(many);
    until(w, () => drawn(w) > 0);
    w.gmail.arrive(mail(t(2000), [], { starred: true }));
    until(w, () => !w.app.core.resorting);
    w.sched.advance(2_000);
    expect(home(w)[0]).toBe(2000);
    w.dispose();
  });
});

describe('what is asked for first', () => {
  const MINE = { home: [{ id: 'w', name: 'Mine', query: 'label:work is:starred' }] };

  it("is the user's own Home, also when their settings come after Gmail's list", () => {
    const { w, at } = tab(box(130), { settings: MINE });
    w.kept.delay = 400;
    const up = until(w, () => drawn(w) > 0);
    expect([w.app.core.groups(HOME)!.map((c) => c.name), at(/^search/) - LIST < 500, up < SEARCHED + 500]).toEqual([['Mine'], true, true]);
    expect(decodeURIComponent(w.gmail.history.map((h) => h.hash).join(' '))).not.toContain('important');
    w.dispose();
  });

  it('settings that never come hold nothing up for long', () => {
    const { w, at } = tab(box(130), { settings: MINE });
    const read = w.kept.read.bind(w.kept);
    w.kept.read = (key, fn) => void (key === settingsKey(ACCOUNT) || read(key, fn));
    until(w, () => !w.app.core.resorting);
    expect(at(/^search/) - LIST).toBeGreaterThanOrEqual(RULES_MS);
    expect(at(/^search/) - LIST).toBeLessThan(RULES_MS + 200);
    w.dispose();
  });

  it('nor with an inbox that is empty', () => {
    const { w, at } = tab([...OLD], { settings: MINE });
    const read = w.kept.read.bind(w.kept);
    w.kept.read = (key, fn) => void (key === settingsKey(ACCOUNT) || read(key, fn));
    until(w, () => home(w).length === 2);
    expect(at(/^search/)).toBeLessThan(RULES_MOST_MS + SECOND_MS + 200);
    w.dispose();
  });

  it.each([
    ['a further page of the inbox', 'inbox/p2'],
    ["a list of Gmail's own", 'sent'],
  ])('is the inbox in a tab that starts on %s, as Home is not on screen there', (_, address) => {
    const { w, went } = tab(box(130), { at: address });
    w.sched.advance(5_000);
    if (address === 'sent') w.gmail.visit('inbox');
    until(w, () => !w.app.core.resorting && w.app.runner.idle());
    expect(went().filter((a) => a === 'inbox/p3' || a === 'the search')).toEqual(['inbox/p3', 'the search']);
    w.dispose();
  });

  it('in a tab opened on an email nothing is asked for while that is up', () => {
    const { w, went } = tab(box(130), { at: 'inbox/' + gmailLongId(t(990)) });
    until(w, () => w.app.engine.showing() === t(990));
    w.sched.advance(20_000);
    // (That of the list is for the row of that email.)
    expect(went().filter((a) => a === 'the search' || a === 'inbox/p2')).toEqual([]);
    w.dispose();
  });

  it('and only once, also when the user comes back to the tab while it loads', () => {
    const { w, went } = tab(box(130));
    until(w, () => w.gmail.address.startsWith('search'));
    w.wake();
    until(w, () => !w.app.core.resorting && w.app.runner.idle());
    expect(went().filter((a) => a === 'the search')).toHaveLength(1);
    w.dispose();
  });

  it('a search that Gmail leaves for its own inbox, which it has only just loaded, is made again at once', () => {
    const { w } = tab(box(130));
    until(w, () => w.gmail.address.startsWith('search'));
    w.sched.advance(200);
    w.gmail.tab.go('inbox', false, false);
    expect(until(w, () => drawn(w) > 0)).toBeLessThan(SEARCHED + 400);
    expect([home(w).length, w.app.core.resorting]).toEqual([26, true]);
    w.dispose();
  });

  it('with Gmail taken to another view of its own before the inbox was read, it is left until Gmail is back, and Home has its rows then', () => {
    const { w } = tab(box(130));
    until(w, () => w.gmail.address.startsWith('search'));
    w.gmail.visit('sent');
    w.sched.advance(5_000);
    expect(w.gmail.address).toBe('sent');
    w.gmail.visit('inbox');
    until(w, () => home(w).length === 26, 60_000);
    w.dispose();
  });

  it('one that comes to nothing leaves Home waiting for the inbox and is made again after it, and 10 s after the list what is known is shown', () => {
    const { w, went } = tab(box(60));
    w.gmail.quirks.stalls = 1;
    const up = until(w, () => drawn(w) > 0);
    expect(up - LIST).toBeGreaterThanOrEqual(HOME_WAIT_MS);
    expect(up - LIST).toBeLessThan(HOME_WAIT_MS + 100);
    // (What the first page of the inbox has of it.)
    expect(home(w)).toHaveLength(10);
    w.gmail.quirks.stalls = 0;
    // (It is said once more, in other words, before it is given up: lib/engine/unheard.ts.)
    until(w, () => !w.app.core.resorting && w.app.runner.idle(), 120_000);
    expect([home(w).length, went().slice(0, 4), went().at(-2)]).toEqual([12, ['inbox', 'the search', 'the search', 'inbox'], 'the search']);
    w.dispose();
  });
});

describe('a user who does not wait', () => {
  it('opens an email from a bundle while the search is on its way: it comes up as it does later, and Home has its rows when they are back', () => {
    const { w } = tab(box(130));
    until(w, () => w.gmail.address.startsWith('search'));
    w.sched.advance(300);
    w.app.core.show('label:Work');
    w.app.core.open(t(998));
    const from = w.sched.now;
    until(w, () => w.gmail.opened === t(998) && w.app.engine.showing() === t(998));
    expect(w.sched.now - from).toBeLessThan(1_700);
    w.app.core.close();
    w.app.core.show(HOME);
    until(w, () => drawn(w) > 0 && !w.app.core.waiting);
    until(w, () => w.app.runner.idle());
    expect([home(w).length, w.app.core.resorting]).toEqual([26, false]);
    w.dispose();
  });

  it.each([
    ['while the search is on its way', (w: SwitchWorld) => w.gmail.address.startsWith('search')],
    ['while the further pages are read', (w: SwitchWorld) => w.gmail.address === 'inbox/p2'],
  ])('archives and stars %s: all of it is done in the end, and nothing else', (_, there) => {
    const { w } = tab(box(130));
    until(w, () => there(w));
    w.sched.advance(100);
    const was = new Map(w.gmail.box);
    w.app.core.show('label:Work');
    w.app.core.actOn([t(998)], { type: 'archive' });
    w.app.core.actOn([t(997)], { type: 'star', on: true });
    expect(w.app.core.rows()).not.toContain(t(998));
    until(w, () => w.app.runner.idle());
    w.sched.advance(30_000);
    const changed = [...w.gmail.box].filter(([id, f]) => JSON.stringify(f) !== JSON.stringify(was.get(id))).map(([id]) => id);
    expect([changed.sort(), w.gmail.box.get(t(998))!.inbox, w.gmail.box.get(t(997))!.starred, w.app.core.failures()]).toEqual([[t(997), t(998)], false, true, []]);
    w.dispose();
  });

  it('changes a row of Home that no page of the inbox has shown yet', () => {
    const { w } = tab(box(130));
    until(w, () => drawn(w) > 0);
    // (On the third page.)
    const id = t(880);
    expect(w.app.core.rows(HOME)).toContain(id);
    w.app.core.point(id);
    w.app.core.act({ type: 'archive' });
    until(w, () => w.app.runner.idle());
    w.sched.advance(5_000);
    expect([w.gmail.box.get(id)!.inbox, w.app.core.facts(id)!.inbox, w.app.core.failures(), w.app.core.rows(INBOX).length]).toEqual([false, false, [], 129]);
    w.dispose();
  });
});
