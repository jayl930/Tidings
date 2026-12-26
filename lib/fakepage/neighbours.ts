/**
 * The tabs of one browser, for tests: which of them are there, as
 * lib/app/tabs.ts tells it of the browser's own, on the clock the test moves.
 * A tab that is closed has said nothing: the test says that it is gone.
 */
import { OWED_KEY, readNote, type Owing } from '../app/owedNotes';
import { GRACE_MS, type Tabs } from '../app/tabs';
import type { Sched } from '../sim/sched';

/** The notes of what Gmail is owed that are kept there, of whatever tab (lib/app/owedNotes.ts): each under its key. */
export function owedNotesIn(store: Storage): Record<string, string> {
  const keys = Array.from({ length: store.length }, (_, i) => store.key(i)!).filter((key) => key.startsWith(OWED_KEY + ':'));
  return Object.fromEntries(keys.map((key) => [key, store.getItem(key)!]));
}
/** And what is in them. */
export const owedIn = (store: Storage): Owing[] => Object.values(owedNotesIn(store)).flatMap(readNote);

/** The site's storage without a page, for what is told of it alone. */
export const storeOf = (kept: Map<string, string>): Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'> => ({
  get length() {
    return kept.size;
  },
  key: (i) => [...kept.keys()][i] ?? null,
  getItem: (key) => kept.get(key) ?? null,
  setItem: (key, value) => void kept.set(key, value),
  removeItem: (key) => void kept.delete(key),
});
/** A tab that is alone in the browser, and is told so at once. */
export const ALONE: Tabs = { name: 'alone', gone: (_, fn) => (fn(false), () => {}), wrote: () => () => {}, stop: () => {} };

/** No two tabs of all tests have one name: what a tab leaves is never taken for the next one's own. */
let named = 0;

export class Neighbours {
  private there = new Set<string>();
  /** Who waits for a tab that is there to go. */
  private waiting = new Map<string, Set<() => void>>();
  private listening = new Map<string, Set<(key: string) => void>>();

  /** What the browser keeps for the site, once a tab with a storage of its own has come: that one's. */
  private site: Storage | null = null;

  constructor(private sched: Sched) {}

  /** One more tab. `stop` closes it. */
  join(): Tabs {
    const name = `tab${++named}`;
    this.there.add(name);
    const mine = new Set<(key: string) => void>();
    this.listening.set(name, mine);
    return {
      name,
      gone: (of, fn, soon = true) => {
        let on = true;
        const wait = (): void => {
          if (!this.there.has(of)) return this.sched.after(GRACE_MS, () => look(true));
          if (!this.waiting.has(of)) this.waiting.set(of, new Set());
          this.waiting.get(of)!.add(wait);
        };
        const look = (late: boolean): void => {
          if (!on) return;
          if (this.there.has(of) || !soon) return (soon = true), wait();
          on = false;
          fn(late);
        };
        // (The browser answers a moment later.)
        this.sched.after(2, () => look(false));
        return () => void (on = false);
      },
      wrote: (fn) => {
        mine.add(fn);
        return () => mine.delete(fn);
      },
      stop: () => {
        this.there.delete(name);
        this.listening.delete(name);
        const waiting = this.waiting.get(name) ?? [];
        this.waiting.delete(name);
        for (const go of waiting) go();
      },
    };
  }

  /** The site's storage as that tab writes in it: the others hear of it. */
  hears(tab: Tabs, own: Storage): Storage {
    const store = (this.site ??= own);
    const tell = (key: string): void => {
      for (const [name, all] of this.listening) if (name !== tab.name) for (const fn of all) this.sched.after(1, () => all.has(fn) && fn(key));
    };
    return {
      get length() {
        return store.length;
      },
      key: (i) => store.key(i),
      getItem: (key) => store.getItem(key),
      setItem: (key, value) => (store.setItem(key, value), tell(key)),
      removeItem: (key) => (store.removeItem(key), tell(key)),
      clear: () => store.clear(),
    };
  }
}
