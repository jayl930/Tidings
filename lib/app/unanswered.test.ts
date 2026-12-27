/**
 * A change Gmail was told of and never answered, with an email up: it is
 * settled in a quiet moment (lib/core/runner.ts, "A change Gmail never
 * answered"), and what the user does to that mail next is with Gmail within
 * seconds, not once they have closed the email.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, Op, ThreadId } from '../core/types';
import { STILL_ID } from '../engine/emailStill';
import type { Quirks } from '../fakepage/page';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const MAILS: Facts[] = [6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? ['Work'] : [], { unread: false }));
const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

const STAR: Op = { type: 'star', on: true };
const ARCHIVE: Op = { type: 'archive' };
const LABEL: Op = { type: 'label', label: 'Work', on: true };
const UNREAD: Op = { type: 'read', on: false };

/**
 * 4 is changed (`op`), and 6 opened before anything of that has shown. Gmail
 * did it (`took`) or not. Its word on that never comes.
 */
function silent(op: Op, took = true, quirks: Partial<Quirks> = {}) {
  const w = appWorld(MAILS, { split: true, quirks: { bySelf: 0, dropped: took ? 0 : 1, ...quirks } });
  worlds.push(w);
  w.sched.advance(10_000);
  const { core, engine, runner } = w.app;
  const handle = runner.handle.bind(runner);
  let mute = true;
  runner.handle = (ev) => {
    if (!mute) return handle(ev);
    // (Nothing is seen of its row either.)
    if (ev.type === 'acked' || ev.type === 'silent') return (mute = false), handle({ type: 'silent', cmd: ev.cmd });
    if (ev.type !== 'page' && ev.type !== 'news' && ev.type !== 'gone' && (ev.type !== 'rows' || ev.asked)) handle(ev);
  };
  core.actOn([t(4)], op);
  const first = core.commands.open()[0]!;
  while (first.state === 'queued' || first.state === 'running') w.sched.advance(5);
  // (Told again it takes it.)
  w.gmail.quirks.dropped = 0;
  core.open(t(6));
  while (mute) w.sched.advance(5);
  // (Where the time for an answer had to run out the email is long up, and Gmail sets out in that very moment.)
  while (!runner.away && engine.showing() !== t(6)) w.sched.advance(5);
  return { w, core, first };
}

const VISITS = /^all\//;
/** Until nothing is left to be told. How long that took, how often Gmail went to an email behind the picture, and the longest there was neither the email nor its picture. */
function settles({ w, core }: ReturnType<typeof silent>, ms = 20_000) {
  const from = w.sched.now;
  let [at, visits, bare] = ['', 0, 0];
  while (core.commands.open().length || w.app.runner.away || w.app.engine.showing() !== t(6)) {
    w.sched.advance(5);
    const to = w.gmail.address;
    if (to !== at && VISITS.test(to)) visits++;
    at = to;
    if (!w.gmail.doc.getElementById(STILL_ID) && w.app.engine.showing() !== t(6)) bare += 5;
    if (w.sched.now - from > ms) return { took: Infinity, visits, bare };
  }
  return { took: w.sched.now - from, visits, bare };
}
const is = (w: AppWorld, n = 4): Partial<Facts> => (({ inbox, starred, unread, labels }) => ({ inbox, starred, unread, labels }))(w.gmail.box.get(t(n))!);

describe('a change Gmail never answered, with an email up', () => {
  for (const [name, op, second, end] of [
    ['a star', STAR, ARCHIVE, { inbox: false, starred: true, unread: false, labels: [] }],
    ['an archive', ARCHIVE, LABEL, { inbox: false, starred: false, unread: false, labels: ['Work'] }],
    ['a label', LABEL, ARCHIVE, { inbox: false, starred: false, unread: false, labels: ['Work'] }],
    ['"mark as unread"', UNREAD, STAR, { inbox: true, starred: true, unread: true, labels: [] }],
  ] as const)
    // (A star that was made its row says, as soon as Gmail's list is on show.)
    for (const took of op === STAR ? [false] : [true, false])
      it(`${name}, ${took ? 'made' : 'not made'}: it is settled, and a second change to that mail is told within seconds`, () => {
        const s = silent(op, took);
        expect([s.first.state === 'done', s.core.view.open]).toEqual([false, t(6)]);
        s.core.actOn([t(4)], second);
        const { took: ms, visits, bare } = settles(s);
        expect(ms).toBeLessThan(9_000);
        expect([is(s.w), s.first.state, s.core.commands.failures, bare]).toEqual([end, 'done', [], 0]);
        expect(visits).toBeLessThanOrEqual(3);
        // And it stays so, with Gmail at the email.
        s.w.sched.advance(20_000);
        expect([is(s.w), s.w.app.engine.showing()]).toEqual([end, t(6)]);
      });
});
