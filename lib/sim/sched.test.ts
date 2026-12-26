/** The clock of the tests (sched.ts). */
import { expect, it } from 'vitest';
import { AT_ONCE, MOVES, Sched } from './sched';

it('a scene that waits for what never comes ends, and says so', () => {
  const sched = new Sched();
  const comes = false;
  expect(() => {
    while (!comes) sched.advance(1);
  }).toThrow('what is waited for never comes');
  expect(sched.now).toBe(MOVES);
});

it('a long time that passes in one go is no such thing', () => {
  const sched = new Sched();
  let rang = 0;
  const ring = (): void => sched.after(1000, () => (rang++, ring()));
  ring();
  sched.advance(MOVES * 2);
  expect(rang).toBe((MOVES * 2) / 1000);
});

it('a moment in which one thing brings the next for ever ends, and says so', () => {
  const sched = new Sched();
  let times = 0;
  const again = (): void => sched.next(() => (times++, again()));
  again();
  expect(() => sched.advance(1)).toThrow('it never ends');
  expect([times > AT_ONCE - 2, sched.now]).toEqual([true, 0]);
});
