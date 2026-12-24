/**
 * The switch between the old structure and the new one: off unless it was
 * switched on, for one tab or for the browser.
 */
import { describe, expect, it } from 'vitest';
import { V2_KEY, v2On } from './flag';

const store = (value: string | null) => () => ({ getItem: (key: string) => (key === V2_KEY ? value : null) });
const blocked = () => {
  throw new Error('storage is blocked');
};

describe('the new structure', () => {
  it('is off when nothing says otherwise', () => {
    expect(v2On(store(null), store(null))).toBe(false);
    expect(v2On(() => null, () => undefined)).toBe(false);
    expect(v2On(store(''), store('0'))).toBe(false);
    expect(v2On(store('yes'), store('true'))).toBe(false);
  });

  it('is on in the tab that was switched on, whatever the browser says', () => {
    expect(v2On(store('1'), store(null))).toBe(true);
    expect(v2On(store('1'), store('0'))).toBe(true);
  });

  it('is on in every tab once the browser was switched on, but for a tab switched off', () => {
    expect(v2On(store(null), store('1'))).toBe(true);
    expect(v2On(store('0'), store('1'))).toBe(false);
  });

  it('is told all the same where storage cannot be reached', () => {
    expect(v2On(blocked, blocked)).toBe(false);
    expect(v2On(blocked, store('1'))).toBe(true);
    expect(v2On(store('1'), blocked)).toBe(true);
  });

  it('goes by its own key alone', () => {
    const other = () => ({ getItem: (key: string) => (key === V2_KEY ? null : '1') });
    expect(v2On(other, other)).toBe(false);
    expect(V2_KEY).toBe('tidings-v2');
  });
});
