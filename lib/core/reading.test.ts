/** An email the user has read, and Gmail leaves unread: Gmail is told, but only of what they have read. */
import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Core } from './core';
import { DEFAULT_PANEL } from './panel';
import { INBOX } from './types';

const ROWS = [mail('t1'), mail('t2', [], { unread: false })];

/** t1 is up and is read, with `then` as its last message. The inbox shows it unread after that, with `now` as the last. */
function told(then: string | null, now: string | null, readsAtOnce = true): string[] {
  let last = then;
  const c = new Core(() => DEFAULT_PANEL);
  c.readsAtOnce = () => readsAtOnce;
  c.lastMessage = () => last;
  c.loaded(INBOX, c.mail.tick(), ROWS, true, true);
  c.cameUp('t1');
  c.saw('t1');
  expect(c.facts('t1')!.unread).toBe(!readsAtOnce);
  last = now;
  c.loaded(INBOX, c.mail.tick(), ROWS, true, true);
  return c.commands.open().map((x) => `${x.op.type} ${x.ids.join()}`);
}

describe('an email that was read, and is unread in Gmail after it', () => {
  it('is told to Gmail', () => {
    expect(told('a1', 'a1')).toEqual(['read t1']);
  });
  it('is not where another message has come into it since: nobody has read that one', () => {
    expect(told('a1', 'a2')).toEqual([]);
    expect(told(null, 'a2')).toEqual([]);
  });
  it('is not where the user does not want mail read by its being up', () => {
    expect(told('a1', 'a1', false)).toEqual([]);
  });
});
