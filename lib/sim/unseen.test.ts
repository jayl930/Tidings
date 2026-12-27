/** What the rules of random use leave alone right after the user has done something with Gmail itself (unseen.ts). */
import { describe, expect, it } from 'vitest';
import { stillUp, takenIn } from './unseen';

describe('right after the user has done something with Gmail itself', () => {
  it('a change to the email that was up is told, though Gmail is on its way out of it: for 200ms, and for no other email', () => {
    // (Random use, 1323 with two pages and more: Gmail's own key for spam, and e in the same moment.)
    expect([stillUp('up', 'up', 1000, 1000), stillUp('up', 'up', 1200, 1000)]).toEqual([true, true]);
    expect([stillUp('up', 'up', 1201, 1000), stillUp('other', 'up', 1000, 1000), stillUp('up', null, 1000, 1000)]).toEqual([false, false, false]);
  });

  it('the email they went to by its address gets a row on our screen: the cursor goes there with it, and nowhere else', () => {
    // (Random use, 1292: on Home, with the starred in it, and they star that email in Gmail's reader.)
    expect(takenIn('guest', { open: 'guest', cursor: 'guest' })).toBe(true);
    expect(takenIn('guest', { open: null, cursor: 'other' })).toBe(false);
    expect(takenIn('guest', { open: 'other', cursor: 'other' })).toBe(false);
    expect(takenIn(null, { open: null, cursor: null })).toBe(false);
  });
});
