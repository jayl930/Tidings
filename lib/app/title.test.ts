/**
 * How much unread mail the tab's title names is a sign that something
 * happened to the inbox (app.ts). The title is not always the inbox's:
 * Gmail writes one for every view it shows, also for those it shows behind
 * our list, where the user sees none of it. The page here writes them as
 * Gmail does.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { FRESHEN_EVERY_MS, FRESHEN_GAP_MS } from './app';

const m = (n: number, more: Partial<Facts> = {}): Facts => mail('thread-f:' + n, [], { unread: false, ...more });

let world: AppWorld | null = null;
afterEach(() => {
  world?.dispose();
  world = null;
});

/** The app at rest, on a page whose title goes with the view Gmail shows. `titles`: every title there was since then. */
function start(mails: readonly Facts[], o: AppWorldOptions = {}) {
  const w = (world = appWorld(mails, { ...o, quirks: { bySelf: 0 } }));
  w.gmail.titles = true;
  w.sched.advance(10_000);
  // (The first title there is counts as news: the inbox is brought up to date for it once.)
  w.sched.advance(FRESHEN_GAP_MS * 2);
  const titles: string[] = [];
  const retitle = w.gmail.retitle.bind(w.gmail);
  w.gmail.retitle = (text) => (titles.push(text.split(' - ')[0]!), retitle(text));
  const before = w.gmail.presses;
  return {
    w,
    titles,
    /** How often Gmail's list was brought up to date since then. */
    freshened: (): number => w.gmail.presses - before,
    key(k: string) {
      const { doc } = w.gmail;
      doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)('keydown', { key: k, bubbles: true, cancelable: true }) as unknown as Event);
      w.sched.advance(3000);
    },
  };
}

/** A few seconds short of the next time the inbox is brought up to date without any sign. */
const A_WHILE = FRESHEN_EVERY_MS / 2;

describe("the tab's title while Gmail shows something else than its inbox", () => {
  it('is no news of the inbox with a search behind Home, neither on the way there nor on the way back', () => {
    const s = start([m(9, { inbox: false, starred: true }), m(3, { unread: true }), m(2, { unread: true }), m(1)], { home: true });
    s.w.wake();
    s.w.sched.advance(5000);
    expect([s.titles, s.freshened()]).toEqual([['Search results (7)', 'Inbox (2)'], 1]);
    // (It asked for the next search itself, and that for the one after it, for as long as Home was on screen.)
    s.w.sched.advance(A_WHILE);
    expect([s.titles.length, s.freshened()]).toEqual([2, 1]);
  });

  it('nor with an email up, whatever its subject says', () => {
    const s = start([m(3, { unread: true, subject: 'Plan (7)' }), m(2, { subject: 'Inbox zero (5)' }), m(1)]);
    s.key('Enter');
    s.key('j');
    expect(s.titles).toEqual(['Plan (7)', 'Inbox zero (5)']);
    s.w.sched.advance(FRESHEN_GAP_MS);
    expect(s.freshened()).toBe(0);
  });

  it('and is again once its inbox is back with another number', () => {
    const s = start([m(3, { unread: true }), m(2), m(1)]);
    s.key('j');
    s.key('Enter');
    s.w.gmail.arrive(m(4, { unread: true }));
    s.w.sched.advance(FRESHEN_GAP_MS);
    expect(s.freshened()).toBe(0);
    s.key('Escape');
    expect([s.titles.pop(), s.w.app.core.rows().map((id) => id.slice(9))]).toEqual(['Inbox (2)', ['4', '3', '2', '1']]);
    expect(s.freshened()).toBeGreaterThan(0);
  });
});
