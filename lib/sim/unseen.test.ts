/** What the rules of random use leave alone right after the user has done something with Gmail itself (unseen.ts). */
import { describe, expect, it } from 'vitest';
import { onItsWayOut, SeenMail, stillUp, takenIn } from './unseen';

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

describe('what came up unread, by what was on show', () => {
  /** `a` came up, was on show from 100 on until it was gone at `to`, and another one is up. */
  const after = (to: number, more: (s: SeenMail) => void = () => {}): SeenMail => {
    const s = new SeenMail();
    s.cameUp('a', true, 0);
    s.looks(null, 50);
    s.looks('a', 100);
    more(s);
    s.looks('a', to - 1);
    s.looks('b', to);
    s.cameUp('b', false, to + 10);
    return s;
  };

  it('is to be unread again where it was on show for less than 0.3s, and is not to be where it was for longer: near to it nothing is asked', () => {
    expect([after(300).due, after(300).wasSeen('a', 400)]).toEqual([['a'], false]);
    expect([after(500).due, after(500).wasSeen('a', 600)]).toEqual([[], true]);
    expect([after(405).due, after(405).wasSeen('a', 500)]).toEqual([[], false]);
  });

  it('counts without a break, and not behind a picture', () => {
    expect(after(500, (s) => s.looks(null, 250)).wasSeen('a', 600)).toBe(false);
    expect(after(500, (s) => s.looks('a', 300, true)).wasSeen('a', 600)).toBe(false);
  });

  it("is asked nothing of while Gmail has it up on its way to something else: it was not on show that long, and may have been seen", () => {
    // (Seed "3303,paged": Gmail's Sent was asked for, and the email stood there for 0.37s more.)
    const names = ['Long', '16f'];
    expect(['sent', 'search/from%3Asomeone', 'all', 'inbox/Other'].map((at) => onItsWayOut(at, names))).toEqual([true, true, true, true]);
    expect(['inbox/Long', 'inbox/16f', 'all/Long', 'sent/Long', 'inbox', 'inbox/p2'].map((at) => onItsWayOut(at, names))).toEqual([false, false, false, false, false, false]);
    const s = after(200, (x) => (x.looks(null, 150), x.looks('a', 160, onItsWayOut('sent', names)), x.looks('a', 900, onItsWayOut('sent', names))));
    expect([s.wasSeen('a', 1000), s.due]).toEqual([false, []]);
  });

  it('is asked nothing of where the user may have done something in it, or somebody has decided whether it is read, or it was read', () => {
    expect(after(300, (s) => s.touches()).due).toEqual([]);
    expect(after(300, (s) => s.decided('a')).due).toEqual([]);
    const s = after(300);
    s.decided('a');
    expect(s.due).toEqual([]);
    const read = new SeenMail();
    read.cameUp('a', false, 0);
    read.cameUp(null, false, 100);
    expect(read.due).toEqual([]);
  });

  it('up once more, it is looked at anew', () => {
    const s = after(300);
    s.cameUp('a', true, 1000);
    expect(s.due).toEqual([]);
    s.looks('a', 1000);
    expect(s.wasSeen('a', 2000)).toBe(true);
  });
});

describe('mail nobody has seen, and a menu of Gmail\'s', () => {
  it('is no longer to be unread where the user has just marked it as read there, and is as before where they did something else', () => {
    const s = new SeenMail();
    for (const id of ['a', 'b']) s.cameUp(id, true, 0);
    s.cameUp('c', false, 10);
    expect(s.due).toEqual(['a', 'b']);
    s.picked(new Map([['a', true], ['b', false], ['c', false]]), new Map([['a', { unread: false }], ['b', { unread: false }], ['c', { unread: false }]]));
    expect(s.due).toEqual(['b']);
  });
});
