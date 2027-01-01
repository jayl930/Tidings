/**
 * An email is changed behind our list, by its id, and the user opens that very
 * email the next moment: Gmail is sent from the one address of it to the other, and
 * builds it anew. What is told in the view it had before is lost with that.
 *
 * Seed "30,paged" of random.test.ts, by hand: two emails of the second page are
 * marked as unread, and as Gmail has made the first, that one is marked as read
 * again and opened.
 */
import { expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { mail } from '../sim/world';
import { NO_QUIRKS } from './page';
import { pageStarted } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const [FIRST, SECOND] = [t(1003), t(1004)];

it('"mark as read" that is called done has the email read in Gmail, whenever it is opened', () => {
  for (const open of [0, 20, 60, 120, 170, 400]) {
    const w = pageStarted([1001, 1002, 1003, 1004].map((n) => mail(t(n), [], { unread: false })), { screen: true, quirks: NO_QUIRKS, page: 2 });
    const { gmail, core, sched } = w;
    Object.assign(gmail, { newAfter: [550, 550], allAfter: [250, 250], onAfter: [400, 400], againAfter: 125, marksAfter: 0 });
    let acked = false;
    const { emit } = gmail;
    gmail.emit = (ev) => {
      if (ev.type === 'acked' && ev.cmd === 1) acked = true;
      emit(ev);
    };
    let made: boolean | null = null;
    core.watch(() => {
      if (core.commands.get(3)?.state === 'done') made ??= !gmail.box.get(FIRST)!.unread;
    });
    core.actOn([FIRST], { type: 'read', on: false });
    core.actOn([SECOND], { type: 'read', on: false });
    while (!acked) sched.advance(1);
    sched.advance(10);
    core.actOn([FIRST], { type: 'read', on: true });
    sched.advance(open);
    core.open(FIRST);
    sched.advance(10_000);
    expect([made, gmail.box.get(FIRST)!.unread], `opened ${open}ms after`).toEqual([true, false]);
    w.dispose();
  }
});
