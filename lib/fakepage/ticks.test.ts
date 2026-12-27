/**
 * Ticked rows on the page made for tests, with nobody but the user at it:
 * what real Gmail was seen to do (2026-12-24, plain Gmail), in the times
 * measured there. The engine's scenes rest on this.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { Facts } from '../core/types';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { NO_QUIRKS } from './page';
import { TestPage } from './testPage';

const t = (n: number): string => 'thread-f:' + n;
const READ = { unread: false };

function gmail(mails: readonly Facts[], seed: number, split = false) {
  const sched = new Sched();
  const page = new TestPage(sched, rng(seed), { ...NO_QUIRKS, bySelf: 0 }, DEFAULT_GROUPING);
  page.split = split;
  for (const f of mails) {
    page.box.set(f.id, f);
    page.order.push(f.id);
  }
  page.start();
  sched.drain();
  const fire = (el: Element, ...types: string[]): void => {
    for (const type of types) el.dispatchEvent(new (el.ownerDocument.defaultView!.MouseEvent)(type, { bubbles: true }));
  };
  const button = (act: number): HTMLElement => page.doc.querySelector<HTMLElement>(`div[role="main"] [act="${act}"]`)!;
  const group = (act: number): HTMLElement => button(act).closest<HTMLElement>('.G-Ni')!;
  return {
    page,
    sched,
    row: (n: number) => page.rowEl(t(n)),
    tick: (n: number) => fire(page.rowEl(t(n))!.querySelector('td.oZ-x3 > div.oZ-jc.T-Jo[role="checkbox"]')!, 'click'),
    open: (n: number) => fire(page.rowEl(t(n))!.querySelector('.bog')!, 'click'),
    press: (act: number) => fire(button(act), 'mousedown', 'mouseup'),
    undo: () => fire(page.doc.querySelector('.b8.UC.bAp #link_undo')!, 'click'),
    /** The buttons of the toolbar that are on show. */
    bar: () => [20, 7, 1, 2].filter((a) => group(a).style.display !== 'none' && button(a).style.display !== 'none').join(' '),
    /** The groups of the toolbar that are on show. */
    groups: () => [20, 7, 1, 2].filter((a) => group(a).style.display !== 'none').join(' '),
    ticks: () => page.ticks().map((id) => id.slice(9)).join(' '),
    said: () => (page.doc.querySelector('.b8.UC.bAp .vh')?.textContent ?? '').replace(/\u00a0+/g, ' '),
  };
}

describe('ticked rows on the page made for tests', () => {
  it('a click on the box ticks the row within the click, and unticks it; Refresh goes with the first tick and is back with the last untick', () => {
    const g = gmail([mail(t(2)), mail(t(1))], 1);
    const says = () => [g.row(2)!.classList.contains('x7'), g.row(2)!.querySelector('.oZ-jc')!.classList.contains('T-Jo-Jp'), g.row(2)!.querySelector('.oZ-jc')!.getAttribute('aria-checked')];
    expect([says(), g.groups()]).toEqual([[false, false, 'false'], '20']);
    g.tick(2);
    expect([says(), g.groups()]).toEqual([[true, true, 'true'], '7 1 2']);
    g.tick(1);
    g.tick(2);
    expect([says(), g.groups()]).toEqual([[false, false, 'false'], '7 1 2']);
    g.tick(1);
    expect(g.groups()).toBe('20');
  });

  it('a press on Snooze right behind the tick of a second row brings no menu, one behind the first does, and so does a later one', () => {
    const comes = (g: ReturnType<typeof gmail>, after: number): boolean => {
      g.sched.advance(after);
      g.press(290);
      g.sched.advance(60);
      return [...g.page.doc.querySelectorAll<HTMLElement>('body > .brx')].some((m) => m.style.display !== 'none');
    };
    const says = [15, 100].map((ms) => {
      const one = gmail([mail(t(2)), mail(t(1))], 1);
      one.tick(2);
      const two = gmail([mail(t(2)), mail(t(1))], 1);
      two.tick(2);
      two.tick(1);
      return [comes(one, ms), comes(two, ms)];
    });
    expect(says).toEqual([[true, false], [true, true]]);
  });

  it('for a moment after several rows were ticked its buttons say that they cannot be pressed, and a press on them is lost: some of them, or all, or none', () => {
    for (const greys of ['none', 'menus', 'all'] as const) {
      const g = gmail([mail(t(4)), mail(t(3)), mail(t(2)), mail(t(1))], 1);
      g.page.greys = greys;
      const says = () => [7, 1, 290].filter((a) => g.page.doc.querySelector(`div[role="main"] [act="${a}"]`)!.getAttribute('aria-disabled') === 'true').join(' ');
      const off = greys === 'all' ? '7 1 290' : greys === 'menus' ? '290' : '';
      g.tick(4);
      g.sched.advance(200);
      expect(says()).toBe('');
      // (The first time after a load it is over sooner.)
      for (const [n, least, most] of [[3, 20, 60], [2, 85, 111]] as const) {
        g.tick(n);
        g.sched.advance(12);
        expect([greys, says()]).toEqual([greys, off]);
        g.sched.advance(least - 13);
        expect(says()).toBe(off);
        g.press(7);
        if (greys === 'all') expect(g.page.did).toEqual([]);
        else break;
        g.sched.advance(most - least + 1);
        expect(says()).toBe('');
      }
      if (greys === 'all') g.press(7);
      expect(g.page.did.length).toBe(1);
    }
  });

  it('of Mark as read and Mark as unread the one that applies is on show, some 50ms after the ticks changed, and both for a moment at the first tick', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const g = gmail([mail(t(4), [], READ), mail(t(3), [], READ), mail(t(2)), mail(t(1))], seed);
      g.tick(4);
      expect(g.bar()).toBe('7 1 2');
      g.sched.advance(31);
      expect([g.bar(), g.groups()]).toEqual(['7 2', '7 1 2']);
      g.tick(3);
      g.sched.advance(100);
      expect(g.bar()).toBe('7 2');
      // Read and unread mixed.
      g.tick(2);
      g.sched.advance(46);
      expect(g.bar()).toBe('7 2');
      g.sched.advance(15);
      expect(g.bar()).toBe('7 1');
      // Unread alone, then read alone again.
      g.tick(4);
      g.tick(3);
      g.sched.advance(100);
      expect(g.bar()).toBe('7 1');
      g.tick(2);
      expect(g.bar()).toBe('20');
      g.tick(4);
      expect(g.bar()).toBe('7 1');
      g.sched.advance(61);
      expect(g.bar()).toBe('7 2');
    }
  });

  it('a button that is hidden itself does nothing', () => {
    const g = gmail([mail(t(2)), mail(t(1))], 1);
    g.tick(2);
    g.sched.advance(100);
    g.press(2);
    expect([g.page.did, g.page.outOfSight]).toEqual([[], ["the toolbar's button 2"]]);
  });

  it('marked unread, the rows stay ticked, and Undo makes them read again with the ticks as they are', () => {
    for (const untick of [false, true]) {
      const g = gmail([mail(t(3), [], READ), mail(t(2), [], READ), mail(t(1), [], READ)], 3);
      const unread = () => [3, 2, 1].filter((n) => g.row(n)!.classList.contains('zE')).join(' ');
      g.tick(3);
      g.tick(2);
      g.sched.advance(100);
      g.press(2);
      g.sched.advance(2000);
      expect([unread(), g.ticks(), g.said(), g.bar()]).toEqual(['3 2', '3 2', '2 conversations marked as unread. Undo', '7 1']);
      if (untick) for (const n of [3, 2]) g.tick(n);
      g.undo();
      g.sched.advance(400);
      expect([unread(), g.ticks(), g.said()]).toEqual(['', untick ? '' : '3 2', 'Action undone.']);
      expect(g.page.noticesShown).toBe(2);
    }
  });

  it('archived, the rows leave, and Undo brings them back at their places: ticked one time, not ticked another', () => {
    const came = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const g = gmail([mail(t(4)), mail(t(3)), mail(t(2)), mail(t(1))], seed);
      g.tick(3);
      g.tick(2);
      g.sched.advance(100);
      g.press(7);
      g.sched.advance(2000);
      expect([g.row(3), g.row(2), g.said(), g.groups()]).toEqual([undefined, undefined, '2 conversations archived. Undo', '20']);
      expect(g.page.doc.querySelector('.b8.UC.bAp .vh > span.aT > span.bAo > #link_undo')).not.toBeNull();
      g.undo();
      g.sched.advance(400);
      const rows = [...g.page.doc.querySelectorAll('div[role="main"] tr.zA [data-thread-id]')].map((e) => e.getAttribute('data-thread-id')!.slice(10));
      expect(rows.join(' ')).toBe('4 3 2 1');
      came.add(g.ticks());
      expect(g.groups()).toBe(g.ticks() ? '7 1 2' : '20');
    }
    expect([...came].sort()).toEqual(['', '3 2']);
  });

  it('in the split layout a click on a row that opens its email takes the ticks off, and rows ticked after that stay ticked', () => {
    const g = gmail([mail(t(3)), mail(t(2)), mail(t(1))], 1, true);
    g.tick(3);
    g.tick(2);
    g.sched.advance(100);
    g.open(1);
    expect(g.ticks()).toBe('');
    g.sched.advance(200);
    expect(g.page.doc.querySelector('.Nu.S3 h2.hP')?.getAttribute('data-thread-perm-id')).toBe(t(1));
    g.tick(3);
    g.sched.advance(200);
    expect(g.ticks()).toBe('3');
  });
});
