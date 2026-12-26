/**
 * Which tabs of the browser are there still (lib/app/tabs.ts): by the
 * browser's locks, and in a browser without them by the word of each tab.
 */
import { describe, expect, it } from 'vitest';
import { Sched } from '../sim/sched';
import { BEAT_MS, DEAD_MS, GRACE_MS, joinTabs, TAB_KEY, type Tabs, type TabWindow } from './tabs';

/** The browser's locks, as far as they are used here: each request in its turn, answered in a moment. (A page that goes lets go of what it holds, and of what it waits for.) */
class Locks {
  private held = new Map<string, object>();
  private queue: { page: object; name: string; signal?: AbortSignal; fn: (lock: unknown) => unknown; fail: (e: unknown) => void }[] = [];

  of(page: object): LockManager {
    const request = (name: string, options: LockOptions, fn: (lock: unknown) => unknown): Promise<unknown> =>
      new Promise((_, fail) => {
        if (options.ifAvailable && (this.held.has(name) || this.queue.some((q) => q.name === name))) return void queueMicrotask(() => fn(null));
        this.queue.push({ page, name, fn, fail, ...(options.signal ? { signal: options.signal } : {}) });
        options.signal?.addEventListener('abort', () => fail(Object.assign(new Error('taken back'), { name: 'AbortError' })));
        queueMicrotask(() => this.next());
      });
    return { request } as unknown as LockManager;
  }

  private next(): void {
    this.queue = this.queue.filter((q) => !q.signal?.aborted);
    const q = this.queue.find(({ name }) => !this.held.has(name));
    if (!q) return;
    this.queue.splice(this.queue.indexOf(q), 1);
    this.held.set(q.name, q.page);
    const free = (): void => {
      if (this.held.get(q.name) === q.page) this.held.delete(q.name);
      this.next();
    };
    Promise.resolve(q.fn({ name: q.name })).then(free, free);
    this.next();
  }

  gone(page: object): void {
    this.queue = this.queue.filter((q) => q.page !== page);
    for (const [name, by] of [...this.held]) if (by === page) this.held.delete(name);
    this.next();
  }
}

/** A browser with some tabs. `locks`: it has them. */
function browser(locks: boolean) {
  const sched = new Sched();
  const all = new Locks();
  const kept = new Map<string, string>();
  const errors: unknown[] = [];
  let seed = 0;
  return {
    kept,
    errors,
    async advance(ms: number) {
      for (let at = 0; at < ms; at += 1000) {
        sched.advance(Math.min(1000, ms - at));
        await new Promise((r) => setTimeout(r, 0));
      }
    },
    open() {
      const page = {};
      let on = true;
      const heard = new Map<string, Set<(e: never) => void>>();
      let timers = 0;
      const running = new Set<number>();
      const win = {
        navigator: locks ? { locks: all.of(page) } : {},
        localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
        setTimeout(fn: () => void, ms: number) {
          const id = ++timers;
          running.add(id);
          sched.after(ms, () => on && running.delete(id) && fn());
          return id;
        },
        clearTimeout: (id: number) => void running.delete(id),
        addEventListener: (type: string, fn: (e: never) => void) => void (heard.get(type) ?? heard.set(type, new Set()).get(type)!).add(fn),
        removeEventListener: (type: string, fn: (e: never) => void) => void heard.get(type)?.delete(fn),
        Date: { now: () => 1e12 + sched.now },
        Math: { random: () => (++seed * 0.0137) % 1 },
        AbortController,
        console: { error: (...what: unknown[]) => void errors.push(what) },
      };
      const say = (type: string, e: object = {}): void => heard.get(type)?.forEach((fn) => fn(e as never));
      return {
        tabs: joinTabs(win as unknown as TabWindow),
        say,
        /** It is closed, or it crashed. */
        end(crash = false) {
          if (!crash) say('pagehide', { persisted: false });
          on = false;
          all.gone(page);
        },
        /** The browser keeps the page, or shows it again. */
        keep(is: boolean) {
          if (is) say('pagehide', { persisted: true });
          on = !is;
          if (!is) say('pageshow', { persisted: true });
        },
      };
    },
  };
}
/** What `tabs` hears of the one called so. */
function asks(tabs: Tabs, name: string): { said: string; stop: () => void } {
  const heard = { said: '', stop: () => {} };
  heard.stop = tabs.gone(name, (late) => void (heard.said += late ? 'late ' : 'gone '));
  return heard;
}

describe.each([
  ['by locks', true],
  ['without them', false],
])('a tab that is gone, %s', (_, locks) => {
  it('is known at once to a tab that asks later, and as long as it is there to nobody', async () => {
    const b = browser(locks);
    const [one, two] = [b.open(), b.open()];
    expect(one.tabs.name).not.toBe(two.tabs.name);
    await b.advance(1000);
    const heard = asks(two.tabs, one.tabs.name);
    await b.advance(DEAD_MS * 3);
    expect(heard.said).toBe('');
    one.end();
    await b.advance(1500);
    const third = asks(b.open().tabs, one.tabs.name);
    await b.advance(1);
    expect([heard.said, third.said]).toEqual(['', 'gone ']);
    expect(b.errors).toEqual([]);
  });

  it('is known to one that is there only after a while, and to one alone at a time', async () => {
    const b = browser(locks);
    const [one, two, three] = [b.open(), b.open(), b.open()];
    const [x, y] = [asks(two.tabs, one.tabs.name), asks(three.tabs, one.tabs.name)];
    await b.advance(1000);
    one.end();
    await b.advance(GRACE_MS - 1000);
    expect([x.said, y.said]).toEqual(['', '']);
    // (The second is told in its turn: it finds nothing there any more.)
    await b.advance(2 * (GRACE_MS + BEAT_MS) + 2000);
    expect([x.said, y.said]).toEqual(['late ', 'late ']);
    expect(b.errors).toEqual([]);
  });

  it('is known also where it crashed', async () => {
    const b = browser(locks);
    const [one, two] = [b.open(), b.open()];
    const heard = asks(two.tabs, one.tabs.name);
    await b.advance(1000);
    one.end(true);
    await b.advance(DEAD_MS + 2 * BEAT_MS + GRACE_MS);
    expect(heard.said).toBe('late ');
  });

  it('is one that says so itself, and nobody hears who has taken the question back', async () => {
    const b = browser(locks);
    const [one, two] = [b.open(), b.open()];
    const [x, y] = [asks(two.tabs, one.tabs.name), asks(two.tabs, one.tabs.name)];
    await b.advance(1000);
    y.stop();
    one.tabs.stop();
    await b.advance(GRACE_MS + 2 * BEAT_MS);
    expect([x.said, y.said, b.errors]).toEqual(['late ', '', []]);
    // (Nothing of it is left behind.)
    expect([...b.kept.keys()].filter((k) => k === TAB_KEY + one.tabs.name)).toEqual([]);
  });

  it('what another tab writes is told with its key', () => {
    const one = browser(locks).open();
    const keys: string[] = [];
    const stop = one.tabs.wrote((key) => void keys.push(key));
    one.say('storage', { key: 'a' });
    one.say('storage', { key: null });
    stop();
    one.say('storage', { key: 'b' });
    expect(keys).toEqual(['a']);
  });
});

it('without locks a page the browser keeps is there still, and is again once it is back', async () => {
  const b = browser(false);
  const [one, two] = [b.open(), b.open()];
  const heard = asks(two.tabs, one.tabs.name);
  await b.advance(1000);
  one.keep(true);
  await b.advance(DEAD_MS / 2);
  one.keep(false);
  await b.advance(DEAD_MS * 2);
  expect(heard.said).toBe('');
});
