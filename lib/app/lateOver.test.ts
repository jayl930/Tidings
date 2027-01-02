/**
 * e, e and Enter in a second or so, on mail that is told Gmail by its id: the
 * email the user goes to is up, and then one that Gmail was sent on from comes
 * up in its place all the same (lib/engine/strays.ts). Gmail is sent on once
 * more, and what the user sees meanwhile is a picture of their email
 * (lib/screen/stay.ts), not an empty place. (e2e/v2-wander.mjs, on GitHub.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { STAGE } from '../engine/column';
import { STILL_ID } from '../engine/emailStill';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

function key(w: AppWorld, k: string): void {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
const picture = (w: AppWorld): HTMLElement | null => w.gmail.doc.getElementById(STILL_ID);
const reader = (w: AppWorld): string | null => w.gmail.doc.querySelector('div.nH.bkK div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') ?? null;
const stage = (w: AppWorld): string | null => w.gmail.doc.documentElement.getAttribute(STAGE);

/** 4 and 3, both of the second page, are archived, and Enter is pressed on 2: until that is up. Whatever is given up comes up late. */
function gone(seed: number, gap: number, enter: number): AppWorld {
  const w = appWorld([8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n))), { split: true, page: 4, seed, quirks: { bySelf: 0, comesLate: 1 } });
  worlds.push(w);
  // (Gmail stays at its inbox until the first e: the seeds are of ways that began there. By now it goes to the second page as j comes near that.)
  const { ahead } = w.app.engine;
  const { finds } = ahead;
  ahead.finds = null;
  w.sched.advance(10_000);
  for (let n = 0; n < 4; n++) (key(w, 'j'), w.sched.advance(200));
  ahead.finds = finds;
  key(w, 'e');
  w.sched.advance(gap);
  key(w, 'e');
  w.sched.advance(enter);
  key(w, 'Enter');
  for (let ms = 0; stage(w) !== 'read-split' && ms < 5000; ms++) w.sched.advance(1);
  expect([stage(w), reader(w), w.gmail.address]).toEqual(['read-split', t(2), 'inbox/' + gmailLongId(t(2))]);
  return w;
}
/** Until Gmail has another email up in its place: true. It does not within 2 s: false. */
function lost(w: AppWorld): boolean {
  for (let ms = 0; ms < 2000; ms++) {
    w.sched.advance(1);
    if (reader(w) !== t(2)) return true;
    expect([stage(w), picture(w)]).toEqual(['read-split', null]);
  }
  return false;
}

describe('an email Gmail was sent on from comes up over the one the user has', () => {
  // (Of 260 such ways tried, one in 17 came to this.)
  it.each([[54, 265, 263], [28, 332, 222], [40, 332, 222]])('they see theirs all the while, by a picture of it, and then itself (seed %d, e after %d ms, Enter after %d)', (seed, gap, enter) => {
    const w = gone(seed, gap, enter);
    expect(lost(w)).toBe(true);
    let ms = 0;
    for (; reader(w) !== t(2) || picture(w); ms++) {
      expect([stage(w), picture(w)?.textContent?.includes(w.gmail.box.get(t(2))!.subject)], `${ms} ms after it was lost`).toEqual(['read-split', true]);
      expect(ms).toBeLessThan(1000);
      w.sched.advance(1);
    }
    expect(ms).toBeGreaterThan(50);
    expect([w.app.core.view.open, w.gmail.opened, stage(w)]).toEqual([t(2), t(2), 'read-split']);
  });

  it('as far down as they had read it', () => {
    const w = gone(54, 265, 263);
    const own = w.gmail.doc.querySelector('div[role="main"] h2.hP')!.closest<HTMLElement>('div.Tm')!;
    own.scrollTop = 120;
    own.dispatchEvent(new (w.gmail.doc.defaultView!.Event)('scroll') as unknown as Event);
    expect(lost(w)).toBe(true);
    expect(picture(w)!.querySelector<HTMLElement>('div.Tm')!.scrollTop).toBe(120);
  });

  it('with what Gmail put in it a moment after it was up', () => {
    const w = gone(28, 332, 222);
    w.sched.advance(60);
    w.gmail.doc.querySelector('div.nH.bkK div[role="main"] div.a3s')!.prepend('Come late. ');
    expect(lost(w)).toBe(true);
    expect(picture(w)!.textContent).toContain('Come late. ');
  });

  it('nothing is kept once none can come any more, nor where nothing was given up', () => {
    const w = gone(54, 265, 263);
    expect(w.app.engine.mayLose).toBe(true);
    w.sched.advance(30_000);
    expect([w.app.engine.mayLose, picture(w)]).toEqual([false, null]);
  });
});
