/**
 * "Use the earlier version" on the options page: what a tab that is open
 * makes of it, and what the next one runs.
 */
import { describe, expect, it } from 'vitest';
import { goByEarlier, YOUNG_MS } from './earlier';
import { tabMode, V2_KEY } from './flag';

/** A browser on the day everybody gets the new structure (`without`), its site's storage, and what is kept of the option. */
function browserWith({ note = null as string | null, option = undefined as unknown, without = 'new' as 'old' | 'new', blocked = false } = {}) {
  const store = (first: string | null) => {
    let is = first;
    return { getItem: (k: string) => (k === V2_KEY ? is : null), setItem: (k: string, v: string) => void (k === V2_KEY && (is = v)), removeItem: (k: string) => void (k === V2_KEY && (is = null)) };
  };
  const site = store(note);
  const local = () => {
    if (blocked) throw new Error('storage is blocked');
    return site;
  };
  const watchers: ((word: unknown) => void)[] = [];
  /** A tab is loaded. `age`: how old it is by the time the browser has said what is kept. `own`: the tab's own word. */
  const load = ({ age = 20, own = null as string | null } = {}) => {
    const session = () => store(own);
    const loads: string[] = [];
    const begin = (): void => {
      const runs = tabMode(session, local, without);
      loads.push(runs);
      if (loads.length > 5) throw new Error('it is loaded again and again');
      goByEarlier({ session, local, age: () => age, again: begin, kept: (fn) => fn(option), changes: (fn) => void watchers.push(fn) }, runs, without);
    };
    begin();
    return loads;
  };
  return {
    load,
    note: () => site.getItem(V2_KEY),
    /** The user sets it on the options page. */
    set: (word: unknown) => {
      option = word;
      for (const fn of watchers.splice(0)) fn(word);
    },
  };
}

describe('the option to use the earlier version', () => {
  it('leaves everything as it is while nobody touched it', () => {
    const b = browserWith();
    expect(b.load()).toEqual(['new']);
    expect(b.note()).toBe(null);
    // Words put there by hand, as a check does it, stay.
    expect(browserWith({ note: '0' }).load()).toEqual(['old']);
    expect(browserWith({ note: '1', without: 'old' }).load()).toEqual(['new']);
  });

  it('set while a tab is open: that tab goes on, and the next load of any tab runs the earlier one from its first moment', () => {
    const b = browserWith();
    const open = b.load();
    b.set(true);
    expect(open).toEqual(['new']);
    expect(b.load()).toEqual(['old']);
    b.set(false);
    expect(b.load()).toEqual(['new']);
    expect(b.note()).toBe(null);
  });

  it('set while no tab is open: the next one is begun again at once, a single time, and so is the one after it was taken back', () => {
    const b = browserWith({ option: true });
    expect(b.load()).toEqual(['new', 'old']);
    expect(b.load()).toEqual(['old']);
    const back = browserWith({ option: false, note: '0' });
    expect(back.load()).toEqual(['old', 'new']);
    expect(back.load()).toEqual(['new']);
  });

  it('a tab that is not that young any more is not taken away from the user: the next load goes by it', () => {
    const b = browserWith({ option: true });
    expect(b.load({ age: YOUNG_MS })).toEqual(['new']);
    expect(b.load()).toEqual(['old']);
  });

  it('a tab with a word of its own keeps that', () => {
    expect(browserWith({ option: true }).load({ own: '1' })).toEqual(['new']);
    expect(browserWith({ option: true }).load({ own: 'none' })).toEqual(['none']);
  });

  it("where Gmail's site may keep nothing the tab is what everybody gets, and is not loaded again and again", () => {
    expect(browserWith({ option: true, blocked: true }).load()).toEqual(['new']);
  });

  it('means nothing before the day: what everybody gets is the earlier one', () => {
    expect(browserWith({ option: true, without: 'old' }).load()).toEqual(['old']);
    expect(browserWith({ option: false, without: 'old' }).load()).toEqual(['old']);
  });
});
