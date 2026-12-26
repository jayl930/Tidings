/**
 * An email is opened while Gmail is at a change, and that is not waited for:
 * what was pressed for it by then is said (`putOff`, way.ts). Random use (848,
 * on several pages): a star was taken off in a row that left the list before
 * it could say so, an email was opened, and z had nothing to take back.
 */
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../../core/types';
import { pageStarted } from '../../fakepage/world';
import { mail } from '../../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;

describe('a star taken off in a row that leaves the list before it can say so, and an email is opened right then', () => {
  /** `after`: so long after the row began to go they open the email. */
  function scene(after: number, keys: boolean) {
    const w = pageStarted([6, 5, 4, 3, 2, 1].map((n) => mail(t(n), [], { unread: false, starred: true })), { quirks: { bySelf: 0 } });
    w.gmail.keys = keys;
    const until = (is: () => boolean): void => {
      for (let ms = 0; !is(); ms++) {
        if (ms > 20_000) throw new Error('it never came to that');
        w.sched.advance(1);
      }
    };
    const c = w.core.actOn([t(3)], { type: 'star', on: false })!;
    until(() => !w.gmail.box.get(t(3))!.starred);
    w.gmail.elsewhere(t(3), { type: 'archive' });
    w.gmail.catchUp();
    w.sched.advance(after);
    w.core.open(t(5));
    until(() => w.gmail.opened === t(5));
    return { w, c, star: () => [w.gmail.box.get(t(3))!.starred, w.core.facts(t(3))!.starred] };
  }
  const TIMES = [0, 30, 100, 200, 400, 800];

  it.each([true, false])("z puts it on again (Gmail's keys: %s)", (keys) => {
    for (const after of TIMES) {
      const { w, star } = scene(after, keys);
      w.core.undo();
      w.core.close();
      w.sched.drain();
      expect(star(), `${after} ms`).toEqual([true, true]);
      expect(w.core.commands.failures).toEqual([]);
      w.dispose();
    }
  });

  it('left at that, it is off, and nobody is told that it is not', () => {
    for (const after of TIMES) {
      const { w, c, star } = scene(after, true);
      w.core.close();
      w.sched.drain();
      expect([c.state, ...star(), w.core.commands.failures], `${after} ms`).toEqual(['done', false, false, []]);
      w.dispose();
    }
  });
});
