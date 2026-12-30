/**
 * Gmail's "Loading…", and for whom it loads: out of sight while that is for
 * our list, and there while the user waits for Gmail itself.
 */
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { OURS_LOADS, stageCss } from '../engine/column';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const FRAME = 16;
function up(o: AppWorldOptions = {}): AppWorld {
  const w = appWorld([4, 3, 2, 1].map((n) => mail(t(n), ['Work'])), { ...o, quirks: { bySelf: 0 } });
  w.gmail.newAfter = [900, 900];
  w.sched.advance(10_000);
  return w;
}
const hidden = (w: AppWorld): boolean => w.gmail.doc.documentElement.hasAttribute(OURS_LOADS);

describe('what Gmail loads', () => {
  it('is out of sight by its visibility, for whoever reads the notice goes by its class', () => {
    expect(stageCss()).toContain(`html[${OURS_LOADS}] body > div.vY, html[${OURS_LOADS}] body > div.vY * { visibility: hidden !important; }`);
  });

  for (const split of [false, true]) {
    it(`is for our list while that is on show, and for the user from the key that opens an email until it is up (split: ${split})`, () => {
      const w = up({ split });
      expect(hidden(w)).toBe(true);
      w.app.core.open(t(4));
      w.sched.advance(FRAME);
      expect([w.gmail.opened, hidden(w)]).toEqual([null, false]);
      w.sched.advance(3000);
      // (Beside our list. Without one the email has the page, and what loads there is Gmail's.)
      expect([w.gmail.opened, hidden(w)]).toEqual([t(4), split]);
      w.app.core.open(t(3));
      w.sched.advance(FRAME);
      expect(hidden(w)).toBe(false);
      w.sched.advance(3000);
      expect([w.gmail.opened, hidden(w)]).toEqual([t(3), split]);
      w.app.core.close();
      w.sched.advance(2000);
      expect(hidden(w)).toBe(true);
      w.dispose();
      expect(hidden(w)).toBe(false);
    });
  }

  it("is for the user in a view of Gmail's own", () => {
    const w = up();
    w.gmail.visit('sent');
    w.sched.advance(3000);
    expect(hidden(w)).toBe(false);
    w.dispose();
  });
});
