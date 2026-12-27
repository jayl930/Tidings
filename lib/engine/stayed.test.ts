/**
 * Mail that is archived and brought back at once (e z), before Gmail came to
 * take its row out: the row never leaves. What becomes of that mail after it
 * is known by that row as ever (`cameBack`, inbox.ts).
 */
import { describe, expect, it } from 'vitest';
import { INBOX, type Op, type ThreadId } from '../core/types';
import { pageStarted, type PageWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { STAYED_MS } from './inbox';

const t = (n: number): ThreadId => 'thread-f:' + n;
const STAR: Op = { type: 'star', on: true };
const OFF: Op = { type: 'star', on: false };

/** 3 is archived and brought back by Gmail's own Undo, and its row stands all the while. */
function atOnce(seed: number): PageWorld {
  const w = pageStarted([5, 4, 3, 2, 1].map((n) => mail(t(n), [], { unread: false })), { seed, quirks: { bySelf: 0 } });
  Object.assign(w.gmail, { noticeMs: [20, 30], rowsMs: [200, 250] });
  const el = w.gmail.rowEl(t(3));
  w.core.point(t(3));
  w.core.act({ type: 'archive' }, 'next');
  w.core.undo();
  while (!w.said.some((ev) => ev.type === 'told' && ev.cmd === 2)) w.sched.advance(1);
  expect([w.gmail.rowEl(t(3)) === el, w.gmail.box.get(t(3))!.inbox], `seed ${seed}`).toEqual([true, true]);
  return w;
}

describe('mail that was brought back before its row had left', () => {
  // (A star on it had no answer from Gmail. All that came after it for that mail waited for as long as an email was up: live tool, round 24.)
  it.each([
    ['at once', 0],
    ['just before its row counts again', STAYED_MS - 60],
    ['later', 2_000],
  ])('its row says that it has a star, put on %s, and the next change to it goes to Gmail with an email up', (_name, ms) => {
    for (let seed = 1; seed <= 6; seed++) {
      const w = atOnce(seed);
      w.sched.advance(ms);
      w.core.point(t(3));
      w.core.actOn([t(3)], STAR);
      w.core.actOn([t(3)], OFF);
      w.sched.advance(1_500);
      w.core.open(t(5));
      w.sched.advance(8_000);
      const open = w.core.commands.open().map((c) => `${c.op.type} ${c.state}`);
      expect([open, w.gmail.box.get(t(3))!.starred, w.said.filter((ev) => ev.type === 'silent').length], `seed ${seed}`).toEqual([[], false, 0]);
      w.dispose();
    }
  });

  it('and with nothing done to it nothing is said of it', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const w = atOnce(seed);
      w.sched.advance(300);
      const heard = w.said.length;
      w.sched.advance(STAYED_MS + 200);
      expect(w.said.slice(heard).filter((ev) => ev.type === 'news' || ev.type === 'gone'), `seed ${seed}`).toEqual([]);
      expect(w.core.rows(INBOX)).toEqual([5, 4, 3, 2, 1].map(t));
      w.dispose();
    }
  });
});
