/**
 * Gmail goes to its inbox by itself, again and again, while it is to change
 * mail elsewhere (strays.ts). It is let have its way there in the end, and that
 * is where our list stands: nobody is stuck anywhere, and nothing is waited
 * for. Random use ("1012,paged", 1021): it was held for a place nobody asked
 * for, which nobody could leave, and the tab looked at Gmail's page 20 times a
 * second from then on, for as long as it was open.
 */
import { describe, expect, it } from 'vitest';
import { Sched } from '../sim/sched';
import type { Env } from './env';
import { REST_MS, Strays, TRIES } from './strays';

/** Gmail was sent to an email by its id, and goes to this list each time, until it is let. */
function insists(list: string) {
  const sched = new Sched();
  let at = 'inbox';
  const env = {
    hash: () => at,
    go: (to: string) => void (at = to),
    rewind: () => false,
    takeBack: () => false,
    steps: { at: () => null },
    by: () => 'page',
    now: () => sched.now,
    after(ms: number, fn: () => void) {
      let on = true;
      sched.after(ms, () => on && fn());
      return () => void (on = false);
    },
  } as unknown as Env;
  const look = (): void => strays.look(null);
  const strays: Strays = new Strays(env, () => null, () => {}, look);
  strays.guard.go('all/FMfcgz');
  for (let n = 0; n <= TRIES; n++) {
    expect(at, `time ${n + 1}`).toBe('all/FMfcgz');
    sched.advance(60);
    at = list;
    look();
  }
  expect(at).toBe(list);
  return { sched, strays };
}

describe('Gmail insists on a list', () => {
  it('that is its inbox: nobody is stuck there, and all comes to rest', () => {
    const { sched, strays } = insists('inbox');
    expect(strays.unasked).toBe(false);
    // (Looked at again and again it never does: it ends after so many looks.)
    sched.drain(500);
    expect(strays.idles).toBe(false);
  });

  it('that is another one: nobody asked for that, and after a while it can be left', () => {
    const { sched, strays } = insists('sent');
    expect([strays.unasked, strays.idles]).toEqual([true, false]);
    sched.advance(REST_MS + 100);
    expect(strays.idles).toBe(true);
    strays.stop();
  });
});
