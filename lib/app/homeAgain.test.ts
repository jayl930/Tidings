/**
 * Gmail let the address of its inbox go by, and shows something else under it:
 * it is told once more (lib/engine/homeAgain.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, type Facts, type ThreadId } from '../core/types';
import { cleanHash } from '../engine/dom';
import { LOST_MS, TIMES } from '../engine/homeAgain';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
/** Eight on pages of three. */
const MAILS: Facts[] = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n)));

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

/** A tab, and every page of the inbox Gmail was sent to from here on, with the time. */
function tab(o: AppWorldOptions = {}): { w: AppWorld; went: [number, string][] } {
  const w = appWorld(MAILS, { page: 3, ahead: false, ...o, quirks: { bySelf: 0, ...o.quirks } });
  worlds.push(w);
  const went: [number, string][] = [];
  w.sched.onMoment = () => {
    const at = cleanHash(w.gmail.address);
    if (at.startsWith('inbox') && went.at(-1)?.[1] !== at) went.push([w.sched.now, at]);
  };
  return { w, went };
}
const rows = (w: AppWorld): number => w.app.core.rows(INBOX).length;
const until = (w: AppWorld, so: () => boolean, most = 60_000): number => {
  const from = w.sched.now;
  while (!so()) {
    if (w.sched.now - from > most) throw new Error('that never came to be');
    w.sched.advance(10);
  }
  return w.sched.now - from;
};
/** All of the inbox is known. (That a read was tried too often counts as read through as well.) */
const whole = (w: AppWorld): boolean => w.app.core.readThrough && w.app.core.inboxShort() === null;
/** When Gmail was sent to the second page, as the first step of a read. */
const reads = (went: readonly [number, string][]): number[] => went.filter(([, to]) => to === 'inbox/p2').map(([at]) => at);

describe('Gmail lets the address of its inbox go by', () => {
  it('on its way back from the last page: it is told once more, and the read is over a moment later', () => {
    const { w, went } = tab();
    w.gmail.pageAfter = (n) => {
      if (n === 3 && w.gmail.presses < 2) w.gmail.deafUntil = w.sched.now + 3_000;
      return undefined;
    };
    until(w, () => w.gmail.address === 'inbox' && w.gmail.onShow === 'aside');
    expect(until(w, () => w.gmail.onShow === 'home')).toBeLessThan(LOST_MS + 500);
    until(w, () => whole(w), 5_000);
    expect(rows(w)).toBe(8);
    // By way of the second page, and of nothing else.
    expect(went.map(([, to]) => to)).toEqual(['inbox', 'inbox/p2', 'inbox/p3', 'inbox', 'inbox/p2', 'inbox']);
    // Read once, and not again for it.
    w.sched.advance(60_000);
    expect(went.length).toBe(6);
  });

  it('on its way back from a search: our own list stays on show, and the inbox is read', () => {
    const { w } = tab({ home: true });
    w.gmail.searchAfter = (n) => {
      if (n === 1) w.gmail.deafUntil = w.sched.now + 6_000;
      return undefined;
    };
    until(w, () => w.gmail.address === 'inbox' && w.gmail.onShow === 'other');
    const steps = w.gmail.history.length;
    const gone: number[] = [];
    until(w, () => (w.app.engine.atHome() || gone.push(w.sched.now), whole(w)), 30_000);
    expect([rows(w), w.gmail.onShow, w.gmail.history.length, gone]).toEqual([8, 'home', steps, []]);
  });

  it('on its way back from an email the user has closed: the list is there', () => {
    const { w } = tab();
    until(w, () => whole(w));
    w.app.core.open(t(7));
    until(w, () => w.gmail.opened === t(7) && !w.app.engine.moving);
    w.gmail.deafUntil = w.sched.now + 1_000;
    w.app.core.close();
    expect(until(w, () => w.gmail.onShow === 'home')).toBeLessThan(LOST_MS + 1_000);
    w.sched.advance(5_000);
    expect([w.app.core.view.open, w.gmail.address, rows(w)]).toEqual([null, 'inbox', 8]);
  });

  it('where it is something this code does not know that is on show, it is left at that after a while', () => {
    const { w, went } = tab();
    until(w, () => whole(w));
    w.gmail.deafUntil = Infinity;
    w.gmail.visit('sent');
    w.gmail.deafUntil = 0;
    w.sched.advance(100);
    w.gmail.visit('sent/x');
    w.sched.advance(2_000);
    w.gmail.deafUntil = Infinity;
    w.gmail.visit('inbox');
    went.length = 0;
    w.sched.advance(600_000);
    expect(reads(went).length).toBe(TIMES);
  });
});
