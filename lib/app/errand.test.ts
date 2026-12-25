/** A tab that is loaded again while Gmail is behind our list for us (errand.ts). */
import { describe, expect, it } from 'vitest';
import { endErrand, ERRAND_NOTE, noteErrand } from './errand';

const store = () => {
  const kept = new Map<string, string>();
  return { kept, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
};
/** The tab begins at `hash`. What its address is then. */
const begun = (s: ReturnType<typeof store>, hash: string): string => {
  const at = { hash, replace: (to: string | URL) => void (at.hash = String(to)) };
  endErrand(() => s, at);
  return at.hash;
};

describe('a tab loaded again while Gmail is somewhere for us', () => {
  it('begins at the inbox, once', () => {
    const s = store();
    noteErrand(() => s, 'search/is%3Astarred');
    expect(begun(s, '#search/is%3Astarred')).toBe('#inbox');
    // (The user searched for that themselves later on.)
    expect(begun(s, '#search/is%3Astarred')).toBe('#search/is%3Astarred');
  });

  it('keeps the drafts that were open', () => {
    const s = store();
    noteErrand(() => s, 'all/abc');
    expect(begun(s, '#all/abc?compose=new&x=1')).toBe('#inbox?compose=new');
  });

  it('begins where the user has it: at an address that is not the one noted, and where nothing was noted', () => {
    const s = store();
    noteErrand(() => s, 'all/abc');
    expect(begun(s, '#inbox/abc')).toBe('#inbox/abc');
    noteErrand(() => s, 'all/abc');
    noteErrand(() => s, null);
    expect([begun(s, '#all/abc'), s.kept.has(ERRAND_NOTE)]).toEqual(['#all/abc', false]);
  });

  it('is loaded as ever where storage is blocked', () => {
    const blocked = (): never => {
      throw new Error('blocked');
    };
    const at = { hash: '#all/abc', replace: () => expect.unreachable() };
    noteErrand(blocked, 'all/abc');
    endErrand(blocked, at);
    expect(at.hash).toBe('#all/abc');
  });
});
