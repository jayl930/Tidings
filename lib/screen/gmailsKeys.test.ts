/**
 * Gmail's own keys for what no command of ours stands for, in our list:
 * snooze (b), report spam (!), mute (m), add to Tasks (Shift+T), More (.),
 * and * with a letter, which ticks rows by their kind. As in the structure
 * in use, where Gmail's own list has the keys. And what the mouse does on a row
 * that is Gmail's way too: the Snooze button, Shift on a box, a drag.
 * (How Gmail is made to do it: lib/engine/act/gmails.test.ts.)
 */
import { describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import type { GmailsAct } from '../engine/act/gmails';
import { PART } from '../engine/bar';
import { HOST_ID } from '../engine/column';
import { OUR_MENU } from '../engine/barMenu';
import { menuItem } from '../fakepage/hands';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? '').replace('thread-f:', '');
const m = (n: number, more: Partial<Facts> = {}): Facts => mail(t(n), [], more);
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => m(n - i));

function up(mails: readonly Facts[], o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(mails, { ...o, quirks: { bySelf: 0 } });
  w.gmail.keys = true;
  w.sched.advance(10_000);
  return w;
}
const doc = (w: AppWorld): Document => w.gmail.doc;
const host = (w: AppWorld): HTMLElement => doc(w).getElementById(HOST_ID)!;
const rowOf = (w: AppWorld, n: number): HTMLElement => host(w).querySelector<HTMLElement>(`[${ROW}="${t(n)}"]`)!;
const shown = (w: AppWorld): string => [...host(w).querySelectorAll(`[${ROW}]`)].map((r) => num(r.getAttribute(ROW))).join(' ');
const ticked = (w: AppWorld): string => w.app.core.rows().filter((id) => w.app.core.view.picked.includes(id)).map(num).join(' ');
const NUMBERS: Record<string, number> = { '!': 49, '*': 56, '.': 190, '+': 187, '=': 187, '-': 189, _: 189, ',': 188, '[': 219, ']': 221 };
/** The user presses a key. Returns whether Gmail heard anything of it. */
function key(w: AppWorld, k: string, o: { shift?: boolean } = {}): boolean {
  const win = doc(w).defaultView!;
  let heard = false;
  const gmail = () => (heard = true);
  const types = ['keydown', 'keypress', 'keyup'];
  for (const type of types) doc(w).addEventListener(type, gmail);
  for (const type of types) {
    const code = type === 'keypress' ? k.charCodeAt(0) : (NUMBERS[k] ?? k.toUpperCase().charCodeAt(0));
    (doc(w).activeElement ?? doc(w).body).dispatchEvent(new win.KeyboardEvent(type, { key: k, code: /^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : k, keyCode: k.length === 1 ? code : 0, shiftKey: !!o.shift, bubbles: true, cancelable: true }) as unknown as Event);
  }
  for (const type of types) doc(w).removeEventListener(type, gmail);
  return heard;
}
function click(w: AppWorld, el: Element): void {
  const win = doc(w).defaultView!;
  for (const type of ['mouseover', 'mousedown', 'mouseup', 'click']) el.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event);
}
/** Gmail's menu for snoozing, while it is up. */
const snoozing = (w: AppWorld): HTMLElement | null => {
  const el = doc(w).querySelector<HTMLElement>('body > .brx');
  return el && el.style.display !== 'none' ? el : null;
};
/** What is asked of whoever does Gmail's own things, written down instead of done: what, to which, and where its menu is to be. */
function asked(w: AppWorld): [GmailsAct, string, string | null][] {
  const all: [GmailsAct, string, string | null][] = [];
  w.app.engine.gmails.run = (act, ids, on) => {
    const at = (typeof on === 'function' ? on() : on)!;
    all.push([act, ids.map(num).join(' '), at.getAttribute(PART) ?? at.getAttribute(ROW) ?? at.className]);
  };
  return all;
}

describe('b, with nothing ticked', () => {
  it("snoozes the mail under the cursor: Gmail's menu comes up at the row, what is picked there is done to that mail alone, and z takes it back", () => {
    const w = up(box(4));
    key(w, 'j');
    rowOf(w, 3).getBoundingClientRect = () => ({ left: 300, right: 900, top: 200, bottom: 240, width: 600, height: 40 }) as DOMRect;
    expect(key(w, 'b')).toBe(false);
    w.sched.advance(1000);
    const menu = snoozing(w)!;
    expect([menu.style.left, menu.style.top, doc(w).activeElement === menu]).toEqual(['300px', '244px', true]);
    w.gmail.byUser(() => click(w, menuItem(w.gmail, 'Tomorrow')!));
    w.sched.advance(5000);
    expect([shown(w), num(w.app.core.view.cursor), w.app.core.view.picked, w.gmail.box.get(t(3))!.inbox, w.gmail.outOfSight]).toEqual(['4 2 1', '2', [], false, []]);
    w.gmail.byUser(() => key(w, 'z'));
    w.sched.advance(5000);
    expect([shown(w), w.gmail.box.get(t(3))!.inbox]).toEqual(['4 3 2 1', true]);
    w.dispose();
  });

  it("the menu hangs on the row as it is on the page by then: a tick of Gmail's has its row drawn anew, and ours follows", () => {
    for (const by of ['the key', 'the button on the row']) {
      const w = up(box(4));
      let hangs: (() => HTMLElement | null | undefined) | null = null;
      w.app.engine.gmails.run = (_act, _ids, on) => void (hangs = on as () => HTMLElement);
      key(w, 'j');
      const was = rowOf(w, 3);
      const part = (row: HTMLElement): HTMLElement => (by === 'the key' ? row : row.querySelector<HTMLElement>('li.brv')!);
      if (by === 'the key') key(w, 'b');
      else click(w, part(was));
      expect(hangs!(), by).toBe(part(was));
      w.gmail.elsewhere(t(3), { type: 'star', on: true });
      w.gmail.catchUp();
      w.sched.advance(200);
      expect(rowOf(w, 3), by).not.toBe(was);
      expect(hangs!(), by).toBe(part(rowOf(w, 3)));
      w.dispose();
    }
  });

  it("its menu hangs on the row's own Snooze button, right edges level, though the mouse is nowhere near and that button is not on show", () => {
    const el = (doc(up(box(1))).defaultView as unknown as { HTMLElement: { prototype: HTMLElement } }).HTMLElement.prototype;
    const was = el.getBoundingClientRect;
    const rect = (left: number, top: number, width: number, height: number): DOMRect => ({ left, right: left + width, top, bottom: top + height, width, height }) as DOMRect;
    // (Gmail shows a row's buttons where its class for the mouse is.)
    el.getBoundingClientRect = function () {
      if (this.matches(`[${ROW}] li.brv`)) return this.closest('.aqw') ? rect(477, 474, 20, 20) : rect(0, 0, 0, 0);
      if (this.matches(`[${ROW}]`)) return rect(100, 464, 440, 40);
      return this.matches('.brx') ? rect(0, 0, 256, 221) : was.call(this);
    };
    try {
      for (const how of ['the key', 'the button', 'the key, with no room below']) {
        const w = up(box(4));
        Object.defineProperty(doc(w).defaultView!, 'innerHeight', { value: how.endsWith('below') ? 600 : 911, configurable: true });
        if (how === 'the button') w.gmail.byUser(() => click(w, rowOf(w, 4).querySelector('li.brv')!));
        else key(w, 'b');
        w.sched.advance(1000);
        expect([snoozing(w)!.style.left, snoozing(w)!.style.top], how).toEqual(['241px', how.endsWith('below') ? '253px' : '494px']);
        expect(rowOf(w, 4).classList.contains('aqw'), how).toBe(how === 'the button');
        w.dispose();
      }
    } finally {
      el.getBoundingClientRect = was;
    }
  });

  it('Escape in the menu: nothing has happened, and the keys are with our list, the cursor where it was', () => {
    const w = up(box(4));
    key(w, 'j');
    key(w, 'b');
    w.sched.advance(1000);
    expect(key(w, 'Escape')).toBe(true);
    w.sched.advance(3000);
    expect([snoozing(w), shown(w), num(w.app.core.view.cursor), w.app.core.view.zone, w.gmail.ticks()]).toEqual([null, '4 3 2 1', '3', 'list', []]);
    key(w, 'j');
    expect(num(w.app.core.view.cursor)).toBe('2');
    w.dispose();
  });

  it('does nothing on mail nobody has seen: right after the last row of a bundle went', () => {
    const w = up([mail(t(3), ['Work']), mail(t(2), ['Work']), mail(t(1), ['Play'])], { settings: { mode: 'all' } });
    const all = asked(w);
    w.app.core.show('label:Work');
    w.sched.advance(1000);
    key(w, 'e');
    key(w, 'e');
    key(w, 'b');
    expect([w.app.core.view.key, all]).toEqual(['label:Play', []]);
    w.sched.advance(3000);
    key(w, 'b');
    expect(all).toEqual([['snooze', '1', t(1)]]);
    w.dispose();
  });

  it('does nothing in the panel; with an email up Gmail has it, for that email', () => {
    const w = up(box(3));
    const all = asked(w);
    key(w, 'ArrowLeft');
    expect([key(w, 'b'), all]).toEqual([false, []]);
    key(w, 'ArrowRight');
    key(w, 'Enter');
    w.sched.advance(5000);
    expect([key(w, 'b'), all]).toEqual([true, []]);
    w.dispose();
  });
});

describe("Gmail's own keys on ticked rows", () => {
  it.each<[string, GmailsAct, string, { shift?: boolean }]>([
    ['b', 'snooze', 'snooze', {}],
    ['!', 'spam', 'spam', { shift: true }],
    ['m', 'mute', 'more', {}],
    ['T', 'tasks', 'tasks', { shift: true }],
    ['.', 'more', 'more', {}],
  ])('%s: %s', (k, act, at, o) => {
    const w = up(box(4));
    const all = asked(w);
    key(w, 'x');
    key(w, 'j');
    key(w, 'j');
    key(w, 'x');
    expect(key(w, k, o)).toBe(false);
    expect(all).toEqual([[act, '4 2', at]]);
    w.dispose();
  });

  it('!, m and Shift+T do nothing with none ticked, and . opens the menu that marks all as read', () => {
    const w = up(box(3));
    const all = asked(w);
    expect([key(w, '!', { shift: true }), key(w, 'm'), key(w, 'T', { shift: true }), key(w, 't')]).toEqual([false, false, false, false]);
    expect(doc(w).querySelector(`[${OUR_MENU}]`)).toBeNull();
    expect(key(w, '.')).toBe(false);
    w.sched.advance(100);
    expect([all, doc(w).querySelector(`[${OUR_MENU}] [role="menuitem"]`)!.textContent]).toEqual([[], 'Mark all as read']);
    w.dispose();
  });
});

describe('v, once it is turned off for all mail of a bundle', () => {
  it("still is Gmail's Move to for ticked rows, and with none ticked nobody is asked for anything", () => {
    const w = up(box(3), { prefs: { keysOff: ['viewAll'] } });
    const all = asked(w);
    expect([key(w, 'v'), all]).toEqual([false, []]);
    key(w, 'x');
    expect([key(w, 'v'), all]).toEqual([false, [['move', '3', 'move']]]);
    w.dispose();
  });
});

describe("v on ticked rows: Gmail's menu Move to", () => {
  const moving = (w: AppWorld): HTMLElement | null => {
    const el = doc(w).querySelector<HTMLElement>('body > .aX2');
    return el && el.style.display !== 'none' ? el : null;
  };
  /** A key the menu knows by its number. */
  const inMenu = (w: AppWorld, k: 'Escape' | 'Enter'): void =>
    w.gmail.byUser(() => void doc(w).activeElement!.dispatchEvent(new (doc(w).defaultView!.KeyboardEvent)('keydown', { key: k, code: k, keyCode: k === 'Enter' ? 13 : 27, bubbles: true, cancelable: true }) as unknown as Event));
  /** Rows 4 and 2 are ticked, the cursor is on 2, and v was pressed. */
  function opened(seed: number): AppWorld {
    const w = up([m(4), mail(t(3), ['Work']), m(2), mail(t(1), ['Play'])], { seed });
    w.gmail.moves = true;
    for (const k of ['x', 'j', 'j', 'x']) key(w, k);
    w.sched.advance(1000);
    expect(key(w, 'v')).toBe(false);
    return w;
  }

  it('is up a moment after the key, with the keys in its filter box; Escape closes it, and the keys, the ticks and the cursor are as before', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const w = opened(seed);
      // (With several rows ticked Gmail's button is pressed 65ms after the ticks: lib/engine/act/ticks.ts.)
      w.sched.advance(110);
      const menu = moving(w)!;
      expect(menu?.contains(doc(w).activeElement), `seed ${seed}`).toBe(true);
      inMenu(w, 'Escape');
      expect([moving(w), menu.contains(doc(w).activeElement), ticked(w), num(w.app.core.view.cursor), w.app.core.view.zone]).toEqual([null, false, '4 2', '2', 'list']);
      expect(key(w, 'j')).toBe(false);
      expect(num(w.app.core.view.cursor)).toBe('1');
      w.sched.advance(3000);
      expect([shown(w), ticked(w), w.gmail.ticks(), w.gmail.outOfSight]).toEqual(['4 3 2 1', '4 2', [], []]);
      w.dispose();
    }
  });

  it('letters are for its box, and Enter moves the ticked mail to the label that is left', () => {
    const w = opened(1);
    w.sched.advance(100);
    const box = doc(w).activeElement as HTMLInputElement;
    for (const k of 'wo') expect(key(w, k), k).toBe(true);
    w.gmail.byUser(() => {
      box.value = 'wo';
      box.dispatchEvent(new (doc(w).defaultView!.Event)('input', { bubbles: true }) as unknown as Event);
    });
    expect([...moving(w)!.querySelectorAll<HTMLElement>('.J-N')].filter((it) => it.style.display !== 'none').map((it) => it.textContent)).toEqual(['Work']);
    inMenu(w, 'Enter');
    w.sched.advance(5000);
    expect([shown(w), w.gmail.outOfSight]).toEqual(['3 1', []]);
    w.dispose();
  });
});

describe('* and a letter', () => {
  const MIXED = [m(5), m(4, { starred: true, unread: false }), m(3, { unread: false }), m(2, { starred: true }), m(1, { unread: false })];
  it.each([
    ['a', '5 4 3 2 1'],
    ['r', '4 3 1'],
    ['u', '5 2'],
    ['s', '4 2'],
    ['t', '5 3 1'],
  ])('%s ticks these rows of our list, and * n takes the ticks off', (letter, those) => {
    for (const split of [false, true]) {
      const w = up(MIXED, { split });
      if (split) {
        key(w, 'Enter');
        w.sched.advance(5000);
      }
      // (Read by opening it.)
      const now = split && letter === 'u' ? '2' : split && letter === 'r' ? '5 4 3 1' : those;
      expect([key(w, '*', { shift: true }), key(w, letter), ticked(w)]).toEqual([false, false, now]);
      expect([key(w, '*', { shift: true }), key(w, 'n'), ticked(w)]).toEqual([false, false, '']);
      w.sched.advance(3000);
      expect(w.gmail.ticks()).toEqual([]);
      w.dispose();
    }
  });

  it('is about the * right before it: a second later, or after another key, the letter is its own', () => {
    const w = up(MIXED);
    const at = (): string => num(w.app.core.view.cursor);
    key(w, '*', { shift: true });
    key(w, 'j');
    key(w, 's');
    expect([at(), ticked(w), w.app.core.facts(t(4))!.starred]).toEqual(['4', '', false]);
    w.dispose();
  });
});

describe('the Snooze button of a row', () => {
  it("opens Gmail's menu for that row alone, at the button, and nothing else; pressed again it closes", () => {
    const w = up(box(4));
    key(w, 'x');
    const all = asked(w);
    const at = rowOf(w, 2).querySelector('li.brv')!;
    click(w, at);
    expect([all, w.app.core.view.open, ticked(w)]).toEqual([[['snooze', '2', 'bqX brv']], null, '4']);
    // (Its menu is up: Gmail closes it as the mouse goes down.)
    doc(w).body.insertAdjacentHTML('beforeend', '<div class="J-M" role="menu">x</div>');
    click(w, at);
    expect(all.length).toBe(1);
    w.dispose();
  });
});

describe('the mouse on a row', () => {
  const tick = (w: AppWorld, n: number, shiftKey = false): void => void rowOf(w, n).querySelector('.oZ-jc')!.dispatchEvent(new (doc(w).defaultView!.MouseEvent)('click', { bubbles: true, cancelable: true, shiftKey }) as unknown as Event);

  it('with Shift on a box every row from the last one clicked becomes what this one does', () => {
    const w = up(box(6));
    tick(w, 5);
    tick(w, 2, true);
    expect(ticked(w)).toBe('5 4 3 2');
    tick(w, 3, true);
    expect(ticked(w)).toBe('5 4');
    tick(w, 1);
    expect(ticked(w)).toBe('5 4 1');
    w.sched.advance(3000);
    expect([w.app.core.view.open, w.gmail.ticks()]).toEqual([null, []]);
    w.dispose();
  });

  it('opens its email by a click, once for two in a row, and not by a drag over its text', () => {
    const w = up(box(3), { split: true });
    const at = rowOf(w, 2).querySelector('.bog')!;
    const send = (type: string, x: number, y: number): void => void at.dispatchEvent(new (doc(w).defaultView!.MouseEvent)(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }) as unknown as Event);
    send('mousedown', 100, 50);
    send('mouseup', 160, 52);
    send('click', 160, 52);
    w.sched.advance(2000);
    expect(w.app.core.view.open).toBeNull();
    for (let i = 0; i < 2; i++) for (const type of ['mousedown', 'mouseup', 'click']) send(type, 100 + i, 50);
    w.sched.advance(3000);
    expect([w.app.core.view.open, w.gmail.opened]).toEqual([t(2), t(2)]);
    w.dispose();
  });
});

describe('y, [ and ]', () => {
  const left = (w: AppWorld): string => w.gmail.query('inbox').map((f) => num(f.id)).join(' ');
  const stage = (w: AppWorld): string | null => doc(w).documentElement.getAttribute('data-tidings-stage');

  it('y archives the ticked rows, and those alone; with just the cursor on a row it does nothing, as in Gmail. z brings them back', () => {
    const w = up(box(5));
    expect(key(w, 'y')).toBe(false);
    w.sched.advance(1000);
    expect(shown(w)).toBe('5 4 3 2 1');
    key(w, 'x');
    key(w, 'j');
    key(w, 'j');
    key(w, 'x');
    key(w, 'j');
    expect(key(w, 'y')).toBe(false);
    expect([shown(w), ticked(w), num(w.app.core.view.cursor)]).toEqual(['4 2 1', '', '2']);
    w.sched.advance(5000);
    expect([left(w), w.gmail.outOfSight]).toEqual(['4 2 1', []]);
    key(w, 'z');
    w.sched.advance(5000);
    expect([shown(w), left(w)]).toEqual(['5 4 3 2 1', '5 4 3 2 1']);
    w.dispose();
  });

  it('with an email up y goes on as e does, beside the list and alone on show', () => {
    for (const split of [true, false]) {
      const w = up(box(4), { split });
      key(w, 'j');
      key(w, 'Enter');
      w.sched.advance(5000);
      expect([key(w, 'y'), num(w.app.core.view.open)]).toEqual([false, split ? '2' : '']);
      w.sched.advance(5000);
      expect([left(w), shown(w), num(w.app.core.view.cursor), w.gmail.outOfSight]).toEqual(['4 2 1', '4 2 1', '2', []]);
      w.dispose();
    }
  });

  it('[ archives the email and brings up the one below, ] the one above, in the order of the bundle, also with the email alone on show', () => {
    for (const split of [true, false]) {
      // (Gmail's own list has other mail in between: it would go there.)
      const w = up([7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? ['Work'] : ['Play'])), { split, settings: { mode: 'all' } });
      w.app.core.show('label:Work');
      w.sched.advance(3000);
      key(w, 'j');
      key(w, 'j');
      key(w, 'Enter');
      w.sched.advance(5000);
      expect(num(w.app.core.view.open)).toBe('3');
      const says = (): unknown[] => [stage(w), shown(w), num(w.app.core.view.open), num(w.app.core.view.cursor), num(w.app.engine.showing())];
      const on = split ? 'read-split' : 'read';
      expect(key(w, ']')).toBe(false);
      expect(num(w.app.core.view.open)).toBe('5');
      w.sched.advance(5000);
      expect([left(w), ...says()], `${split}, ]`).toEqual(['7 6 5 4 2 1', on, '7 5 1', '5', '5', '5']);
      expect(key(w, '[')).toBe(false);
      w.sched.advance(5000);
      expect([left(w), ...says()], `${split}, [`).toEqual(['7 6 4 2 1', on, '7 1', '1', '1', '1']);
      // None below: it goes as after e.
      key(w, '[');
      w.sched.advance(5000);
      expect([left(w), shown(w), num(w.app.core.view.open), w.gmail.outOfSight], `${split}, the last`).toEqual(['7 6 4 2', '7', split ? '7' : '', []]);
      w.dispose();
    }
  });

  it('[ on Home, where an archived row stays, goes on all the same', () => {
    const w = up([4, 3, 2, 1].map((n) => m(n, { important: true, unread: false })), { split: true, home: true });
    w.app.core.show('home');
    w.sched.advance(3000);
    key(w, 'j');
    key(w, 'Enter');
    w.sched.advance(5000);
    const from = num(w.app.core.view.open);
    const order = w.app.core.rows().map(num);
    for (const [k, by] of [['[', 1], [']', -1]] as const) {
      const at = order.indexOf(num(w.app.core.view.open));
      key(w, k);
      w.sched.advance(5000);
      expect(num(w.app.core.view.open), `${k} from ${from}`).toBe(order[at + by]);
    }
    w.dispose();
  });

  it('[ and ] do nothing in the list, and Gmail does not get them', () => {
    const w = up(box(3));
    key(w, 'x');
    expect([key(w, '['), key(w, ']')]).toEqual([false, false]);
    w.sched.advance(1000);
    expect([shown(w), ticked(w)]).toEqual(['3 2 1', '3']);
    w.dispose();
  });
});

describe('+, = and -', () => {
  const important = (w: AppWorld): string => [...w.gmail.box.values()].filter((f) => f.important).map((f) => num(f.id)).sort().join(' ');

  it("mark the ticked rows as important, or not, by Gmail's own key: exactly those, and z takes back that and nothing before it", () => {
    for (const [k, was, then] of [['+', false, '2 4'], ['=', false, '2 4'], ['-', true, '1 3 5']] as const) {
      const w = up([5, 4, 3, 2, 1].map((n) => m(n, { important: was })));
      key(w, 'e');
      w.sched.advance(3000);
      w.gmail.byUser(() => key(w, 'z'));
      w.sched.advance(3000);
      key(w, 'k');
      key(w, 's');
      w.sched.advance(3000);
      expect(num(w.app.core.view.cursor)).toBe('5');
      for (let i = 0; i < 2; i++) (key(w, 'j'), key(w, 'x'), key(w, 'j'));
      expect(ticked(w)).toBe('4 2');
      expect(key(w, k)).toBe(false);
      w.sched.advance(5000);
      const before = was ? '1 2 3 4 5' : '';
      // (Our ticks stay, as they do after Add to Tasks: the rows are all still there.)
      expect([important(w), ticked(w), w.gmail.ticks(), w.gmail.outOfSight], k).toEqual([then, '4 2', [], []]);
      expect(w.app.core.facts(t(4))!.important, k).toBe(!was);
      w.gmail.byUser(() => key(w, 'z'));
      w.sched.advance(5000);
      expect([important(w), w.gmail.box.get(t(5))!.starred, shown(w)], k).toEqual([before, true, '5 4 3 2 1']);
      w.dispose();
    }
  });

  it('z right behind it is about it, and not about the change before', () => {
    const w = up([3, 2, 1].map((n) => m(n, { important: false })));
    key(w, 's');
    w.sched.advance(3000);
    key(w, 'x');
    key(w, '=');
    w.sched.advance(60);
    w.gmail.byUser(() => key(w, 'z'));
    w.sched.advance(8000);
    expect([important(w), w.gmail.box.get(t(3))!.starred]).toEqual(['', true]);
    w.dispose();
  });

  it('do nothing with no row ticked, and _ goes to Gmail for the ticked rows', () => {
    const w = up([3, 2, 1].map((n) => m(n, { important: false })));
    const all = asked(w);
    for (const k of ['+', '-', '_']) expect(key(w, k)).toBe(false);
    expect(all).toEqual([]);
    key(w, 'x');
    for (const k of ['+', '=', '-', '_']) key(w, k);
    expect(all.map(([act, ids]) => [act, ids])).toEqual([['key:=', '3'], ['key:=', '3'], ['key:-', '3'], ['key:_', '3']]);
    w.dispose();
  });

  it('with an email up are for Gmail, and about that email', () => {
    const w = up([3, 2, 1].map((n) => m(n, { important: false })));
    const all = asked(w);
    key(w, 'Enter');
    w.sched.advance(5000);
    expect(key(w, '=')).toBe(true);
    w.sched.advance(1000);
    expect([important(w), all]).toEqual(['3', []]);
    w.dispose();
  });
});

describe('the comma and u', () => {
  it('the comma puts the keyboard on the first button over the list; Enter presses it, and any other key is the list\'s again', () => {
    const w = up(box(3));
    expect(key(w, ',')).toBe(false);
    const at = doc(w).activeElement as HTMLElement;
    expect([at.getAttribute(PART), at.classList.contains('T-I-JO'), at.closest(`#${HOST_ID}`) !== null]).toEqual(['select', true, true]);
    key(w, 'j');
    expect([doc(w).activeElement === at, num(w.app.core.view.cursor)]).toEqual([false, '2']);
    key(w, ',');
    key(w, ' ');
    expect(ticked(w)).toBe('3 2 1');
    w.dispose();
  });

  it('u with no email up reads the inbox afresh, as Refresh does; with one up it closes it', () => {
    const w = up(box(3));
    w.gmail.arrive(m(4));
    const { presses } = w.gmail;
    expect(key(w, 'u')).toBe(false);
    w.sched.advance(5000);
    expect([w.gmail.presses > presses, shown(w)]).toEqual([true, '4 3 2 1']);
    key(w, 'Enter');
    w.sched.advance(5000);
    key(w, 'u');
    expect(w.app.core.view.open).toBeNull();
    w.dispose();
  });
});
