/**
 * The user works Gmail's own buttons, menus and keys next to ours: what our
 * list shows then, and what z takes back. The page is lib/fakepage's, with
 * the core and its runner, and no screen.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { HOME, INBOX, labelView, type Facts, type Op, type ThreadId } from '../core/types';
import { menuItem, readersButton } from '../fakepage/hands';
import type { TestPage } from '../fakepage/testPage';
import { pageStarted, type PageWorld, type PageWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { Theirs } from './theirs';

const ARCHIVE: Op = { type: 'archive' };
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
const t = (n: number): ThreadId => 'thread-f:' + n;
const nums = (ids: readonly ThreadId[]): string => ids.map((id) => id.replace('thread-f:', '')).join(' ');
const five = (): Facts[] => [5, 4, 3, 2, 1].map((n) => mail(t(n), ['A'], { unread: false }));

/** The user presses this with the mouse: down, up, and the click that follows. */
function byMouse(page: TestPage, el: Element | null | undefined, at = { clientX: 0, clientY: 0 }): void {
  if (!el) throw new Error('there is nothing to press');
  const view = page.doc.defaultView as unknown as { MouseEvent: typeof MouseEvent };
  page.byUser(() => {
    for (const type of ['mousedown', 'mouseup', 'click']) if (el.isConnected) el.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, ...at }));
  });
}
/** The number of the key a sign is on. */
const SIGNS: Record<string, number> = { '!': 49, '=': 187, '-': 189 };
/** The user types this, where the focus is. */
function byKey(page: TestPage, key: string): void {
  const view = page.doc.defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent };
  const down = key in SIGNS ? SIGNS[key]! : key.length === 1 ? key.toUpperCase().charCodeAt(0) : { Enter: 13, Escape: 27, ArrowDown: 40, ArrowUp: 38 }[key]!;
  page.byUser(() => {
    for (const type of key.length === 1 ? ['keydown', 'keypress', 'keyup'] : ['keydown', 'keyup']) {
      const n = type === 'keypress' ? key.charCodeAt(0) : down;
      (page.doc.activeElement ?? page.doc.body).dispatchEvent(new view.KeyboardEvent(type, { key, keyCode: n, bubbles: true, cancelable: true, composed: true } as KeyboardEventInit));
    }
  });
}

let w: PageWorld;
afterEach(() => w.dispose());

function world(o: PageWorldOptions = {}, mails = five()): void {
  w = pageStarted(mails, o);
  w.gmail.keys = true;
}
/** Our list, and Gmail's inbox. */
const ours = (): string => nums(w.core.rows(INBOX));
const gmails = (): string => nums(w.gmail.query(INBOX).map((f) => f.id));
const asked = (): string[] => w.calls.flatMap((c) => (c.type === 'act' ? [`act ${c.op.type} ${nums(c.ids)}`] : c.type === 'undo' ? [`undo ${c.of < 0 ? 'theirs' : 'ours'}`] : []));
const failed = (): string => w.core.commands.failures.map((c) => nums(c.ids)).join();
const until = (so: () => boolean, ms = 6000): void => {
  for (let n = 0; !so(); n++) {
    if (n > ms) throw new Error('that never came to be');
    w.sched.advance(1);
  }
};
const undoUp = (): HTMLElement | null => w.gmail.doc.querySelector<HTMLElement>('.b8.UC.bAp #link_undo');
/** The user does this, and Gmail's notice for it comes, with its Undo: another one than was up before. */
function noticed(does: () => void): void {
  const was = undoUp();
  does();
  until(() => !!undoUp() && undoUp() !== was);
  w.sched.advance(200);
}
/** The email comes up in Gmail's reader, and stays there for a while. */
function read(n: number): void {
  w.core.open(t(n));
  until(() => w.gmail.opened === t(n));
  w.sched.advance(4000);
}
const press = (act: string): void => byMouse(w.gmail, readersButton(w.gmail, act));
/** An item of the menu that comes up. */
function pick(words: string, how: 'mouse' | 'keys' = 'mouse'): void {
  until(() => !!menuItem(w.gmail, words));
  if (how === 'mouse') return byMouse(w.gmail, menuItem(w.gmail, words));
  while (!menuItem(w.gmail, words)!.classList.contains('J-N-JT')) byKey(w.gmail, 'ArrowDown');
  byKey(w.gmail, 'Enter');
}

const LONE: [string, () => void][] = [
  ['Report spam', () => press('9')],
  ['Report spam, with its key', () => byKey(w.gmail, '!')],
  ['Mute, under More', () => (press('More'), pick('Mute'))],
  // (That menu takes no focus: the keys for it are pressed on its button.)
  ['Mute, under More, with keys', () => (press('More'), pick('Mute', 'keys'))],
  ['Mute, with its key', () => byKey(w.gmail, 'm')],
  ['Snooze', () => (press('290'), pick('Tomorrow'))],
  ['Snooze, with keys alone', () => (byKey(w.gmail, 'b'), pick('Tomorrow', 'keys'))],
  ['Move to', () => (press('Move to'), pick('A'))],
  ['Move to, with its key', () => (byKey(w.gmail, 'v'), pick('Spam'))],
];

describe("a button of the reader's that is one of our keys too", () => {
  it.each([
    ['Archive', '7'],
    ['Delete', '10'],
  ])('%s: our list and the counts follow at the press, the next email is up, and z has Gmail take it back', (_name, act) => {
    for (const seed of SEEDS) {
      world({ seed });
      read(4);
      press(act);
      w.sched.advance(1);
      expect(ours(), `seed ${seed}`).toBe('5 3 2 1');
      expect(w.core.rows(labelView('A'))).toHaveLength(4);
      until(() => w.gmail.opened === t(3));
      until(() => !!undoUp());
      expect(asked()).toEqual([]);
      w.core.undo();
      expect(ours()).toBe('5 4 3 2 1');
      w.sched.advance(8000);
      expect([gmails(), ours(), failed()], `seed ${seed}`).toEqual(['5 4 3 2 1', '5 4 3 2 1', '']);
      expect(asked()).toEqual(['undo theirs']);
      w.dispose();
    }
  });

  it('Mark as unread: the email closes, as with our own key, and is unread in our list', () => {
    world();
    read(4);
    press('2');
    w.sched.advance(1);
    expect([w.core.facts(t(4))!.unread, w.core.view.open]).toEqual([true, null]);
    w.sched.advance(8000);
    expect([w.gmail.onShow, w.gmail.box.get(t(4))!.unread, w.core.facts(t(4))!.unread]).toEqual(['home', true, true]);
    w.core.undo();
    w.sched.advance(8000);
    expect([w.gmail.box.get(t(4))!.unread, w.core.facts(t(4))!.unread]).toEqual([false, false]);
  });

  it('not taken by Gmail, it is off our list again, and nothing of ours does it over', () => {
    world();
    read(4);
    w.gmail.quirks = { ...w.gmail.quirks, dropped: 1 };
    w.core.goes = () => 'list';
    press('7');
    w.sched.advance(1);
    expect(ours()).toBe('5 3 2 1');
    w.gmail.quirks = { ...w.gmail.quirks, dropped: 0 };
    w.sched.advance(20000);
    expect([ours(), gmails(), failed()]).toEqual(['5 4 3 2 1', '5 4 3 2 1', '']);
    expect(asked()).toEqual([]);
  });

  it.each([
    ['Archive', '7'],
    ['Report spam', '9'],
  ])('%s, pressed twice: it is one change, for our list and for z', (_name, act) => {
    for (const seed of SEEDS) {
      world({ seed });
      w.core.actOn([t(1)], ARCHIVE);
      w.sched.advance(3000);
      read(4);
      press(act);
      w.sched.advance(60);
      press(act);
      w.sched.advance(3000);
      w.core.undo();
      w.sched.advance(8000);
      expect([ours(), gmails(), failed()], `seed ${seed}`).toEqual(['5 4 3 2', '5 4 3 2', '']);
      w.dispose();
    }
  });

  it('Archive over an email that is up for a label of ours: that Gmail leaves it says nothing of the label', () => {
    for (const seed of SEEDS) {
      world({ seed });
      w.gmail.labels = ['B'];
      w.core.actOn([t(4)], ARCHIVE);
      w.sched.advance(3000);
      w.said.length = 0;
      // (Gmail does not take the press of the label's menu, and does take the user's.)
      const { quirks } = w.gmail;
      w.gmail.quirks = { ...quirks, dropped: 1 };
      w.core.actOn([t(4)], { type: 'label', label: 'B', on: true });
      until(() => w.said.some((ev) => ev.type === 'told'));
      w.gmail.quirks = quirks;
      // (Its toolbar is there: press() finds the button.)
      press('7');
      w.sched.advance(20_000);
      expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed()], `seed ${seed}`).toEqual([['A', 'B'], ['A', 'B'], '']);
      w.dispose();
    }
  });

  it('is held by the mouse and let go of beside it: nothing is made of that', () => {
    world();
    read(4);
    const view = w.gmail.doc.defaultView as unknown as { MouseEvent: typeof MouseEvent };
    readersButton(w.gmail, '7')!.dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true }));
    readersButton(w.gmail, '10')!.dispatchEvent(new view.MouseEvent('mouseup', { bubbles: true }));
    w.sched.advance(6000);
    expect([ours(), w.gmail.opened]).toEqual(['5 4 3 2 1', t(4)]);
  });
});

describe('what no key of ours does', () => {
  it.each(LONE)("%s: the email leaves our list as Gmail leaves it, the next one is up, and z is Gmail's own Undo", (_name, does) => {
    for (const seed of SEEDS) {
      world({ seed });
      w.core.actOn([t(1)], ARCHIVE);
      w.sched.advance(3000);
      read(4);
      w.calls.length = 0;
      const was = undoUp();
      does();
      until(() => ours() === '5 3 2', 2000);
      until(() => w.gmail.opened === t(3));
      until(() => !!undoUp() && undoUp() !== was);
      w.core.undo();
      expect(ours()).toBe('5 4 3 2');
      w.sched.advance(8000);
      expect([gmails(), ours(), failed(), w.gmail.outOfSight.join()], `seed ${seed}`).toEqual(['5 4 3 2', '5 4 3 2', '', '']);
      expect(asked()).toEqual(['undo theirs']);
      w.dispose();
    }
  });

  it.each([
    ['Mute, with its key', () => byKey(w.gmail, 'm')],
    ['Snooze', () => (press('290'), pick('Tomorrow'))],
    ['the x of a label', () => byMouse(w.gmail, w.gmail.doc.querySelector('.hN[data-name="A"]')!.closest('.ahR')!.querySelector('.hO'))],
  ] as [string, () => void][])('%s, and z before anything has shown of it: z is about that, and not about the change before it', (_name, does) => {
    for (const seed of SEEDS) {
      world({ seed });
      w.core.actOn([t(1)], ARCHIVE);
      w.sched.advance(3000);
      read(4);
      w.calls.length = 0;
      does();
      w.core.undo();
      w.sched.advance(12000);
      expect([gmails(), w.gmail.box.get(t(4))!.labels.join(), failed()], `seed ${seed}`).toEqual(['5 4 3 2', 'A', '']);
      expect(asked()).toEqual(['undo theirs']);
      w.core.close();
      w.sched.advance(5000);
      expect([ours(), w.core.facts(t(4))!.labels.join()], `seed ${seed}`).toEqual(['5 4 3 2', 'A']);
      w.dispose();
    }
  });

  it('a key of Gmail that did nothing, and z right behind it: nothing older is taken back, and it is said', () => {
    world();
    w.core.actOn([t(1)], ARCHIVE);
    w.sched.advance(3000);
    w.gmail.keys = false;
    read(4);
    byKey(w.gmail, 'm');
    w.core.undo();
    w.sched.advance(8000);
    expect([ours(), gmails(), w.core.commands.failures.length]).toEqual(['5 4 3 2', '5 4 3 2', 1]);
    w.core.undo();
    expect(ours()).toBe('5 4 3 2 1');
    // (It goes by its id, and nothing is loaded under the email that is being read.)
    w.core.close();
    w.sched.advance(8000);
    expect([ours(), gmails()]).toEqual(['5 4 3 2 1', '5 4 3 2 1']);
  });

  it('Move to, to another tab of the inbox: the mail stays in our list, and z takes that back', () => {
    world();
    read(4);
    noticed(() => (press('Move to'), pick('Promotions')));
    expect([ours(), gmails(), w.core.view.open]).toEqual(['5 4 3 2 1', '5 4 3 2 1', t(4)]);
    w.calls.length = 0;
    w.core.undo();
    w.sched.advance(6000);
    expect([ours(), asked(), failed()]).toEqual(['5 4 3 2 1', ['undo theirs'], '']);
  });

  it.each<[string, () => void, 'starred' | 'important', string]>([
    ['=', () => byKey(w.gmail, '='), 'important', '4'],
    ['Mark as important under More', () => (press('More'), pick('Mark as important')), 'important', '4'],
    ['Add star under More', () => (press('More'), pick('Add star')), 'starred', ''],
  ])("%s, and z once Gmail's Undo for it is gone: nothing older is taken back, and where it stays that is said", (_name, does, what, stays) => {
    world();
    w.core.actOn([t(1)], ARCHIVE);
    w.sched.advance(3000);
    read(4);
    noticed(does);
    w.sched.advance(20_000);
    expect([w.gmail.box.get(t(4))![what], w.gmail.opened]).toEqual([true, t(4)]);
    w.core.undo();
    w.sched.advance(8000);
    // (The star at the subject may not know of one that was put on by the menu: then it comes off once the list is back.)
    w.core.close();
    w.sched.advance(8000);
    expect([ours(), gmails(), w.core.commands.failures.length, !!w.gmail.box.get(t(4))![what]]).toEqual(['5 4 3 2', '5 4 3 2', stays ? 1 : 0, !!stays]);
    w.core.undo();
    expect(ours()).toBe('5 4 3 2 1');
  });

  it.each<[string, 'starred' | 'unread', boolean, 'mouse' | 'keys']>([
    ['Add star', 'starred', true, 'mouse'],
    ['Add star', 'starred', true, 'keys'],
    ['Remove star', 'starred', false, 'mouse'],
    ['Remove star', 'starred', false, 'keys'],
    ['Mark as unread', 'unread', true, 'mouse'],
    ['Mark as unread', 'unread', true, 'keys'],
  ])('%s under More: the email is %s: %s in our list at once, with the %s, and z takes back that and nothing older', (words, what, is, how) => {
    for (const seed of SEEDS.slice(0, 4))
      for (const ms of [20, 3000, 20_000]) {
        const at = `seed ${seed}, z after ${ms} ms`;
        world({ seed }, [5, 4, 3, 2, 1].map((n) => mail(t(n), ['A'], { unread: false, starred: what === 'starred' && !is && n === 4 })));
        const state = (): (boolean | undefined)[] => [w.core.facts(t(4))![what], w.gmail.box.get(t(4))![what]];
        w.core.actOn([t(1)], ARCHIVE);
        w.sched.advance(3000);
        read(4);
        press('More');
        pick(words, how);
        w.sched.advance(1);
        expect(w.core.facts(t(4))![what], at).toBe(is);
        w.sched.advance(ms);
        expect(state(), at).toEqual([is, is]);
        w.core.undo();
        w.sched.advance(8000);
        w.core.close();
        w.sched.advance(8000);
        expect([state(), ours(), gmails(), failed()], at).toEqual([[!is, !is], '5 4 3 2', '5 4 3 2', '']);
        w.core.undo();
        expect(ours(), at).toBe('5 4 3 2 1');
        w.dispose();
      }
  });

  it('a key of Gmail does nothing where its keys are turned off, and neither does it here', () => {
    world();
    w.gmail.keys = false;
    read(4);
    for (const key of ['!', 'm', 'b']) byKey(w.gmail, key);
    w.sched.advance(6000);
    expect([ours(), w.gmail.opened, w.core.undo()]).toEqual(['5 4 3 2 1', t(4), null]);
  });

  it('a key of Gmail that did nothing, and then a change of ours: z is about ours', () => {
    world();
    w.gmail.keys = false;
    read(4);
    byKey(w.gmail, 'm');
    w.core.act(ARCHIVE, 'list');
    w.sched.advance(6000);
    expect(gmails()).toBe('5 3 2 1');
    w.core.undo();
    w.sched.advance(8000);
    expect([ours(), gmails(), failed(), w.core.undo()]).toEqual(['5 4 3 2 1', '5 4 3 2 1', '', null]);
  });

  it('the x of a label that did nothing, and then a label of ours: z is about ours', () => {
    for (const seed of SEEDS) {
      world({ seed });
      w.gmail.labels = ['B'];
      read(4);
      const { quirks } = w.gmail;
      w.gmail.quirks = { ...quirks, dropped: 1 };
      byMouse(w.gmail, w.gmail.doc.querySelector('.hN[data-name="A"]')!.closest('.ahR')!.querySelector('.hO'));
      w.sched.advance(50);
      w.gmail.quirks = quirks;
      w.core.act({ type: 'label', label: 'B', on: true });
      w.sched.advance(8000);
      expect(w.gmail.box.get(t(4))!.labels, `seed ${seed}`).toEqual(['A', 'B']);
      w.calls.length = 0;
      w.core.undo();
      w.sched.advance(8000);
      expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed(), asked(), w.core.undo()], `seed ${seed}`).toEqual([['A'], ['A'], '', ['undo ours'], null]);
      w.dispose();
    }
  });

  it('and z a second or three after that label of ours: it is off again in Gmail and in our list, and there is no more to take back', () => {
    for (const seed of SEEDS)
      for (const soon of [900, 3000]) {
        world({ seed });
        w.gmail.labels = ['B'];
        read(4);
        const { quirks } = w.gmail;
        w.gmail.quirks = { ...quirks, dropped: 1 };
        byMouse(w.gmail, w.gmail.doc.querySelector('.hN[data-name="A"]')!.closest('.ahR')!.querySelector('.hO'));
        w.sched.advance(50);
        w.gmail.quirks = quirks;
        w.core.act({ type: 'label', label: 'B', on: true });
        w.sched.advance(soon);
        w.core.undo();
        w.sched.advance(8000);
        expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed(), w.core.undo()], `seed ${seed}, ${soon}ms`).toEqual([['A'], ['A'], '', null]);
        w.dispose();
      }
  });

  it('a menu that is closed with nothing picked changes nothing, also when the email is left soon after', () => {
    world();
    read(4);
    byKey(w.gmail, 'b');
    until(() => !!menuItem(w.gmail, 'Tomorrow'));
    byKey(w.gmail, 'Escape');
    press('19');
    w.sched.advance(6000);
    expect([ours(), gmails(), w.core.view.open, w.core.undo()]).toEqual(['5 4 3 2 1', '5 4 3 2 1', null, null]);
  });

  it('a key of Gmail that did nothing, and then its Back button: the user left the email, and it stays in the list', () => {
    world();
    w.gmail.keys = false;
    read(4);
    byKey(w.gmail, 'm');
    press('19');
    w.sched.advance(6000);
    expect([ours(), w.core.view.open]).toEqual(['5 4 3 2 1', null]);
  });

  // (Random use, 3103: the email came up again.)
  it("Move to Trash, which Gmail does not take, z, and its Back button right after that: the user left the email", () => {
    world();
    read(3);
    w.gmail.quirks = { ...w.gmail.quirks, dropped: 1 };
    byKey(w.gmail, 'v');
    pick('Trash');
    w.core.undo();
    w.sched.advance(280);
    expect([w.gmail.opened, w.core.view.open], 'still up').toEqual([t(3), t(3)]);
    press('19');
    for (let ms = 0; ms < 3000; ms += 50) {
      w.sched.advance(50);
      if (ms >= 450) expect(w.core.view.open).toBeNull();
    }
  });

  it.each(['!', 'm'])("%s where Gmail's keys are off, and the browser's Back right after it: the user left the email, and it was neither reported nor muted", (key) => {
    world();
    w.gmail.keys = false;
    read(4);
    byKey(w.gmail, key);
    w.gmail.byUser(() => w.gmail.browserBack());
    for (let ms = 0; ms < 6000; ms += 50) {
      w.sched.advance(50);
      expect(ours(), `${ms} ms`).toBe('5 4 3 2 1');
    }
    expect(gmails()).toBe('5 4 3 2 1');
  });

  it.each(['!', 'm'])("%s where Gmail's keys are known to be off, and z right after it: that is about the change before", (key) => {
    world();
    w.gmail.keys = false;
    w.engine.keysOff = () => true;
    w.core.actOn([t(1)], { type: 'archive' });
    w.sched.advance(6000);
    read(4);
    byKey(w.gmail, key);
    w.core.undo();
    expect(ours()).toBe('5 4 3 2 1');
  });

  it.each<[string, () => void]>([
    ['Archive', () => press('7')],
    ['Mark as unread', () => press('2')],
    ['a star', () => byMouse(w.gmail, w.gmail.doc.querySelector('[data-star]'))],
  ])('Print, and %s right after it: z is about that, and the next z about the change before', (_name, does) => {
    world();
    w.core.actOn([t(1)], { type: 'archive' });
    w.sched.advance(6000);
    read(4);
    const is = (): boolean[] => [w.core.facts(t(4))!].flatMap((f) => [f.inbox, f.unread, f.starred]);
    const was = is();
    press('More');
    pick('Print');
    w.sched.advance(150);
    does();
    w.sched.advance(150);
    expect(is()).not.toEqual(was);
    w.core.undo();
    expect([is(), ours()]).toEqual([was, '5 4 3 2']);
    w.sched.advance(6000);
    w.core.undo();
    expect([is(), ours()]).toEqual([was, '5 4 3 2 1']);
  });
});

describe('on Home, where the reading goes on', () => {
  it("Mute, and Gmail leaves the email for it: that is up again at once. Gmail's Back right then ends the reading", () => {
    for (const seed of SEEDS) {
      world({ seed }, five().map((f) => ({ ...f, starred: true, important: true, unread: true })));
      w.core.show(HOME, 'list');
      read(4);
      byKey(w.gmail, 'm');
      until(() => w.gmail.opened === null);
      until(() => w.gmail.opened === t(4));
      expect(w.core.view.open, `seed ${seed}`).toBe(t(4));
      press('19');
      until(() => w.gmail.opened === null);
      w.sched.advance(400);
      expect([w.core.view.open, w.gmail.opened], `seed ${seed}`).toEqual([null, null]);
      w.dispose();
    }
    world();
  });

  it('Mute, and what waited for another row waits on: the email is up again first, and Gmail is told in the next quiet moment', () => {
    let between = 0;
    for (const seed of SEEDS) {
      const at: ThreadId[] = [];
      world({ seed, before: (call) => void (call.type === 'act' && at.push(...call.ids)) }, five().map((f) => ({ ...f, starred: true, important: true, unread: true })));
      w.gmail.labels = ['B'];
      w.core.show(HOME, 'list');
      read(4);
      w.core.actOn([t(1)], { type: 'label', label: 'B', on: true });
      w.sched.advance(3000);
      expect(at, 'it waits for the email to be left').toEqual([]);
      byKey(w.gmail, 'm');
      // (For a moment Gmail's address is that of its list, with the email up still.)
      for (let ms = 0; ms < 12000; ms += 5) {
        w.sched.advance(5);
        if (w.gmail.opened === t(4) && w.gmail.closing) between++;
      }
      expect([at, failed(), w.core.view.open, w.gmail.opened], `seed ${seed}`).toEqual([[], '', t(4), t(4)]);
      w.runner.quiet(true);
      w.sched.advance(12000);
      expect([at, failed(), w.gmail.box.get(t(1))!.labels, w.gmail.opened], `seed ${seed}`).toEqual([[t(1)], '', ['A', 'B'], t(4)]);
      w.dispose();
    }
    expect(between).toBeGreaterThan(0);
    world();
  });
});

describe('at the email itself', () => {
  it.each<[string, () => void]>([
    ["Gmail's Back button", () => press('19')],
    ['g i, as the screen says it and as Gmail does it', () => (w.engine.goHome(true), w.gmail.visit('inbox'))],
    ["the browser's Back, a second later", () => (w.sched.advance(1200), w.gmail.back())],
  ])('an archive of ours that Gmail did not take, and then %s: that the email is left is no proof of it, and Gmail is told again', (_name, leave) => {
    for (const seed of SEEDS) {
      // (No row of the first page is to tell.)
      world({ seed, page: 2 });
      read(1);
      w.gmail.quirks = { ...w.gmail.quirks, dropped: 1 };
      const c = w.core.actOn([t(1)], { type: 'archive' })!;
      until(() => c.told);
      w.gmail.quirks = { ...w.gmail.quirks, dropped: 0 };
      leave();
      // The next one is read for a while. Gmail is told of nothing else meanwhile.
      w.sched.advance(6000);
      w.core.close();
      w.sched.advance(20_000);
      expect([c.state, gmails(), ours(), failed()], `seed ${seed}`).toEqual(['done', '5 4 3 2', '5 4 3 2', '']);
      w.dispose();
    }
  });

  it.each<[string, () => void]>([
    ["Gmail's Back button", () => press('19')],
    ['g i, as the screen says it and as Gmail does it', () => (w.engine.goHome(true), w.gmail.visit('inbox'))],
  ])('marked as unread and opened at once, so that Gmail is told with the email up and leaves it for that, and %s right then: the reading is over', (_name, leave) => {
    let there = 0;
    for (const seed of SEEDS) {
      world({ seed }, five().map((f) => ({ ...f, unread: true })));
      // (The notice for the first is waited for, and the email the user asks for goes before the second.)
      w.core.actOn([t(4)], { type: 'read', on: true });
      const c = w.core.actOn([t(4)], { type: 'read', on: false })!;
      until(() => !!w.core.commands.get(1)!.told);
      w.core.open(t(4));
      until(() => c.told);
      const up = w.gmail.opened === t(4);
      if (up) {
        there++;
        leave();
        until(() => w.gmail.opened === null);
        w.sched.advance(450);
        expect([w.core.view.open, w.gmail.opened], `seed ${seed}`).toEqual([null, null]);
        w.sched.advance(12_000);
        expect([w.core.view.open, w.core.facts(t(4))!.unread, w.gmail.box.get(t(4))!.unread, failed()], `seed ${seed}`).toEqual([null, true, true, '']);
      }
      w.dispose();
    }
    expect(there).toBeGreaterThan(3);
  });

  it('the x of a label takes it off in our list and its bundle while the email stays up, and z puts it back', () => {
    for (const seed of SEEDS) {
      world({ seed });
      read(4);
      byMouse(w.gmail, w.gmail.doc.querySelector('.hN[data-name="A"]')!.closest('.ahR')!.querySelector('.hO'));
      until(() => w.core.rows(labelView('A')).length === 4, 1000);
      expect([w.gmail.opened, w.core.view.open]).toEqual([t(4), t(4)]);
      until(() => !!undoUp());
      w.sched.advance(200);
      w.core.undo();
      w.sched.advance(8000);
      expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed()], `seed ${seed}`).toEqual([['A'], ['A'], '']);
      expect(asked()).toEqual(['undo theirs']);
      w.dispose();
    }
  });

  it("the x of a label, z right behind it, and Gmail's Back: the user left the email, which Gmail does not do for a label", () => {
    for (const seed of SEEDS) {
      world({ seed });
      read(4);
      byMouse(w.gmail, w.gmail.doc.querySelector('.hN[data-name="A"]')!.closest('.ahR')!.querySelector('.hO'));
      w.core.undo();
      w.sched.advance(200);
      press('19');
      w.sched.advance(500);
      expect([w.gmail.opened, w.core.view.open], `seed ${seed}`).toEqual([null, null]);
      w.sched.advance(8000);
      expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed()], `seed ${seed}`).toEqual([['A'], ['A'], '']);
      w.dispose();
    }
  });

  it.each<[string, () => void]>([
    ["the browser's Back", () => w.gmail.back()],
    ["Gmail's own Inbox", () => w.gmail.visit('inbox')],
    ['Gmail itself, for something else', () => w.gmail.back(true)],
  ])('the x of a label, z right behind it, and %s: the email is left, and does not come up again', (_name, leave) => {
    for (const seed of SEEDS) {
      world({ seed });
      read(4);
      byMouse(w.gmail, w.gmail.doc.querySelector('.hN[data-name="A"]')!.closest('.ahR')!.querySelector('.hO'));
      w.core.undo();
      w.sched.advance(200);
      leave();
      w.sched.advance(8000);
      expect([w.gmail.opened, w.core.view.open, w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed()], `seed ${seed}`).toEqual([null, null, ['A'], ['A'], '']);
      w.dispose();
    }
  });

  it('the x of a label, z right behind it, and Gmail says nothing: the label is back, for it is known which one that was', () => {
    for (const seed of SEEDS) {
      world({ seed, quirks: { noNotice: 1 } });
      read(4);
      byMouse(w.gmail, w.gmail.doc.querySelector('.hN[data-name="A"]')!.closest('.ahR')!.querySelector('.hO'));
      w.core.undo();
      w.sched.advance(20_000);
      expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed()], `seed ${seed}`).toEqual([['A'], ['A'], '']);
      w.dispose();
    }
  });

  it('the x of a label we had Gmail put on a moment ago, before it answered that, and z right behind: a second z takes ours back, and it stays off', () => {
    // (Random use, 1452,home: "the x of a label" was all that was told of it, and the label was put on once more as the email was opened again.)
    for (const seed of SEEDS) {
      // (A label is on Gmail's menu when some mail has it.)
      world({ seed, quirks: { noNotice: 1 } }, [mail(t(5), ['A', 'B'], { unread: false }), ...five().slice(1)]);
      read(4);
      w.core.act({ type: 'label', label: 'B', on: true }, 'list');
      const x = (): Element | null | undefined => w.gmail.doc.querySelector('.hN[data-name="B"]')?.closest('.ahR')?.querySelector('.hO');
      until(() => !!x());
      byMouse(w.gmail, x());
      w.core.undo();
      const ours = w.core.commands.get(1)!;
      expect([ours.op, ours.state, ours.proven], `seed ${seed}`).toEqual([{ type: 'label', label: 'B', on: true }, 'sent', [t(4)]]);
      w.sched.advance(20_000);
      expect([w.gmail.box.get(t(4))!.labels, failed()], `seed ${seed}`).toEqual([['A', 'B'], '']);
      w.core.undo();
      w.sched.advance(20_000);
      expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed()], `seed ${seed}`).toEqual([['A'], ['A'], '']);
      expect(ours.tries, `seed ${seed}`).toBe(1);
      w.dispose();
    }
  });

  /** A label in Gmail's own label menu, over the email that is up. */
  function menuLabel(label: string): void {
    const item = (): Element | undefined => [...w.gmail.doc.querySelectorAll('.J-LC')].find((e) => e.getAttribute('title') === label && e.closest<HTMLElement>('[role="menu"]')!.style.display !== 'none');
    press('Labels');
    until(() => !!item() && w.gmail.doc.querySelector('.mw')?.getAttribute('aria-expanded') !== 'false');
    // (At another point than the button: a press at the very same one does nothing.)
    byMouse(w.gmail, item(), { clientX: 20, clientY: 60 });
  }

  it("a label put on or taken off in Gmail's label menu, z right behind it, and Gmail says nothing: that very label is taken back", () => {
    for (const seed of SEEDS) {
      for (const [label, there] of [['B', 'A B'], ['A', '']] as const) {
        world({ seed, quirks: { noNotice: 1 } }, [mail(t(5), ['B'], { unread: false }), ...five().slice(1)]);
        read(4);
        menuLabel(label);
        expect(w.gmail.box.get(t(4))!.labels.join(' '), `seed ${seed}, ${label}`).toBe(there);
        w.core.undo();
        w.sched.advance(20_000);
        expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed()], `seed ${seed}, ${label}`).toEqual([['A'], ['A'], '']);
        w.dispose();
      }
    }
  });

  it("two labels by their boxes and one Apply in Gmail's label menu, whenever z comes: it takes back both", () => {
    for (const seed of SEEDS) {
      for (const ms of [0, 300, 2_000, 20_000]) {
        for (const noNotice of [0, 1]) {
          const is = `seed ${seed}, z after ${ms} ms, ${noNotice ? 'no notice' : 'its notice'}`;
          world({ seed, quirks: { noNotice } }, [mail(t(5), ['B'], { unread: false }), ...five().slice(1)]);
          read(4);
          press('Labels');
          const menu = (): HTMLElement | undefined => [...w.gmail.doc.querySelectorAll<HTMLElement>('body > .aX1')].find((m) => m.style.display !== 'none' && m.querySelector('.J-LC'));
          until(() => !!menu() && w.gmail.doc.querySelector('.mw')?.getAttribute('aria-expanded') !== 'false');
          for (const label of ['A', 'B']) byMouse(w.gmail, menu()!.querySelector(`[title="${label}"] .J-LC-Jo`)!, { clientX: 20, clientY: 60 });
          expect(w.gmail.box.get(t(4))!.labels, is).toEqual(['A']);
          byMouse(w.gmail, menu()!.querySelector('.J-JK:not([act])')!, { clientX: 20, clientY: 90 });
          expect(w.gmail.box.get(t(4))!.labels, is).toEqual(['B']);
          w.sched.advance(ms);
          w.core.undo();
          w.sched.advance(20_000);
          expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed()], is).toEqual([['A'], ['A'], '']);
          w.dispose();
        }
      }
    }
  });

  it("a label we had Gmail put on a moment ago, taken off in Gmail's label menu before it answered that, and z right behind: it is on again, and a second z takes ours back", () => {
    for (const seed of SEEDS) {
      world({ seed, quirks: { noNotice: 1 } }, [mail(t(5), ['A', 'B'], { unread: false }), ...five().slice(1)]);
      read(4);
      w.core.act({ type: 'label', label: 'B', on: true }, 'list');
      const ours = w.core.commands.get(1)!;
      until(() => ours.told);
      menuLabel('B');
      expect(w.gmail.box.get(t(4))!.labels, `seed ${seed}`).toEqual(['A']);
      w.core.undo();
      w.sched.advance(20_000);
      expect([w.gmail.box.get(t(4))!.labels, failed()], `seed ${seed}`).toEqual([['A', 'B'], '']);
      w.core.undo();
      w.sched.advance(20_000);
      expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed()], `seed ${seed}`).toEqual([['A'], ['A'], '']);
      expect(ours.tries, `seed ${seed}`).toBe(1);
      w.dispose();
    }
  });

  it("two labels within a moment in Gmail's label menu: each z takes back one, the last one first", () => {
    for (const noNotice of [0, 1]) {
      for (const seed of SEEDS) {
        // (How long after the first the second is pressed, and z after that.)
        for (const [gap, wait] of [[0, 0], [0, 60], [0, 300], [0, 2000], [100, 0], [200, 200], [300, 0], [350, 60]] as const) {
          world({ seed, quirks: { noNotice } }, [mail(t(5), ['B', 'C'], { unread: false }), ...five().slice(1)]);
          read(4);
          menuLabel('C');
          w.sched.advance(gap);
          menuLabel('B');
          w.sched.advance(wait);
          w.core.undo();
          w.sched.advance(20_000);
          const say = `seed ${seed}, ${gap} and ${wait} ms${noNotice ? ', no notice' : ''}`;
          expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed()], say).toEqual([['A', 'C'], ['A', 'C'], '']);
          w.core.undo();
          w.sched.advance(20_000);
          expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, w.core.commands.failures], say).toEqual([['A'], ['A'], []]);
          w.dispose();
        }
      }
    }
  });

  it("two labels in Gmail's label menu, the second between Gmail's Undo for the first and the subject showing that: each z takes back one", () => {
    let between = 0;
    for (let seed = 101; seed <= 200; seed++) {
      world({ seed }, [mail(t(5), ['B', 'C'], { unread: false }), ...five().slice(1)]);
      read(4);
      menuLabel('C');
      until(() => w.said.some((e) => e.type === 'theirs'));
      // (Which one it was the subject has yet to show.)
      if (w.said.some((e) => e.type === 'theirs' && e.op.type === 'label')) {
        w.dispose();
        continue;
      }
      between++;
      menuLabel('B');
      w.sched.advance(6000);
      for (const left of [['A', 'C'], ['A']]) {
        w.core.undo();
        w.sched.advance(12_000);
        expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed()], `seed ${seed}`).toEqual([left, left, '']);
      }
      expect(w.core.commands.failures, `seed ${seed}`).toEqual([]);
      w.dispose();
    }
    expect(between).toBeGreaterThan(2);
  });

  it("the x of a label, and z between Gmail's Undo and the labels at the subject: z is that Undo", () => {
    for (const seed of SEEDS) {
      world({ seed });
      read(4);
      byMouse(w.gmail, w.gmail.doc.querySelector('.hN[data-name="A"]')!.closest('.ahR')!.querySelector('.hO'));
      until(() => w.said.some((e) => e.type === 'theirs'));
      w.core.undo();
      w.sched.advance(8000);
      expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, w.core.commands.failures.length], `seed ${seed}`).toEqual([['A'], ['A'], 0]);
      expect(asked(), `seed ${seed}`).toEqual(['undo theirs']);
      w.dispose();
    }
  });

  it('the x of a label, and the email is left before Gmail shows it: with its row ticked for a change of ours none of its other labels is said to be off', () => {
    for (const seed of SEEDS) {
      world({ seed }, [5, 4, 3, 2, 1].map((n) => mail(t(n), ['A', 'B', 'C'], { unread: false })));
      read(4);
      byMouse(w.gmail, w.gmail.doc.querySelector('.hN[data-name="A"]')!.closest('.ahR')!.querySelector('.hO'));
      w.core.close();
      until(() => w.gmail.onShow === 'home');
      // (As it stands the moment before Gmail is told of one: its row alone is ticked.)
      const row = w.gmail.doc.querySelector(`div[role="main"] [data-thread-id$="${t(4)}"]`)!.closest('tr')!;
      w.gmail.byUser(() => row.querySelector<HTMLElement>('[role="checkbox"]')!.click());
      w.engine.freshen();
      w.sched.advance(300);
      expect(w.said.flatMap((e) => (e.type === 'theirs' && e.op.type === 'label' && e.op.label !== 'A' ? [e.op.label] : [])), `seed ${seed}`).toEqual([]);
      expect(w.core.facts(t(4))!.labels, `seed ${seed}`).toEqual(expect.arrayContaining(['B', 'C']));
      w.dispose();
    }
  });

  it('the x of a label right behind another label we have taken off, which still stands at the subject: that one is ours, and z is about theirs', () => {
    // (Random use, 15: both were said to be theirs, and z put ours back.)
    let stood = 0;
    for (const seed of SEEDS) {
      world({ seed }, [5, 4, 3, 2, 1].map((n) => mail(t(n), ['A', 'B'], { unread: false })));
      read(4);
      const x = (name: string): Element | null | undefined => w.gmail.doc.querySelector(`.hN[data-name="${name}"]`)?.closest('.ahR')?.querySelector('.hO');
      w.core.act({ type: 'label', label: 'B', on: false }, 'list');
      until(() => w.said.some((e) => e.type === 'told'));
      if (x('B')) stood++;
      byMouse(w.gmail, x('A'));
      w.sched.advance(6000);
      expect(w.said.flatMap((e) => (e.type === 'theirs' && e.op.type === 'label' ? [e.op.label] : [])), `seed ${seed}`).toEqual(['A']);
      w.core.undo();
      w.sched.advance(8000);
      expect([w.gmail.box.get(t(4))!.labels, w.core.facts(t(4))!.labels, failed()], `seed ${seed}`).toEqual([['A'], ['A'], '']);
      w.dispose();
    }
    expect(stood).toBeGreaterThan(3);
  });

  it("a change of ours right behind the x of a label: Gmail is told once the x has its answer, and each z is about its own", () => {
    for (const seed of SEEDS) {
      world({ seed });
      read(4);
      byMouse(w.gmail, w.gmail.doc.querySelector('.hN[data-name="A"]')!.closest('.ahR')!.querySelector('.hO'));
      w.sched.advance(seed * 10);
      w.core.act(ARCHIVE, 'list');
      w.sched.advance(6000);
      const mail4 = () => [w.gmail.box.get(t(4))!.inbox, w.gmail.box.get(t(4))!.labels.join()];
      expect(mail4(), `seed ${seed}`).toEqual([false, '']);
      w.core.undo();
      w.sched.advance(8000);
      expect(mail4(), `seed ${seed}`).toEqual([true, '']);
      w.core.undo();
      w.sched.advance(8000);
      expect([...mail4(), failed()], `seed ${seed}`).toEqual([true, 'A', '']);
      w.dispose();
    }
  });

  it('a click on the star there is a star in our list at once, and z takes it off', () => {
    world();
    read(4);
    byMouse(w.gmail, w.gmail.doc.querySelector('.adn [data-star]'));
    w.sched.advance(1);
    expect(w.core.facts(t(4))!.starred).toBe(true);
    w.sched.advance(500);
    w.core.undo();
    w.sched.advance(8000);
    expect([w.gmail.box.get(t(4))!.starred, w.core.facts(t(4))!.starred]).toEqual([false, false]);
    // (Gmail has no Undo for a star: it is asked for, as for one of ours, and there is none.)
    expect(asked()).toEqual(['undo theirs', 'act star 4']);
  });
});

describe("the star of a row in a list of Gmail's own", () => {
  const star = (n: number): Element => [...w.gmail.doc.querySelectorAll('[role="main"] tr.zA')].find((tr) => tr.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') === '#' + t(n))!.querySelector('.T-KT')!;
  const click = (n: number): void => byMouse(w.gmail, star(n));
  const shows = (n: number): boolean => !star(n).classList.contains('aXw');
  const stars = (n: number): boolean[] => [w.core.facts(t(n))!.starred, w.gmail.box.get(t(n))!.starred];
  function inA(o: PageWorldOptions = {}): void {
    world(o);
    w.gmail.visit('label/A');
    w.sched.advance(2000);
  }

  it('is known here in the step in which it shows', () => {
    for (const seed of SEEDS) {
      inA({ seed });
      click(3);
      expect(stars(3), `seed ${seed}`).toEqual([false, true]);
      until(() => shows(3), 100);
      expect(stars(3), `seed ${seed}`).toEqual([true, true]);
      w.dispose();
    }
  });

  it('z behind the click takes it off, whether it shows by then or not, and not the change before', () => {
    for (const seed of SEEDS)
      for (const ms of [200, 20, 1]) {
        inA({ seed });
        w.core.actOn([t(1)], { type: 'read', on: false });
        w.sched.advance(6000);
        click(3);
        w.sched.advance(ms);
        w.core.undo();
        expect(w.core.facts(t(3))!.starred, `seed ${seed}, ${ms}`).toBe(false);
        // (Nothing is asked of Gmail while they have that list up.)
        w.gmail.visit('inbox');
        w.sched.advance(12_000);
        expect([stars(3), w.core.facts(t(1))!.unread, failed()], `seed ${seed}, ${ms}`).toEqual([[false, false], true, '']);
        w.dispose();
      }
  });

  it('clicked on and off again within a moment, it is as it was, whether the first click shows by then or not', () => {
    for (const seed of SEEDS)
      for (const ms of [5, 40, 100]) {
        inA({ seed });
        // (The list changes in between for the star of another one.)
        click(1);
        click(3);
        w.sched.advance(ms);
        click(3);
        w.sched.advance(3000);
        expect([stars(3), stars(1)], `seed ${seed}, ${ms}`).toEqual([[false, false], [true, true]]);
        w.dispose();
      }
  });

  it('a click Gmail does not take is no change', () => {
    inA({ quirks: { dropped: 1 } });
    click(3);
    w.sched.advance(3000);
    expect([stars(3), w.core.undo()]).toEqual([[false, false], null]);
  });
});

describe("z, where Gmail's Undo is not there for the change", () => {
  it('its notice is over: nothing is changed, it is said, and the next z takes back the one before', () => {
    for (const seed of SEEDS) {
      world({ seed });
      w.core.actOn([t(1)], ARCHIVE);
      w.sched.advance(3000);
      w.core.goes = () => 'list';
      read(4);
      noticed(() => press('9'));
      until(() => !undoUp(), 12000);
      w.sched.advance(200);
      w.calls.length = 0;
      expect(w.core.undo()).not.toBeNull();
      expect([ours(), failed(), asked()], `seed ${seed}`).toEqual(['5 3 2', '4', []]);
      w.core.undo();
      w.sched.advance(8000);
      expect([ours(), gmails()], `seed ${seed}`).toEqual(['5 3 2 1', '5 3 2 1']);
      w.dispose();
    }
  });

  it("our list is not loaded afresh while Gmail's Undo for it is on offer, for that would take the Undo away", () => {
    world();
    w.core.goes = () => 'list';
    read(4);
    press('9');
    until(() => !!undoUp());
    const { presses } = w.gmail;
    while (undoUp()) {
      expect(w.gmail.presses).toBe(presses);
      w.sched.advance(10);
    }
    w.sched.advance(3000);
    expect(w.gmail.presses).toBeGreaterThan(presses);
  });

  it('ours, theirs, ours, and z z z: each takes back its own, and nothing else is changed', () => {
    for (const seed of SEEDS) {
      world({ seed });
      const start = gmails();
      w.core.actOn([t(1)], ARCHIVE);
      read(4);
      press('7');
      w.sched.advance(6000);
      w.core.close();
      w.sched.advance(3000);
      w.core.actOn([t(2)], ARCHIVE);
      w.sched.advance(3000);
      expect(gmails(), `seed ${seed}`).toBe('5 3');
      for (const back of ['5 3 2', '5 4 3 2', start]) {
        w.core.undo();
        expect(ours()).toBe(back);
        w.sched.advance(12000);
        expect([gmails(), ours(), failed()], `seed ${seed}`).toEqual([back, back, '']);
      }
      w.dispose();
    }
  });

  it("made while the notice of ours is still on its way, neither's Undo is pressed for the other", () => {
    let near = 0;
    for (const seed of [...SEEDS, ...SEEDS.map((s) => s + 100)]) {
      world({ seed });
      w.gmail.labels = ['B'];
      w.core.goes = () => 'list';
      read(4);
      w.core.act({ type: 'label', label: 'B', on: true });
      until(() => w.said.some((ev) => ev.type === 'told'));
      if (!undoUp()) near++;
      press('9');
      w.sched.advance(6000);
      w.core.undo();
      w.sched.advance(12000);
      // Taken back, or said to be left as it is: never the label's in its place.
      expect(w.gmail.box.get(t(4))!.labels, `seed ${seed}`).toEqual(['A', 'B']);
      expect([gmails(), failed()], `seed ${seed}`).toEqual(failed() ? ['5 3 2 1', '4'] : ['5 4 3 2 1', '']);
      expect(ours()).toBe(gmails());
      w.dispose();
    }
    expect(near).toBeGreaterThan(5);
  });
});

describe("the user takes it back with Gmail's own Undo", () => {
  const click = (): void => byMouse(w.gmail, undoUp());
  const key = (): void => byKey(w.gmail, 'z');
  it('of two changes within a moment only one gets its notice, and nobody can say which: our list shows what Gmail does, and claims nothing', () => {
    for (const seed of [...SEEDS, ...SEEDS.map((s) => s + 100)]) {
      world({ seed });
      w.gmail.labels = ['B'];
      w.core.goes = () => 'list';
      read(4);
      w.core.act({ type: 'label', label: 'B', on: true });
      until(() => w.said.some((ev) => ev.type === 'told'));
      press('9');
      w.sched.advance(2500);
      click();
      w.sched.advance(1);
      expect(w.core.facts(t(4))!.labels, `seed ${seed}`).toEqual(['A', 'B']);
      w.sched.advance(12000);
      expect([ours(), gmails(), w.core.facts(t(4))!.labels, failed()], `seed ${seed}`).toEqual(['5 4 3 2 1', '5 4 3 2 1', ['A', 'B'], '']);
      w.dispose();
    }
  });
  it.each([
    ['Mute, and Gmail does it: the mail is back', true, 'A,B'],
    ['Mute, and Gmail does nothing, for its keys are off: the label is off again', false, 'A'],
  ] as [string, boolean, string][])('told a label of ours, and before it says a word the user presses %s, and nothing is told Gmail once more', (_name, keys, labels) => {
    let near = 0;
    let open = 0;
    for (const seed of [...SEEDS, ...SEEDS.map((s) => s + 100)]) {
      world({ seed });
      w.gmail.labels = ['B'];
      w.gmail.keys = keys;
      w.core.goes = () => 'list';
      read(4);
      w.core.act({ type: 'label', label: 'B', on: true });
      until(() => w.said.some((ev) => ev.type === 'told'));
      if (undoUp()) {
        w.dispose();
        continue;
      }
      near++;
      byKey(w.gmail, 'm');
      w.sched.advance(2500);
      click();
      w.sched.advance(1);
      // (Which of the two it was for, Gmail has yet to show.)
      expect(w.core.facts(t(4))!.labels.join(), `seed ${seed}`).toBe('A,B');
      // The key that did nothing may still show something: so long the core is told that nothing is settled.
      const [first] = w.said.filter((ev) => ev.type === 'perhaps');
      if (!keys && first) {
        open++;
        expect(first, `seed ${seed}`).toMatchObject({ cmds: [expect.any(Number)], open: true });
      }
      w.core.close();
      w.sched.advance(15000);
      expect([gmails(), w.gmail.box.get(t(4))!.labels.join()], `seed ${seed}`).toEqual(['5 4 3 2 1', labels]);
      expect([ours(), w.core.facts(t(4))!.labels.join(), failed()], `seed ${seed}`).toEqual(['5 4 3 2 1', labels, '']);
      expect(asked(), `seed ${seed}`).toEqual(['act label 4']);
      w.dispose();
    }
    expect(near).toBeGreaterThan(5);
    if (!keys) expect(open).toBeGreaterThan(5);
  });
  it.each([
    ['a change of ours, with a click on it', () => void w.core.act(ARCHIVE, 'list'), click],
    ['one of their own, with a click on it', () => press('9'), click],
    ["one of their own, with Gmail's key", () => press('9'), key],
  ] as [string, () => void, () => void][])('%s: it is back in our list at once, and z is about the change before it', (_name, does, back) => {
    for (const seed of SEEDS) {
      world({ seed });
      w.core.goes = () => 'list';
      w.core.actOn([t(1)], ARCHIVE);
      w.sched.advance(3000);
      read(4);
      noticed(does);
      expect(ours()).toBe('5 3 2');
      back();
      // (A key does nothing where Gmail's are turned off: its notice says that it did.)
      w.sched.advance(back === key ? 500 : 1);
      expect(ours(), `seed ${seed}`).toBe('5 4 3 2');
      w.sched.advance(12000);
      expect([ours(), gmails(), failed()]).toEqual(['5 4 3 2', '5 4 3 2', '']);
      w.core.undo();
      w.sched.advance(12000);
      expect([ours(), gmails(), failed()], `seed ${seed}`).toEqual(['5 4 3 2 1', '5 4 3 2 1', '']);
      w.dispose();
    }
  });
  it('of the change before, right behind a key of Gmail whose own notice is still to come: that is not taken for the one of a change of ours told since', () => {
    const B: Op = { type: 'label', label: 'B', on: true };
    for (const seed of SEEDS) {
      world({ seed });
      w.gmail.labels = ['B'];
      w.core.goes = () => 'list';
      read(3);
      noticed(() => void w.core.actOn([t(3)], B));
      byKey(w.gmail, '!');
      w.sched.advance(50);
      click();
      w.sched.advance(20);
      w.core.actOn([t(2)], B);
      w.sched.advance(6000);
      expect([gmails(), w.gmail.box.get(t(3))!.labels, w.gmail.box.get(t(2))!.labels], `seed ${seed}`).toEqual(['5 4 2 1', ['A'], ['A', 'B']]);
      // (z is about ours, which came last, and the next one about the mail in Spam.)
      w.core.undo();
      w.sched.advance(12000);
      expect([ours(), gmails(), w.gmail.box.get(t(2))!.labels, w.core.facts(t(2))!.labels], `seed ${seed}`).toEqual(['5 4 2 1', '5 4 2 1', ['A'], ['A']]);
      w.dispose();
    }
  });
  it('and z right behind both is about that key, and about no older change', () => {
    for (const seed of SEEDS) {
      world({ seed });
      w.gmail.labels = ['B'];
      w.core.goes = () => 'list';
      w.core.actOn([t(5)], { type: 'label', label: 'B', on: true });
      w.sched.advance(6000);
      read(3);
      noticed(() => void w.core.actOn([t(3)], { type: 'label', label: 'B', on: true }));
      byKey(w.gmail, '!');
      w.sched.advance(50);
      click();
      w.sched.advance(60);
      w.core.undo();
      w.sched.advance(12000);
      expect([5, 3].map((n) => w.gmail.box.get(t(n))!.labels), `seed ${seed}`).toEqual([['A', 'B'], ['A']]);
      expect([ours() === gmails(), gmails().includes('3') || failed() !== ''], `seed ${seed}`).toEqual([true, true]);
      w.dispose();
    }
  });
  it('that still stands in the notice of the change before, as the next one has just been told: that one is back at once, and z is about the next', () => {
    for (const seed of SEEDS) {
      world({ seed });
      noticed(() => void w.core.actOn([t(4)], ARCHIVE));
      const link = undoUp();
      w.core.actOn([t(2)], ARCHIVE);
      until(() => w.said.filter((ev) => ev.type === 'told').length === 2);
      expect(undoUp(), `seed ${seed}`).toBe(link);
      click();
      w.sched.advance(1);
      expect(ours(), `seed ${seed}`).toBe('5 4 3 1');
      w.sched.advance(12000);
      expect([ours(), gmails(), failed()], `seed ${seed}`).toEqual(['5 4 3 1', '5 4 3 1', '']);
      w.core.undo();
      w.sched.advance(12000);
      expect([ours(), gmails(), failed()], `seed ${seed}`).toEqual(['5 4 3 2 1', '5 4 3 2 1', '']);
      w.dispose();
    }
  });
});

describe('something with an Undo of which nobody here heard (a message was sent)', () => {
  it("is the newest change: z is Gmail's Undo for it, and the next z is ours", () => {
    world();
    w.core.actOn([t(1)], ARCHIVE);
    w.sched.advance(3000);
    const page = w.gmail as unknown as { note(words: string, undo: { op: Op; ids: ThreadId[]; ticked: boolean }): void };
    page.note('Message sent.', { op: ARCHIVE, ids: [], ticked: false });
    w.sched.advance(100);
    w.calls.length = 0;
    w.core.undo();
    w.sched.advance(3000);
    expect([asked(), ours(), failed()]).toEqual([['undo theirs'], '5 4 3 2', '']);
    w.core.undo();
    w.sched.advance(8000);
    expect([ours(), gmails()]).toEqual(['5 4 3 2 1', '5 4 3 2 1']);
  });
});

describe('a notice that comes late', () => {
  it('for a change of ours, when nobody waits for it any more: it is not taken for something the user did', () => {
    world();
    w.gmail.quirks = { ...w.gmail.quirks, noNotice: 1 };
    w.core.actOn([t(1)], ARCHIVE);
    w.sched.advance(4500);
    const page = w.gmail as unknown as { note(words: string, undo: { op: Op; ids: ThreadId[]; ticked: boolean }): void };
    page.note('Conversation archived.', { op: ARCHIVE, ids: [t(1)], ticked: false });
    w.sched.advance(100);
    w.calls.length = 0;
    w.core.undo();
    expect(ours()).toBe('5 4 3 2 1');
    w.sched.advance(12000);
    expect([ours(), gmails(), failed()]).toEqual(['5 4 3 2 1', '5 4 3 2 1', '']);
    expect(asked()).not.toContain('undo theirs');
  });
});

describe("in a view of Gmail's own, beside our panel", () => {
  it('a draft that is thrown away there is no mail that is deleted: our list stays as it is, and z is about the change before', () => {
    world();
    w.core.actOn([t(1)], ARCHIVE);
    w.sched.advance(3000);
    w.gmail.visit('drafts');
    w.sched.advance(2000);
    const row = [...w.gmail.doc.querySelectorAll('[role="main"] tr.zA')].find((tr) => tr.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') === '#' + t(5))!;
    byMouse(w.gmail, row.querySelector('li.bru'));
    w.sched.advance(1);
    expect(ours()).toBe('5 4 3 2');
    w.sched.advance(6000);
    w.core.undo();
    w.gmail.visit('inbox');
    w.sched.advance(12000);
    expect([ours(), gmails(), failed()]).toEqual(['5 4 3 2 1', '5 4 3 2 1', '']);
  });

  it("a row's own button there that our key presses for the user is their doing too: the mail is out of our inbox at once, and z brings it back", () => {
    for (const seed of SEEDS) {
      world({ seed });
      w.gmail.visit('label/A');
      w.sched.advance(2000);
      byKey(w.gmail, 'j');
      w.sched.advance(200);
      expect(new Theirs(w.gmail.env).row('archive'), `seed ${seed}`).toBe(true);
      w.sched.advance(1);
      expect(ours().split(' ').length, `seed ${seed}`).toBe(4);
      until(() => !!undoUp());
      w.sched.advance(200);
      w.core.undo();
      w.sched.advance(12000);
      expect([ours(), gmails(), failed()], `seed ${seed}`).toEqual(['5 4 3 2 1', '5 4 3 2 1', '']);
      w.dispose();
    }
  });

  it("a row's own button there: the mail is out of our inbox and its bundle at once, and z brings it back", () => {
    for (const seed of SEEDS) {
      world({ seed });
      w.gmail.visit('label/A');
      w.sched.advance(2000);
      const rows = [...w.gmail.doc.querySelectorAll('[role="main"] tr.zA')];
      const row = rows.find((tr) => tr.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') === '#' + t(4))!;
      byMouse(w.gmail, row.querySelector('li.brq'));
      w.sched.advance(1);
      expect([ours(), w.core.rows(labelView('A')).length], `seed ${seed}`).toEqual(['5 3 2 1', 4]);
      until(() => !!undoUp());
      w.sched.advance(200);
      w.core.undo();
      w.sched.advance(12000);
      expect([ours(), gmails(), failed()], `seed ${seed}`).toEqual(['5 4 3 2 1', '5 4 3 2 1', '']);
      w.dispose();
    }
  });

  it('a row\'s own "Mark as read" there: Gmail has it read, our list shows it so at once, and z makes it unread again', () => {
    for (const seed of SEEDS) {
      world({ seed }, [5, 4, 3, 2, 1].map((n) => mail(t(n), ['A'], { unread: n === 4 })));
      w.gmail.visit('label/A');
      w.sched.advance(2000);
      const button = (): Element | null => {
        const rows = [...w.gmail.doc.querySelectorAll('[role="main"] tr.zA')];
        return rows.find((tr) => tr.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') === '#' + t(4))!.querySelector('li:is(.brr, .SHFPQe)');
      };
      const isUnread = (): boolean[] => [!!w.core.mail.shown(t(4))?.unread, !!w.gmail.box.get(t(4))?.unread];
      byMouse(w.gmail, button());
      w.sched.advance(1);
      expect([isUnread(), button()!.matches('.SHFPQe')], `seed ${seed}`).toEqual([[false, false], true]);
      until(() => !!undoUp());
      w.sched.advance(200);
      w.core.undo();
      w.sched.advance(12000);
      expect([isUnread(), failed()], `seed ${seed}`).toEqual([[true, true], '']);
      w.dispose();
    }
  });
});

describe("the menu of a row's own Snooze in a view of Gmail's own", () => {
  const inA = (n: number): Element => [...w.gmail.doc.querySelectorAll('[role="main"] tr.zA')].find((tr) => tr.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') === '#' + t(n))!;
  const stars = (n: number): boolean[] => [w.core.facts(t(n))!.starred, w.gmail.box.get(t(n))!.starred];
  /** It opens for this one, in the list of a label. */
  function snooze(n: number): void {
    w.gmail.visit('label/A');
    w.sched.advance(2000);
    byMouse(w.gmail, inA(n).querySelector('li.brv'));
    until(() => !!menuItem(w.gmail, 'Tomorrow'));
  }

  it.each<[string, () => void]>([
    ['a press beside it', () => byMouse(w.gmail, w.gmail.doc.body)],
    ['Escape', () => byKey(w.gmail, 'Escape')],
  ])('is for that row, until it is closed with nothing picked by %s: what is picked over the next email is for that email', (_name, closes) => {
    for (const seed of SEEDS) {
      world({ seed });
      snooze(5);
      closes();
      expect(menuItem(w.gmail, 'Tomorrow'), `seed ${seed}`).toBeNull();
      w.gmail.visit('inbox');
      w.sched.advance(2000);
      read(4);
      noticed(() => (press('More'), pick('Add star')));
      expect([stars(4), stars(5)], `seed ${seed}`).toEqual([[true, true], [false, false]]);
      w.sched.advance(20_000);
      w.core.undo();
      w.sched.advance(8000);
      expect([stars(4), stars(5), failed()], `seed ${seed}`).toEqual([[false, false], [false, false], '']);
      snooze(3);
      noticed(() => pick('Tomorrow'));
      expect(ours(), `seed ${seed}`).toBe('5 4 2 1');
      w.dispose();
    }
  });
});

describe('the menu under More, opened for mail of our choosing', () => {
  it.each<['mouse' | 'keys']>([['mouse'], ['keys']])('is for that mail and no other, with the %s: its keys go to its button, and are no end of it', (how) => {
    world();
    read(4);
    press('More');
    until(() => !!menuItem(w.gmail, 'Add star'));
    w.engine['byHand'].about([t(3)]);
    pick('Add star', how);
    w.sched.advance(1);
    expect([3, 4].map((n) => w.core.facts(t(n))!.starred)).toEqual([true, false]);
  });
});

describe("the place of Gmail's notice", () => {
  it('comes into the page only with the notice itself: the Undo in it is on offer to z as soon as ever', () => {
    for (const seed of SEEDS) {
      world({ seed });
      // (The notice comes long after the rows have changed, and after its time was up: nothing else on the page leads to a look.)
      w.gmail.noticeMs = [1500, 1500];
      const place = w.gmail.doc.querySelector('div.b8.UC')!.parentElement!;
      const home = place.parentElement!;
      place.remove();
      w.core.actOn([t(4)], ARCHIVE);
      until(() => w.said.some((ev) => ev.type === 'told'));
      w.sched.advance(1480);
      home.append(place);
      until(() => !!undoUp());
      w.sched.advance(150);
      expect(w.said.some((ev) => ev.type === 'acked' && ev.undo), `seed ${seed}`).toBe(true);
      w.dispose();
    }
  });
});

describe("Gmail's own Undo of \"unread again\", for mail that was opened behind our list", () => {
  it('leaves it read, also in the moment in which the next change of ours would have it unread once more', () => {
    // (Random use, 1187: what the user had done was told once that look was over, and in it "Mark as unread" was pressed.)
    const peeks = (): number => w.said.filter((ev) => ev.type === 'peeked').length;
    const mends = (): number => w.calls.filter((c) => c.type === 'act' && c.op.type === 'read').length;
    let near = 0;
    for (const seed of SEEDS.slice(0, 5)) {
      // (Gmail takes that press from 50ms on after the email is up, and it is looked at every 100ms.)
      for (const ms of [0, 60, 80, 95]) {
        const at = `seed ${seed}, ${ms}ms after the email was up`;
        world({ seed }, [5, 4, 3, 2, 1].map((n) => mail(t(n), ['A'], { unread: n === 1 })));
        // (Out of the inbox it has no row: what is changed about it is changed by its id.)
        w.core.actOn([t(1)], ARCHIVE);
        w.sched.advance(15_000);
        noticed(() => w.core.actOn([t(1)], { type: 'star', on: true }));
        expect([mends(), w.gmail.box.get(t(1))!.unread], at).toEqual([1, true]);
        w.core.actOn([t(1)], { type: 'star', on: false });
        until(() => mends() === 2);
        const before = peeks();
        until(() => peeks() > before);
        w.sched.advance(ms);
        if (undoUp()) {
          near++;
          byMouse(w.gmail, undoUp());
          w.sched.advance(12_000);
          expect([w.gmail.box.get(t(1))!.unread, w.core.facts(t(1))!.unread, w.core.facts(t(1))!.starred, failed()], at).toEqual([false, false, false, '']);
        }
        w.dispose();
      }
    }
    expect(near).toBeGreaterThan(8);
  }, 60_000);
});
