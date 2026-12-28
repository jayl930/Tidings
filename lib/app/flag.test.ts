/** The two words a tab can be told in its own storage: to be Gmail without us, and to leave Gmail at its inbox. */
import { describe, expect, it } from 'vitest';
import { AHEAD_KEY, PLAIN_KEY, plainTab, standsAhead } from './flag';

const store = (key: string, value: string | null) => () => ({ getItem: (asked: string) => (asked === key ? value : null) });
const blocked = () => {
  throw new Error('storage is blocked');
};

describe('a tab', () => {
  it('is Gmail without us where its own storage says so, by this one word', () => {
    expect(PLAIN_KEY).toBe('tidings-v2');
    expect(plainTab(store(PLAIN_KEY, 'none'))).toBe(true);
    // (An earlier version knew '0' and '1' there, for the two structures it had. They are nothing.)
    for (const word of [null, '', '0', '1', 'old', 'yes', 'None']) expect(plainTab(store(PLAIN_KEY, word)), String(word)).toBe(false);
    expect(plainTab(store('something-else', 'none'))).toBe(false);
  });

  it('is not where there is no storage, or none that can be reached', () => {
    expect([plainTab(() => null), plainTab(() => undefined), plainTab(blocked)]).toEqual([false, false, false]);
  });
});

describe('Gmail stands on the list the user looks at', () => {
  it('in every tab that was not told otherwise', () => {
    expect(AHEAD_KEY).toBe('tidings-ahead');
    expect([standsAhead(store(AHEAD_KEY, null)), standsAhead(store(AHEAD_KEY, '1')), standsAhead(() => null), standsAhead(blocked)]).toEqual([true, true, true, true]);
    expect(standsAhead(store(AHEAD_KEY, '0'))).toBe(false);
  });
});
