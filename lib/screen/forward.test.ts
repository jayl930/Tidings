/**
 * An email that is not in the inbox, opened from Home, and the browser's
 * own ways: Back leads to Home, and Forward to the email again. It stands
 * under '#all/<id>' in Gmail, and is the one being read, on Home, as it was
 * when it was opened here. All pieces together on the page made for tests.
 * (What a tab starts on, and mail of the inbox: start.test.ts.)
 */
import { describe, expect, it } from 'vitest';
import { HOME, type Facts } from '../core/types';
import { longId } from '../engine/token';
import { appWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): string => 'thread-f:' + n;
const starred = (n: number, more: Partial<Facts> = {}): Facts => mail(t(n), [], { starred: true, ...more });
/** 1 was archived long ago. */
const MAILS = [starred(4), mail(t(3)), starred(2), starred(1, { inbox: false })];

function tab(seed: number) {
  const w = appWorld(MAILS, { home: true, seed, quirks: { bySelf: 0 } });
  const { core } = w.app;
  w.sched.advance(20_000);
  const stage = (): string | null => w.gmail.doc.documentElement.getAttribute('data-tidings-stage');
  /** Which screen it is, the email being read or up as a guest, and what is to be seen. */
  const is = (): unknown[] => [core.view.key, core.view.open, core.view.guest, stage()];
  return { w, core, is };
}

describe("an email outside the inbox, opened from Home, and the browser's Back and Forward", () => {
  it('Back leads to Home, and Forward to the email: it is the one being read, on Home', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const { w, core, is } = tab(seed);
      expect([is(), core.rows()], `seed ${seed}`).toEqual([[HOME, null, null, 'list'], [t(4), t(2), t(1)]]);
      w.gmail.wanted = t(1);
      core.open(t(1));
      w.sched.advance(5000);
      const read = [HOME, t(1), null, is()[3]];
      expect([is(), w.gmail.address], `seed ${seed}`).toEqual([read, 'all/' + longId(t(1))]);
      expect(read[3]).toMatch(/^read/);
      w.gmail.browserBack();
      w.sched.advance(5000);
      expect([is(), w.gmail.address], `seed ${seed}`).toEqual([[HOME, null, null, 'list'], 'inbox']);
      w.gmail.wanted = t(1);
      w.gmail.browserForward();
      w.sched.advance(5000);
      expect([is(), w.gmail.address, w.gmail.opened], `seed ${seed}`).toEqual([read, 'all/' + longId(t(1)), t(1)]);
      // And it is left as any other: for Home, where it was opened.
      core.close();
      w.sched.advance(5000);
      expect([is(), w.gmail.address], `seed ${seed}`).toEqual([[HOME, null, null, 'list'], 'inbox']);
      w.dispose();
    }
  });
});
