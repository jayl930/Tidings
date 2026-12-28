/**
 * The switch between the new structure and the one before it: a tab runs the
 * new one unless the other was asked for, for one tab or for the browser. And
 * the same in a build made to run the earlier one where nobody asks
 * (`--mode runs-old`), as every build did until everybody got the new one.
 */
import { describe, expect, it } from 'vitest';
import { AHEAD_KEY, V2_KEY, WITHOUT_WORD, settled, standsAhead, tabMode, type TabMode } from './flag';

const store = (value: string | null) => () => ({ getItem: (key: string) => (key === V2_KEY ? value : null) });
const blocked = () => {
  throw new Error('storage is blocked');
};

describe('the new structure', () => {
  it('is what everybody gets', () => {
    expect(WITHOUT_WORD).toBe('new');
    expect(tabMode(store(null), store(null))).toBe('new');
  });

  // From here on: in a build that runs the earlier one where nobody asks.
  const unasked = (session: Parameters<typeof tabMode>[0], local: Parameters<typeof tabMode>[1]) => tabMode(session, local, 'old');

  it('is off when nothing says otherwise', () => {
    expect(unasked(store(null), store(null))).toBe('old');
    expect(unasked(() => null, () => undefined)).toBe('old');
    expect(unasked(store(''), store('0'))).toBe('old');
    expect(unasked(store('yes'), store('true'))).toBe('old');
  });

  it('is on in the tab that was switched on, whatever the browser says', () => {
    expect(unasked(store('1'), store(null))).toBe('new');
    expect(unasked(store('1'), store('0'))).toBe('new');
  });

  it('is on in every tab once the browser was switched on, but for a tab switched off', () => {
    expect(unasked(store(null), store('1'))).toBe('new');
    expect(unasked(store('0'), store('1'))).toBe('old');
  });

  it('and the one in use both stay out of a tab set to run neither, whatever the browser says', () => {
    expect(unasked(store('none'), store(null))).toBe('none');
    expect(unasked(store('none'), store('1'))).toBe('none');
    // Only the tab's own storage can say so: the browser's setting is on or off.
    expect(unasked(store(null), store('none'))).toBe('old');
  });

  it('is told all the same where storage cannot be reached', () => {
    expect(unasked(blocked, blocked)).toBe('old');
    expect(unasked(blocked, store('1'))).toBe('new');
    expect(unasked(store('1'), blocked)).toBe('new');
  });

  it('goes by its own key alone', () => {
    const other = () => ({ getItem: (key: string) => (key === V2_KEY ? null : '1') });
    expect(unasked(other, other)).toBe('old');
    expect(V2_KEY).toBe('tidings-v2');
  });
});

describe('on the day everybody gets the new structure', () => {
  const day = (session: Parameters<typeof tabMode>[0], local: Parameters<typeof tabMode>[1]) => tabMode(session, local, 'new');

  it('it is on when nothing says otherwise, also where storage cannot be reached', () => {
    expect(day(store(null), store(null))).toBe('new');
    expect(day(() => null, () => undefined)).toBe('new');
    expect(day(blocked, blocked)).toBe('new');
    expect(day(store('yes'), store('true'))).toBe('new');
    // (It is no word of the browser's: only a tab can be set to run neither.)
    expect(day(store(null), store('none'))).toBe('new');
  });

  it('the one before it runs where it is asked for by name, for a tab or for the browser', () => {
    expect(day(store('0'), store(null))).toBe('old');
    expect(day(store(null), store('0'))).toBe('old');
    expect(day(blocked, store('0'))).toBe('old');
    expect(day(store('1'), store('0'))).toBe('new');
    expect(day(store('none'), store(null))).toBe('none');
  });
});

describe('a tab', () => {
  it('stays with what its first script found, whatever is said by the time the second one asks', () => {
    const tab = {};
    let word: TabMode = 'new';
    expect(settled(tab, () => word)).toBe('new');
    word = 'old';
    expect(settled(tab, () => word)).toBe('new');
    // The same tab loaded anew has another window.
    expect(settled({}, () => word)).toBe('old');
  });
});

describe('Gmail stands on the list the user looks at', () => {
  const word = (value: string | null) => () => ({ getItem: (key: string) => (key === AHEAD_KEY ? value : null) });
  it('in every tab that was not told otherwise', () => {
    expect([standsAhead(word(null)), standsAhead(word('1')), standsAhead(() => null), standsAhead(blocked)]).toEqual([true, true, true, true]);
    expect(standsAhead(word('0'))).toBe(false);
  });
});
