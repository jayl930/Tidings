/**
 * An email that is not in the inbox is read (Gmail has it under '#all/<id>'). Gmail goes off to its list of all mail by
 * itself and is sent back: it is at the address of the email it has up, and loads that once more. The user deletes the
 * email before that is through. The stand-in took it for one opened behind our list then. (Seed "20184".)
 */
import { expect, it } from 'vitest';
import { HOME, type ThreadId } from '../core/types';
import { mail } from '../sim/world';
import { NO_QUIRKS } from './page';
import { screenSight } from './screenRules';
import { pageStarted } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;

/** What the rules of the screen say first, in the 3 s after the user deleted it, `after` ms after Gmail was off. */
function wrong(after: number, split: boolean): string | null {
  const w = pageStarted([1001, 1002, 1003, 1004].map((n) => mail(t(n), [], { unread: false, starred: true, inbox: n !== 1001 })), { screen: true, quirks: NO_QUIRKS, split });
  const { gmail, core, sched } = w;
  screenSight(w);
  // (Home has it for its star, though it is not in the inbox.)
  core.show(HOME);
  w.runner.search();
  sched.advance(8000);
  core.open(t(1001));
  sched.advance(4000);
  expect([gmail.opened, gmail.address.slice(0, 4)]).toEqual([t(1001), 'all/']);
  gmail.tab.go('all', false, false);
  sched.advance(after);
  core.actOn([t(1001)], { type: 'trash' });
  core.open(t(1002));
  try {
    for (let ms = 0; ms < 3000; ms++) {
      sched.advance(1);
      screenSight(w);
    }
    return null;
  } catch (e) {
    return (e as Error).message;
  } finally {
    w.dispose();
  }
}

it('is no other email: Gmail has it in its column, and the next one comes after it', () => {
  for (const split of [false, true]) for (let after = 1; after <= 1200; after += 60) expect(wrong(after, split), `split ${split}, ${after}ms after`).toBeNull();
});
