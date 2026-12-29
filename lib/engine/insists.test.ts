/**
 * Gmail goes to its inbox by itself, again and again, while it is to change
 * mail elsewhere (strays.ts). It is let have its way there in the end, and that
 * is where our list stands: nobody is stuck anywhere, and nothing is waited
 * for (random use, "1012,paged", 1021).
 */
import { describe, expect, it } from 'vitest';
import { Sched } from '../sim/sched';
import type { Wheel } from './env';
import { REST_MS, Strays, TRIES, UNKNOWN_MS } from './strays';

/** Gmail was sent to an email by its id. */
function sent() {
  const sched = new Sched();
  let at = 'inbox';
  const env = {
    doc: { documentElement: null },
    attr: () => () => {},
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
  } as unknown as Wheel;
  const look = (): void => strays.look(null);
  const strays: Strays = new Strays(env, () => null, () => {}, look);
  strays.course.door.go('us', 'all/FMfcgz');
  /** So long after that it goes to this list by itself: where it is then. */
  const goes = (list: string, ms: number): string => (sched.advance(ms), (at = list), look(), at);
  return { sched, strays, goes };
}

/** It goes to this list each time, until it is let. */
function insists(list: string) {
  const { sched, strays, goes } = sent();
  for (let n = 1; n <= TRIES; n++) expect(goes(list, 60), `time ${n}`).toBe('all/FMfcgz');
  expect(goes(list, 60)).toBe(list);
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

describe('Gmail goes to all its mail instead of an email', () => {
  it('at once, twice: it does not know that one. How soon it was goes by when it was sent there last, not by the first time', () => {
    const { strays, goes } = sent();
    expect([goes('all', UNKNOWN_MS + 20), goes('all', 60), goes('all', 60)]).toEqual(['all/FMfcgz', 'all/FMfcgz', 'all']);
    strays.stop();
  });
});
