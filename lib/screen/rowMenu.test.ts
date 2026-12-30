/**
 * A right click on a row of our list: Gmail's own menu for that row, at the
 * pointer, and what is chosen in it (lib/engine/act/gmails.ts makes Gmail
 * bring it, lib/fakepage/rowMenu.ts is the menu as it was seen live).
 */
import { describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID } from '../engine/column';
import { PLACING } from '../engine/menu';
import { menuItem } from '../fakepage/hands';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? '').replace('thread-f:', '');
const nums = (ids: readonly string[]): string => ids.map(num).join(' ');
const box = (n: number, more: Partial<Facts> = {}): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i), ['A'], { unread: false, ...more }));
const SEEDS = [1, 2, 3, 4, 5, 6];

function up(mails: readonly Facts[], o: AppWorldOptions = {}): AppWorld & { said: string[] } {
  const w = appWorld(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } }) as AppWorld & { said: string[] };
  w.gmail.keys = true;
  w.sched.advance(10_000);
  w.said = [];
  const tell = w.app.engine.onWords;
  w.app.engine.onWords = (words) => (w.said.push(words), tell?.(words));
  return w;
}
const doc = (w: AppWorld): Document => w.gmail.doc;
const host = (w: AppWorld): HTMLElement => doc(w).getElementById(HOST_ID)!;
const rowOf = (w: AppWorld, n: number): HTMLElement => host(w).querySelector<HTMLElement>(`[${ROW}="${t(n)}"]`)!;
const shown = (w: AppWorld): string => nums([...host(w).querySelectorAll(`[${ROW}]`)].map((r) => r.getAttribute(ROW)!));
const ticked = (w: AppWorld): string => nums(w.app.core.rows().filter((id) => w.app.core.view.picked.includes(id)));
const gone = (w: AppWorld): string => nums([...w.gmail.box.values()].filter((f) => !f.inbox).map((f) => f.id));
/** The user right-clicks something there. Returns whether the browser brings its own menu. */
function right(w: AppWorld, el: Element, x = 300, y = 200): boolean {
  const win = doc(w).defaultView!;
  const event = (type: string): Event => new win.MouseEvent(type, { bubbles: true, cancelable: true, button: 2, clientX: x, clientY: y }) as unknown as Event;
  el.dispatchEvent(event('mousedown'));
  el.dispatchEvent(event('mouseup'));
  return el.dispatchEvent(event('contextmenu'));
}
function click(w: AppWorld, el: Element | null): void {
  const win = doc(w).defaultView!;
  w.gmail.byUser(() => {
    for (const type of ['mouseover', 'mousedown', 'mouseup', 'click']) if (el!.isConnected) el!.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event);
  });
}
function key(w: AppWorld, k: string): void {
  const win = doc(w).defaultView!;
  w.gmail.byUser(() => {
    for (const type of ['keydown', 'keypress', 'keyup']) {
      const n = k.length === 1 ? (type === 'keypress' ? k : k.toUpperCase()).charCodeAt(0) : 0;
      (doc(w).activeElement ?? doc(w).body).dispatchEvent(new win.KeyboardEvent(type, { key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, keyCode: n, bubbles: true, cancelable: true }) as unknown as Event);
    }
  });
}
const menu = (w: AppWorld): HTMLElement | null => [...doc(w).querySelectorAll<HTMLElement>('body > [role="menu"]')].find((m) => m.style.display !== 'none' && m.style.visibility !== 'hidden') ?? null;
/** Until a menu of Gmail's is seen, ms. */
function seen(w: AppWorld): number {
  for (let ms = 0; ms < 5000; ms++) {
    if (menu(w) && !doc(w).documentElement.hasAttribute(PLACING)) return ms;
    w.sched.advance(1);
  }
  throw new Error('there is no menu');
}
const rest = (w: AppWorld): unknown[] => [w.gmail.ticks(), w.gmail.outOfSight, w.app.engine.gmails.busy];

describe('a right click on a row', () => {
  it("brings Gmail's own menu at the pointer, with the keys in it, and the row is ticked at once: never the browser's", () => {
    for (const seed of SEEDS) {
      const w = up(box(4), { seed });
      expect(right(w, rowOf(w, 3).querySelector('.y6')!)).toBe(false);
      expect(ticked(w)).toBe('3');
      const ms = seen(w);
      const m = menu(w)!;
      expect([ms < 80, m.className, m.style.left, m.style.top, m.contains(doc(w).activeElement), w.gmail.ticks().map(num)], `seed ${seed}, ${ms}ms`).toEqual([true, 'J-M J-M-ayU Ft', '300px', '200px', true, ['3']]);
      w.dispose();
    }
  });

  it('is about all the ticked rows where the row is one of them, and else about that row alone', () => {
    for (const [on, those] of [[4, '4 2'], [3, '3']] as const) {
      const w = up(box(4));
      w.app.core.pickOnly([t(4), t(2)]);
      right(w, rowOf(w, on));
      seen(w);
      expect([ticked(w), nums(w.gmail.ticks())]).toEqual([those, those]);
      click(w, menuItem(w.gmail, 'Archive'));
      w.sched.advance(4000);
      expect([gone(w), rest(w)]).toEqual([those, [[], [], false]]);
      w.dispose();
    }
  });

  it.each([
    ['Archive', (f: Facts) => !f.inbox && !f.trash],
    ['Delete', (f: Facts) => f.trash],
  ] as const)('%s: the row leaves in that step, the panel counts, and z brings it back', (item, is) => {
    for (const seed of SEEDS) {
      const w = up([...box(3), mail(t(9), ['B'])], { seed, settings: { mode: 'all' } });
      const count = (): string | undefined => w.app.core.bundles().find((b) => b.key === 'label:A')?.total.toString();
      w.app.core.show('label:A');
      w.sched.advance(1000);
      right(w, rowOf(w, 2));
      seen(w);
      click(w, menuItem(w.gmail, item));
      w.sched.advance(1);
      expect([shown(w), count()], `seed ${seed}`).toEqual(['3 1', '2']);
      w.sched.advance(4000);
      expect([is(w.gmail.box.get(t(2))!), shown(w), ticked(w), rest(w)], `seed ${seed}`).toEqual([true, '3 1', '', [[], [], false]]);
      key(w, 'z');
      expect([shown(w), count()], `seed ${seed}`).toEqual(['3 2 1', '3']);
      w.sched.advance(8000);
      expect([w.gmail.box.get(t(2))!.inbox, shown(w), rest(w), w.app.core.commands.failures.length], `seed ${seed}`).toEqual([true, '3 2 1', [[], [], false], 0]);
      w.dispose();
    }
  });

  it('its tick is there for the menu: z does not bring it back, and j and e after that are about the row under the cursor', () => {
    for (const way of [['Archive'], ['Label as', 'B'], ['Move to', 'B']]) {
      const w = up([...box(4), mail(t(9), ['B'])]);
      right(w, rowOf(w, 3));
      seen(w);
      for (const item of way) {
        click(w, menuItem(w.gmail, item) ?? doc(w).querySelector(`body > [role="menu"] [title="${item}"]`));
        w.sched.advance(500);
      }
      w.sched.advance(4000);
      key(w, 'z');
      w.sched.advance(8000);
      expect([shown(w), ticked(w), num(w.app.core.view.cursor)], way[0]).toEqual(['4 3 2 1 9', '', '3']);
      key(w, 'j');
      key(w, 'e');
      w.sched.advance(8000);
      expect([gone(w), w.app.core.commands.failures.length], way[0]).toEqual(['2', 0]);
      w.dispose();
    }
  });

  it('the ticks the user made come back with z, where the row was one of them, and where they went on ticking after the menu was closed', () => {
    for (const first of ['tick', 'menu'] as const) {
      const w = up(box(4));
      if (first === 'tick') w.app.core.pickOnly([t(4), t(2)]);
      right(w, rowOf(w, 4));
      seen(w);
      if (first === 'tick') click(w, menuItem(w.gmail, 'Archive'));
      else {
        key(w, 'Escape');
        w.sched.advance(1000);
        w.app.core.pick(t(2));
        key(w, 'e');
      }
      w.sched.advance(4000);
      expect([gone(w), ticked(w)], first).toEqual(['4 2', '']);
      key(w, 'z');
      w.sched.advance(8000);
      expect([gone(w), ticked(w)], first).toEqual(['', '4 2']);
      w.dispose();
    }
  });

  it('Mute, Move to and a time under Snooze: Gmail does it to that row, it leaves our list, and z brings it back', () => {
    for (const way of [['Mute'], ['Move to', 'B'], ['Snooze', 'Tomorrow']]) {
      const w = up([...box(3), mail(t(9), ['B'])]);
      right(w, rowOf(w, 2), 310, 220);
      seen(w);
      click(w, menuItem(w.gmail, way[0]!));
      if (way[0] === 'Snooze') {
        // (Its menu is another one, that Gmail has where its button is: it stands where the first one stood, and is not seen before.)
        seen(w);
        expect([menu(w)!.style.left, menu(w)!.style.top, w.gmail.ticks().map(num)]).toEqual(['310px', '220px', ['2']]);
      }
      if (way[1]) click(w, menuItem(w.gmail, way[1]));
      w.sched.advance(4000);
      expect([way[0], gone(w), shown(w), rest(w)]).toEqual([way[0], '2', '3 1 9', [[], [], false]]);
      key(w, 'z');
      w.sched.advance(8000);
      expect([way[0], gone(w), shown(w)]).toEqual([way[0], '', '3 2 1 9']);
      w.dispose();
    }
  });

  it('an entry is picked after a minute: it does what it does at once, the times to snooze to come up, and nothing is said', () => {
    for (const [first, ...then] of [['Snooze', 'Tomorrow'], ['Archive'], ['Mark as unread']]) {
      const w = up(box(3));
      right(w, rowOf(w, 2), 310, 220);
      seen(w);
      w.sched.advance(60_000);
      click(w, menuItem(w.gmail, first!));
      if (then[0]) {
        expect(seen(w)).toBeLessThan(100);
        expect([menu(w)!.style.left, menu(w)!.style.top]).toEqual(['310px', '220px']);
        w.sched.advance(60_000);
        click(w, menuItem(w.gmail, then[0]));
      }
      w.sched.advance(6000);
      expect([w.said, gone(w), w.gmail.box.get(t(2))!.unread, rest(w)], first).toEqual([[], first === 'Mark as unread' ? '' : '2', first === 'Mark as unread', [[], [], false]]);
      w.dispose();
    }
  });

  it('Mark as unread, and a label under Label as: the row stays, and says so', () => {
    const w = up([...box(3), mail(t(9), ['B'])]);
    right(w, rowOf(w, 2));
    seen(w);
    click(w, menuItem(w.gmail, 'Mark as unread'));
    w.sched.advance(3000);
    expect([w.gmail.box.get(t(2))!.unread, w.app.core.facts(t(2))!.unread, shown(w), rest(w)]).toEqual([true, true, '3 2 1 9', [[], [], false]]);
    right(w, rowOf(w, 1));
    seen(w);
    click(w, menuItem(w.gmail, 'Label as'));
    click(w, [...doc(w).querySelectorAll('.aX1 .J-LC')].find((it) => it.getAttribute('title') === 'B')!);
    w.sched.advance(4000);
    expect([w.gmail.box.get(t(1))!.labels, w.app.core.facts(t(1))!.labels, rest(w)]).toEqual([['A', 'B'], ['A', 'B'], [[], [], false]]);
    w.dispose();
  });

  it('Archive on Home: the row stays there, archived, and its tick is used up as by our own key', () => {
    const w = up(box(3, { important: true }));
    w.app.core.show('home');
    w.sched.advance(8000);
    expect(shown(w)).toBe('3 2 1');
    right(w, rowOf(w, 2));
    seen(w);
    click(w, menuItem(w.gmail, 'Archive'));
    w.sched.advance(4000);
    expect([shown(w), ticked(w), gone(w), rest(w)]).toEqual(['3 2 1', '', '2', [[], [], false]]);
    w.dispose();
  });

  it('Escape: the menu is closed, nothing has happened, the row stays ticked as in Gmail, and the keys are with our list', () => {
    const w = up(box(4));
    right(w, rowOf(w, 3));
    seen(w);
    key(w, 'Escape');
    expect(menu(w)).toBeNull();
    w.sched.advance(1000);
    expect([ticked(w), shown(w), gone(w), rest(w), doc(w).documentElement.hasAttribute(PLACING), w.said]).toEqual(['3', '4 3 2 1', '', [[], [], false], false, []]);
    key(w, 'j');
    expect(num(w.app.core.view.cursor)).toBe('3');
    key(w, 'e');
    w.sched.advance(4000);
    expect([shown(w), gone(w)]).toEqual(['4 2 1', '3']);
    w.dispose();
  });

  it('on another row while the menu is up: the menu is for that one', () => {
    const w = up(box(4));
    right(w, rowOf(w, 3));
    seen(w);
    right(w, rowOf(w, 1), 320, 260);
    w.sched.advance(300);
    expect([ticked(w), menu(w)!.style.left, w.gmail.ticks().map(num)]).toEqual(['1', '320px', ['1']]);
    w.dispose();
  });
});

describe('there is no menu', () => {
  it('for mail that left the inbox somewhere else meanwhile: the user is told, the row is ticked, and nothing else has happened', () => {
    const w = up(box(5), { page: 3 });
    // (Where Gmail has it on another page there is one: act/far.test.ts.)
    w.gmail.box.set(t(1), { ...w.gmail.box.get(t(1))!, inbox: false });
    expect(right(w, rowOf(w, 1))).toBe(false);
    w.sched.advance(12_000);
    expect([menu(w), ticked(w), w.said, shown(w), rest(w)]).toEqual([null, '1', ["Couldn't open Gmail's menu for the conversation."], '5 4 3 2 1', [[], [], false]]);
    // Nor for others that are ticked with it, though Gmail has those at hand.
    w.app.core.pickOnly([t(5), t(1)]);
    right(w, rowOf(w, 1));
    w.sched.advance(12_000);
    expect([menu(w), w.said.at(-1), rest(w)]).toEqual([null, "Couldn't open Gmail's menu for 2 conversations.", [[], [], false]]);
    w.dispose();
  });

  it('for a row of a further page that is ticked with one of the first, with no list known that has both: not for the other one either', () => {
    const w = up(box(5).map((f) => ({ ...f, labels: [] })), { page: 3 });
    w.app.core.pickOnly([t(5), t(1)]);
    right(w, rowOf(w, 1));
    for (let ms = 0; ms < 6000; ms++) {
      w.sched.advance(1);
      expect(menu(w), `${ms}ms`).toBe(null);
    }
    expect([ticked(w), w.said, shown(w), rest(w)]).toEqual(['5 1', ["Couldn't open Gmail's menu for 2 conversations."], '5 4 3 2 1', [[], [], false]]);
    w.dispose();
  });

  it('while an email is read beside the list: the user is told, and the email stays', () => {
    const w = up(box(3), { split: true });
    w.app.core.open(t(3));
    w.sched.advance(5000);
    right(w, rowOf(w, 2));
    w.sched.advance(6000);
    expect([menu(w), num(w.app.core.view.open), w.said, rest(w)]).toEqual([null, '3', ["Couldn't open Gmail's menu for the conversation."], [[], [], false]]);
    w.dispose();
  });

  it('for other rows than the ones that were meant: where Gmail has ticked another one it is closed before it is seen', () => {
    const w = up(box(4));
    const list = w.app.engine.homeView()!;
    // (Gmail does it itself: nobody presses the mouse.)
    const click = (): unknown => list.querySelector('tr.zA .oZ-jc')!.dispatchEvent(new (doc(w).defaultView!.MouseEvent)('click', { bubbles: true, cancelable: true }) as unknown as Event);
    list.addEventListener('contextmenu', click);
    right(w, rowOf(w, 3));
    for (let ms = 0; ms < 1000; ms++) {
      expect(!!menu(w) && !doc(w).documentElement.hasAttribute(PLACING)).toBe(false);
      w.sched.advance(1);
    }
    expect([w.said, gone(w)]).toEqual([["Couldn't open Gmail's menu for the conversation."], '']);
    w.dispose();
  });

  it('for mail nobody has seen: right after the last row of a bundle went, and on a row that is still coming in', () => {
    const w = up([mail(t(3), ['Work']), mail(t(2), ['Play']), mail(t(1), ['Play'])], { settings: { mode: 'all' } });
    w.app.core.show('label:Work');
    w.sched.advance(1000);
    key(w, 'e');
    expect(w.app.core.view.key).toBe('label:Play');
    // (The browser's own does not come either.)
    expect(right(w, rowOf(w, 2))).toBe(false);
    w.sched.advance(2000);
    expect([menu(w), ticked(w)]).toEqual([null, '']);
    right(w, rowOf(w, 2));
    seen(w);
    expect(ticked(w)).toBe('2');
    w.dispose();
  });

  it("over what is no row: there the browser's is as good as any", () => {
    const w = up(box(2));
    expect(right(w, host(w).querySelector('.tidings-band')!)).toBe(true);
    w.sched.advance(1000);
    expect([menu(w), ticked(w)]).toEqual([null, '']);
    w.dispose();
  });
});
