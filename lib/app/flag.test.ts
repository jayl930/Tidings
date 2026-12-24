/**
 * The switch between the old structure and the new one: off unless it was
 * switched on, for one tab or for the browser.
 */
import { describe, expect, it } from 'vitest';
import { V2_KEY, tabMode } from './flag';

const store = (value: string | null) => () => ({ getItem: (key: string) => (key === V2_KEY ? value : null) });
const blocked = () => {
  throw new Error('storage is blocked');
};

describe('the new structure', () => {
  it('is off when nothing says otherwise', () => {
    expect(tabMode(store(null), store(null))).toBe('old');
    expect(tabMode(() => null, () => undefined)).toBe('old');
    expect(tabMode(store(''), store('0'))).toBe('old');
    expect(tabMode(store('yes'), store('true'))).toBe('old');
  });

  it('is on in the tab that was switched on, whatever the browser says', () => {
    expect(tabMode(store('1'), store(null))).toBe('new');
    expect(tabMode(store('1'), store('0'))).toBe('new');
  });

  it('is on in every tab once the browser was switched on, but for a tab switched off', () => {
    expect(tabMode(store(null), store('1'))).toBe('new');
    expect(tabMode(store('0'), store('1'))).toBe('old');
  });

  it('and the one in use both stay out of a tab set to run neither, whatever the browser says', () => {
    expect(tabMode(store('none'), store(null))).toBe('none');
    expect(tabMode(store('none'), store('1'))).toBe('none');
    // Only the tab's own storage can say so: the browser's setting is on or off.
    expect(tabMode(store(null), store('none'))).toBe('old');
  });

  it('is told all the same where storage cannot be reached', () => {
    expect(tabMode(blocked, blocked)).toBe('old');
    expect(tabMode(blocked, store('1'))).toBe('new');
    expect(tabMode(store('1'), blocked)).toBe('new');
  });

  it('goes by its own key alone', () => {
    const other = () => ({ getItem: (key: string) => (key === V2_KEY ? null : '1') });
    expect(tabMode(other, other)).toBe('old');
    expect(V2_KEY).toBe('tidings-v2');
  });
});
