/** The notes a tab goes by before anything can be asked (atHand.ts): under the names and in the words browsers have them in, and none where there is no storage. */
import { describe, expect, it } from 'vitest';
import { notesIn } from './atHand';

const store = (kept: Record<string, string> = {}) => ({ kept, getItem: (key: string) => kept[key] ?? null, setItem: (key: string, value: string) => void (kept[key] = value) });

describe('the notes at hand', () => {
  // (Browsers of today have these stored. Another name or word, and the first tab after an update does not know them.)
  it('have the names and the words that stand in browsers of today', () => {
    const found = notesIn(() => store({ 'gb-off': '1', 'gb-dark': '0', 'gb-q-hint': 'Search mail' }));
    expect([found.off.read(), found.dark.read(), found.hint.read()]).toEqual([true, false, 'Search mail']);
    const s = store();
    const notes = notesIn(() => s);
    notes.off.write(true);
    notes.dark.write(false);
    notes.hint.keep('Ask Gmail');
    expect(s.kept).toEqual({ 'gb-off': '1', 'gb-dark': '0', 'gb-q-hint': 'Ask Gmail' });
    expect([notes.off.read(), notes.dark.read(), notes.hint.read()]).toEqual([true, false, 'Ask Gmail']);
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
