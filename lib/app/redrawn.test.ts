/**
 * Mail archived on the phone is out of our list as soon as a search of ours has said
 * so. Gmail's own list does not know of it until it is loaded afresh, and 0.9 s after
 * a change of a label Gmail draws that list anew, row for row, saying what it said. That
 * is no news: the mail is not to be back in our list by it. (Seed "272,paged".)
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, Op } from '../core/types';
import { appWorld, type AppWorld } from '../fakepage/world';
import { PANEL_ID } from '../engine/column';
import { readersButton } from '../fakepage/hands';
import { KEY } from '../widgets/panel';
import { mail } from '../sim/world';

const t = (n: number): string => 'thread-f:' + n;
const GONE = t(28);
let w: AppWorld;
afterEach(() => w.dispose());
const until = (so: () => boolean, most = 120_000): void => {
  const from = w.sched.now;
  while (!so()) {
    if (w.sched.now - from > most) throw new Error('that never came to be');
    w.sched.advance(10);
  }
};
const press = (key: string): void => {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) (doc.activeElement ?? doc.body).dispatchEvent(new doc.defaultView!.KeyboardEvent(type, { key, bubbles: true, cancelable: true }) as unknown as Event);
};
const click = (key: string): void => {
  const row = [...w.gmail.doc.getElementById(PANEL_ID)!.shadowRoot!.querySelectorAll(`[${KEY}]`)].find((r) => r.getAttribute(KEY) === key)!;
  row.dispatchEvent(new w.gmail.doc.defaultView!.MouseEvent('click', { bubbles: true, cancelable: true }) as unknown as Event);
};
const ours = (): boolean => w.app.core.rows('inbox').includes(GONE);
/** From when to when (ms after now) our inbox has the mail that Gmail does not have in its inbox. */
function back(ms: number): string {
  const spans: string[] = [];
  let since: number | null = null;
  for (let at = 0; at <= ms; at += 20) {
    if (ours() && since === null) since = at;
    if (!ours() && since !== null) spans.push(`${since}-${at}`), (since = null);
    w.sched.advance(20);
  }
  if (since !== null) spans.push(`${since}-the end`);
  return spans.join(', ') || 'never';
}
/**
 * Archived on the phone, and "View all" of its bundle, asked for `after` ms later, has told us. `here`: archived here
 * as well while that is on its way. Then the bundle is on screen again.
 */
function toldBySearch(o: { seed?: number; here?: boolean; bySelf?: number; after?: number; divided?: 'tabs'; ahead?: false } = {}): void {
  const mails: Facts[] = Array.from({ length: 30 }, (_, i) => mail(t(30 - i), (30 - i) % 2 ? ['Club'] : ['Work'], { unread: false }));
  w = appWorld(mails, { seed: o.seed ?? 1, page: 10, quirks: { bySelf: o.bySelf ?? 0 }, settings: { pinned: ['Work'] }, ...(o.divided ? { divided: o.divided } : {}), ...(o.ahead === false ? { ahead: false as const } : {}) });
  until(() => w.app.core.readThrough && w.app.runner.idle());
  click('label:Work');
  w.sched.advance(3000);
  w.gmail.elsewhere(GONE, { type: 'archive' });
  w.sched.advance(o.after ?? 0);
  w.app.core.viewAll();
  if (o.here) w.sched.advance(300), w.app.core.actOn([GONE], { type: 'archive' });
  until(() => w.app.core.facts(GONE)?.inbox === false && w.app.runner.idle());
  w.app.core.viewAll();
}
const LABEL = { type: 'label', label: 'Club', on: true } as const;

describe('mail archived on the phone, of which a search has told us', () => {
  it.each([
    ['', {}],
    [', archived here too', { here: true }],
    [', in an inbox with tabs', { divided: 'tabs' as const }],
  ])('stays away as Gmail draws its list anew after a change of a label%s', (_, o) => {
    toldBySearch(o);
    w.sched.advance(1500);
    w.app.core.actOn([t(30)], LABEL);
    expect(back(150_000)).toBe('never');
  });

  it('is back at once with a new message in it', () => {
    toldBySearch({ ahead: false });
    w.sched.advance(1500);
    w.gmail.bump(GONE);
    w.gmail.catchUp();
    w.sched.advance(300);
    expect(ours()).toBe(true);
  });

  it.each([[true, 'another preview'], [false, null]])('is back: %s, where Gmail draws its row anew with %s in it', (is, text) => {
    toldBySearch({ ahead: false });
    w.sched.advance(1500);
    const preview = w.gmail.rowEl(GONE)!.querySelector('.y2')!.textContent!.replace(' - ', '');
    w.gmail.reword(GONE, text ?? preview, true);
    w.sched.advance(300);
    expect(ours()).toBe(is);
  });
});

/** An inbox of three pages, settled. */
function inbox(): void {
  w = appWorld(Array.from({ length: 30 }, (_, i) => mail(t(30 - i), ['Work'], { unread: false })), { page: 10, quirks: { bySelf: 0 }, settings: { pinned: ['Work'] } });
  // (Gmail is on its first page again, too.)
  until(() => w.app.core.readThrough && w.app.runner.idle() && !!w.gmail.rowEl(GONE));
}
const mouse = (el: Element | null): void => {
  const { MouseEvent } = w.gmail.doc.defaultView!;
  w.gmail.byUser(() => ['mousedown', 'mouseup', 'click'].forEach((type) => el!.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event)));
};

describe('what is brought back on this tab is in our list at once, also with a label put on other mail right after', () => {
  it.each<[string, () => void]>([
    ['z', () => w.app.core.undo()],
    ["Gmail's own Undo", () => {
      until(() => !!w.gmail.doc.getElementById('link_undo'), 5000);
      mouse(w.gmail.doc.getElementById('link_undo'));
    }],
    ["Gmail's own Move to Inbox", () => {
      w.app.core.viewAll();
      w.sched.advance(3000);
      w.app.core.open(GONE);
      w.sched.advance(4000);
      mouse(readersButton(w.gmail, '8'));
    }],
  ])('%s', (_, back) => {
    inbox();
    w.app.core.show('label:Work', 'list');
    w.sched.advance(3000);
    w.app.core.actOn([GONE], { type: 'archive' });
    w.sched.advance(1500);
    expect(ours()).toBe(false);
    back();
    w.sched.advance(20);
    expect(ours()).toBe(true);
    w.app.core.actOn([t(30)], LABEL);
    for (let ms = 0; ms < 20_000; ms += 50) (w.sched.advance(50), expect(ours(), `${ms}ms after`).toBe(true));
  });
});

it.each<[string, Op, (f: Facts) => boolean]>([
  ['a star', { type: 'star', on: true }, (f) => f.starred],
  ['unread', { type: 'read', on: false }, (f) => f.unread],
  ['a label', LABEL, (f) => f.labels.includes('Club')],
])('a row that Gmail draws with something else in it is news: %s from another device', (_, op, is) => {
  inbox();
  w.gmail.elsewhere(GONE, op);
  expect(is(w.app.core.facts(GONE)!)).toBe(false);
  w.gmail.catchUp();
  w.sched.advance(300);
  expect(is(w.app.core.facts(GONE)!)).toBe(true);
});
