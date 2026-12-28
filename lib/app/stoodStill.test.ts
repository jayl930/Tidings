/**
 * A tab that is left alone has the whole inbox in our list before long,
 * whatever got lost while it was read (live 2026-12-27, round 26: a tab stood
 * still with a third of it for more than two minutes). At random:
 * lib/fakepage/randomStart.test.ts.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, labelView, type Facts, type ThreadId } from '../core/types';
import { cleanHash } from '../engine/dom';
import { HANDS_MS, MAX_RETRIES, PAGE_MS, RETRY_MOST_MS, RETRY_MS } from '../engine/scan';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
/** Eight on pages of three. */
const MAILS: Facts[] = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? [] : ['Work']));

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
function key(w: AppWorld, k: string): void {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}

describe('pages of the inbox that do not come', () => {
  it('are asked for again for as long as it takes, with longer waits each time, and the panel says that it is not all', () => {
    const { w, went } = tab({ quirks: { stalls: 1 } });
    w.shown = false;
    w.sched.advance(600_000);
    const at = reads(went);
    const waits = at.slice(1).map((x, i) => x - at[i]! - PAGE_MS);
    // (Refresh is pressed before and after each, and what else is asked for has its turn.)
    const due = waits.map((_, i) => Math.min(RETRY_MS * 2 ** i, RETRY_MOST_MS));
    expect(waits.length).toBeGreaterThan(MAX_RETRIES + 3);
    waits.forEach((ms, i) => expect([i, ms >= due[i]! && ms < due[i]! + 6_000]).toEqual([i, true]));
    expect(w.gmail.doc.getElementById('tidings-panel')!.shadowRoot!.querySelector('.coverage span')?.textContent).toBe('Counting 3 of 8 inbox emails. Refresh to count all.');
    w.gmail.quirks.stalls = 0;
    // No number is said on the way that is not so.
    const said = new Set<string>();
    until(w, () => (said.add(JSON.stringify(w.app.core.inboxShort())), rows(w) === 8), RETRY_MOST_MS + 10_000);
    w.sched.advance(10_000);
    expect(said).toEqual(new Set([3, 6].map((seen) => JSON.stringify({ seen, total: 8, size: 3 })).concat('null')));
    expect(w.app.core.inboxShort()).toBeNull();
    const { length } = went;
    w.sched.advance(600_000);
    expect(went.length).toBe(length);
  });

  /** No page has come three times, and the next try is some twenty seconds away. */
  const waiting = (more: AppWorldOptions = {}): ReturnType<typeof tab> => {
    const o = tab({ quirks: { stalls: 1 }, ...more });
    until(o.w, () => reads(o.went).length === 3 && o.w.gmail.address === 'inbox', 120_000);
    o.w.sched.advance(4_000);
    o.w.gmail.quirks.stalls = 0;
    o.went.length = 0;
    return o;
  };

  it('are not asked for while the user has their hand in the tab, and are as soon as they have let go', () => {
    const { w, went } = waiting();
    for (let ms = 0; ms < 40_000; ms += 500) key(w, 'j'), w.sched.advance(500);
    expect(reads(went)).toEqual([]);
    const off = w.sched.now - 500;
    until(w, () => reads(went).length > 0);
    expect(reads(went)[0]! - off).toBeGreaterThanOrEqual(HANDS_MS);
    expect(reads(went)[0]! - off).toBeLessThan(HANDS_MS + 2_500);
  });

  it('are asked for at once when the user goes to a bundle, or to the whole inbox', () => {
    for (const to of [labelView('Work'), INBOX]) {
      const { w, went } = waiting({ home: true });
      const from = w.sched.now;
      w.app.core.show(to);
      until(w, () => reads(went).length > 0);
      expect(reads(went)[0]! - from, to).toBeLessThan(2_500);
      until(w, () => whole(w));
      expect(w.app.core.rows(labelView('Work')).length).toBe(4);
    }
  });

  it('are asked for at once by r, or as the user is back at the tab, and soon again where they do not come then either', () => {
    for (const asks of [(w: AppWorld) => (key(w, 'ArrowLeft'), key(w, 'r')), (w: AppWorld) => w.wake()]) {
      const { w, went } = waiting();
      w.gmail.quirks.stalls = 1;
      const from = w.sched.now;
      asks(w);
      until(w, () => reads(went).length > 1, 30_000);
      const [first, second] = reads(went) as [number, number];
      expect(first - from).toBeLessThan(2_500);
      expect(second - first).toBeLessThan(PAGE_MS + RETRY_MS + 6_000);
    }
  });
});

it('a page that takes longer than any did, with Gmail saying that it is loading, is waited for', () => {
  const { w, went } = tab();
  w.gmail.pageAfter = () => PAGE_MS + 4_000;
  until(w, () => whole(w));
  expect(rows(w)).toBe(8);
  expect(reads(went).length).toBe(1);
});

it('taken somewhere else in the middle of it time after time, the inbox is read once the user is back for good', () => {
  const { w } = tab();
  for (let i = 0; i < MAX_RETRIES + 2; i++) {
    until(w, () => w.gmail.address === 'inbox/p2');
    w.gmail.visit('sent');
    w.sched.advance(2_000);
    w.gmail.visit('inbox');
  }
  until(w, () => whole(w));
  expect(rows(w)).toBe(8);
});

it('an inbox in tabs is read once the user is out of the search box, however long they were in it', () => {
  const { w } = tab({ divided: 'tabs' });
  until(w, () => w.gmail.onShow === 'home');
  const box = w.gmail.doc.querySelector<HTMLInputElement>('input[name="q"]')!;
  box.focus();
  w.sched.advance(200_000);
  expect(whole(w)).toBe(false);
  box.blur();
  // (With no word from the tab's own timer, which has it read every other minute.)
  w.shown = false;
  until(w, () => whole(w), RETRY_MOST_MS + 20_000);
  expect(rows(w)).toBe(8);
});

it('where nothing gets lost nothing is asked twice, in a tab that is out of sight neither', () => {
  for (const shown of [true, false]) {
    const { w, went } = tab();
    w.shown = shown;
    w.sched.advance(100_000);
    expect(went.map(([, to]) => to)).toEqual(['inbox', 'inbox/p2', 'inbox/p3', 'inbox']);
    expect(w.gmail.presses).toBe(2);
  }
});
