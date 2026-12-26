/**
 * Stars on the page made for tests, with nobody but the user at it: what
 * real Gmail was seen to do (2026-12-23, 2026-12-24), in the times measured
 * there. The engine's scenes rest on this.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { gmailLongId, NO_QUIRKS } from './page';
import { TestPage } from './testPage';

const t = (n: number): string => 'thread-f:' + n;

/** Gmail with three mails in it, the newest (3) with a star. */
function gmail(seed: number, o: { keys?: boolean; kinds?: number; marksFirst?: boolean } = {}) {
  const sched = new Sched();
  const page = new TestPage(sched, rng(seed), { ...NO_QUIRKS, bySelf: 0 }, DEFAULT_GROUPING);
  page.keys = !!o.keys;
  page.kinds = o.kinds ?? 1;
  page.marksFirst = !!o.marksFirst;
  for (const n of [3, 2, 1]) {
    page.box.set(t(n), mail(t(n), [], { starred: n === 3 }));
    page.order.push(t(n));
  }
  page.start();
  sched.drain();
  const el = (n: number): HTMLElement => page.rowEl(t(n))!.querySelector<HTMLElement>('td.apU span.T-KT')!;
  const click = (at: Element): void => void at.dispatchEvent(new (at.ownerDocument.defaultView!.MouseEvent)('click', { bubbles: true }));
  return {
    page,
    sched,
    /** How the star of a row looks, and what it is called. */
    star: (n: number): string => `${el(n).className}, ${el(n).getAttribute('aria-label')}`,
    click: (n: number) => click(el(n)),
    tick: (n: number) => click(page.rowEl(t(n))!.querySelector('.oZ-jc')!),
    cursor: (): string => [3, 2, 1].filter((n) => page.rowEl(t(n))?.classList.contains('btb')).join(' '),
    archive: (n: number) => click(page.rowEl(t(n))!.querySelector('li.bqX.brq')!),
    s(numbers: readonly number[] = [83, 115, 83]): void {
      ['keydown', 'keypress', 'keyup'].forEach((type, i) => page.doc.body.dispatchEvent(new (page.doc.defaultView!.KeyboardEvent)(type, { key: 's', keyCode: numbers[i], bubbles: true } as KeyboardEventInit)));
    },
    starred: (): string => [3, 2, 1].filter((n) => page.box.get(t(n))!.starred).join(' '),
    notice: (): boolean => !!page.doc.querySelector('.b8.UC.bAp'),
  };
}

const NONE = 'aXw T-KT, Not starred';
const YELLOW = 'T-KT T-KT-Jp, Starred';
const BLUE = `T-KT fake-blue-star, Starred with "blue-star"`;

describe('stars on the page made for tests', () => {
  it('one click puts the yellow star on, or takes it off: the row shows it within 0.3s, calls it by its new name within 2.1s more, and there is no notice', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const g = gmail(seed);
      expect([g.star(3), g.star(2)]).toEqual([YELLOW, NONE]);
      g.click(2);
      g.click(3);
      expect([g.star(3), g.star(2), g.starred()], `seed ${seed}`).toEqual([YELLOW, NONE, '2']);
      g.sched.advance(300);
      expect([g.star(3), g.star(2)], `seed ${seed}`).toEqual(['aXw T-KT, Starred', 'T-KT T-KT-Jp, Not starred']);
      g.sched.advance(2_100);
      expect([g.star(3), g.star(2), g.notice(), g.page.opened], `seed ${seed}`).toEqual([NONE, YELLOW, false, null]);
      g.page.dispose();
    }
  });

  it('with several kinds of star a click brings the next one, round and round, and never none', () => {
    const g = gmail(1, { kinds: 3 });
    const seen: string[] = [];
    for (let i = 0; i < 14; i++) {
      g.click(3);
      g.sched.drain();
      seen.push(g.star(3));
    }
    const round = [BLUE, `T-KT xg, Starred with "red-bang"`, YELLOW];
    expect(seen).toEqual(Array.from({ length: 14 }, (_, i) => round[i % 3]));
    // On a row with none it puts the yellow one on.
    g.click(2);
    g.sched.drain();
    expect(g.star(2)).toBe(YELLOW);
    g.page.dispose();
  });

  it("Gmail's key s takes a star of any kind off, or puts one on, in the row of its cursor, which a click on a row's box brings there; ticked rows go before it", () => {
    const g = gmail(1, { keys: true, kinds: 3 });
    g.page.sKey = 'off';
    g.click(3);
    g.sched.drain();
    expect([g.star(3), g.cursor()]).toEqual([BLUE, '']);
    // No cursor yet: the key is about nothing.
    g.s();
    g.sched.drain();
    expect(g.starred()).toBe('3');
    g.tick(3);
    g.tick(3);
    g.sched.advance(50);
    expect([g.cursor(), g.page.ticks()]).toEqual(['3', []]);
    g.s();
    g.sched.advance(300);
    expect([g.star(3), g.cursor(), g.starred()]).toEqual([`aXw T-KT, Starred with "blue-star"`, '3', '']);
    g.s();
    g.sched.drain();
    expect(g.star(3)).toBe(YELLOW);
    // With rows ticked it is about those: where one of them has none, all of them get one.
    g.tick(3);
    g.tick(2);
    g.s();
    g.sched.drain();
    expect(g.starred()).toBe('3 2');
    g.s();
    g.sched.drain();
    expect(g.starred()).toBe('');
    g.page.dispose();
  });

  it('with several kinds of star that key brings the next one: after the last kind there is none, or, where Gmail goes by the time, none only for a star that has stood for a while', () => {
    for (const sKey of ['round', 'soon'] as const) {
      const g = gmail(1, { keys: true, kinds: 3 });
      g.page.sKey = sKey;
      g.click(2);
      g.tick(2);
      g.tick(2);
      g.sched.advance(350);
      const seen: string[] = [];
      for (let i = 0; i < 4; i++) {
        g.s();
        g.sched.advance(350);
        seen.push(g.star(2).split(',')[0]!);
      }
      const [yellow, blue, red, none] = ['T-KT T-KT-Jp', 'T-KT fake-blue-star', 'T-KT xg', 'aXw T-KT'];
      expect([seen, g.starred()]).toEqual(sKey === 'round' ? [[blue, red, none, yellow], '3 2'] : [[blue, red, yellow, blue], '3 2']);
      g.sched.advance(6_000);
      g.s();
      g.sched.drain();
      expect([g.star(2), g.starred(), g.notice()], sKey).toEqual(sKey === 'round' ? [BLUE, '3 2', false] : [NONE, '3', false]);
      // One mail starred long ago, and its key about ticked rows: each goes on by itself.
      g.tick(3);
      g.s();
      g.sched.drain();
      expect(g.star(3), sKey).toBe(sKey === 'round' ? BLUE : NONE);
      g.page.dispose();
    }
  });

  it('so it does with an email up in the reader', () => {
    const g = gmail(1, { keys: true, kinds: 2 });
    g.page.visit('inbox/' + gmailLongId(t(3)));
    g.sched.drain();
    const head = (): string => g.page.doc.querySelector('[role="main"] .adn .T-KT')!.className;
    g.s();
    expect([head(), g.starred()]).toEqual(['T-KT fake-blue-star', '3']);
    g.sched.advance(210);
    expect(g.page.homeRow(t(3))!.querySelector('.T-KT')!.className).toBe('T-KT fake-blue-star');
    g.s();
    expect([head(), g.starred()]).toEqual(['aXw T-KT', '']);
    g.page.dispose();
  });

  it('that key does nothing where the keys are turned off (and no cursor shows then), nor when its events do not have the numbers the browser gives them', () => {
    const off = gmail(1);
    off.tick(3);
    off.tick(3);
    off.sched.drain();
    expect(off.cursor()).toBe('');
    off.s();
    off.sched.drain();
    expect(off.starred()).toBe('3');
    off.page.dispose();
    for (const numbers of [[0, 0, 0], [83, 83, 83], [115, 115, 115]]) {
      const g = gmail(1, { keys: true });
      g.tick(3);
      g.tick(3);
      g.sched.drain();
      g.s(numbers);
      g.sched.drain();
      expect(g.starred(), String(numbers)).toBe('3');
      g.page.dispose();
    }
  });

  it("where Gmail's cursor is there by itself it is on the first row, goes on to the row below as its own leaves, and from the last row to the one above", () => {
    const g = gmail(1, { keys: true, marksFirst: true });
    expect(g.cursor()).toBe('3');
    g.archive(3);
    g.sched.drain();
    expect(g.cursor()).toBe('2');
    g.tick(1);
    g.tick(1);
    g.sched.drain();
    expect(g.cursor()).toBe('1');
    g.archive(1);
    g.sched.drain();
    expect(g.cursor()).toBe('2');
    g.page.dispose();
  });

  it("with an email up in the reader s is about that one: its head shows it at once, its row in the list out of sight 0.15-0.21s later, and there is no notice", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const g = gmail(seed, { keys: true });
      g.page.visit('inbox/' + gmailLongId(t(2)));
      g.sched.drain();
      const head = (): string => g.page.doc.querySelector('[role="main"] .adn .T-KT')!.className;
      const row = (): string => g.page.homeRow(t(2))!.querySelector('.T-KT')!.className;
      expect([g.page.opened, head(), row()], `seed ${seed}`).toEqual([t(2), 'aXw T-KT', 'aXw T-KT']);
      g.s();
      expect([head(), row(), g.starred()], `seed ${seed}`).toEqual(['T-KT T-KT-Jp', 'aXw T-KT', '3 2']);
      g.sched.advance(149);
      expect(row(), `seed ${seed}`).toBe('aXw T-KT');
      g.sched.advance(61);
      expect(row(), `seed ${seed}`).toBe('T-KT T-KT-Jp');
      g.s();
      g.sched.drain();
      expect([head(), row(), g.starred(), g.notice(), g.page.opened], `seed ${seed}`).toEqual(['aXw T-KT', 'aXw T-KT', '3', false, t(2)]);
      g.page.dispose();
    }
  });

  it('a star taken off in the reader and put back on in the list, as soon as that is there, is on in the row too', () => {
    // (In some of the runs before the row was drawn anew for the first of the two, in some after it.)
    for (let seed = 1; seed <= 10; seed++) {
      const g = gmail(seed, { keys: true });
      g.page.visit('inbox/' + gmailLongId(t(3)));
      g.sched.drain();
      g.s();
      g.sched.advance(300);
      g.page.visit('inbox');
      for (let ms = 0; g.page.onShow !== 'home'; ms += 5) g.sched.advance(5);
      expect([g.star(3).split(',')[0], g.starred()], `seed ${seed}`).toEqual(['aXw T-KT', '']);
      g.click(3);
      g.sched.advance(600);
      expect([g.star(3).split(',')[0], g.starred()], `seed ${seed}`).toEqual(['T-KT T-KT-Jp', '3']);
      g.page.dispose();
    }
  });

  it('a star taken off in the reader while it goes off and on again by itself in the row stays off there', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const g = gmail(seed, { keys: true });
      g.click(2);
      g.page.visit('inbox/' + gmailLongId(t(2)));
      g.sched.advance(2_110);
      const row = (): string => g.page.homeRow(t(2))!.querySelector('.T-KT')!.className;
      expect([g.page.opened, row(), g.starred()], `seed ${seed}`).toEqual([t(2), 'aXw T-KT', '3 2']);
      g.s();
      g.sched.drain();
      expect([row(), g.starred()], `seed ${seed}`).toEqual(['aXw T-KT', '3']);
      g.page.dispose();
    }
  });

  it('in the reader a click on the star does what it does on a row, and the key nothing where the keys are turned off', () => {
    const g = gmail(1, { kinds: 3 });
    g.page.visit('inbox/' + gmailLongId(t(2)));
    g.sched.drain();
    const star = g.page.doc.querySelector('[role="main"] .adn .T-KT')!;
    g.s();
    expect(g.starred()).toBe('3');
    const seen = [1, 2, 3, 4].map(() => {
      star.dispatchEvent(new (g.page.doc.defaultView!.MouseEvent)('click', { bubbles: true }));
      return star.className;
    });
    expect(seen).toEqual(['T-KT T-KT-Jp', 'T-KT fake-blue-star', 'T-KT xg', 'T-KT T-KT-Jp']);
    g.page.kinds = 1;
    star.dispatchEvent(new (g.page.doc.defaultView!.MouseEvent)('click', { bubbles: true }));
    expect([star.className, g.starred(), g.page.outOfSight]).toEqual(['aXw T-KT', '3', []]);
    g.page.dispose();
  });

  it('a conversation of several messages has a star as long as any of them has one', () => {
    const g = gmail(1, { keys: true });
    g.page.messages.set(t(3), [true, false, false]);
    g.page.visit('inbox/' + gmailLongId(t(3)));
    g.sched.drain();
    const heads = (): string => [...g.page.doc.querySelectorAll('[role="main"] .adn .T-KT')].map((x) => (x.classList.contains('aXw') ? '-' : '*')).join('');
    expect(heads()).toBe('*--');
    g.s();
    expect([heads(), g.starred()]).toEqual(['*-*', '3']);
    g.page.doc.querySelector('[role="main"] .adn .T-KT')!.dispatchEvent(new (g.page.doc.defaultView!.MouseEvent)('click', { bubbles: true }));
    expect([heads(), g.starred()]).toEqual(['--*', '3']);
    g.s();
    expect([heads(), g.starred()]).toEqual(['---', '']);
    g.page.dispose();
  });
});
