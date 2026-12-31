/**
 * The user's settings as a tab reads them: under the names browsers of today
 * have them, the defaults until they were read, and a word whenever they
 * change.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_PANEL } from '../core/panel';
import { asPrefs, asSettings, DEFAULT_PREFS, MAX_WIDTH, MIN_WIDTH, PREFS_KEY, settingsKey, Stored, type Kept } from './stored';

/** A place to keep things whose reads answer when the test lets them. */
function shelf(values: Record<string, unknown> = {}) {
  const waiting: (() => void)[] = [];
  const watchers = new Map<string, Set<(v: unknown) => void>>();
  const kept: Kept = {
    // A read answers with what was there when it was asked.
    read(key, fn) {
      const value = key in values ? values[key] : null;
      waiting.push(() => fn(value));
    },
    watch(key, fn) {
      if (!watchers.has(key)) watchers.set(key, new Set());
      watchers.get(key)!.add(fn);
      return () => watchers.get(key)!.delete(fn);
    },
    // A write is done when the reads asked before it are answered, and everybody who follows the key hears of it.
    write(key, value, done) {
      written.push([key, value]);
      waiting.push(() => {
        set(key, value);
        done(true);
      });
    },
  };
  const written: [string, unknown][] = [];
  const set = (key: string, value: unknown): void => {
    values[key] = value;
    for (const fn of watchers.get(key) ?? []) fn(value);
  };
  return {
    kept,
    /** Every read and write asked so far is answered. */
    answer: () => waiting.splice(0).forEach((fn) => fn()),
    /** The same, and whatever is asked for in answer to that. */
    settle() {
      while (waiting.length) waiting.shift()!();
    },
    /** A value changes, here or in another tab. */
    set,
    values,
    /** Everything that was written, in order. */
    written,
    watched: (key: string) => watchers.get(key)?.size ?? 0,
  };
}

describe('a kept value', () => {
  it('is the settings it holds, and the defaults for whatever it lacks or holds in another shape', () => {
    expect(asSettings(null)).toEqual(DEFAULT_PANEL);
    expect(asSettings('nonsense')).toEqual(DEFAULT_PANEL);
    expect(asSettings({ pinned: ['A', 'B/c'], hidden: ['X'], nested: 'parent', countMode: 'unread', showNoLabel: false, hideDone: false, home: [{ id: 'todo', name: 'To do', query: 'label:todo', more: 1 }], homeLayout: 'list' })).toEqual({
      pinned: ['A', 'B/c'],
      hidden: ['X'],
      nested: 'parent',
      countMode: 'unread',
      showNoLabel: false,
      hideDone: false,
      home: [{ id: 'todo', name: 'To do', query: 'label:todo' }],
      homeLayout: 'list',
    });
    expect(asSettings({ pinned: ['A', 3], hidden: 'X', nested: 'tree', countMode: 1, showNoLabel: 'no' })).toEqual(DEFAULT_PANEL);
  });

  it("holds Home's sections: none is a choice too, and anything that is no list of them is the default", () => {
    const home = (v: unknown) => asSettings({ home: v }).home;
    expect(home([])).toEqual([]);
    for (const odd of [null, 'is:starred', {}, [{ id: 'starred' }], [{ id: 'a', name: 'A', query: 'is:starred' }, 'is:unread'], [{ id: 'a', name: 'A', query: 3 }]]) expect(home(odd), JSON.stringify(odd)).toEqual(DEFAULT_PANEL.home);
    expect(['sections', 'list', 'cards', undefined].map((homeLayout) => asSettings({ homeLayout }).homeLayout)).toEqual(['sections', 'list', 'sections', 'sections']);
  });

  it('is the layout it holds, with a width the panel can have', () => {
    expect(asPrefs(undefined)).toEqual(DEFAULT_PREFS);
    expect(asPrefs({ width: 300.4, collapsed: true, autoCollapse: false, autoAdvance: false, markReadOnOpen: false, hideEmptyPane: false, keysOff: ['pin'], views: ['trash', 'imp'], logOn: false, logMax: 500 })).toEqual({ width: 300, collapsed: true, autoCollapse: false, autoAdvance: false, markReadOnOpen: false, hideEmptyPane: false, keysOff: ['pin'], views: ['trash', 'imp'], logOn: false, logMax: 500 });
    // Views at the foot: none is a choice too, one that is no view is left out, each stands there once, and there is room for four.
    const views = (v: unknown) => asPrefs({ views: v }).views;
    expect([views([]), views('sent'), views(['sent', 'nowhere', 'sent', 'all']), views(['sent', 'all', 'spam', 'trash', 'drafts'])]).toEqual([[], DEFAULT_PREFS.views, ['sent', 'all'], ['sent', 'all', 'spam', 'trash']]);
    expect(asPrefs({ width: 5 }).width).toBe(MIN_WIDTH);
    expect(asPrefs({ width: 5000 }).width).toBe(MAX_WIDTH);
    expect(asPrefs({ width: 'wide', collapsed: 1, autoAdvance: 'no', keysOff: 'pin' })).toEqual(DEFAULT_PREFS);
    expect(asPrefs({ width: Number.NaN }).width).toBe(DEFAULT_PREFS.width);
    // (A log of no entries, or of half a one, is no log.)
    for (const logMax of [0, -1, 1.5, '500', Number.NaN]) expect(asPrefs({ logOn: 1, logMax })).toEqual(DEFAULT_PREFS);
  });
});

describe("the user's settings", () => {
  it('are the defaults until they were read, and say so', () => {
    const s = shelf({ [PREFS_KEY]: { width: 320, hideEmptyPane: false } });
    let told = 0;
    const stored = new Stored(s.kept, () => told++);
    expect(stored.prefs()).toEqual(DEFAULT_PREFS);
    expect(stored.prefsKnown()).toBe(false);
    s.answer();
    expect(stored.prefs()).toEqual({ ...DEFAULT_PREFS, width: 320, hideEmptyPane: false });
    expect(stored.prefsKnown()).toBe(true);
    expect(told).toBe(1);
    // The bundle settings wait for the account.
    expect(stored.settingsKnown()).toBe(false);
  });

  it("are read under the account's name", () => {
    const s = shelf({ [settingsKey('me@example.com')]: { pinned: ['Work'] }, [settingsKey('other@example.com')]: { pinned: ['Play'] } });
    expect(settingsKey('me@example.com')).toBe('sync:settings:me@example.com');
    expect(PREFS_KEY).toBe('sync:prefs');
    let told = 0;
    const stored = new Stored(s.kept, () => told++);
    stored.use('me@example.com');
    s.answer();
    expect(stored.settings()).toEqual({ ...DEFAULT_PANEL, pinned: ['Work'] });
    expect(stored.settingsKnown()).toBe(true);
    expect(told).toBe(2);
    // Named again, nothing is read again.
    stored.use('me@example.com');
    s.answer();
    expect(told).toBe(2);
  });

  it('are known, as the defaults, when nothing was ever kept', () => {
    const s = shelf();
    const stored = new Stored(s.kept, () => {});
    stored.use('new@example.com');
    s.answer();
    expect(stored.prefsKnown() && stored.settingsKnown()).toBe(true);
    expect(stored.settings()).toEqual(DEFAULT_PANEL);
    expect(stored.prefs()).toEqual(DEFAULT_PREFS);
  });

  it('follow a change made here or in another tab, and say nothing when nothing changed', () => {
    const s = shelf({ [settingsKey('me@example.com')]: { pinned: ['Work'] } });
    let told = 0;
    const stored = new Stored(s.kept, () => told++);
    stored.use('me@example.com');
    s.answer();
    told = 0;
    s.set(settingsKey('me@example.com'), { pinned: ['Work', 'News'], hidden: ['Ads'] });
    expect(stored.settings()).toEqual({ ...DEFAULT_PANEL, pinned: ['Work', 'News'], hidden: ['Ads'] });
    s.set(PREFS_KEY, { collapsed: true });
    expect(stored.prefs().collapsed).toBe(true);
    expect(told).toBe(2);
    // Written again as it is (something else in it changed, which is not ours): no word.
    s.set(PREFS_KEY, { collapsed: true, theme: 'dark' });
    s.set(settingsKey('me@example.com'), { pinned: ['Work', 'News'], hidden: ['Ads'], include: {} });
    expect(told).toBe(2);
  });

  it('keep a change that came in before the read was answered: it is the newer of the two', () => {
    const s = shelf({ [PREFS_KEY]: { width: 300 }, [settingsKey('me@example.com')]: { pinned: ['Old'] } });
    const stored = new Stored(s.kept, () => {});
    stored.use('me@example.com');
    // The reads are on their way when the values change.
    s.set(PREFS_KEY, { width: 400 });
    s.set(settingsKey('me@example.com'), { pinned: ['New'] });
    expect(stored.prefs().width).toBe(400);
    expect(stored.settings().pinned).toEqual(['New']);
    s.answer();
    expect(stored.prefs().width).toBe(400);
    expect(stored.settings().pinned).toEqual(['New']);
  });

  it("go by the account named last: another account's settings that come late are not taken", () => {
    const s = shelf({ [settingsKey('u0')]: { pinned: ['Slot'] }, [settingsKey('me@example.com')]: { pinned: ['Mine'] } });
    const stored = new Stored(s.kept, () => {});
    stored.use('u0');
    stored.use('me@example.com');
    expect(s.watched(settingsKey('u0'))).toBe(0);
    s.answer();
    expect(stored.settings().pinned).toEqual(['Mine']);
    s.set(settingsKey('u0'), { pinned: ['Slot again'] });
    expect(stored.settings().pinned).toEqual(['Mine']);
  });

  it('hear nothing more once stopped', () => {
    const s = shelf({ [PREFS_KEY]: { width: 320 } });
    let told = 0;
    const stored = new Stored(s.kept, () => told++);
    stored.use('me@example.com');
    stored.stop();
    s.answer();
    s.set(PREFS_KEY, { width: 400 });
    stored.use('other@example.com');
    s.answer();
    expect(told).toBe(0);
    expect(stored.prefs()).toEqual(DEFAULT_PREFS);
    expect(s.watched(PREFS_KEY) + s.watched(settingsKey('me@example.com')) + s.watched(settingsKey('other@example.com'))).toBe(0);
  });
});
