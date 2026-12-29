/** Gmail opens the last email of its split pane again by itself, on the page made for tests: when, and that it is read by that (paneAgain.ts says where each was seen). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import { pressKey } from '../engine/press';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { gmailLongId, NO_QUIRKS } from './page';
import { TestPage } from './testPage';

const t = (n: number): string => 'thread-f:' + n;

/** Email 3 was opened with a click in the split layout, and closed or not. It is unread again. */
function tab(closed: boolean, seed = 1, on = true) {
  const sched = new Sched();
  const page = new TestPage(sched, rng(seed), { ...NO_QUIRKS, bySelf: 0 }, DEFAULT_GROUPING);
  Object.assign(page, { split: true, keys: true });
  page.paneAgain.on = on;
  for (const n of [4, 3, 2, 1]) {
    page.box.set(t(n), mail(t(n)));
    page.order.push(t(n));
  }
  page.start();
  sched.drain();
  const row = (n: number): Element => page.doc.querySelector(`div[role="main"] tr.zA:has([data-thread-id="#${t(n)}"])`)!;
  const mouse = (el: Element, ...types: string[]): void => types.forEach((type) => el.dispatchEvent(new (page.doc.defaultView!.MouseEvent)(type, { bubbles: true, cancelable: true }) as unknown as Event));
  const up = (): string | null => page.doc.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') ?? null;
  /** How long until it is up again, ms. Null: it is not. */
  const again = (): number | null => {
    for (let ms = 0; ms <= 5000; ms++, sched.advance(1)) if (up() === t(3)) return ms;
    return null;
  };
  mouse(row(3).querySelector('[data-thread-id]')!, 'click');
  sched.advance(1000);
  expect(up()).toBe(t(3));
  if (closed) pressKey(page.doc, 'u');
  sched.advance(1000);
  expect(up()).toBe(closed && on ? null : t(3));
  page.box.set(t(3), { ...page.box.get(t(3))!, unread: true });
  return { page, sched, row, mouse, up, again, tick: (n: number) => mouse(row(n).querySelector('.oZ-jc')!, 'click'), unread: () => page.box.get(t(3))!.unread, refresh: () => page.doc.querySelector<HTMLElement>('div[role="main"] [act="20"]')!.closest<HTMLElement>('.G-Ni')!.style.display !== 'none' };
}

describe('an email that was closed in the pane', () => {
  it('is there again 0.1 to 0.9s after the last tick went, and read', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = tab(true, seed);
      s.tick(2);
      s.tick(1);
      s.sched.advance(2000);
      s.tick(2);
      s.sched.advance(2000);
      expect([s.up(), s.unread(), s.refresh()]).toEqual([null, true, false]);
      s.tick(1);
      expect(s.refresh()).toBe(true);
      const ms = s.again()!;
      expect(ms >= 100 && ms <= 1000, `${ms} ms`).toBe(true);
      // The toolbar is about it, and has no Refresh.
      expect([s.unread(), s.page.paneAgain.opened, s.refresh()]).toEqual([false, [t(3)], false]);
    }
  });

  it('is there at once with a right click on a row, whose tick stays', () => {
    const s = tab(true);
    s.mouse(s.row(2), 'contextmenu');
    expect(s.again()).toBeLessThan(100);
    expect(s.row(2).classList.contains('x7')).toBe(true);
  });

  it('is there once its own row has left the list, with no tick ever, and not when another one leaves', () => {
    for (const [n, back] of [[2, false], [3, true]] as const) {
      const s = tab(true);
      s.mouse(s.row(n).querySelector('li.brq')!, 'click');
      expect(s.again() !== null).toBe(back);
    }
  });

  it('does not come back with the list', () => {
    const s = tab(true);
    s.page.visit('inbox/' + gmailLongId(t(1)));
    s.sched.advance(4000);
    s.page.visit('inbox');
    expect(s.again()).toBe(null);
  });
});

it('an email that was left open is gone from the page with its list, and there again and read once that is back', () => {
  const s = tab(false);
  s.page.visit('inbox/' + gmailLongId(t(1)));
  s.sched.advance(4000);
  expect([s.up(), s.page.doc.querySelectorAll('h2.hP').length, s.unread()]).toEqual([t(1), 1, true]);
  s.page.visit('inbox');
  expect(s.again()).not.toBe(null);
  expect([s.unread(), s.page.paneAgain.opened]).toEqual([false, [t(3)]]);
});

it('a page no scene has asked for it does none of that', () => {
  const s = tab(false, 1, false);
  s.tick(2);
  s.tick(2);
  s.sched.advance(3000);
  expect([s.page.paneAgain.opened, s.unread()]).toEqual([[], true]);
});
