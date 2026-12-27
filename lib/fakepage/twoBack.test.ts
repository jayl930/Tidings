/**
 * Two emails nobody has read, both of the second page of the inbox, are
 * archived and brought back (e e z z) with a third one of that page up. Gmail
 * is told by their ids, in a quiet moment, with a picture over the open email
 * (the trip in lib/core/runner.ts): how often it is sent out for that, and how
 * long the picture stands, with the times real Gmail takes (as in
 * lib/app/fiveSteps.test.ts). With TIDINGS_SAY=1 it says all of it.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { STILL_ID } from '../engine/emailStill';
import { gmailLongId } from './page';
import { appWorld, type AppWorld } from './world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const ALL = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

/** 5 is up, 7 and 6 were archived a minute ago, unread, and z z brings them back. `read`: they were read before that. */
function twoBack(read = false): AppWorld {
  const w = appWorld(
    ALL.map((n) => mail(t(n), [], { unread: !read })),
    { split: true, quirks: { bySelf: 0 }, page: 5 },
  );
  worlds.push(w);
  Object.assign(w.gmail, { newAfter: [550, 550], allAfter: [250, 250], onAfter: [400, 400], againAfter: 125 });
  w.sched.advance(10_000);
  for (const n of [7, 6]) {
    w.app.core.actOn([t(n)], { type: 'archive' });
    w.sched.advance(3000);
  }
  w.app.core.open(t(5));
  w.sched.advance(60_000);
  expect([w.gmail.opened, w.gmail.box.get(t(7))!.inbox, w.gmail.box.get(t(6))!.inbox]).toEqual([t(5), false, false]);
  const { doc } = w.gmail;
  for (let i = 0; i < 2; i++) {
    for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: 'z', code: 'KeyZ', bubbles: true, cancelable: true }) as unknown as Event);
    w.sched.advance(100);
  }
  return w;
}

/** Until the email is up again and all is told: each address Gmail was sent to by us, and how long the picture stood. */
function trip(w: AppWorld): { way: string; picture: number; end: number } {
  const way: string[] = [];
  const { did } = w.gmail;
  const from = did.length;
  let [picture, end] = [0, 0];
  let at = w.gmail.address;
  for (let ms = 0; ms < 15_000; ms++) {
    w.sched.advance(1);
    if (w.gmail.doc.getElementById(STILL_ID)) (picture++, (end = ms));
    if (w.gmail.address === at) continue;
    at = w.gmail.address;
    way.push(`${at.replace(/\/(.+)$/, (_, id: string) => '/' + (ALL.find((n) => gmailLongId(t(n)) === id) ?? id))} at ${ms}`);
  }
  if (process.env.TIDINGS_SAY) console.log(`picture ${picture} ms, over at ${end}; ${way.join(', ')}; ${did.slice(from).map((d) => `${d.op.type} ${d.ids.map((id) => id.slice(9)).join(' ')}`).join(', ')}`);
  return { way: way.map((x) => x.split(' ')[0]!).filter((x) => x.startsWith('all/')).join(' '), picture, end };
}

describe('two emails of the second page brought back with a third one up', () => {
  it.each([
    ['nobody has read', false],
    ['were read before', true],
  ])('that %s: Gmail is sent to each of them once, and they are as they were', (_, read) => {
    const w = twoBack(read);
    const { way, picture } = trip(w);
    expect(way).toBe('all/6 all/7');
    for (const n of [7, 6]) expect(w.gmail.box.get(t(n))).toMatchObject({ inbox: true, unread: !read });
    expect([w.gmail.opened, w.app.runner.away]).toEqual([t(5), false]);
    expect(picture).toBeLessThan(2000);
  });
});
