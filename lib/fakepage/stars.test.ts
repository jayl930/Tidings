/**
 * Stars on the page made for tests, with nobody but the user at it: what
 * real Gmail was seen to do (2026-12-23 to 2026-12-26), in the times measured
 * there. The engine's scenes rest on this.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { gmailLongId, NO_QUIRKS } from './page';
import { menuItem } from './hands';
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

describe('stars on the page made for tests', () => {
  it('one click puts the yellow star on, or takes it off: the row shows it within 24 to 90ms, calls it by its new name only after 2.1s, and there is no notice', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const g = gmail(seed);
      expect([g.star(3), g.star(2)]).toEqual([YELLOW, NONE]);
      g.click(2);
      g.click(3);
      g.sched.advance(23);
      expect([g.star(3), g.star(2), g.starred()], `seed ${seed}`).toEqual([YELLOW, NONE, '2']);
      g.sched.advance(68);
      expect([g.star(3), g.star(2)], `seed ${seed}`).toEqual(['aXw T-KT, Starred', 'T-KT T-KT-Jp, Not starred']);
      g.sched.advance(1_900);
      expect([g.star(3), g.star(2)], `seed ${seed}`).toEqual(['aXw T-KT, Starred', 'T-KT T-KT-Jp, Not starred']);
      g.sched.advance(300);
      expect([g.star(3), g.star(2), g.notice(), g.page.opened], `seed ${seed}`).toEqual([NONE, YELLOW, false, null]);
      g.page.dispose();
    }
  });

  it('with several kinds a star goes on to the next one with each press, and after the last to none, for as long as the last press on it was less than 2s ago; later than that a star of any kind goes off at once. A click and the key s are the same in that', () => {
    const [yellow, blue, red, none] = ['T-KT T-KT-Jp', 'T-KT fake-blue-star', 'T-KT xg', 'aXw T-KT'];
    for (const how of ['click', 's'] as const) {
      const g = gmail(1, { keys: true, kinds: 3 });
      g.tick(2);
      g.tick(2);
      g.sched.drain();
      const press = (ms: number): string => {
        if (how === 's') g.s();
        else g.click(2);
        g.sched.advance(ms);
        return g.star(2).split(',')[0]!;
      };
      expect([0, 1, 2, 3, 4].map(() => press(100)), how).toEqual([yellow, blue, red, none, yellow]);
      // (It counts from the last press, and not from when the star was put on.)
      expect([press(1_900), press(1_900), press(100)], how).toEqual([blue, red, none]);
      expect([press(1_999), press(2_001), press(2_001), press(2_001)], how).toEqual([yellow, blue, none, yellow]);
      expect([g.starred(), g.notice()], how).toEqual(['3 2', false]);
      g.page.dispose();
    }
  });

  it('the harsher habits: the next kind however long ago the last press was, the first kind after the last one, or none at once', () => {
    const [yellow, blue, none] = ['T-KT T-KT-Jp', 'T-KT fake-blue-star', 'aXw T-KT'];
    for (const [sKey, quick, slow] of [
      ['round', [yellow, blue, none, yellow], [blue, none]],
      ['ring', [yellow, blue, yellow, blue], [none, yellow]],
      ['off', [yellow, none, yellow, none], [yellow, none]],
    ] as const) {
      const g = gmail(1, { kinds: 2 });
      g.page.sKey = sKey;
      const press = (ms: number): string => {
        g.click(2);
        g.sched.advance(ms);
        return g.star(2).split(',')[0]!;
      };
      expect(quick.map(() => press(100)), sKey).toEqual(quick);
      g.sched.advance(3_000);
      expect(slow.map(() => press(3_000)), sKey).toEqual(slow);
      g.page.dispose();
    }
  });

  it("Gmail's key s is about the row of its cursor, which a click on a row's box brings there, and about no other, whichever rows are ticked", () => {
    const g = gmail(1, { keys: true });
    // No cursor yet: the key is about nothing.
    g.s();
    g.sched.drain();
    expect([g.starred(), g.cursor()]).toEqual(['3', '']);
    for (const n of [3, 1, 2]) {
      g.tick(n);
      g.sched.advance(50);
    }
    expect([g.cursor(), g.page.ticks().length]).toEqual(['2', 3]);
    g.s();
    g.sched.advance(100);
    expect([g.starred(), g.star(3), g.star(2).split(',')[0], g.star(1)]).toEqual(['3 2', YELLOW, 'T-KT T-KT-Jp', NONE]);
    g.tick(2);
    g.s();
    g.sched.drain();
    expect([g.starred(), g.page.ticks().length]).toEqual(['3', 2]);
    g.page.dispose();
  });

  it('"Remove star" in the menu under More takes a star of any kind off the ticked rows, with a notice and its Undo; of the two entries for a star only the one that applies is on show', () => {
    const g = gmail(1, { kinds: 3 });
    g.page.box.set(t(3), { ...g.page.box.get(t(3))!, star: 'red-bang' });
    const { doc } = g.page;
    const more = (): void => ['mousedown', 'mouseup'].forEach((type) => doc.querySelector('[role="main"] .nf')!.dispatchEvent(new (doc.defaultView!.MouseEvent)(type, { bubbles: true })));
    const items = (): string => [...doc.querySelectorAll<HTMLElement>('.fake-more [jslog]')].filter((it) => / star$/.test(it.textContent!)).map((it) => `${it.textContent}${it.style.display === 'none' && it.matches('.J-N-JE[aria-hidden="true"]') ? ' (not)' : ''}`).join(', ');
    g.tick(2);
    g.sched.advance(100);
    more();
    g.sched.advance(100);
    expect(items()).toBe('Add star, Remove star (not)');
    more();
    g.tick(2);
    g.tick(3);
    g.sched.advance(100);
    more();
    g.sched.advance(100);
    expect(items()).toBe('Add star (not), Remove star');
    const item = menuItem(g.page, 'Remove star')!;
    for (const type of ['mousedown', 'mouseup']) item.dispatchEvent(new (doc.defaultView!.MouseEvent)(type, { bubbles: true }));
    g.sched.advance(87);
    expect([g.starred(), g.notice()]).toEqual(['', false]);
    g.sched.advance(250);
    expect([g.star(3).split(',')[0], g.star(2), doc.querySelector('.b8.UC.bAp .aT')!.textContent!.replace(/\s+/g, ' ')]).toEqual(['aXw T-KT', NONE, 'Conversation unstarred. Undo']);
    g.page.dispose();
  });

  it('it is the same with an email up in the reader, whose head has no mark of its own for no star', () => {
    const g = gmail(1, { keys: true, kinds: 2 });
    g.page.visit('inbox/' + gmailLongId(t(3)));
    g.sched.drain();
    const head = (): string => g.page.doc.querySelector('[role="main"] .adn .T-KT')!.className;
    g.s();
    expect([head(), g.starred()]).toEqual(['T-KT', '']);
    g.s();
    expect([head(), g.starred()]).toEqual(['T-KT byM T-KT-Jp', '3']);
    g.s();
    expect([head(), g.starred()]).toEqual(['T-KT byM fake-blue-star', '3']);
    g.sched.advance(210);
    expect(g.page.homeRow(t(3))!.querySelector('.T-KT')!.className).toBe('T-KT fake-blue-star');
    g.s();
    expect([head(), g.starred()]).toEqual(['T-KT', '']);
    // Some 2.1s after a press the head says the opposite for 43ms.
    const seen: string[] = [];
    for (let ms = 0; ms < 3_000; ms++) {
      g.sched.advance(1);
      if (head() !== seen.at(-1)) seen.push(head());
    }
    expect(seen).toEqual(['T-KT', 'T-KT byM fake-blue-star', 'T-KT']);
    g.page.dispose();
  });

  it('Add star and Remove star under More are for the email that is up as well, and the stars at the subject follow', () => {
    const g = gmail(1);
    g.page.messages.set(t(2), [false, false, false]);
    g.page.visit('inbox/' + gmailLongId(t(2)));
    g.sched.drain();
    const { doc } = g.page;
    const heads = (): string[] => [...doc.querySelectorAll('[role="main"] .adn .T-KT')].map((x) => x.className);
    const byMouse = (el: Element): void => ['mousedown', 'mouseup'].forEach((type) => el.dispatchEvent(new (doc.defaultView!.MouseEvent)(type, { bubbles: true })));
    const picks = (words: string): void => {
      byMouse(doc.querySelector('div.aeH .nf')!);
      g.sched.advance(100);
      byMouse(menuItem(g.page, words)!);
      g.sched.advance(65);
    };
    picks('Add star');
    expect([heads(), g.starred()]).toEqual([['T-KT', 'T-KT', 'T-KT byM T-KT-Jp'], '3 2']);
    g.sched.advance(3_000);
    picks('Remove star');
    expect([heads(), g.starred()]).toEqual([['T-KT', 'T-KT', 'T-KT'], '3']);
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
      expect([g.page.opened, head(), row()], `seed ${seed}`).toEqual([t(2), 'T-KT', 'aXw T-KT']);
      g.s();
      expect([head(), row(), g.starred()], `seed ${seed}`).toEqual(['T-KT byM T-KT-Jp', 'aXw T-KT', '3 2']);
      g.sched.advance(149);
      expect(row(), `seed ${seed}`).toBe('aXw T-KT');
      g.sched.advance(61);
      expect(row(), `seed ${seed}`).toBe('T-KT T-KT-Jp');
      g.s();
      g.sched.drain();
      expect([head(), row(), g.starred(), g.notice(), g.page.opened], `seed ${seed}`).toEqual(['T-KT', 'aXw T-KT', '3', false, t(2)]);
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
    expect(seen).toEqual(['T-KT byM T-KT-Jp', 'T-KT byM fake-blue-star', 'T-KT byM xg', 'T-KT']);
    g.page.kinds = 1;
    star.dispatchEvent(new (g.page.doc.defaultView!.MouseEvent)('click', { bubbles: true }));
    star.dispatchEvent(new (g.page.doc.defaultView!.MouseEvent)('click', { bubbles: true }));
    expect([star.className, g.starred(), g.page.outOfSight]).toEqual(['T-KT', '3', []]);
    g.page.dispose();
  });

  it('a conversation of several messages has a star as long as any of them has one', () => {
    const g = gmail(1, { keys: true });
    g.page.messages.set(t(3), [true, false, false]);
    g.page.visit('inbox/' + gmailLongId(t(3)));
    g.sched.drain();
    const heads = (): string => [...g.page.doc.querySelectorAll('[role="main"] .adn .T-KT')].map((x) => (x.classList.length < 2 ? '-' : '*')).join('');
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
