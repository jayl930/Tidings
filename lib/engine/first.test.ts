/**
 * What the user does next comes first. While Gmail is away behind our list,
 * for a change that is still to be told, for a repair or to read on, an email
 * they ask for has Gmail sent to it within 300 ms, at whatever moment that is.
 * And the change that was given up for it is made once the email is left:
 * once, and no other.
 *
 * (Live, 2026-12-26: an Enter right behind an s waited for 6.2 to 6.6 s.)
 */
import { describe, expect, it } from 'vitest';
import { gmailLongId } from '../fakepage/page';
import { pageStarted, type PageWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { HOME, type Op } from '../core/types';

const t = (n: number) => 'thread-f:' + n;
const ARCHIVE: Op = { type: 'archive' };
const star = (on: boolean): Op => ({ type: 'star', on });
const LABEL: Op = { type: 'label', label: 'A', on: false };
/** Twelve on three pages of four: 12 to 9, 8 to 5 and 4 to 1. The first three have a star, 6 to 1 a label. */
const box = () => Array.from({ length: 12 }, (_, i) => mail(t(12 - i), i > 5 ? ['A'] : [], { starred: i < 3 }));
/** The most an email waits for before Gmail is sent to it, ms. */
const FIRST_MS = 300;

interface Trip {
  /** What the user did before. */
  does: (w: PageWorld) => void;
  /** So long Gmail is at it, about. */
  span: number;
  /** What Gmail has at the end: the conversations with these numbers are in the inbox, and these have a star. */
  inbox?: string;
  starred?: string;
  labels?: string;
  /** And what it was told for that, once for each conversation. */
  told: string;
}
const ALL = '12 11 10 9 8 7 6 5 4 3 2 1';
/** A star Gmail does not take off, once: from there on it does what it is told. */
function fails(w: PageWorld): void {
  w.gmail.quirks = { ...w.gmail.quirks, dropped: 1 };
  const c = w.core.actOn([t(11)], star(false))!;
  for (let ms = 0; c.state !== 'checking' && ms < 20_000; ms++) w.sched.advance(1);
  expect(c.state).toBe('checking');
  w.gmail.quirks = { ...w.gmail.quirks, dropped: 0 };
}
const TRIPS: Record<string, Trip> = {
  'a change that failed, and the read of the inbox to repair it': { does: fails, span: 9000, starred: '12 10', told: 'star 11' },
  'e on mail of a further page': { does: (w) => w.core.actOn([t(6)], ARCHIVE), span: 2500, inbox: '12 11 10 9 8 7 5 4 3 2 1', told: 'archive 6' },
  'three e on mail of further pages': { does: (w) => [6, 5, 4].forEach((n) => w.core.actOn([t(n)], ARCHIVE)), span: 5000, inbox: '12 11 10 9 8 7 3 2 1', told: 'archive 4, archive 5, archive 6' },
  's on mail of a further page': { does: (w) => w.core.actOn([t(6)], star(true)), span: 2500, starred: '12 11 10 6', told: 'star 6' },
  'a label on mail of a further page': { does: (w) => w.core.actOn([t(6)], LABEL), span: 2500, labels: '5 4 3 2 1', told: 'label 6' },
  'stars off three rows, with three kinds in use': { does: (w) => (Object.assign(w.gmail, { keys: true, kinds: 3 }), [12, 11, 10].forEach((n) => w.core.actOn([t(n)], star(false)))), span: 2500, starred: '', told: 'star 10, star 11, star 12' },
  'a big bundle that goes by way of a search': { does: (w) => w.core.actOn([6, 5, 4, 3, 2, 1].map(t), ARCHIVE), span: 5000, inbox: '12 11 10 9 8 7', told: 'archive 1, archive 2, archive 3, archive 4, archive 5, archive 6' },
};
const nums = (w: PageWorld, is: (n: number) => boolean) => ALL.split(' ').filter((n) => is(Number(n))).join(' ');
const inTheInbox = (w: PageWorld) => nums(w, (n) => w.gmail.box.get(t(n))!.inbox);
const withStar = (w: PageWorld) => nums(w, (n) => !!w.gmail.box.get(t(n))!.starred);
const withLabel = (w: PageWorld) => nums(w, (n) => w.gmail.box.get(t(n))!.labels.includes('A'));

/** What Gmail made of all it was told, one by one. (Not that mail it had to open by its id is unread again.) */
const made = (w: PageWorld) => w.gmail.did.filter((d) => d.op.type !== 'read').flatMap((d) => d.ids.map((id) => `${d.op.type} ${id.replace(/^\D+/, '')}`)).sort().join(', ');

/** From here on, how long until Gmail is sent to this email, ms. */
function opens(w: PageWorld, n: number): number {
  const at = w.sched.now;
  w.core.open(t(n));
  const to = 'inbox/' + gmailLongId(t(n));
  while (w.gmail.address !== to && w.sched.now - at < 20_000) w.sched.advance(2);
  return w.sched.now - at;
}
/** A world in which Gmail is some time into it. Its notices come as fast as the real one's (0.03-0.12s). */
function into(trip: Trip, seed: number, ms: number): PageWorld {
  const w = pageStarted(box(), { seed, page: 4, screen: false });
  w.gmail.noticeMs = [30, 120];
  trip.does(w);
  w.sched.advance(ms);
  return w;
}

describe('an email is asked for while Gmail is out for something else', () => {
  it.each(Object.entries(TRIPS))('%s: Gmail is sent to the email at once, and what was given up is made after the reading, once', async (_name, trip) => {
    for (let ms = 0, seed = 1; ms <= trip.span; ms += trip.span / 24, seed = (seed % 6) + 1) {
      const w = into(trip, seed, ms);
      const at = `${Math.round(ms)} ms, seed ${seed}`;
      expect(opens(w, 9), at).toBeLessThanOrEqual(FIRST_MS);
      w.sched.advance(4000);
      expect([w.runner.showing(), w.core.view.open], at).toEqual([t(9), t(9)]);
      w.core.close();
      w.sched.drain();
      expect([inTheInbox(w), withStar(w), withLabel(w)], at).toEqual([trip.inbox ?? ALL, trip.starred ?? '12 11 10', trip.labels ?? '6 5 4 3 2 1']);
      expect([made(w), w.core.failures(), w.runner.idle()], at).toEqual([trip.told, [], true]);
      w.dispose();
      await new Promise((r) => setTimeout(r, 0));
    }
  }, 120_000);

  it('z on mail of a further page, and an email right behind it: that opens at once, and the mail is back', async () => {
    for (let ms = 0; ms <= 4000; ms += 200) {
      const w = into({ does: (x) => x.core.actOn([t(6)], ARCHIVE), span: 0, told: '' }, 1 + ((ms / 200) % 6), 200);
      w.core.undo();
      w.sched.advance(ms);
      expect(opens(w, 9), `${ms} ms`).toBeLessThanOrEqual(FIRST_MS);
      w.sched.advance(4000);
      w.core.close();
      w.sched.drain();
      expect([inTheInbox(w), w.core.failures(), w.runner.idle()], `${ms} ms`).toEqual([ALL, [], true]);
      // (Given up before Gmail was told of either, neither is told.)
      expect(['', 'archive 6, inbox 6'], `${ms} ms`).toContain(made(w));
      w.dispose();
      await new Promise((r) => setTimeout(r, 0));
    }
  }, 120_000);
});

describe('what needs nothing of Gmail waits for no trip', () => {
  it('e, going to a bundle and leaving an email change our screen in the same moment, whatever Gmail is at', () => {
    for (const [name, trip] of Object.entries(TRIPS)) {
      for (const ms of [50, 400, 900, 1500]) {
        const w = into(trip, 1, ms);
        const now = w.sched.now;
        w.core.actOn([t(8)], ARCHIVE);
        expect(w.core.rows(), name).not.toContain(t(8));
        w.core.open(t(9));
        expect(w.core.view.open, name).toBe(t(9));
        w.core.close();
        expect(w.core.view.open, name).toBeNull();
        w.core.show(HOME);
        expect([w.core.view.key, w.sched.now], name).toEqual([HOME, now]);
        w.sched.drain();
        expect([w.gmail.box.get(t(8))!.inbox, w.core.failures(), w.runner.idle()], `${name}, ${ms} ms`).toEqual([false, [], true]);
        w.dispose();
      }
    }
  }, 60_000);
});
