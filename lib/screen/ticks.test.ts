/**
 * z brings back the ticks of the change it takes back (lib/core/ticks.ts),
 * with everything behind it on Gmail's page (lib/fakepage): what the next key
 * is about, in both layouts, and when no tick comes back.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { INBOX } from '../core/types';
import { HOST_ID } from '../engine/column';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? 'none').replace('thread-f:', '');

/** At rest, with the bundle Work on screen (9 to 4), or the whole inbox, which has 1 beside it. */
function up(split: boolean, view = 'label:Work'): AppWorld {
  const w = appWorld([9, 8, 7, 6, 5, 4].map((n) => mail(t(n), ['Work'], { unread: false })).concat(mail(t(1), ['News'])), { split, settings: { pinned: ['Work'] }, quirks: { bySelf: 0 } });
  w.sched.advance(10_000);
  w.app.core.show(view, 'list');
  w.sched.advance(100);
  return w;
}
/** The user presses these keys, `ms` apart. */
function keys(w: AppWorld, those: string, ms = 0): void {
  const doc = w.gmail.doc;
  const win = doc.defaultView!;
  for (const k of those.split(' ')) {
    for (const type of ['keydown', 'keypress', 'keyup']) doc.body.dispatchEvent(new win.KeyboardEvent(type, { key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, shiftKey: k === 'I' || k === 'U', bubbles: true, cancelable: true }) as unknown as Event);
    w.sched.advance(ms);
  }
}
/** Our rows, with a star on the cursor's and a tick after each that is ticked, as they are on the page. */
const rows = (w: AppWorld): string =>
  [...w.gmail.doc.getElementById(HOST_ID)!.querySelectorAll<HTMLElement>(`[${ROW}]`)].map((r) => num(r.getAttribute(ROW)) + (r.classList.contains('btb') ? '*' : '') + (r.classList.contains('x7') ? '+' : '')).join(' ');
const out = (w: AppWorld): string => [...w.gmail.box.values()].filter((f) => !f.inbox).map((f) => num(f.id)).sort().join(' ');

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe.each([false, true])('z after a change to ticked rows (split layout: %s)', (split) => {
  it.each([0, 150, 3000])('ticks them again and puts the cursor where it was, so that the same key does the same again: x j x e z e, %s ms apart', (ms) => {
    const w = up(split);
    keys(w, 'j x j x');
    expect(rows(w)).toBe('9 8+ 7*+ 6 5 4');
    keys(w, 'e', ms);
    expect(rows(w)).toBe('9 6* 5 4');
    keys(w, 'z', ms);
    expect(rows(w)).toBe('9 8+ 7*+ 6 5 4');
    keys(w, 'e', ms);
    expect(rows(w)).toBe('9 6* 5 4');
    w.sched.advance(20_000);
    expect(out(w)).toBe('7 8');
    keys(w, 'z');
    w.sched.advance(20_000);
    expect([out(w), rows(w)]).toEqual(['', '9 8+ 7*+ 6 5 4']);
    w.dispose();
  });

  it('moves since are no reason against it, and neither is another change that is taken back first', () => {
    const w = up(split);
    keys(w, 'x j x k e', 100);
    expect(rows(w)).toBe('7* 6 5 4');
    keys(w, 'j e k z z', 100);
    expect(rows(w)).toBe('9*+ 8+ 7 6 5 4');
    w.dispose();
  });

  it('a tick set since, an email opened since or another bundle: the rows come back without', () => {
    const w = up(split);
    keys(w, 'x j x e j x z', 1000);
    expect(rows(w)).toBe('9* 8 7 6+ 5 4');
    keys(w, 'x k x', 100);
    w.app.core.pickOnly([]);
    keys(w, 'x e Enter', 3000);
    keys(w, 'Escape z', 3000);
    expect(rows(w)).not.toContain('+');
    keys(w, 'x e', 1000);
    w.app.core.show(INBOX, 'list');
    keys(w, 'z', 1000);
    expect(rows(w)).not.toContain('+');
    w.dispose();
  });

  it('a change to the row under the cursor ticks nothing, and one that leaves the rows where they are has their ticks back too', () => {
    const w = up(split);
    keys(w, 'j e z', 1000);
    expect(rows(w)).toBe('9 8* 7 6 5 4');
    keys(w, 'x j x U', 1000);
    expect(rows(w)).toBe('9 8 7* 6 5 4');
    keys(w, 'z', 1000);
    expect(rows(w)).toBe('9 8+ 7*+ 6 5 4');
    w.dispose();
  });

  it('where the change had emptied the bundle the screen goes back to it, with its rows ticked', () => {
    const w = up(split);
    keys(w, 'x j x j x j x j x j x e', 500);
    expect(w.app.core.view.key).not.toBe('label:Work');
    keys(w, 'z', 1500);
    expect([w.app.core.view.key, rows(w)]).toEqual(['label:Work', '9+ 8+ 7+ 6+ 5+ 4*+']);
    w.dispose();
  });
});

it('beside an email that stays up the rows are ticked again, and the email is the same', () => {
  const w = up(true);
  keys(w, 'Enter', 3000);
  keys(w, 'j j', 3000);
  keys(w, 'x j x j', 3000);
  expect([rows(w), num(w.app.core.view.open)]).toEqual(['9 8 7+ 6+ 5* 4', '5']);
  keys(w, 'e z', 3000);
  expect([rows(w), num(w.app.core.view.open)]).toEqual(['9 8 7+ 6+ 5* 4', '5']);
  keys(w, 'e', 3000);
  expect([rows(w), num(w.app.core.view.open)]).toEqual(['9 8 5* 4', '5']);
  keys(w, 'Escape', 20_000);
  expect(out(w)).toBe('6 7');
  w.dispose();
});
