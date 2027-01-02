/** Which tabs of the browser are there still (lib/app/tabs.ts). */
import { describe, expect, it } from 'vitest';
import { Locks } from '../fakepage/locks';
import { Sched } from '../sim/sched';
import { GRACE_MS, joinTabs, type Tabs, type TabWindow } from './tabs';

/** A browser with some tabs. */
function browser() {
  const sched = new Sched();
  const all = new Locks();
  const errors: unknown[] = [];
  let seed = 0;
  return {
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
        navigator: { locks: all.of(page) },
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
        end() {
          on = false;
          all.gone(page);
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

describe('a tab that is gone', () => {
  it('is known at once to a tab that asks later, and as long as it is there to nobody', async () => {
    const b = browser();
    const [one, two] = [b.open(), b.open()];
    expect(one.tabs.name).not.toBe(two.tabs.name);
    await b.advance(1000);
    const heard = asks(two.tabs, one.tabs.name);
    await b.advance(60 * GRACE_MS);
    expect(heard.said).toBe('');
    one.end();
    await b.advance(1500);
    const third = asks(b.open().tabs, one.tabs.name);
    await b.advance(1);
    expect([heard.said, third.said]).toEqual(['', 'gone ']);
    expect(b.errors).toEqual([]);
  });

  it('is known to one that is there only after a while, and to one alone at a time', async () => {
    const b = browser();
    const [one, two, three] = [b.open(), b.open(), b.open()];
    const [x, y] = [asks(two.tabs, one.tabs.name), asks(three.tabs, one.tabs.name)];
    await b.advance(1000);
    one.end();
    await b.advance(GRACE_MS - 1000);
    expect([x.said, y.said]).toEqual(['', '']);
    // (The second is told in its turn: it finds nothing there any more.)
    await b.advance(2 * GRACE_MS + 2000);
    expect([x.said, y.said]).toEqual(['late ', 'late ']);
    expect(b.errors).toEqual([]);
  });

  it('is one that says so itself, and nobody hears who has taken the question back', async () => {
    const b = browser();
    const [one, two] = [b.open(), b.open()];
    const [x, y] = [asks(two.tabs, one.tabs.name), asks(two.tabs, one.tabs.name)];
    await b.advance(1000);
    y.stop();
    one.tabs.stop();
    await b.advance(GRACE_MS + 2000);
    expect([x.said, y.said, b.errors]).toEqual(['late ', '', []]);
  });

  it('what another tab writes is told with its key', () => {
    const one = browser().open();
    const keys: string[] = [];
    const stop = one.tabs.wrote((key) => void keys.push(key));
    one.say('storage', { key: 'a' });
    one.say('storage', { key: null });
    stop();
    one.say('storage', { key: 'b' });
    expect(keys).toEqual(['a']);
  });
});
