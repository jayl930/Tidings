/** The notes a tab goes by before anything can be asked (atHand.ts): the same as those of the structure in use, and none where there is no storage. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { OFF_KEY } from '../gmail-dom/searchHint';
import { DARK_NOTE, notesIn, OFF_NOTE } from './atHand';

const store = (kept: Record<string, string> = {}) => ({ kept, getItem: (key: string) => kept[key] ?? null, setItem: (key: string, value: string) => void (kept[key] = value) });

describe('the notes at hand', () => {
  it('have the names and the words the structure in use has for them', () => {
    expect(OFF_NOTE).toBe(OFF_KEY);
    const old = readFileSync(new URL('../../entrypoints/gmail.content/index.tsx', import.meta.url), 'utf8');
    expect(old).toContain("localStorage.setItem(OFF_KEY, bundlesOn.value ? '0' : '1')");
    expect(old).toContain(`localStorage.setItem('${DARK_NOTE}', d ? '1' : '0')`);
    const s = store();
    const notes = notesIn(() => s);
    notes.off.write(true);
    notes.dark.write(false);
    expect(s.kept).toEqual({ 'gb-off': '1', 'gb-dark': '0' });
    expect([notes.off.read(), notes.dark.read()]).toEqual([true, false]);
  });

  it('are none before anything was noted, and where storage is blocked or full', () => {
    expect(notesIn(() => store()).off.read()).toBeNull();
    expect(notesIn(() => store({ 'gb-off': 'x' })).off.read()).toBeNull();
    const blocked = notesIn(() => {
      throw new Error('denied');
    });
    expect(blocked.off.read()).toBeNull();
    expect(() => blocked.off.write(true)).not.toThrow();
    expect(notesIn(() => null).dark.read()).toBeNull();
  });
});
