/**
 * What the user sets on the screen, on its way to where it is kept: nothing
 * else in the value is lost, the screen goes by it at once, and two tabs
 * that change it at the same moment both have their way.
 */
import { describe, expect, it } from 'vitest';
import { rng } from '../sim/sched';
import { asPrefs, PREFS_KEY, settingsKey, Stored } from './stored';
import { fields, Item, type Kept } from './item';

/**
 * The browser's storage as several tabs see it: what a tab asks reaches it
 * after a while, in the order the tab asked, and so do its answers and its
 * word of a change on their way back. Which tab's comes first is the
 * test's to say: `next(n)` lets the `n`th message on its way arrive.
 */
class Browser {
  values: Record<string, unknown>;
  written: unknown[] = [];
  /** Reads fail from now on, writes do not. */
  blind = false;
  private lines: (() => void)[][] = [];
  private followers: { key: string; tell: (v: unknown) => void }[] = [];

  constructor(values: Record<string, unknown> = {}) {
    this.values = values;
  }

  /** Another tab's way to it. */
  tab(): Kept {
    const up: (() => void)[] = [];
    const down: (() => void)[] = [];
    this.lines.push(up, down);
    return {
      read: (key, fn) =>
        void up.push(() => {
          const value = this.blind ? undefined : key in this.values ? structuredClone(this.values[key]) : null;
          down.push(() => fn(value));
        }),
      watch: (key, fn) => {
        const one = { key, tell: (v: unknown) => void down.push(() => this.followers.includes(one) && fn(v)) };
        this.followers.push(one);
        return () => void this.followers.splice(this.followers.indexOf(one), 1);
      },
      write: (key, value, done) =>
        void up.push(() => {
          this.written.push(value);
          // (The browser keeps the fields of a value by their names, in the order of the alphabet, and says nothing of a value that is the same.)
          const sorted = Object.fromEntries(Object.entries(value as object).sort(([a], [b]) => (a < b ? -1 : 1)));
          if (JSON.stringify(sorted) !== JSON.stringify(this.values[key])) {
            this.values[key] = sorted;
            for (const f of this.followers) if (f.key === key) f.tell(structuredClone(sorted));
          }
          down.push(() => done(true));
        }),
    };
  }

  /** One message on its way arrives. False: there is none. */
  next(pick: (n: number) => number = () => 0): boolean {
    const busy = this.lines.filter((l) => l.length);
    if (!busy.length) return false;
    busy[pick(busy.length)]!.shift()!();
    return true;
  }

  /** Everything on its way arrives. */
  settle(): void {
    while (this.next());
  }
}

const ME = settingsKey('someone@example.com');
/** What the options page and an earlier version keep in the same values. */
const PREFS = { width: 300, collapsed: false, autoCollapse: true, autoAdvance: false, hideEmptyPane: true, keysOff: ['refresh'], logMax: 100 };
const RULES = { pinned: ['Work'], hidden: ['Ads'], home: [{ id: 'starred', name: 'Starred', query: 'is:starred' }], include: { Work: [{ id: '#1', subject: 'Plan' }] }, homeLayout: 'list' };

function tab(b: Browser): { stored: Stored; told: () => number } {
  let told = 0;
  const stored = new Stored(b.tab(), () => told++);
  stored.use('someone@example.com');
  return { stored, told: () => told };
}
/** A label is pinned, after the ones that are. */
const pin = (label: string) => (now: { pinned: readonly string[] }) => ({ pinned: now.pinned.includes(label) ? now.pinned : [...now.pinned, label] });
const both = (): Browser => new Browser({ [PREFS_KEY]: structuredClone(PREFS), [ME]: structuredClone(RULES) });

describe('what the user sets on the screen', () => {
  it('holds at once, before it is kept anywhere', () => {
    const b = both();
    const { stored, told } = tab(b);
    b.settle();
    const before = told();
    stored.setPrefs({ collapsed: true });
    expect([stored.prefs().collapsed, told() - before, b.written.length]).toEqual([true, 1, 0]);
    stored.setSettings(pin('News'));
    expect([stored.settings().pinned, told() - before]).toEqual([['Work', 'News'], 2]);
    // Kept, it is no news to the tab it came from.
    b.settle();
    expect([stored.prefs().collapsed, stored.settings().pinned, told() - before]).toEqual([true, ['Work', 'News'], 2]);
  });

  it('is kept with everything else that is in the value, also what this code does not know', () => {
    const b = both();
    const { stored } = tab(b);
    b.settle();
    stored.setPrefs({ collapsed: true });
    stored.setSettings(pin('News'));
    b.settle();
    expect(b.values[PREFS_KEY]).toEqual({ ...PREFS, collapsed: true });
    expect(b.values[ME]).toEqual({ ...RULES, pinned: ['Work', 'News'] });
    expect(b.written.length).toBe(2);
  });

  it('is the only thing that is kept of a value nobody ever set', () => {
    const b = new Browser();
    const { stored } = tab(b);
    b.settle();
    stored.setPrefs({ width: 320 });
    stored.setSettings(() => ({ pinned: ['Work'] }));
    b.settle();
    expect(b.values).toEqual({ [PREFS_KEY]: { width: 320 }, [ME]: { pinned: ['Work'] } });
  });

  it('is not written when the value says so already', () => {
    const b = both();
    const { stored, told } = tab(b);
    b.settle();
    const before = told();
    stored.setPrefs({ width: 300 });
    b.settle();
    expect([b.written.length, told() - before]).toEqual([0, 0]);
    // And the next change goes on its way as ever.
    stored.setPrefs({ width: 301 });
    b.settle();
    expect((b.values[PREFS_KEY] as { width: number }).width).toBe(301);
  });

  it('changed several times in a row, is written with the last word, and never more than once at a time', () => {
    const b = both();
    const { stored } = tab(b);
    b.settle();
    for (const width of [310, 320, 330]) stored.setPrefs({ width });
    stored.setPrefs({ collapsed: true });
    b.settle();
    expect(b.values[PREFS_KEY]).toEqual({ ...PREFS, width: 330, collapsed: true });
    expect(b.written.length).toBe(1);
  });

  it('goes over what the options page changed at that moment, and leaves that as it is', () => {
    // The options page writes the whole value as it has it: its write arrives before the look at what is kept
    // (0 messages of ours arrived), after that look (1), or after the answer to it, just before ours (2).
    for (const arrived of [0, 1, 2]) {
      const b = both();
      const { stored } = tab(b);
      const page = b.tab();
      b.settle();
      stored.setPrefs({ collapsed: true });
      for (let i = 0; i < arrived; i++) b.next();
      page.write(PREFS_KEY, { ...PREFS, keysOff: [], width: 280 }, () => {});
      b.next((n) => n - 1);
      b.settle();
      const want = { ...PREFS, keysOff: [], width: 280, collapsed: true };
      expect(b.values[PREFS_KEY], `${arrived}`).toEqual(want);
      expect(stored.prefs(), `${arrived}`).toEqual(asPrefs(want));
    }
  });

  it('is never written over a value that could not be read: the change holds in this tab and nothing else is lost', () => {
    const b = both();
    const { stored } = tab(b);
    b.settle();
    b.blind = true;
    stored.setPrefs({ collapsed: true });
    b.settle();
    expect([stored.prefs().collapsed, b.written.length, b.values[PREFS_KEY]]).toEqual([true, 0, PREFS]);
    // It can be read again: the next change is kept.
    b.blind = false;
    stored.setPrefs({ width: 310 });
    b.settle();
    expect(b.values[PREFS_KEY]).toEqual({ ...PREFS, width: 310 });
  });

  it('before it is known whose mail this is, waits for that and is kept for that account', () => {
    const b = both();
    const stored = new Stored(b.tab(), () => {});
    stored.setSettings(pin('News'));
    b.settle();
    expect(b.written.length).toBe(0);
    stored.use('someone@example.com');
    b.settle();
    expect(stored.settings().pinned).toEqual(['Work', 'News']);
    expect(b.values[ME]).toEqual({ ...RULES, pinned: ['Work', 'News'] });
  });

  it('and stopped, nothing more is written', () => {
    const b = both();
    const { stored } = tab(b);
    b.settle();
    stored.setPrefs({ collapsed: true });
    stored.stop();
    const told: boolean[] = [];
    stored.setPrefs({ width: 320 }, (kept) => told.push(kept));
    stored.setSettings(() => ({ pinned: [] }), (kept) => told.push(kept));
    b.settle();
    expect([b.written.length, told]).toEqual([0, [false, false]]);
  });

  it('is not said to be kept by the answer to what was written before, for who was away from that value meanwhile', () => {
    const b = new Browser({ one: { n: 1 } });
    const item = new Item<{ n: number }>(b.tab(), (v) => ({ n: 0, ...fields(v) }), () => {});
    item.under('one');
    b.settle();
    item.change(() => ({ n: 2 }));
    while (!b.written.length) b.next();
    item.under('other');
    item.under('one');
    const seen: unknown[] = [];
    item.change(() => ({ n: 3 }), (kept) => seen.push(kept, b.values.one));
    b.settle();
    expect(seen).toEqual([true, { n: 3 }]);
  });
});

describe('two tabs that change the settings at the same moment', () => {
  it('both have their way, whichever message arrives first, and show the same in the end', () => {
    for (let seed = 1; seed <= 3000; seed++) {
      const random = rng(seed);
      const pick = (n: number): number => Math.floor(random() * n);
      const b = both();
      const [one, two] = [tab(b).stored, tab(b).stored];
      b.settle();
      // Each tab changes fields of its own, at some moment of the other's way.
      const deeds = [
        () => one.setPrefs({ collapsed: true }),
        () => two.setPrefs({ width: 320 }),
        () => one.setSettings(pin('News')),
        () => two.setSettings(() => ({ countMode: 'unread' })),
      ];
      while (deeds.length || b.next(pick)) {
        if (deeds.length && random() < 0.4) deeds.splice(pick(deeds.length), 1)[0]!();
        else b.next(pick);
      }
      const at = `seed ${seed}`;
      expect(b.values[PREFS_KEY], at).toEqual({ ...PREFS, collapsed: true, width: 320 });
      expect(b.values[ME], at).toEqual({ ...RULES, pinned: ['Work', 'News'], countMode: 'unread' });
      for (const s of [one, two]) {
        expect(s.prefs(), at).toEqual(asPrefs(b.values[PREFS_KEY]));
        expect([s.settings().pinned, s.settings().countMode], at).toEqual([['Work', 'News'], 'unread']);
      }
    }
  });

  it('that pin two different labels have both pinned', () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const random = rng(seed);
      const pick = (n: number): number => Math.floor(random() * n);
      const b = both();
      const [one, two] = [tab(b).stored, tab(b).stored];
      b.settle();
      one.setSettings(pin('News'));
      for (let n = pick(8); n > 0; n--) b.next(pick);
      two.setSettings(pin('Pay'));
      while (b.next(pick));
      expect([...(b.values[ME] as { pinned: string[] }).pinned].sort(), `seed ${seed}`).toEqual(['News', 'Pay', 'Work']);
      expect(one.settings().pinned, `seed ${seed}`).toEqual(two.settings().pinned);
    }
  });

  it('of the same field: one of them has the last word, and it ends there', () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const random = rng(seed);
      const pick = (n: number): number => Math.floor(random() * n);
      const b = both();
      const [one, two] = [tab(b).stored, tab(b).stored];
      b.settle();
      one.setPrefs({ width: 310 });
      two.setPrefs({ width: 320 });
      while (b.next(pick));
      const width = (b.values[PREFS_KEY] as { width: number }).width;
      expect([310, 320], `seed ${seed}`).toContain(width);
      expect([one.prefs().width, two.prefs().width], `seed ${seed}`).toEqual([width, width]);
      expect(b.written.length, `seed ${seed}`).toBeLessThanOrEqual(4);
    }
  });
});
