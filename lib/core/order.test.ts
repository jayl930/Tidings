import { describe, expect, it } from 'vitest';
import { mergeOrder } from './order';

describe('mergeOrder', () => {
  it('takes the first list as it comes', () => {
    expect(mergeOrder([], ['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('keeps the place of a conversation that left the list, so undo puts it back where it was', () => {
    expect(mergeOrder(['a', 'b', 'c'], ['a', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('a conversation that moved up in a bundle moves up among that bundle only', () => {
    // b and d are one bundle; d got a reply and is above b now.
    expect(mergeOrder(['a', 'b', 'c', 'd'], ['d', 'b'])).toEqual(['a', 'd', 'c', 'b']);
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
    // b is archived; the inbox is now n, c, a.
    expect(mergeOrder(['a', 'b', 'c'], ['n', 'c', 'a'])).toEqual(['n', 'c', 'b', 'a']);
  });

  it('counts a conversation once when a list names it twice', () => {
    expect(mergeOrder(['a'], ['b', 'b', 'a'])).toEqual(['b', 'a']);
  });
});
