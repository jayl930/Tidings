import { describe, expect, it } from 'vitest';
import { rng } from '../sim/sched';
import { fitOrder, mergeOrder } from './order';

describe('mergeOrder', () => {
  it('takes the first list as it comes', () => {
    expect(mergeOrder([], ['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('keeps the place of a conversation that left the list, so undo puts it back where it was', () => {
    expect(mergeOrder(['a', 'b', 'c'], ['a', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('what comes from a further page goes below what stood on the pages before it and has left since, and not below what no page has shown', () => {
    const paged = (id: string) => id === id.toLowerCase();
    expect(mergeOrder([...'abcX'], [...'abde'], paged).join('')).toBe('abcdeX');
    expect(mergeOrder([...'abX'], [...'abde'], paged).join('')).toBe('abdeX');
    // One that is known follows: it is known better.
    expect(mergeOrder([...'abcd'], [...'aed'], paged).join('')).toBe('abced');
    expect(fitOrder([...'abcX'], [...'ae'], (id) => 'abde'.includes(id), paged).join('')).toBe('abceX');
  });

  it('a conversation that moved up in a bundle goes above the one that follows it there, and nothing else moves', () => {
    // b and d are one bundle; d got a reply and is above b now.
    expect(mergeOrder(['a', 'b', 'c', 'd'], ['d', 'b'])).toEqual(['a', 'd', 'b', 'c']);
  });

  it('mail of a later page that got a reply goes to the top, and no other row leaves its place', () => {
    const merge = (known: string, seen: string) => mergeOrder([...known], [...seen]).join('');
    // Three rows to a page: the first page is read, and c, its last row until now, stays above d.
    expect(merge('abcdef', 'eab')).toBe('eabcdf');
    // Two of them that keep their order among each other: they are more than the one row that stayed, and have moved all the same.
    expect(merge('abcdef', 'dea')).toBe('deabcf');
    // Two of them, one after the other, and new mail in between.
    expect(merge('abcdefgh', 'gNea')).toBe('gNeabcdfh');
    // One of the first page itself.
    expect(merge('abcdef', 'cab')).toBe('cabdef');
    // Of two that changed places the one that is above now is the one that moved.
    expect(merge('abxc', 'bac')).toBe('baxc');
    expect(merge('axb', 'ba')).toBe('bax');
  });

  it('for any mail that gets a reply: a page read again says what Gmail has, and everything below it stands as it stood', () => {
    const rand = rng(9);
    for (let round = 0; round < 2000; round++) {
      let gmail = [...'abcdefghijkl'];
      let known = gmail;
      const page = 2 + Math.floor(rand() * 6);
      for (let n = 0; n < 4; n++) {
        // (No more than fit on the page: what came in and went down again unseen nobody can know of.)
        for (let up = Math.floor(rand() * page); up > 0; up--) {
          const id = rand() < 0.3 ? `n${round}-${n}-${up}` : gmail[Math.floor(rand() * gmail.length)]!;
          gmail = [id, ...gmail.filter((x) => x !== id)];
        }
        known = mergeOrder(known, gmail.slice(0, page));
        expect(known).toEqual(gmail);
      }
    }
  });

  it('new mail goes just above the conversation that follows it in the list', () => {
    expect(mergeOrder(['a', 'b', 'c'], ['n', 'b'])).toEqual(['a', 'n', 'b', 'c']);
    expect(mergeOrder(['a', 'b', 'c'], ['n', 'm', 'a', 'c'])).toEqual(['n', 'm', 'a', 'b', 'c']);
  });

  it('new mail below everything known in the list goes right under the last of it', () => {
    expect(mergeOrder(['a', 'b', 'c'], ['b', 'n'])).toEqual(['a', 'b', 'n', 'c']);
  });

  it('a list with nothing known in it goes to the end', () => {
    expect(mergeOrder(['a', 'b'], ['x', 'y'])).toEqual(['a', 'b', 'x', 'y']);
  });

  it('the whole inbox read again gives the inbox its exact order, archived mail staying in place', () => {
    // b is archived; the inbox is now n, c, a: c got a reply, and b stands under a as it did.
    expect(mergeOrder(['a', 'b', 'c'], ['n', 'c', 'a'])).toEqual(['n', 'c', 'a', 'b']);
  });

  it('counts a conversation once when a list names it twice', () => {
    expect(mergeOrder(['a'], ['b', 'b', 'a'])).toEqual(['b', 'a']);
  });
});

describe('fitOrder', () => {
  /** The inbox holds the small letters. */
  const fit = (known: string, seen: string) => fitOrder([...known], [...seen], (id) => id === id.toLowerCase()).join('');

  it('moves nothing the inbox holds, whatever order the search has it in', () => {
    expect(fit('abcd', 'dba')).toBe('abcd');
    expect(mergeOrder([...'abcd'], [...'dba']).join('')).not.toBe('abcd');
  });

  it('puts what is new just before the next one the inbox holds, or after the one before it when none follows', () => {
    expect(fit('abcd', 'aXYd')).toBe('abcXYd');
    expect(fit('abcd', 'Xa')).toBe('Xabcd');
    expect(fit('abcd', 'bXY')).toBe('abXYcd');
    expect(fit('ab', 'XY')).toBe('abXY');
  });

  it('puts mail of the inbox that was not read yet below what is known of the inbox, for that is its first page', () => {
    expect(fit('abd', 'ae')).toBe('abde');
    expect(fit('abd', 'aefg')).toBe('abdefg');
    expect(fit('abd', 'aXef')).toBe('aXbdef');
    expect(fit('abdXY', 'ae')).toBe('abdeXY');
    // Where one follows that is known, it is known better.
    expect(fit('abd', 'acd')).toBe('abcd');
    expect(fit('abd', 'nae')).toBe('nabde');
  });

  it('leaves mail that left the inbox at its old place while that agrees with the search, and moves it when it does not', () => {
    // X was archived between a and b: the search, with a and d in it, says nothing else.
    expect(fit('aXbcd', 'aXd')).toBe('aXbcd');
    // A reply came in for it since: it stands above a now.
    expect(fit('aXbcd', 'Xad')).toBe('Xabcd');
    // Two of them change places.
    expect(fit('aXYb', 'aYXb')).toBe('aYXb');
    expect(fit('aXbY', 'YX')).toBe('abYX');
  });

  it('for any order: the inbox stands as it stood, nothing is lost or doubled, and what the search found agrees with it wherever the inbox does', () => {
    const rand = rng(4);
    const all = [...'abcdefghPQRSTUVW'];
    const small = (id: string) => id === id.toLowerCase();
    for (let round = 0; round < 3000; round++) {
      // Gmail's own order, and the one we know: the inbox as Gmail has it, the rest anywhere.
      const truth = all.map((id) => [rand(), id] as const).sort((x, y) => x[0] - y[0]).map(([, id]) => id);
      const known = truth.filter((id) => small(id) && rand() < 0.9);
      for (const id of truth) if (!small(id) && rand() < 0.5) known.splice(Math.floor(rand() * (known.length + 1)), 0, id);
      const seen = truth.filter(() => rand() < 0.5);
      const out = fitOrder(known, seen, small);
      const was = known.filter(small);
      expect(out.filter((id) => small(id) && was.includes(id))).toEqual(was);
      expect(out.slice().sort()).toEqual([...new Set([...known, ...seen])].sort());
      expect(out.filter((id) => seen.includes(id))).toEqual(seen);
    }
  });
});
