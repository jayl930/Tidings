/**
 * The user goes to another place of Gmail's (Sent) in the very moment in
 * which Gmail is about to leave an email by itself, for it was marked unread
 * in its reader. Gmail's address is that place's already, and the email is on
 * show for a moment more. What else waits is handed over then, for nobody
 * reads that email any more. But Gmail is not at the inbox, and is left where
 * the user has sent it: nothing is loaded in place of Sent, nothing is
 * pressed, and Gmail is told once the inbox is back. (Found by random use,
 * seed "745,paged".)
 */
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { pageStarted } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;

describe('the user goes to Sent as Gmail is leaving an email by itself', () => {
  it('a change to other mail that waited waits on, with Sent left alone, and is made once the inbox is back', () => {
    let stayed = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const at = `seed ${seed}`;
      const w = pageStarted([5, 4, 3, 2, 1].map((n) => mail(t(n), [], { unread: true })), { seed });
      const { core, gmail, sched, runner } = w;
      core.open(t(2));
      sched.drain();
      expect(runner.showing(), at).toBe(t(2));
      // (That one's mail is not what is up: it waits.)
      const other = core.actOn([t(4)], { type: 'read', on: true }, 'list')!;
      const own = core.actOn([t(2)], { type: 'read', on: false }, 'list')!;
      for (let ms = 0; !gmail.leaving; ms++) {
        expect(ms, at).toBeLessThan(2_000);
        sched.advance(1);
      }
      gmail.visit('sent');
      expect([gmail.opened, gmail.closing], `${at}: the email is up still, and Gmail on its way`).toEqual([t(2), true]);
      // (Where Sent is not up by then, Gmail goes to its inbox all the same: that is its own doing.)
      for (let ms = 0; ms < 12_000 && gmail.address === 'sent'; ms += 5) {
        expect([gmail.box.get(t(4))!.unread, other.state === 'done'], `${at}, ${ms}ms in Sent`).toEqual([true, false]);
        sched.advance(5);
      }
      expect(gmail.history.slice(2).filter((h) => h.ours), `${at}: we sent Gmail nowhere`).toEqual([]);
      if (gmail.address === 'sent') {
        stayed++;
        gmail.visit('inbox');
      }
      sched.drain();
      expect([gmail.box.get(t(4))!.unread, gmail.box.get(t(2))!.unread, other.state, own.state], at).toEqual([false, true, 'done', 'done']);
      expect([core.failures(), gmail.ticks(), gmail.outOfSight], at).toEqual([[], [], []]);
      w.dispose();
    }
    expect(stayed).toBeGreaterThan(0);
  });
});
