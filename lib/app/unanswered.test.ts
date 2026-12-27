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

describe('j e e, z z on mail nobody has read, with the email after it up and hands off', () => {
  // (Live round 25: two changes stayed owed for 200s although Gmail had that mail back and unread. The one notice came for the two that were told in one step.)
  it('Gmail says one thing for two changes: nothing is owed any more a minute later, both are as they were, and no trip is made after that', async () => {
    for (const seed of [1, 9, 12]) {
      const w = appWorld([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n))), { split: true, page: 5, seed });
      worlds.push(w);
      const { core, runner } = w.app;
      const { doc } = w.gmail;
      w.sched.advance(10_000);
      core.open(t(8));
      w.sched.advance(5000);
      // (Whether the first was up long enough to be read goes by when Gmail had it there.)
      const was: { inbox: boolean; unread: boolean }[] = [];
      for (const key of 'jeezz') {
        if (key === 'e') was.push({ inbox: true, unread: core.mail.believed(core.view.open!)!.unread });
        for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key, code: `Key${key.toUpperCase()}`, bubbles: true, cancelable: true }) as unknown as Event);
        w.sched.advance(700);
      }
      w.sched.advance(60_000);
      expect([core.view.open, core.commands.open().map((c) => `${c.op.type} ${c.state}`), is(w, 7), is(w, 6)], `seed ${seed}`).toMatchObject([t(5), [], ...was]);
      let trips = 0;
      for (let ms = 0; ms < 60_000; ms += 20) w.sched.advance(20), (trips += Number(runner.away));
      expect(trips, `seed ${seed}`).toBe(0);
      worlds.pop()!.dispose();
      await new Promise((done) => setTimeout(done, 0));
    }
  });

  it('where Gmail lets a press go by now and then and often gives no notice: once nothing is owed any more, our list has both as Gmail has them', async () => {
    // (Seed 3 of the stand-in ended with mail that was read here and unread there. Its Gmail marks mail as read up to three
    // seconds after it came up: the e was 0.4s after it. The real one does so at once where it is sent to an email by its
    // address, 18 of 18, live 2026-12-25: with its times there was no such end in 80 seeds.)
    for (const seed of [1, 3, 6, 9, 27, 48]) {
      const w = appWorld([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n))), { split: true, page: 5, seed, quirks: { dropped: 0.3, noNotice: 0.5 } });
      worlds.push(w);
      Object.assign(w.gmail, { newAfter: [500, 600], allAfter: [220, 270], onAfter: [300, 500], againAfter: 125, noticeMs: [60, 180] });
      const { core } = w.app;
      const { doc } = w.gmail;
      const differs = (): string[] => [7, 6].filter((n) => core.mail.shown(t(n))!.unread !== is(w, n).unread || core.mail.shown(t(n))!.inbox !== is(w, n).inbox).map(t);
      w.sched.advance(10_000);
      core.open(t(8));
      w.sched.advance(5000);
      for (const key of 'jeezz') {
        for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key, code: `Key${key.toUpperCase()}`, bubbles: true, cancelable: true }) as unknown as Event);
        w.sched.advance(700);
      }
      w.sched.advance(60_000);
      if (!core.commands.open().length) expect(differs(), `seed ${seed}, hands off`).toEqual([]);
      core.close();
      w.sched.advance(60_000);
      expect([core.commands.open(), differs()], `seed ${seed}`).toEqual([[], []]);
      worlds.pop()!.dispose();
      await new Promise((done) => setTimeout(done, 0));
    }
  });
});
