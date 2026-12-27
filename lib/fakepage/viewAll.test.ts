/**
 * "View all" of a bundle (v) pressed while Gmail is on its way to the bundle's
 * own search, where it is to load that mail ahead (lib/engine/ahead.ts): the
 * list of that comes up under the address of the next one, and is not taken for
 * it (lib/engine/whichList.ts). Our list said "1-2 of 2" for good, and the
 * bundle was empty. The same on the way back.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { ThreadId } from '../core/types';
import { mail } from '../sim/world';
import { type } from './userHand';
import { pageWorld, type PageWorld } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
/** 30 of Work, the first two of them in the inbox, and three more. */
const MAILS = [mail(t(43), []), ...Array.from({ length: 30 }, (_, i) => mail(t(40 - i), ['Work'], i < 2 ? {} : { inbox: false, unread: false })), mail(t(2), []), mail(t(1), [])];

let w: PageWorld;
afterEach(() => w.dispose());

/** The user is on Work, and Gmail on its way to the search for it. Null: it has not gone there. */
function onItsWay(seed: number, ms: number) {
  w = pageWorld(MAILS, { seed, screen: true, page: 20, standsAhead: true, grouping: { ...DEFAULT_GROUPING, pinned: ['Work'] }, quirks: { bySelf: 0 } });
  const { core, gmail, sched } = w;
  gmail.overtaken = true;
  // (Soon after the tab was opened, with little of the mail of the inbox loaded yet.)
  w.runner.refresh();
  sched.advance(3_000);
  type(gmail.doc.body, 'k');
  core.show('label:Work', 'list');
  while (gmail.address !== 'search/in%3Ainbox+label%3Awork') {
    if (sched.now > 9_000) throw new Error('Gmail does not go to the bundle');
    sched.advance(1);
  }
  gmail.searchAfter = (n) => (gmail.address.includes('inbox') ? ms : 1212 + (n % 3) * 90);
  /** What our screen says of the two lists. */
  const says = () => [core.rows('label:Work').length, core.rows('all:Work').length];
  return {
    says,
    v: () => type(gmail.doc.body, 'v'),
    /** Time passes. The bundle has its two all the while. */
    pass(ms: number): void {
      for (let i = 0; i < ms; i += 5) {
        sched.advance(5);
        expect(core.rows('label:Work'), `${sched.now} ms, Gmail is at ${gmail.address}`).toEqual([t(40), t(39)]);
      }
    },
  };
}

describe('"View all", with Gmail on its way to the bundle', () => {
  it.each([570, 780])('has the mail of the label, whenever v is pressed (the bundle would be there after %s ms)', (ms) => {
    for (const before of [ms - 5, 40, 5, 2, 1]) {
      const u = onItsWay(before, ms);
      w.sched.advance(ms - before);
      u.v();
      u.pass(2_500);
      expect([w.core.view.key, ...u.says()], `${before} ms before`).toEqual(['all:Work', 2, 20]);
      // And back again, with Gmail on its way to where that mail is.
      u.v();
      u.pass(300);
      u.v();
      u.pass(100);
      u.v();
      u.pass(4_000);
      expect(w.core.view.key).toBe('label:Work');
      w.dispose();
    }
  });
});
