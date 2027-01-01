/**
 * Mail is archived here and deleted for good on another device, and then the archive is taken back. Gmail says "Action
 * undone." and has nothing to bring back, so the row in our list is of mail that is no more. Gmail's count over its list
 * is one less than ours: the inbox is read once more, and the row goes. (Seed "1984,paged". Before, with an inbox of more
 * than one page, it stood there until the user's own Refresh.)
 */
import { afterEach, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import type { Inbox } from '../engine/inbox';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const GONE = t(10);
let w: AppWorld;
afterEach(() => w.dispose());

/** How often the inbox is found to need a full read from here on. */
function fullReads(): () => number {
  const { inbox } = w.app.engine as unknown as { inbox: Inbox };
  const outdated = inbox.outdated.bind(inbox);
  let n = 0;
  inbox.outdated = () => (n++, outdated());
  return () => n;
}
const has = (): boolean => w.app.core.rows().includes(GONE);

it.each([
  ['before the archive', -5000, 9],
  ['after it', 500, 9],
  ['after it, all on one page', 500, 50],
])('deleted elsewhere %s: the row goes by itself, after one full read', (_, gone, page) => {
  w = appWorld(Array.from({ length: 12 }, (_, i) => mail(t(12 - i), ['Work'], { unread: false })), { page, quirks: { bySelf: 0 } });
  w.sched.advance(20_000);
  if (gone < 0) w.gmail.vanish(GONE), w.sched.advance(-gone);
  w.app.core.actOn([GONE], { type: 'archive' });
  w.sched.advance(Math.max(0, gone));
  if (gone >= 0) w.gmail.vanish(GONE);
  w.sched.advance(2000);
  const reads = fullReads();
  w.app.core.undo();
  w.sched.advance(1000);
  expect(has(), 'it is back at first').toBe(true);
  w.sched.advance(300_000);
  expect([has(), reads()]).toEqual([false, 1]);
  w.sched.advance(900_000);
  expect(reads(), 'and no more').toBe(1);
});

it.each([9, 50])('mail that is still there is brought back with no full read: %i rows to a page', (page) => {
  w = appWorld(Array.from({ length: 12 }, (_, i) => mail(t(12 - i), ['Work'], { unread: false })), { page, quirks: { bySelf: 0 } });
  w.sched.advance(20_000);
  w.app.core.actOn([GONE], { type: 'archive' });
  w.sched.advance(2000);
  const reads = fullReads();
  w.app.core.undo();
  w.sched.advance(300_000);
  expect([has(), reads()]).toEqual([true, 0]);
});
