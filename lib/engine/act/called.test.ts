/**
 * A menu of Gmail's that the user asked for and went on from before it was up
 * (called.ts): it never comes, no key goes to it, and what the
 * next key does it does at once. Whenever that key comes: before Gmail's button
 * was pressed, while the menu is on its way, and as it stands there unseen.
 */
import { describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../../core/types';
import { AWAY } from '../dom';
import { PLACING } from '../menu';
import { shutBy } from '../../fakepage/shut';
import { appWorld, type AppWorld, type AppWorldOptions } from '../../fakepage/world';
import { mail } from '../../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? '').replace('thread-f:', '');
const box = (n: number, labels: string[] = []): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i), labels, { unread: false }));
const doc = (w: AppWorld): Document => w.gmail.doc;

/** Every menu of Gmail's that anyone saw, and every key that went to one of them. */
interface Watched extends AppWorld {
  seen: string[];
  theirs: string[];
}
/** (One that Gmail has on show and that is put away nobody sees: closed.ts.) */
const menus = (w: AppWorld): HTMLElement[] => [...doc(w).querySelectorAll<HTMLElement>('body > div[role="menu"]')].filter((m) => m.style.display !== 'none' && !m.hasAttribute(AWAY));
function up(mails: readonly Facts[], o: AppWorldOptions = {}): Watched {
  const w = Object.assign(appWorld(mails, { ...o, quirks: { bySelf: 0 } }), { seen: [] as string[], theirs: [] as string[] });
  w.gmail.keys = w.gmail.moves = true;
  shutBy(doc(w), 'seen');
  w.app.engine.onWords = (words) => void w.seen.push(words);
  w.sched.advance(10_000);
  return w;
}
function wait(w: Watched, ms: number): void {
  // (Each ms at first, when things come and go.)
  for (let i = 0; i <= ms; i++) {
    if ((i < 400 || i % 20 === 0) && !doc(w).documentElement.hasAttribute(PLACING)) for (const m of menus(w)) if (!w.seen.includes(m.className)) w.seen.push(m.className);
    if (i < ms) w.sched.advance(1);
  }
}
function key(w: Watched, k: string): void {
  const win = doc(w).defaultView!;
  for (const type of ['keydown', 'keypress', 'keyup'] as const) {
    if (type === 'keypress' && k.length > 1) continue;
    const n = k === 'Escape' ? 27 : k === '!' && type !== 'keypress' ? 49 : type === 'keypress' ? k.charCodeAt(0) : k.toUpperCase().charCodeAt(0);
    const at = doc(w).activeElement ?? doc(w).body;
    const menu = at.closest('[role="menu"]');
    const hears = (e: Event): void => void ((e as KeyboardEvent).key === k && w.theirs.push(`${type} ${k}`));
    menu?.addEventListener(type, hears);
    at.dispatchEvent(new win.KeyboardEvent(type, { key: k, code: /^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : k, keyCode: n, bubbles: true, cancelable: true, composed: true }) as unknown as Event);
    menu?.removeEventListener(type, hears);
  }
}
const cursor = (w: AppWorld): string => num(w.app.core.view.cursor);
const ticked = (w: AppWorld): string => w.app.core.rows().filter((id) => w.app.core.view.picked.includes(id)).map(num).join(' ');
const gone = (w: AppWorld): string => w.gmail.order.filter((id) => !w.gmail.box.get(id)!.inbox).map(num).sort().join(' ');
/** At rest: nothing ticked in Gmail, nothing pressed that no user could have pressed, no menu, and nothing of Gmail's has the focus. */
const rest = (w: AppWorld): unknown[] => [w.gmail.ticks(), w.gmail.outOfSight, w.app.engine.gmails.busy, menus(w).length, doc(w).documentElement.hasAttribute(PLACING), !!doc(w).activeElement?.closest('[role="menu"], .T-I')];
const REST = [[], [], false, 0, false, false];

/** So many ms after the key for the menu the user goes on: with it, as the button is pressed, as the menu comes, while it is there unseen. */
const LATER = [0, 5, 8, 11, 13, 20, 28, 40];
/** Until its menu is seen, ms: nothing calls it off from there on. */
function comes(w: Watched, k: string): number {
  key(w, k);
  for (let ms = 0; ms < 500; ms++) {
    if (menus(w).length && !doc(w).documentElement.hasAttribute(PLACING)) return ms;
    w.sched.advance(1);
  }
  throw new Error('there is no menu');
}

describe('the next key, before the menu is up', () => {
  it.each([
    ['b', '', 'Escape', '4', ''],
    ['b', '', 'j', '3', ''],
    ['v', 'x', 'Escape', '4', '4'],
    // (Not a letter behind v: that is for the box of the menu, lib/screen/replyKeys.test.ts.)
    ['.', 'x', 'j', '3', '4'],
    ['b', 'x', 'k', '4', '4'],
  ])('%s after "%s", then %s: no menu, no words, and the key does what it does at once', (menu, before, next, at, ticks) => {
    let tried = 0;
    for (const seed of [1, 2]) {
      const first = up(box(4), { seed });
      if (before) key(first, before);
      wait(first, 300);
      const ms = comes(first, menu);
      first.dispose();
      for (const later of LATER.filter((n) => n < ms)) {
        const w = up(box(4), { seed });
        if (before) key(w, before);
        wait(w, 300);
        key(w, menu);
        wait(w, later);
        key(w, next);
        expect([cursor(w), ticked(w)], `seed ${seed}, ${later} of ${ms}ms`).toEqual([at, ticks]);
        wait(w, 4500);
        expect([w.seen, w.theirs, gone(w), rest(w)], `seed ${seed}, ${later} of ${ms}ms`).toEqual([[], [], '', REST]);
        w.dispose();
        tried++;
      }
    }
    expect(tried).toBeGreaterThan(4);
  });

  it('while Gmail is still at something else: nothing is pressed at all, and its rows are not ticked any more', () => {
    for (const next of ['Escape', 'j']) {
      const w = up(box(5));
      w.gmail.noticeMs = [900, 900];
      key(w, 'e');
      wait(w, 50);
      key(w, 'b');
      wait(w, 60);
      key(w, next);
      wait(w, 5000);
      expect([w.seen, w.theirs, gone(w), rest(w)]).toEqual([[], [], '5', REST]);
      w.dispose();
    }
  });

  it('a press of the mouse calls it off as well, and what it does it does', () => {
    for (const later of [0, 5, 12, 20, 30]) {
      const w = up(box(4));
      key(w, 'b');
      wait(w, later);
      const view = doc(w).defaultView!;
      doc(w).body.dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true, cancelable: true }) as unknown as Event);
      wait(w, 4500);
      expect([w.seen, gone(w), rest(w)], `${later}ms`).toEqual([[], '', REST]);
      w.dispose();
    }
  });

  it('is another menu: that one comes, once, and the first is never seen', () => {
    for (const later of [0, 8, 12, 20, 30]) {
      const w = up(box(4));
      key(w, 'x');
      wait(w, 300);
      key(w, 'b');
      wait(w, later);
      key(w, 'v');
      wait(w, 1500);
      expect([w.seen.length, menus(w).length, menus(w)[0]?.matches('.aX2'), menus(w)[0]?.contains(doc(w).activeElement)], `${later}ms`).toEqual([1, 1, true, true]);
      w.dispose();
    }
  });

  it.each([['b', '.brx'], ['.', '.fake-more']])('is e, with the menu of %s there and not yet seen: the mail is archived by it, and the menu gets nothing of the key', (opens, menu) => {
    const w = up(box(4));
    key(w, 'x');
    wait(w, 300);
    // (It is much too wide for longer than any of ours would be.)
    const el = (doc(w).defaultView as unknown as { HTMLElement: { prototype: HTMLElement } }).HTMLElement.prototype;
    const was = el.getBoundingClientRect;
    el.getBoundingClientRect = function () {
      return this.matches(menu) ? ({ left: 0, top: 0, right: 1130, bottom: 160, width: 1130, height: 160 } as DOMRect) : was.call(this);
    };
    try {
      key(w, opens);
      wait(w, 120);
      // (More's keys are heard at its button.)
      expect([w.seen, menus(w)[0]?.matches(menu), !!doc(w).activeElement?.closest(`${menu}, .G-atb .nf:not([data-tidings-bar])`)]).toEqual([[], true, true]);
      key(w, 'e');
      expect([w.theirs, w.app.core.rows().map(num).join(' ')]).toEqual([[], '3 2 1']);
      wait(w, 5000);
      expect([w.seen, w.theirs, gone(w), rest(w)]).toEqual([[], [], '4', REST]);
    } finally {
      el.getBoundingClientRect = was;
      w.dispose();
    }
  });

  it("is j behind the key for More: Gmail's own is closed by an Escape at its button, and the next . brings it at the first press", () => {
    const w = up(box(4));
    key(w, 'x');
    wait(w, 300);
    const { more } = (w.gmail as unknown as { gmails: { more: { up: boolean; press(b: Element): void } } }).gmails;
    key(w, '.');
    // (Gmail's button was pressed, and its menu is on its way.)
    for (let ms = 0; !doc(w).documentElement.hasAttribute(PLACING); ms++) w.sched.advance(1);
    key(w, 'j');
    wait(w, 1500);
    expect([w.seen, more.up, cursor(w), rest(w)]).toEqual([[], false, '3', REST]);
    expect(comes(w, '.')).toBeLessThan(200);
    w.dispose();
  });

  it('Shift alone, and the same key held down, are no other key: the menu comes', () => {
    for (const how of ['Shift', 'held']) {
      const w = up(box(4));
      const win = doc(w).defaultView!;
      key(w, 'b');
      doc(w).body.dispatchEvent(new win.KeyboardEvent('keydown', { ...(how === 'Shift' ? { key: 'Shift', code: 'ShiftLeft' } : { key: 'b', code: 'KeyB', repeat: true }), bubbles: true, cancelable: true }) as unknown as Event);
      wait(w, 500);
      expect(menus(w).length, how).toBe(1);
      w.dispose();
    }
  });
});

describe('what is a change, and no menu', () => {
  it.each(['!', 'm'])('%s on ticked rows is done, whatever key comes right behind it, and that key does what it does', (k) => {
    for (const later of [0, 5, 12, 20, 30]) {
      const w = up(box(5));
      key(w, 'x');
      wait(w, 300);
      key(w, k);
      wait(w, later);
      key(w, 'j');
      expect(cursor(w), `${later}ms`).toBe('4');
      wait(w, 5000);
      expect([w.seen, w.theirs, gone(w), rest(w)], `${later}ms`).toEqual([[], [], '5', REST]);
      w.dispose();
    }
  });

  it('is not given up for the next one, nor for a menu, while Gmail is at something else', () => {
    for (const [next, all] of [['m', '3 4 5'], ['v', '4 5']] as const) {
      const w = up(box(5));
      w.gmail.noticeMs = [900, 900];
      key(w, 'e');
      key(w, 'x');
      key(w, '!');
      key(w, 'x');
      key(w, 'j');
      key(w, 'x');
      key(w, next);
      wait(w, 6000);
      expect([gone(w), menus(w).length], next).toEqual([all, next === 'v' ? 1 : 0]);
      w.dispose();
    }
  });
});

describe('Move to, closed again right after it came', () => {
  /** v on the ticked row, and Escape so long after the menu was there to be seen. */
  const hasty = (after: number, seed = 1): Watched => {
    const w = up(box(5), { seed });
    key(w, 'x');
    wait(w, 300);
    comes(w, 'v');
    w.sched.advance(after);
    key(w, 'Escape');
    return w;
  };
  const moveTo = (w: Watched): HTMLElement => doc(w).querySelector<HTMLElement>('body > .aX2')!;

  it('does not come back, although Gmail puts it on show once more with the keys in it: what is typed is for our list', () => {
    for (const after of [0, 20, 90, 200]) {
      const w = hasty(after);
      w.seen.length = w.theirs.length = 0;
      wait(w, 25);
      w.seen.length = 0;
      const at = cursor(w);
      let theirs = false;
      for (let ms = 0; ms < 120; ms++) {
        if (ms % 30 === 0) key(w, 'j');
        wait(w, 1);
        theirs ||= !!doc(w).activeElement?.closest('[role="menu"]');
      }
      expect([at, cursor(w), w.seen, w.theirs, theirs, ticked(w)], `${after}ms`).toEqual(['5', '1', [], [], false, '5']);
      // (Gmail did have it on show, but for the one that was up for long enough.)
      expect(moveTo(w).style.display === 'none').toBe(after >= 150);
      wait(w, 3000);
      expect([w.seen, w.theirs, gone(w), rest(w)], `${after}ms`).toEqual([[], [], '', REST]);
      w.dispose();
    }
  });

  it('nor does it with another menu asked for right behind the Escape', () => {
    const w = hasty(10);
    key(w, 'b');
    wait(w, 25);
    w.seen.length = 0;
    wait(w, 1000);
    expect([w.seen, menus(w).map((m) => m.className)]).toEqual([['J-M brx brx-ayU'], ['J-M brx brx-ayU']]);
    w.dispose();
  });

  it('comes at once when it is asked for again, and Escape closes that one', () => {
    // (It stands there for 18ms after the Escape.)
    for (const pause of [20, 40, 80, 600]) {
      const w = hasty(10);
      wait(w, pause);
      expect(comes(w, 'v'), `${pause}ms later`).toBeLessThan(60);
      expect(moveTo(w).contains(doc(w).activeElement)).toBe(true);
      wait(w, 200);
      key(w, 'Escape');
      w.seen.length = 0;
      wait(w, 25);
      w.seen.length = 0;
      wait(w, 1500);
      expect([w.seen, gone(w), rest(w), moveTo(w).hasAttribute(AWAY)], `${pause}ms later`).toEqual([[], '', REST, false]);
      w.dispose();
    }
  });
});
