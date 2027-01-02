/** One menu of Gmail's after another in the same page, however Gmail hides one that is closed. */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../../core/types';
import { isShut, SHUTS, shutBy, shutLate, type Shuts } from '../../fakepage/shut';
import { SPLITS, TOOLS } from '../../fakepage/toolbar';
import { pageStarted, type PageWorld } from '../../fakepage/world';
import { mail } from '../../sim/world';
import { BarMenus, OUR_MENU, type OurMenu } from '../barMenu';
import { menuCss, PLACING, PUT } from '../menu';
import { menusOf } from '../dom';
import { inView } from '../came';
import { AGAIN_MS, WIDE_MS, wordsFor } from './gmails';

const t = (n: number): ThreadId => 'thread-f:' + n;
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i), ['A'], { unread: false }));

let w: PageWorld;
let said: string[];
let bars: BarMenus;
/** Our own copies of the band's menus were opened with these entries. */
let ours: string[][];
/** Puts back how the size of an element is told. (All pages of these tests share it.) */
let sizesAgain: (() => void)[] = [];
/** From here on, until the test is over, an element says this of its size. */
function rects(says: (el: HTMLElement, was: DOMRect) => DOMRect): void {
  const el = (page().defaultView as unknown as { HTMLElement: { prototype: HTMLElement } }).HTMLElement.prototype;
  const own = Object.getOwnPropertyDescriptor(el, 'getBoundingClientRect');
  const was = el.getBoundingClientRect;
  el.getBoundingClientRect = function () {
    return says(this, was.call(this));
  };
  sizesAgain.unshift(() => (own ? Object.defineProperty(el, 'getBoundingClientRect', own) : Reflect.deleteProperty(el, 'getBoundingClientRect')));
}
afterEach(() => {
  for (const back of sizesAgain) back();
  sizesAgain = [];
  bars.stop();
  w.dispose();
});

function world(how: Shuts, together: boolean, seed = 1): void {
  w = pageStarted(box(4), { seed });
  w.gmail.moves = true;
  shutBy(w.gmail.doc, how, together);
  if (how === 'size') draw();
  said = [];
  ours = [];
  w.engine.onWords = (words) => void said.push(words);
  bars = new BarMenus((w.engine as unknown as { env: ConstructorParameters<typeof BarMenus>[0] }).env, () => w.engine.homeView());
}
const page = (): Document => w.gmail.doc;
/** The window and its menus have a size, and one that is closed has none. (Nothing has one on the page of these tests, and then nothing goes by it.) */
function draw(): void {
  const rect = (width: number, height: number): DOMRect => ({ left: 0, top: 0, right: width, bottom: height, width, height }) as DOMRect;
  page().documentElement.getBoundingClientRect = () => rect(1024, 768);
  rects((el, was) => (!el.matches('[role="menu"], ul.d-Na-JG-M') ? was : isShut(el) ? rect(0, 0) : rect(200, 160)));
}
/** What our button or row for it is on the page. */
function place(left: number, top: number): HTMLElement {
  const el = page().createElement('div');
  el.getBoundingClientRect = () => ({ left, right: left + 30, top, bottom: top + 20, width: 30, height: 20 }) as DOMRect;
  return el;
}
/** The menu the user sees. */
const seen = (): HTMLElement | null => (page().documentElement.hasAttribute(PLACING) ? null : (menusOf(page()).find((m) => !isShut(m) && inView(m)) ?? null));
function until(so: () => boolean, ms: number): number {
  for (let n = 0; n <= ms; n++) {
    if (so()) return n;
    w.sched.advance(1);
  }
  return Infinity;
}
function key(name: string): void {
  const view = page().defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent };
  w.gmail.byUser(() => {
    for (const type of ['keydown', 'keyup']) (page().activeElement ?? page().body).dispatchEvent(new view.KeyboardEvent(type, { key: name, keyCode: name === 'Escape' ? 27 : 0, bubbles: true, cancelable: true, composed: true } as KeyboardEventInit));
  });
}

type Opens = 'snooze' | 'move' | 'more' | 'row' | 'select' | 'kinds' | 'tools';
const CLASS: Partial<Record<Opens, string>> = { snooze: 'brx', move: 'aX2', more: 'fake-more', row: 'J-M-ayU' };
const ALL = Object.keys({ snooze: 0, move: 0, more: 0, row: 0, select: 0, kinds: 0, tools: 0 }) as Opens[];

/** It is opened, stands where it belongs, and is closed with Escape. Says what went wrong. `rest`: so long after that the next one may come, ms. */
function once(what: Opens, rest = 600): string | null {
  if (what === 'snooze' || what === 'move' || what === 'more' || what === 'row') {
    if (what === 'row') w.engine.gmails.rowMenu(t(2), [t(2)], { x: 300, y: 120 });
    else w.engine.gmails.run(what, [t(3), t(2)], place(200, 40));
    const ms = until(() => !!seen(), 400);
    const menu = seen();
    if (!menu) return `${what}: no menu`;
    if (!menu.matches(`.${CLASS[what]!}`)) return `${what}: ${menu.className}`;
    if (ms > 200) return `${what}: ${ms}ms`;
    const at = [menu.style.left, menu.style.top].join(' ');
    if (at !== (what === 'row' ? '300px 120px' : '200px 64px')) return `${what}: at ${at}`;
    // (More's takes no focus: its button has that, and hears the keys for it.)
    const hears = what === 'more' ? w.engine.homeView()!.querySelector('.G-atb .nf')! : menu;
    if (!hears.contains(page().activeElement)) return `${what}: it has no keys`;
    if (what !== 'row' && !menu.hasAttribute(PUT)) return `${what}: nothing holds it there`;
    key('Escape');
    w.sched.advance(rest);
    if (seen() || (rest >= 100 && menu.hasAttribute(PUT))) return `${what}: still open`;
    if (rest >= 100 && page().activeElement !== page().body) return `${what}: it keeps the focus`;
    if (rest < 600) return null;
    return w.engine.gmails.busy || w.gmail.ticks().length ? `${what}: not over` : null;
  }
  let menu: OurMenu | null | undefined;
  const bar = w.engine.homeView()!.querySelector<HTMLElement>('.G-atb')!;
  if (what === 'select') bars.open('select', place(100, 40), (m) => (menu = m));
  else bars.openTheirs(bar.querySelector<HTMLElement>(what === 'kinds' ? '.fake-splits' : '.fake-tools')!, place(900, 40), (m) => (menu = m));
  w.sched.advance(200);
  const words = [...(menu?.el.querySelectorAll('[role="menuitem"], li') ?? [])].map((e) => e.textContent!);
  ours.push(words);
  const left = menusOf(page()).filter((m) => !m.hasAttribute(OUR_MENU) && !isShut(m) && inView(m));
  bars.close();
  w.sched.advance(rest);
  const should: readonly string[] = what === 'select' ? ['All', 'None', 'Read', 'Unread', 'Starred', 'Unstarred'] : what === 'kinds' ? SPLITS : TOOLS;
  if (words.join() !== should.join()) return `${what}: ${words.join() || 'no menu'}`;
  return left.length || seen() ? `${what}: Gmail's own is in sight` : null;
}

/** Every kind right after every other, and after itself: each step of a round trip over all pairs. */
function everyPair(): Opens[] {
  const left = new Map(ALL.map((x) => [x, [...ALL]]));
  const way: Opens[] = [];
  const stack: Opens[] = ['move'];
  while (stack.length) {
    const next = left.get(stack.at(-1)!)!.pop();
    if (next) stack.push(next);
    else way.push(stack.pop()!);
  }
  return way.reverse();
}

describe("each of Gmail's menus after each other one, and after itself", () => {
  it.each(SHUTS)("right behind it, before Gmail is done with it: a closed one is hidden by '%s'", (how) => {
    world(how, true);
    const wrong: string[] = [];
    everyPair().forEach((what, i, way) => {
      // (One that comes and goes as on real Gmail stands there for up to 18ms after its Escape. Nobody presses the next key sooner.)
      const said = once(what, Math.max(i % 4 ? i * 3 : 0, how === 'seen' ? 20 : 0));
      if (said) wrong.push(`${said}, after ${way[i - 1] ?? 'none'}`);
    });
    expect([wrong, said]).toEqual([[], []]);
  });

  for (const how of SHUTS)
    for (const together of [false, true])
      it(`a closed one is hidden by '${how}'${together ? ', and all are made with the first' : ''}`, () => {
        world(how, together);
        const way = everyPair();
        expect(way.length).toBe(ALL.length ** 2 + 1);
        const wrong = way.flatMap((what, i) => once(what)?.concat(`, after ${way[i - 1] ?? 'none'}`) ?? []);
        expect([wrong, said, w.gmail.outOfSight]).toEqual([[], [], []]);
      });
});

describe('a menu on its way', () => {
  /** At how many moments one of Gmail's stood there, and nothing was done about it yet. */
  function waited(does: () => void): number {
    let n = 0;
    w.sched.onMoment = () => void (page().documentElement.matches(`[${PLACING}], [data-tidings-peek]`) && menusOf(page()).some((m) => !m.hasAttribute(OUR_MENU) && !isShut(m)) && n++);
    does();
    w.sched.advance(1000);
    w.sched.onMoment = null;
    return n;
  }

  it('is seen to in the very step in which it comes, and nobody listens for one any more after that', () => {
    for (const seed of [1, 2, 3]) {
      world('display', false, seed);
      for (const what of ['snooze', 'move', 'more', 'row'] as const) {
        expect(waited(() => (what === 'row' ? w.engine.gmails.rowMenu(t(2), [t(2)], { x: 300, y: 120 }) : w.engine.gmails.run(what, [t(2)], place(200, 40)))), `${what}, seed ${seed}`).toBe(0);
        expect([!!seen(), w.sched.ends.size], `${what}, seed ${seed}`).toEqual([true, 0]);
        key('Escape');
        w.sched.advance(1000);
      }
      let up = 0;
      expect(waited(() => bars.open('select', place(100, 40), () => up++)), `select, seed ${seed}`).toBe(0);
      expect(waited(() => bars.openTheirs(w.engine.homeView()!.querySelector<HTMLElement>('.G-atb .fake-tools')!, place(900, 40), () => up++)), `tools, seed ${seed}`).toBe(0);
      expect([up, w.sched.ends.size], `seed ${seed}`).toEqual([2, 0]);
      bars.stop();
      w.dispose();
    }
    world('display', false);
  });
});

describe('a press that brings no menu', () => {
  it('is made again with the same rows ticked, twice at the most, and then the user is told', () => {
    world('display', false);
    const { gmails } = w.gmail as unknown as { gmails: { snooze: { press(): void } } };
    const press = gmails.snooze.press.bind(gmails.snooze);
    const at: number[] = [];
    const from = w.sched.now;
    // (Gmail does not take the first.)
    gmails.snooze.press = () => void (at.push(w.sched.now), at.length > 1 && press());
    w.engine.gmails.run('snooze', [t(3)], place(200, 40));
    expect(until(() => !!seen(), 1500)).toBeLessThan(AGAIN_MS[0]! + 200);
    expect([at.length, w.gmail.ticks(), said]).toEqual([2, [t(3)], []]);
    key('Escape');
    w.sched.advance(1000);
    // (None of them.)
    at.length = 0;
    gmails.snooze.press = () => void at.push(w.sched.now);
    w.engine.gmails.run('snooze', [t(3)], place(200, 40));
    w.sched.advance(6000);
    expect([at.length, said, w.gmail.ticks(), w.engine.gmails.busy]).toEqual([1 + AGAIN_MS.length, [wordsFor('snooze', 1)], [], false]);
    expect(at[0]).toBeGreaterThan(from);
  });

  it('is not made again while the button says that its menu is open', () => {
    world('display', false);
    const { gmails } = w.gmail as unknown as { gmails: { snooze: { press(): void } } };
    let presses = 0;
    gmails.snooze.press = () => {
      presses++;
      w.engine.homeView()!.querySelector('[act="290"]')!.setAttribute('aria-expanded', 'true');
    };
    w.engine.gmails.run('snooze', [t(3)], place(200, 40));
    w.sched.advance(200);
    // (Nor is Gmail's page read over and over for it: 10 of these looks are the engine's own, one every LOOK_MS.)
    const engine = w.engine as unknown as { step(): void };
    const step = engine.step.bind(engine);
    let looks = 0;
    engine.step = () => (looks++, step());
    w.sched.advance(1000);
    expect([presses, looks > 14 ? looks : 'few']).toEqual([1, 'few']);
    w.sched.advance(5000);
    expect(presses).toBe(1);
  });
});

describe('while the menu is on its way', () => {
  /** Gmail's button for Snooze does this now. */
  const brings = (fn: (press: () => void) => void): void => {
    const { snooze } = (w.gmail as unknown as { gmails: { snooze: { press(): void } } }).gmails;
    const press = snooze.press.bind(snooze);
    snooze.press = () => fn(press);
  };

  it("Gmail's button is not pressed again with other rows ticked", () => {
    world('display', false);
    let presses = 0;
    brings(() => presses++);
    w.engine.gmails.run('snooze', [t(3)], place(200, 40));
    until(() => presses > 0, 1000);
    // (A row is ticked in Gmail's own list, and nobody takes that back.)
    const ticks = (w.engine.gmails as unknown as { ticks: { only(...a: unknown[]): boolean } }).ticks;
    ticks.only = () => false;
    w.sched.advance(5000);
    expect([presses, said]).toEqual([1, [wordsFor('snooze', 1)]]);
  });

  it("Gmail's page is not read for it", () => {
    world('display', false);
    let presses = 0;
    brings(() => presses++);
    w.engine.gmails.run('snooze', [t(3)], place(200, 40));
    until(() => presses > 0, 1000);
    const mine = w.engine.gmails as unknown as { look: () => void };
    const { look } = mine;
    let looks = 0;
    mine.look = () => (looks++, look());
    w.sched.advance(2500);
    expect([w.engine.gmails.busy, looks < 10]).toEqual([true, true]);
  });

  it('one that is closed and transparent is not taken for it', () => {
    world('clear', true);
    expect(once('snooze')).toBe(null);
    // (It comes late.)
    brings((press) => w.sched.after(400, press));
    w.engine.gmails.run('snooze', [t(3)], place(200, 40));
    const ms = until(() => !!seen(), 1000);
    expect([ms > 400, ms < 600, seen()?.style.left]).toEqual([true, true, '200px']);
  });
});

describe("a menu of Gmail's that is copied", () => {
  it('is not seen while Gmail closes it, and not kept out of sight for longer', () => {
    world('class', false);
    shutLate(page(), (hide) => w.sched.after(60, hide));
    const button = w.engine.homeView()!.querySelector<HTMLElement>('.fake-splits')!;
    for (let n = 0; n < 2; n++) {
      let up = false;
      bars.openTheirs(button, place(900, 40), (m) => (up = !!m));
      const theirs = (): HTMLElement[] => menusOf(page()).filter((m) => !m.hasAttribute(OUR_MENU) && inView(m));
      for (let ms = 0; ms < 500; ms++) {
        expect(theirs(), `${ms}ms`).toEqual([]);
        w.sched.advance(1);
      }
      expect(up).toBe(true);
      bars.close();
    }
    expect(page().querySelectorAll('[data-tidings-shut]').length).toBe(0);
  });

  it('is copied again before Gmail has closed it, where nothing tells that it was opened anew', () => {
    world('class', false);
    shutLate(page(), () => {});
    for (const what of ['kinds', 'kinds', 'tools', 'tools'] as const) expect(once(what, 100)).toBe(null);
  });
});

describe('for several rows', () => {
  it.each(['snooze', 'move', 'more'] as const)('%s comes as soon as for one: its button is pressed once, when Gmail is done with the ticks', (what) => {
    world('display', false);
    const ms = [[t(3)], [t(3), t(2), t(1)]].map((ids) => {
      w.engine.gmails.run(what, ids, place(200, 40));
      const at = until(() => !!seen(), 1500);
      expect(w.gmail.ticks().length).toBe(ids.length);
      key('Escape');
      w.sched.advance(1000);
      return at;
    });
    expect(ms.every((it) => it < 160)).toBe(true);
  });
});

describe('where the menu stands', () => {
  it("is the window's corner while it is on its way, and nobody sees it: not Gmail's button, to which the browser would scroll the page", () => {
    world('display', false);
    const root = page().documentElement;
    const at: (string | null)[][] = [];
    page().addEventListener('focusin', (e) => {
      const menu = (e.target as HTMLElement).closest<HTMLElement>('[role="menu"]');
      if (menu) at.push([root.getAttribute(PLACING), menu.style.left, String(menu.hasAttribute(PUT))]);
    });
    w.engine.gmails.run('move', [t(3)], place(200, 40));
    until(() => !!seen(), 400);
    expect(at).toEqual([['corner', '380px', 'false']]);
    expect(menuCss()).toContain(`html[${PLACING}="corner"] > body > div[role="menu"]:not([${PUT}]) { left: 0 !important; top: 0 !important; }`);
  });

  it('is held there by our style sheet, whatever is written on it', () => {
    expect(menuCss()).toContain(`body > div[role="menu"][${PUT}] { left: var(--tidings-left) !important; top: var(--tidings-top) !important; }`);
  });

  it('goes by the size it has: placed anew as that changes, before it is seen', () => {
    world('display', false);
    let sized = (): void => {};
    const { env } = w.engine as unknown as { env: { sizes(els: readonly Element[], fn: () => void): () => void } };
    env.sizes = (_els, fn) => ((sized = fn), () => (sized = () => {}));
    const wide = page().defaultView!.innerWidth;
    w.engine.gmails.run('snooze', [t(3)], place(400, 40));
    until(() => !!seen(), 400);
    const menu = seen()!;
    let width = wide - 100;
    menu.getBoundingClientRect = () => ({ left: 0, right: width, top: 0, bottom: 200, width, height: 200 }) as DOMRect;
    sized();
    expect(menu.style.left).toBe('96px');
    width = 260;
    sized();
    expect(menu.style.left).toBe('400px');
  });

  it('is not seen while it is much too wide, but for no longer than a quarter of a second', () => {
    for (const narrows of [true, false]) {
      world('size', false);
      const wide = page().defaultView!.innerWidth - 100;
      let width = wide;
      rects((el, was) => (el.matches('.brx') && was.width ? ({ left: 0, right: width, width, top: 0, bottom: 160, height: 160 } as DOMRect) : was));
      let sized = (): void => {};
      const { env } = w.engine as unknown as { env: { sizes(els: readonly Element[], fn: () => void): () => void } };
      env.sizes = (_els, fn) => ((sized = fn), () => {});
      w.engine.gmails.run('snooze', [t(3)], place(400, 40));
      const menu = (): HTMLElement | undefined => menusOf(page()).find((m) => !isShut(m) && m.matches('.brx'));
      until(() => !!menu()?.hasAttribute(PUT), 400);
      w.sched.advance(100);
      // (Its keys are the user's already.)
      expect([seen(), menu()!.contains(page().activeElement)]).toEqual([null, true]);
      if (narrows) {
        width = 260;
        sized();
        expect(seen()!.style.left).toBe('400px');
      } else expect(until(() => !!seen(), 400)).toBeLessThanOrEqual(WIDE_MS - 100);
      key('Escape');
      w.sched.advance(600);
      expect([seen(), w.engine.gmails.busy, said]).toEqual([null, false, []]);
      if (narrows) {
        bars.stop();
        w.dispose();
      }
    }
  });

  it('is the row as it is on the page by then, not the element that was there as the user pressed', () => {
    // (There is another by then, or none, or still the one that is off the page and has no size.)
    for (const then of ['another', 'none', 'the old one']) {
      world('display', false);
      const at = place(340, 400);
      const later = place(340, 440);
      let is: HTMLElement | null = at;
      w.engine.gmails.run('snooze', [t(3)], () => is);
      // (Gmail draws a row anew for a tick, and ours follows.)
      at.getBoundingClientRect = () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }) as DOMRect;
      is = then === 'another' ? later : then === 'none' ? null : at;
      expect(until(() => !!seen(), 400)).toBeLessThan(200);
      expect([seen()!.style.left, seen()!.style.top]).toEqual(['340px', then === 'another' ? '464px' : '424px']);
      bars.stop();
      w.dispose();
    }
    world('display', false);
  });
});
