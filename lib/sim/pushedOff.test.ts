/** Several conversations are to be changed with an email up, and as Gmail's list comes back one of their rows is not on its page any more (fakeGmail.ts). */
import { expect, it } from 'vitest';
import type { PortEvent } from '../core/port';
import type { Op } from '../core/types';
import { mail, started } from './world';

const READ: Op = { type: 'read', on: true };

it('Gmail is told of none of them then, as the engine has it: it could not find all of their rows', () => {
  // (Random use, 700651,paged: mail that was brought back pushed the last row off the page. The model opened the first of the two and called both read.)
  const w = started([1, 2, 3, 4].map((n) => mail(`t${n}`)), { page: 3 });
  const { gmail, core, sched } = w;
  core.open('t1');
  sched.drain();
  const c = core.actOn(['t2', 't3'], READ)!;
  // (The user goes back to the list with it, and new mail is there by the time that is on show.)
  const said: PortEvent[] = [];
  const { emit } = gmail;
  gmail.emit = (ev) => (said.push(ev), emit(ev));
  core.close();
  gmail.box.set('t5', mail('t5'));
  gmail.order.unshift('t5');
  while (!said.some((ev) => (ev.type === 'told' || ev.type === 'refused') && ev.cmd === c.id)) sched.advance(5);
  expect(said.find((ev) => ev.type === 'told' || ev.type === 'refused')).toEqual({ type: 'refused', cmd: c.id });
  expect(['t2', 't3'].map((id) => gmail.box.get(id)!.unread)).toEqual([true, true]);
  // One after the other they are changed all the same.
  sched.drain();
  expect([c.state, ...['t2', 't3'].map((id) => gmail.box.get(id)!.unread)]).toEqual(['done', false, false]);
});
