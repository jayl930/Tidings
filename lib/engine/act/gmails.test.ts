/** Gmail does something to conversations chosen in our list that no command of ours stands for: with its own buttons and menus, out of sight. */
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, type Facts, type Op, type ThreadId } from '../../core/types';
import { menuItem } from '../../fakepage/hands';
import type { TestPage } from '../../fakepage/testPage';
import { pageStarted, type PageWorld, type PageWorldOptions } from '../../fakepage/world';
import { mail } from '../../sim/world';
import { AWAY } from '../dom';
import { PLACING } from '../menu';
import { wordsFor, type GmailsAct } from './gmails';

const ARCHIVE: Op = { type: 'archive' };
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
const t = (n: number): ThreadId => 'thread-f:' + n;
const nums = (ids: readonly ThreadId[]): string => ids.map((id) => id.replace('thread-f:', '')).join(' ');
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i), ['A'], { unread: false }));

/** The user presses this with the mouse: down, up, and the click that follows. */
function byMouse(page: TestPage, el: Element | null | undefined): void {
  if (!el) throw new Error('there is nothing to press');
  const view = page.doc.defaultView as unknown as { MouseEvent: typeof MouseEvent };
  page.byUser(() => {
    for (const type of ['mousedown', 'mouseup', 'click']) if (el.isConnected) el.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true }));
  });
}
/** The user types this, where the focus is. */
function byKey(page: TestPage, key: string): void {
  const view = page.doc.defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent };
  const down = key === '!' ? 49 : key.length === 1 ? key.toUpperCase().charCodeAt(0) : { Enter: 13, Escape: 27, ArrowDown: 40, ArrowUp: 38 }[key]!;
  page.byUser(() => {
    for (const type of key.length === 1 ? ['keydown', 'keypress', 'keyup'] : ['keydown', 'keyup']) {
      const n = type === 'keypress' ? key.charCodeAt(0) : down;
      (page.doc.activeElement ?? page.doc.body).dispatchEvent(new view.KeyboardEvent(type, { key, keyCode: n, bubbles: true, cancelable: true, composed: true } as KeyboardEventInit));
    }
  });
}

let w: PageWorld;
let said: string[];
afterEach(() => w.dispose());

function world(o: PageWorldOptions = {}, mails = box(5)): void {
  w = pageStarted(mails, o);
  w.gmail.moves = true;
  said = [];
  w.engine.onWords = (words) => void said.push(words);
}
/** Our button for it, and what is pressed on it. */
let top = 40;
function run(act: GmailsAct, ...which: number[]): void {
  const at = w.gmail.doc.createElement('div');
  const place = { left: 200, right: 230, top, bottom: top + 20, width: 30, height: 20 };
  at.getBoundingClientRect = () => place as DOMRect;
  w.engine.gmails.run(act, which.map(t), at);
}
const ours = (): string => nums(w.core.rows(INBOX));
const gmails = (): string => nums(w.gmail.query(INBOX).map((f) => f.id));
const until = (so: () => boolean, ms = 8000): void => {
  for (let n = 0; !so(); n++) {
    if (n > ms) throw new Error('that never came to be');
    w.sched.advance(1);
  }
};
const menuUp = (): HTMLElement | undefined => [...w.gmail.doc.querySelectorAll<HTMLElement>('body > div[role="menu"]')].find((m) => m.style.display !== 'none' && !m.hasAttribute(AWAY));
/** At rest: nothing is ticked, and nothing was pressed that no user could have pressed. */
const clean = (): unknown[] => [w.gmail.ticks(), w.gmail.outOfSight, w.engine.gmails.busy];

const PICKS: [GmailsAct, string | null][] = [
  ['spam', null],
  ['mute', null],
  ['snooze', 'Tomorrow'],
  ['move', 'A'],
  ['more', 'Mute'],
];

describe('Gmail does it to exactly the chosen conversations', () => {
  it.each(PICKS)('%s', (act, item) => {
    for (const seed of SEEDS) {
      world({ seed });
      w.core.actOn([t(1)], ARCHIVE);
      w.sched.advance(3000);
      run(act, 4, 2);
      if (item) {
        until(() => !!menuItem(w.gmail, item));
        w.sched.advance(100);
        expect(ours()).toBe('5 4 3 2');
        byMouse(w.gmail, menuItem(w.gmail, item));
      }
      until(() => ours() === '5 3');
      w.sched.advance(4000);
      expect([gmails(), ours(), ...clean(), said], `seed ${seed}`).toEqual(['5 3', '5 3', [], [], false, []]);
      w.core.undo();
      expect(ours()).toBe('5 4 3 2');
      w.sched.advance(12000);
      expect([gmails(), ours(), ...clean()], `seed ${seed}`).toEqual(['5 4 3 2', '5 4 3 2', [], [], false]);
      w.dispose();
    }
  });

  it("Gmail draws its list anew under the open menu, and the ticks go with that: they are made again, and what is picked is for the chosen", () => {
    let anew = 0;
    for (const seed of SEEDS) {
      world({ seed, quirks: { losesTicks: 1 } });
      w.gmail.labels = ['B'];
      w.core.actOn([t(1)], { type: 'label', label: 'B', on: true });
      until(() => w.gmail.box.get(t(1))!.labels.includes('B'));
      run('snooze', 4, 2);
      until(() => !!menuItem(w.gmail, 'Tomorrow'));
      const row = w.gmail.rowEl(t(4));
      w.sched.advance(2000);
      if (w.gmail.rowEl(t(4)) !== row) anew++;
      expect(nums(w.gmail.ticks()), `seed ${seed}`).toBe('4 2');
      byMouse(w.gmail, menuItem(w.gmail, 'Tomorrow'));
      w.sched.advance(6000);
      expect([gmails(), ours(), ...clean()], `seed ${seed}`).toEqual(['5 3 1', '5 3 1', [], [], false]);
      w.dispose();
    }
    // (In some of the runs it was drawn anew only once the menu was up.)
    expect(anew).toBeGreaterThan(2);
  });

  it('its menu is up, and stays: exactly the chosen rows are ticked at every moment of that, and nothing goes on behind it', () => {
    for (const act of ['more', 'move'] as const) {
      world();
      run(act, 4, 2);
      until(() => !!menuUp() && !w.gmail.doc.documentElement.hasAttribute(PLACING));
      let ticked = 0;
      w.gmail.doc.addEventListener('click', (e) => void ((e.target as Element).closest('.oZ-jc') && ticked++), true);
      for (let ms = 0; ms < 3000; ms++) {
        w.sched.advance(1);
        expect(nums(w.gmail.ticks()), `${act}, ${ms}ms`).toBe('4 2');
      }
      expect([!!menuUp(), ticked], act).toEqual([true, 0]);
      w.dispose();
    }
    world();
  });

  it('Gmail takes the ticks off as fast as they are made: they are made once in a frame at the most, and the tab is not held up', () => {
    world();
    run('more', 4, 2);
    until(() => !!menuUp() && !w.gmail.doc.documentElement.hasAttribute(PLACING));
    let made = 0;
    const box = (n: number): HTMLElement => w.gmail.rowEl(t(n))!.querySelector<HTMLElement>('.oZ-jc')!;
    w.gmail.doc.addEventListener('click', (e) => {
      const at = (e.target as Element).closest('.oZ-jc');
      if (!at || made < 0) return;
      made++;
      if (w.gmail.ticks().length < 2) return;
      // (Within the same moment, as a script of the page would.)
      made = -made;
      box(4).click();
      made = -made;
    });
    box(4).click();
    w.sched.advance(1000);
    expect(made).toBeGreaterThan(20);
    expect(made).toBeLessThan(110);
  });

  it.each([
    ['another row is ticked as well', [3], '4 3 2', '3'],
    ['none is ticked any more', [4, 2], '', ''],
    ['one of them is not any more', [2], '4', ''],
  ] as const)('mute, and by the time the menu is there %s: nothing is picked in it, nobody sees it, and it is said', (_, clicked, then, after) => {
    for (const seed of SEEDS) {
      world({ seed });
      const root = w.gmail.doc.documentElement;
      run('mute', 4, 2);
      until(() => root.hasAttribute(PLACING));
      for (const n of clicked) w.gmail.rowEl(t(n))!.querySelector<HTMLElement>('.oZ-jc')!.click();
      expect(nums(w.gmail.ticks()), `seed ${seed}`).toBe(then);
      let shown = 0;
      for (let ms = 0; ms < 6000; ms++) {
        w.sched.advance(1);
        if (menuUp() && !root.hasAttribute(PLACING)) shown++;
      }
      // (A tick that is none of ours is not taken off.)
      expect([gmails(), ours(), nums(w.gmail.ticks()), ...clean().slice(1), said, shown], `seed ${seed}`).toEqual(['5 4 3 2 1', '5 4 3 2 1', after, [], false, [wordsFor('mute', 2)], 0]);
      w.dispose();
    }
    world();
  });

  it('those that are no rows of the page Gmail has on show, with no list known that has all of them, are left alone, and are said', () => {
    world({ page: 3 }, box(6).map((f) => ({ ...f, labels: [] })));
    run('spam', 5, 2, 1);
    w.sched.advance(6000);
    expect([gmails(), ours(), ...clean(), said]).toEqual(['6 4 3 2 1', '6 4 3 2 1', [], [], false, [wordsFor('spam', 2)]]);
    said.length = 0;
    run('mute', 77);
    w.sched.advance(6000);
    expect([gmails(), said]).toEqual(['6 4 3 2 1', ["Couldn't mute the conversation."]]);
  });

  it('with no notice of Gmail for it: its list shows it, and z says that there is no Undo', () => {
    for (const seed of SEEDS) {
      world({ seed });
      w.gmail.quirks = { ...w.gmail.quirks, noNotice: 1 };
      run('spam', 4, 2);
      until(() => ours() === '5 3 1');
      w.sched.advance(5000);
      expect([gmails(), ...clean()], `seed ${seed}`).toEqual(['5 3 1', [], [], false]);
      w.core.undo();
      w.sched.advance(8000);
      expect([gmails(), ours(), w.core.commands.failures.length], `seed ${seed}`).toEqual(['5 3 1', '5 3 1', 1]);
      w.dispose();
    }
  });

  it("the user's own ticks in Gmail's list are not among them", () => {
    world();
    for (const n of [5, 3]) byMouse(w.gmail, w.gmail.rowEl(t(n))!.querySelector('.oZ-jc'));
    w.sched.advance(100);
    expect(w.gmail.ticks()).toEqual([t(5), t(3)]);
    run('spam', 3);
    w.sched.advance(6000);
    expect(gmails()).toBe('5 4 2 1');
  });

  it('waits for the notice of a change of ours that is still to come: the Undo that comes is for that one', () => {
    for (const seed of SEEDS) {
      world({ seed });
      w.core.actOn([t(1)], ARCHIVE);
      until(() => w.said.some((ev) => ev.type === 'told'));
      run('spam', 4);
      until(() => ours() === '5 3 2');
      w.sched.advance(2500);
      expect(gmails(), `seed ${seed}`).toBe('5 3 2');
      w.core.undo();
      w.sched.advance(12000);
      expect([gmails(), w.core.commands.failures.length], `seed ${seed}`).toEqual(['5 4 3 2', 0]);
      w.core.undo();
      w.sched.advance(12000);
      expect(w.gmail.box.get(t(1))!.inbox, `seed ${seed}`).toBe(true);
      w.dispose();
    }
  });
});

describe("Gmail's own menu for it", () => {
  it('stands where the user pressed, is not drawn before that, and takes the keys', () => {
    world();
    run('snooze', 4);
    const root = w.gmail.doc.documentElement;
    // (As Gmail gives it the focus it stands at a place of Gmail's own.)
    const early: unknown[] = [];
    w.gmail.doc.addEventListener('focusin', () => void early.push([menuUp()!.style.left, root.hasAttribute(PLACING)]), { once: true });
    until(() => {
      const menu = menuUp();
      if (menu && menu.style.left !== '200px') expect(root.hasAttribute(PLACING)).toBe(true);
      return menu?.style.left === '200px';
    });
    expect(early).toEqual([['380px', true]]);
    w.sched.advance(200);
    expect([menuUp()!.style.top, root.hasAttribute(PLACING), menuUp()!.contains(w.gmail.doc.activeElement)]).toEqual(['64px', false, true]);
    byKey(w.gmail, 'ArrowDown');
    byKey(w.gmail, 'Enter');
    until(() => ours() === '5 3 2 1');
    w.sched.advance(4000);
    expect(clean()).toEqual([[], [], false]);
  });

  it('Move to is up within the press: it is seen in its place alone, whatever Gmail writes on it, and its filter box has the keys', () => {
    for (const seed of SEEDS) {
      world({ seed });
      // (Its box never loses the focus either, to have it given back.)
      let lost = 0;
      w.gmail.doc.addEventListener('focusout', (e) => void ((e.target as Element).closest('[role="menu"]') && lost++), true);
      run('move', 4);
      const from = w.sched.now;
      until(() => !!menuUp());
      expect([w.sched.now - from <= 20, lost], `seed ${seed}`).toEqual([true, 0]);
      const menu = menuUp()!;
      const box = menu.querySelector('input')!;
      for (let ms = 0; ms < 150; ms++) {
        expect([menu.style.left, menu.style.top, w.gmail.doc.documentElement.hasAttribute(PLACING), w.gmail.doc.activeElement === box], `seed ${seed}, ${ms}ms`).toEqual(['200px', '64px', false, true]);
        w.sched.advance(1);
      }
      byKey(w.gmail, 'Escape');
      expect([menuUp(), menu.contains(w.gmail.doc.activeElement)]).toEqual([undefined, false]);
      w.sched.advance(1000);
      expect([ours(), ...clean()], `seed ${seed}`).toEqual(['5 4 3 2 1', [], [], false]);
      w.dispose();
    }
  });

  it('stands over the place that was pressed where there is no room under it', () => {
    world();
    top = w.gmail.doc.defaultView!.innerHeight - 20;
    run('snooze', 4);
    top = 40;
    until(() => menuUp()?.style.left === '200px');
    expect(menuUp()!.style.top).toBe(`${w.gmail.doc.defaultView!.innerHeight - 24}px`);
  });

  it.each(['snooze', 'move', 'more'] as const)('%s, closed with nothing picked: the ticks go, and nothing has happened', (act) => {
    world();
    run(act, 4, 3);
    until(() => !!menuUp());
    w.sched.advance(300);
    expect(w.gmail.ticks()).toEqual([t(4), t(3)]);
    byKey(w.gmail, 'Escape');
    w.sched.advance(1000);
    expect([gmails(), ours(), ...clean(), said, w.core.undo()]).toEqual(['5 4 3 2 1', '5 4 3 2 1', [], [], false, [], null]);
  });

  it.each([['snooze', 'Tomorrow'], ['move', 'A'], ['more', 'Mute']] as const)('%s, picked in after a minute: it is done, and nothing is said', (act, item) => {
    world();
    run(act, 4, 2);
    until(() => !!menuItem(w.gmail, item));
    w.sched.advance(60_000);
    expect(w.gmail.ticks()).toEqual([t(4), t(2)]);
    byMouse(w.gmail, menuItem(w.gmail, item));
    w.sched.advance(6000);
    expect([gmails(), ours(), ...clean(), said]).toEqual(['5 3 1', '5 3 1', [], [], false, []]);
  });

  it('the menu of a row, picked in after a minute: it is done, the times to snooze to come up, and nothing is said', () => {
    for (const [first, then] of [['Archive'], ['Snooze', 'Tomorrow']]) {
      world();
      w.engine.gmails.rowMenu(t(4), [t(4), t(2)], { x: 300, y: 120 });
      until(() => !!menuItem(w.gmail, 'Archive'));
      w.sched.advance(60_000);
      // (The next menu stands at a place of Gmail's own as it gets the focus, and is not seen there.)
      const early: unknown[] = [];
      const { doc } = w.gmail;
      doc.addEventListener('focusin', () => void early.push([menuUp()!.style.left, doc.documentElement.hasAttribute(PLACING)]), { once: true });
      byMouse(w.gmail, menuItem(w.gmail, first!));
      if (then) {
        until(() => !!menuItem(w.gmail, then), 200);
        w.sched.advance(60_000);
        expect([menuUp()!.style.left, menuUp()!.style.top, said, early]).toEqual(['300px', '120px', [], [['380px', true]]]);
        byMouse(w.gmail, menuItem(w.gmail, then));
      }
      w.sched.advance(6000);
      expect([gmails(), ours(), ...clean(), said], first).toEqual(['5 3 1', '5 3 1', [], [], false, []]);
      w.dispose();
    }
    world();
  });

  it("the ticks stay for a dialog that comes a moment after its menu closed, and go once that is gone", () => {
    world();
    run('snooze', 4);
    until(() => !!menuItem(w.gmail, 'Pick date & time') && !w.gmail.doc.documentElement.hasAttribute(PLACING));
    // (By the keys, which nobody hears but the menu.)
    for (const k of ['ArrowDown', 'ArrowDown', 'Enter']) byKey(w.gmail, k);
    expect(menuUp()).toBeUndefined();
    // (A change in Gmail's page makes our code look at it at once.)
    for (let i = 0; i < 2; i++) {
      w.sched.advance(1);
      w.engine.gmails.turn({ at: 'list', view: w.engine.homeView()! } as never, true);
    }
    w.sched.advance(40);
    const dialog = w.gmail.doc.body.appendChild(w.gmail.doc.createElement('div'));
    dialog.setAttribute('role', 'dialog');
    w.sched.advance(1500);
    expect(w.gmail.ticks()).toEqual([t(4)]);
    dialog.remove();
    w.sched.advance(3000);
    expect([ours(), ...clean()]).toEqual(['5 4 3 2 1', [], [], false]);
  });

  it('a change of ours to several, right behind it, waits for its turn: the menu is about the chosen ones alone', () => {
    for (const seed of SEEDS) {
      world({ seed });
      run('more', 4, 3);
      w.core.actOn([t(5), t(2)], ARCHIVE);
      until(() => !!menuUp());
      w.sched.advance(300);
      expect([w.gmail.ticks(), gmails()], `seed ${seed}`).toEqual([[t(4), t(3)], '5 4 3 2 1']);
      byKey(w.gmail, 'Escape');
      w.sched.advance(6000);
      expect([ours(), gmails(), ...clean()], `seed ${seed}`).toEqual(['4 3 1', '4 3 1', [], [], false]);
      w.dispose();
    }
  });

  it('what is told Gmail meanwhile waits until it is closed: its rows are not among the ticked ones', () => {
    world();
    run('more', 4, 3);
    until(() => !!menuUp());
    w.core.actOn([t(5)], ARCHIVE);
    w.sched.advance(2000);
    expect([ours(), gmails()]).toEqual(['4 3 2 1', '5 4 3 2 1']);
    byKey(w.gmail, 'Escape');
    w.sched.advance(4000);
    expect([ours(), gmails(), ...clean()]).toEqual(['4 3 2 1', '4 3 2 1', [], [], false]);
  });
});

describe('a button of Gmail\'s we know nothing of', () => {
  const button = (): HTMLElement => w.engine.homeView()!.querySelector<HTMLElement>('[act="358"]')!;
  /** What it opens: a menu under body, one inside the toolbar, or nothing. */
  function opens(what: 'menu' | 'inside' | 'nothing', inside = ''): () => HTMLElement | null {
    let el: HTMLElement | null = null;
    w.gmail.onAutomate = (b) => {
      if (what === 'nothing') return;
      const on = b.getAttribute('aria-expanded') !== 'true';
      b.setAttribute('aria-expanded', String(on));
      el ??= Object.assign(w.gmail.doc.createElement('div'), { className: 'J-M', tabIndex: 0, innerHTML: inside });
      el.setAttribute('role', 'menu');
      el.style.display = on ? '' : 'none';
      (what === 'menu' ? w.gmail.doc.body : b.parentElement!).append(el);
    };
    return () => el;
  }

  it('is pressed with exactly those rows ticked, and nothing more is said where it opens nothing', () => {
    world();
    opens('nothing');
    run('other:358', 4, 2);
    w.sched.advance(10_000);
    expect([w.gmail.automated.map(nums), said, clean()]).toEqual([['4 2'], [], [[], [], false]]);
    expect(w.gmail.doc.documentElement.hasAttribute(PLACING)).toBe(false);
  });

  it('has its menu where the user pressed, and the ticks go once that is closed', () => {
    world();
    const menu = opens('menu');
    run('other:358', 3);
    w.sched.advance(1000);
    expect([menu()!.style.left, menu()!.style.top, w.gmail.ticks(), said]).toEqual(['200px', '64px', [t(3)], []]);
    menu()!.style.display = 'none';
    w.sched.advance(1000);
    expect([w.gmail.automated.map(nums), clean()]).toEqual([['3'], [[], [], false]]);
  });

  it('gets the keys where Gmail gives them to nothing in its menu: its filter box, or else the menu itself', () => {
    for (const inside of ['<input class="bqf">', '']) {
      world();
      const menu = opens('menu', inside);
      run('other:358', 3);
      w.sched.advance(100);
      expect(w.gmail.doc.activeElement).toBe(menu()!.querySelector('input') ?? menu());
      menu()!.style.display = 'none';
      w.sched.advance(1000);
      expect([menu()!.contains(w.gmail.doc.activeElement), clean()]).toEqual([false, [[], [], false]]);
      w.dispose();
    }
    world();
  });

  it('is pressed again where its menu came up behind our list, and the user is told', () => {
    world();
    const menu = opens('inside');
    run('other:358', 3, 1);
    w.sched.advance(10_000);
    expect([menu()!.style.display, button().getAttribute('aria-expanded'), said, clean()]).toEqual(['none', 'false', ["Couldn't open Gmail's menu for 2 conversations."], [[], [], false]]);
  });

  it("has its menu right under a button of our toolbar, as Gmail's own has it, and a little under any other place", () => {
    for (const [cls, top] of [['tidings-bar', '60px'], ['', '64px']] as const) {
      world();
      const bar = w.gmail.doc.createElement('div');
      bar.className = cls;
      const at = bar.appendChild(w.gmail.doc.createElement('div'));
      at.getBoundingClientRect = () => ({ left: 200, right: 220, top: 40, bottom: 60, width: 20, height: 20 }) as DOMRect;
      w.engine.gmails.run('snooze', [t(3)], at);
      w.sched.advance(1000);
      expect([menuUp()!.style.left, menuUp()!.style.top]).toEqual(['200px', top]);
      if (!cls) continue;
      w.dispose();
    }
  });
});
