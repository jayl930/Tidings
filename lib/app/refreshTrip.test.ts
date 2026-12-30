/**
 * Refresh with an email up: the first page of the inbox is had behind it at
 * once (the head of lib/core/runner.ts), and the email stays to be seen.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { PART } from '../engine/bar';
import { STILL_ID } from '../engine/emailStill';
import { QUIET_MS } from '../engine/quiet';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: ThreadId | null): string => (id === null ? '-' : id.replace('thread-f:', ''));
const FRAME = 16;
/** Gmail draws the new row, and so much later at the most its "Loading…" goes, which says that this was all, ms. */
const CONFIRMED = 300;
const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

/** Twelve mails on three pages, the 11th up beside our list for a while, and one that came in since, which nothing has told of. */
function reading(o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(Array.from({ length: 12 }, (_, i) => mail(t(12 - i))), { split: true, page: 5, ...o, quirks: { bySelf: 0, ...o.quirks } });
  worlds.push(w);
  w.sched.advance(30_000);
  w.app.core.open(t(11));
  w.sched.advance(4000);
  w.gmail.arrive(mail(t(13)));
  expect([num(w.gmail.opened), first(w)]).toEqual(['11', '12']);
  return w;
}
const doc = (w: AppWorld): Document => w.gmail.doc;
const first = (w: AppWorld): string => num(w.app.core.rows('inbox')[0] ?? null);
const band = (w: AppWorld): HTMLElement => doc(w).querySelector<HTMLElement>('#tidings-list .tidings-band')!;
const sign = (w: AppWorld): boolean => band(w).querySelector('[data-tidings-busy]') !== null;
const row = (w: AppWorld, n: number): HTMLElement => doc(w).querySelector<HTMLElement>(`#tidings-list [data-tidings-row="${t(n)}"]`)!;
/** What there is of the email under the mouse: on a trip that is its picture. */
const email = (w: AppWorld): HTMLElement => doc(w).getElementById(STILL_ID) ?? doc(w).querySelector<HTMLElement>('div.nH.bkK > div.nH')!;
let hand = 0;
function mouse(w: AppWorld, el: Element, ...types: string[]): void {
  hand++;
  for (const type of types) el.dispatchEvent(new (doc(w).defaultView!.MouseEvent)(type, { bubbles: true, cancelable: true, screenX: hand, screenY: hand }) as unknown as Event);
}
const press = (w: AppWorld): void => mouse(w, band(w).querySelector(`[${PART}="refresh"]`)!, 'mousemove', 'mousedown', 'mouseup', 'click');
function key(w: AppWorld, k: string): void {
  for (const type of ['keydown', 'keyup']) doc(w).body.dispatchEvent(new (doc(w).defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
/** What there is to be seen in the next `ms`, frame by frame: which emails, how often Gmail left its reader, after how long the new mail was there and the sign gone, and to which pages Gmail was sent. */
function watch(w: AppWorld, ms: number, each: (at: number) => void = () => {}): { sees: string; left: number; came: number; over: number; pages: string } {
  const sees: string[] = [];
  const pages = new Set<string>();
  const { tab } = w.gmail;
  const go = tab.go.bind(tab);
  tab.go = (hash, ...how) => {
    // (Also where it is called back from there at once.)
    if (/^(inbox\/p|search)/.test(hash)) pages.add(hash.startsWith('search') ? `search${/\/p\d+$/.exec(hash)?.[0] ?? ''}` : hash);
    go(hash, ...how);
  };
  let [left, came, over, was] = [0, -1, -1, w.gmail.opened];
  for (let at = 0; at < ms; at += FRAME) {
    each(at);
    w.sched.advance(FRAME);
    const still = doc(w).getElementById(STILL_ID);
    const up = still ? num(w.app.core.rows('inbox').find((id) => still.textContent!.includes(w.gmail.box.get(id)!.subject)) ?? null) : num(w.app.engine.showing());
    if (sees.at(-1) !== up) sees.push(up);
    if (was !== null && w.gmail.opened === null) left++;
    was = w.gmail.opened;
    if (came < 0 && first(w) === '13') came = at;
    if (over < 0 && !sign(w)) over = at;
  }
  tab.go = go;
  return { sees: sees.join(' '), left, came, over, pages: [...pages].join(' ') };
}

describe('Refresh with an email up', () => {
  it('brings the new mail at once, by one trip to the first page, and the email stays to be seen, also with the hand moving on over the list', () => {
    const w = reading();
    press(w);
    expect(sign(w)).toBe(true);
    const is = watch(w, 20_000, (at) => void (at < 1000 && mouse(w, row(w, 9), 'mousemove')));
    expect(is).toEqual({ sees: '11', left: 1, came: expect.any(Number), over: expect.any(Number), pages: '' });
    // (It sets out with the press, not once it is quiet.)
    expect(is.came).toBeLessThan(QUIET_MS + 500);
    expect(is.over - is.came).toBeLessThan(CONFIRMED);
    // What else a refresh reads is not given up, and has no sign of its own.
    w.app.core.close();
    const then = watch(w, 20_000);
    expect([then.pages.includes('inbox/p2'), then.pages.includes('inbox/p3'), then.over]).toEqual([true, true, 0]);
  });

  it('the key that pressed the button may come up after that', () => {
    const w = reading();
    const button = band(w).querySelector<HTMLElement>(`[${PART}="refresh"]`)!;
    const does = (type: string): unknown => button.dispatchEvent(new (doc(w).defaultView!.KeyboardEvent)(type, { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }) as unknown as Event);
    button.focus();
    does('keydown');
    const is = watch(w, 20_000, (at) => void (at === 5 * FRAME && does('keyup')));
    expect([is.sees, is.left, is.pages]).toEqual(['11', 1, '']);
    expect(is.came).toBeLessThan(QUIET_MS + 500);
  });

  it('waits for the next quiet moment where the hand goes to the email, with its sign there all the while', () => {
    const w = reading();
    press(w);
    const is = watch(w, 20_000, (at) => void (at > 480 && at < 1500 && mouse(w, email(w), 'mousemove')));
    expect([is.sees, is.left, is.pages]).toEqual(['11', 2, '']);
    expect(is.came).toBeGreaterThan(1500 + QUIET_MS - 50);
    expect(is.over - is.came).toBeLessThan(CONFIRMED);
  });

  it('is there for the next email where the user goes on in the middle of it', () => {
    const w = reading();
    press(w);
    const is = watch(w, 20_000, (at) => void (at === 25 * FRAME && key(w, 'j')));
    expect([is.sees, is.pages, is.came > 0, sign(w)]).toEqual(['11 10', '', true, false]);
  });

  it('is made once, however often it is pressed until then', () => {
    const w = reading();
    press(w);
    const is = watch(w, 20_000, (at) => void (at === 5 * FRAME && press(w)));
    expect([is.sees, is.came > 0, sign(w)]).toEqual(['11', true, false]);
    expect(is.left).toBeLessThanOrEqual(2);
  });

  it('waits, with its sign, for as long as no picture can be made of the email', () => {
    const w = reading();
    const part = doc(w).createElement('iframe');
    doc(w).querySelector('div[role="main"] div.a3s')!.append(part);
    press(w);
    const is = watch(w, 10_000);
    expect([is.sees, is.left, is.came, is.over, sign(w)]).toEqual(['11', 0, -1, -1, true]);
    part.remove();
    // (The page is told to have changed.)
    (w.gmail as unknown as { touch(el: Node): void }).touch(doc(w).body);
    const then = watch(w, 10_000);
    expect([then.sees, then.left, then.came > 0, sign(w)]).toEqual(['11', 1, true, false]);
  });

  it('waits, with its sign, while a reply is open', () => {
    const w = reading();
    const box = doc(w).createElement('div');
    box.className = 'M9';
    box.innerHTML = '<div contenteditable="true" role="textbox"></div>';
    doc(w).querySelector('div[role="main"] div.a3s')!.parentElement!.append(box);
    (box.firstElementChild as HTMLElement).focus();
    press(w);
    const is = watch(w, 10_000);
    expect([is.sees, is.left, is.over, sign(w)]).toEqual(['11', 0, -1, true]);
    box.remove();
    (w.gmail as unknown as { touch(el: Node): void }).touch(doc(w).body);
    const then = watch(w, 10_000);
    expect([then.sees, then.left, then.came > 0, sign(w)]).toEqual(['11', 1, true, false]);
  });

  it('of an inbox in tabs the first page of its search is all that is read', () => {
    const w = reading({ divided: 'tabs' });
    press(w);
    const is = watch(w, 20_000);
    expect([is.sees, is.left, is.came > 0, is.pages, sign(w)]).toEqual(['11', 1, true, 'search', false]);
    w.app.core.close();
    expect(watch(w, 25_000).pages).toContain('/p2');
  });

  it('all of it is read, with one sign to its end, where the email is closed before that', () => {
    const w = reading();
    doc(w).querySelector('div[role="main"] div.a3s')!.append(doc(w).createElement('iframe'));
    press(w);
    watch(w, 3000);
    w.app.core.close();
    const is = watch(w, 25_000);
    expect([is.came > 0, is.pages.includes('inbox/p3'), is.over > is.came, sign(w)]).toEqual([true, true, true, false]);
  });
});
