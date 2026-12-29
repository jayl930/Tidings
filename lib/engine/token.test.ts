import { describe, expect, it } from 'vitest';
import { gmailLongId } from '../fakepage/page';
import { rng } from '../sim/sched';
import { emailAt, longId, nameOf } from './token';

describe("the id Gmail writes into its address for a conversation", () => {
  it('is worked out from the id the row carries', () => {
    expect(longId('thread-f:1786000000000000000')).toBe('FMfcgzGwJRvfgllNhSjnpzlJLtMsxXfg');
    expect(longId('thread-f:1851234567890123456')).toBe('FMfcgzQdzmSkKHmvXjfqFQHXCXPxmBbd');
    expect(longId('thread-f:1700000000000000001')).toBe('FMfcgzGkXSRKPQtjSPPRjVsgqPgkMmJC');
    expect(longId('thread-f:1672749862953869184')).toBe('FMfcgxwJWrgDjJwLrHJVrGLCZqqvFChQ');
  });

  it('has the 32 characters and the beginning known from real Gmail for ids of today', () => {
    const rand = rng(7);
    for (let i = 0; i < 200; i++) {
      // Ids of 2023 to 2027 are 19 digits beginning 17 or 18.
      const id = 'thread-f:' + (17n * 10n ** 17n + BigInt(Math.floor(rand() * 1e9)) * BigInt(Math.floor(rand() * 2e8))).toString();
      expect(longId(id)).toMatch(/^FMfcg[xz][B-DF-HJ-NP-TV-XZb-df-hj-np-tv-xz]{26}$/);
    }
  });

  it('is worked out for short ids and for ids of another kind as well', () => {
    expect(longId('thread-f:999')).toBe('NlnvlQQG');
    expect(longId('thread-f:18')).toBe('JkzQWLB');
    expect(longId('thread-f:1')).toBe('DgkMM');
    expect(longId('thread-a:r-1234567890123456789')).toBe('QgrcJHrhvWmQNtltrfdmhSCMPJfMnBZpWGG');
  });

  it('is not made up for an id that is not of Gmail\'s make', () => {
    expect(longId('t12')).toBeNull();
    expect(longId('#thread-f:12')).toBeNull();
    expect(longId('thread-f:')).toBeNull();
    expect(longId('')).toBeNull();
  });

  it('is the one the page made for the tests writes, which works it out another way', () => {
    const rand = rng(3);
    for (let i = 0; i < 300; i++) {
      const digits = 1 + Math.floor(rand() * 19);
      let n = '';
      for (let d = 0; d < digits; d++) n += Math.floor(rand() * 10);
      const id = (rand() < 0.8 ? 'thread-f:' : 'thread-a:r') + n.replace(/^0+(?=\d)/, '');
      expect(longId(id), id).toBe(gmailLongId(id));
    }
  });
});

describe("an address of Gmail's", () => {
  it('names an email under the inbox and under all mail, and no page and no list', () => {
    expect(['inbox/FMx', 'all/FMx', 'inbox/18c', 'inbox', 'inbox/p2', 'all', 'sent/FMx', 'search/a/FMx'].map(emailAt)).toEqual(['FMx', 'FMx', '18c', null, null, null, null, null]);
  });

  it("is made of the long id, and of the row's short one only where none can be worked out", () => {
    const inbox = { row: () => ({ legacy: '18c' }) };
    expect([nameOf('thread-f:18', inbox), nameOf('odd', inbox), nameOf('odd', { row: () => undefined })]).toEqual(['JkzQWLB', '18c', undefined]);
  });
});
