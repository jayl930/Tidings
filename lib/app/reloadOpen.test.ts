/**
 * Mail was brought back with z z while a third email was up, and the tab is
 * loaded anew before Gmail was told. It comes up on that very email, and what
 * is owed goes to Gmail with the email up, whichever page of Gmail's list that
 * is on (owed.ts). An email of a further page has no row for as long as it is
 * up: nothing went then, and the mail stayed archived until it was closed (live
 * round 23).
 *
 * Gmail's own list gets no row for such mail in a tab that never had one of it
 * (live round 24): its Refresh is pressed for that, behind the same picture.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID } from '../engine/column';
import { STILL_ID } from '../engine/emailStill';
import { owedIn, owedNotesIn } from '../fakepage/neighbours';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { ROW } from '../screen/list';
import { REST_MS } from '../screen/stay';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: ThreadId | null): string => id?.slice(9) ?? '-';
/** Three pages, five to a page. */
const MAILS: Facts[] = Array.from({ length: 12 }, (_, i) => mail(t(12 - i), i % 2 ? ['Work'] : []));
const ALL = '12 11 10 9 8 7 6 5 4 3 2 1';
/** It may take Gmail two trips or three, with the email up for a while before each: one of them is short (lib/screen/stay.ts). */
const SOON_MS = 3 * (REST_MS + 2500);

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
function tab(mails: readonly Facts[] = MAILS, o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(mails, { split: true, page: 5, quirks: { bySelf: 0 }, ...o });
  worlds.push(w);
  return w;
}
const inbox = (w: AppWorld): string => w.gmail.query('inbox').map((f) => num(f.id)).join(' ');
const did = (w: AppWorld): string => w.gmail.did.map((d) => `${d.op.type} ${d.ids.map(num).join(' ')}`).join(', ');
/** The rows of our list, as they stand on the page. */
const rows = (w: AppWorld): string => [...w.gmail.doc.querySelectorAll(`#${HOST_ID} [${ROW}]`)].map((r) => num(r.getAttribute(ROW))).join(' ');
const noted = (w: AppWorld): number => owedIn(w.gmail.doc.defaultView!.localStorage).length;
function key(w: AppWorld, k: string): void {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
/** The mails `from` and the one after it are archived and brought back, with the one after those up. The tab is loaded anew on it. */
function anew(from: number, on: 'the email' | 'the list' = 'the email'): AppWorld {
  const a = tab();
  a.sched.advance(15_000);
  a.app.core.open(t(from));
  a.sched.advance(2500);
  // (Each of them is seen before it goes.)
  for (let i = 0; i < 2; i++) (key(a, 'e'), a.sched.advance(2500));
  // (Gmail's own Undo for them is gone.)
  a.sched.advance(60_000);
  for (let i = 0; i < 2; i++) (key(a, 'z'), a.sched.advance(100));
  expect([num(a.app.core.view.open), noted(a), a.gmail.query('inbox').length]).toEqual([String(from - 2), 2, 10]);
  return tab(a.gmail.order.map((id) => ({ ...a.gmail.box.get(id)! })), { stored: owedNotesIn(a.gmail.doc.defaultView!.localStorage), home: false, ...(on === 'the email' ? { at: `inbox/${gmailLongId(t(from - 2))}` } : { page: 50 }) });
}

describe('the tab is loaded anew on an email, with mail to be brought back', () => {
  it.each([
    ['the first page', 12],
    ['the first page, with one of the two from the second', 8],
    ['the second page', 6],
    ['the last page', 4],
  ])('that is on %s: it is back within seconds, and the email stays to be seen', (_, from) => {
    const w = anew(from);
    const on = from - 2;
    while (w.app.core.view.open === null) w.sched.advance(10);
    for (let ms = 0; ms < SOON_MS; ms += 5) {
      w.sched.advance(5);
      if (ms > 300) expect(w.gmail.doc.getElementById(STILL_ID) !== null || w.app.engine.showing() === t(on), `at ${ms}`).toBe(true);
    }
    expect([inbox(w), noted(w), num(w.gmail.opened), num(w.app.core.view.open)]).toEqual([ALL, 0, String(on), String(on)]);
    expect(did(w).split(', ').sort()).toEqual([`inbox ${from - 1}`, `inbox ${from}`].sort());
  });

  it.each([
    ['both of the first page', 12, '12 11 10 9 8 7 6', 2],
    ['one of them of the second: that one has none before the email is closed, and nobody asks for it', 8, '12 11 10 9 8 6', 1],
    ['both of the second: Gmail has no row for them, and its list is not asked for any', 6, '12 11 10 9 8', 0],
  ])('and in our list beside the email from then on, with the email still up: %s', (_, from, first, more) => {
    const w = anew(from);
    while (w.app.core.view.open === null) w.sched.advance(10);
    let lists = 0;
    let at = w.gmail.onShow;
    for (let ms = 0; ms < SOON_MS; ms += 5) {
      w.sched.advance(5);
      if (w.gmail.onShow !== at && (at = w.gmail.onShow) === 'home') lists++;
    }
    expect([rows(w), num(w.app.core.view.open), num(w.gmail.opened)]).toEqual([first, String(from - 2), String(from - 2)]);
    // (Where no row is missing Gmail's list comes on show four times all in all. A second trip for the other mail passes it once more.)
    expect(lists).toBe(4 + more);
  });

  it('after Escape they are in our list from its first frame on, on their places', () => {
    const w = anew(12);
    while (w.app.core.view.open === null) w.sched.advance(10);
    w.sched.advance(SOON_MS);
    key(w, 'Escape');
    for (let ms = 0; ms < 3000; ms += 5) {
      w.sched.advance(5);
      expect(rows(w).split(' ').slice(0, 5).join(' '), `at ${ms}`).toBe('12 11 10 9 8');
    }
    expect(w.app.core.view.open).toBeNull();
  });

  it('with our list on show and no email up they are in it soon after Gmail was told', () => {
    const w = anew(12, 'the list');
    let told = 0;
    for (let ms = 0; ms < 40_000 && !rows(w).startsWith('12 11 '); ms += 5) {
      w.sched.advance(5);
      if (did(w).split(', ').length === 2) told ||= ms;
      if (told) expect(ms - told, 'since Gmail was told').toBeLessThan(15_000);
    }
    expect([rows(w).split(' ').slice(0, 5).join(' '), inbox(w), noted(w)]).toEqual(['12 11 10 9 8', ALL, 0]);
  });
});
