/**
 * Reading one email after the other by the keys, on the whole app: what the
 * browser is asked to move, by how far and for how long, which emails come up
 * in Gmail's reader and when, and what is read afterwards. (How it looks, frame
 * by frame: e2e/v2-read-next.mjs.)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STAGE } from '../engine/column';
import { EmailScroll } from '../engine/emailScroll';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { labelView, type Facts } from '../core/types';
import { longId } from '../engine/token';
import { mail, started, type World } from '../sim/world';
import type { Env } from '../engine/env';
import { LONG_MS, Reading, TEXT_MS } from './reading';

const t = (n: number): string => 'thread-f:' + n;
const num = (id: string | null): string => id?.replace(/^thread-f:/, '') ?? '-';

/** Something the browser was asked to move. */
interface Run {
  el: HTMLElement;
  says: string;
  on: boolean;
  end(): void;
}

let world: AppWorld | null = null;
let proto: Record<string, unknown> | null = null;
afterEach(() => {
  world?.dispose();
  if (proto) for (const name of ['animate', 'scrollTop', 'scrollHeight', 'clientHeight', 'scrollBy', 'scrollTo']) Reflect.deleteProperty(proto, name);
  world = proto = null;
  vi.restoreAllMocks();
});

/** Whether a picture of an email has had its backgrounds taken off: the boxes that stand still in it, and those that move (each answer once). */
const clear = (picture: HTMLElement): { still: boolean[]; moves: boolean[] } => {
  const moves = [...picture.querySelectorAll<HTMLElement>('div.aeF, div.aeH')];
  const boxes = [picture, ...picture.querySelectorAll<HTMLElement>('*')].filter((el) => !moves.includes(el) && moves.some((m) => el.contains(m)));
  const of = (els: HTMLElement[]): boolean[] => [...new Set(els.map((el) => el.style.background.startsWith('none')))];
  if (!boxes.some((el) => el.matches('div.Tm'))) throw new Error('what scrolls the email is not among them');
  return { still: of(boxes), moves: of(moves) };
};

const say = (k: Keyframe): string => ['transform', 'translate', 'opacity'].filter((n) => k[n] !== undefined).map((n) => String(k[n])).join(' ');

/**
 * Six emails, the first of them up, at rest. `less`: the user asked the browser for less motion. What the browser is asked
 * to move is kept, and so is how far the email was told to scroll.
 */
function reading(o: AppWorldOptions = {}, less = false, labels: string[] = [], more: Partial<Facts> = {}) {
  const w = (world = appWorld(Array.from({ length: 6 }, (_, i) => mail(t(6 - i), labels, more)), { split: true, ...o, quirks: { bySelf: 0, ...o.quirks } }));
  const { doc } = w.gmail;
  const win = doc.defaultView! as unknown as { HTMLElement: { prototype: Record<string, unknown> }; matchMedia: (q: string) => { matches: boolean }; KeyboardEvent: typeof KeyboardEvent };
  win.matchMedia = (q) => ({ matches: less && q === '(prefers-reduced-motion: reduce)' });
  const runs: Run[] = [];
  proto = win.HTMLElement.prototype;
  proto.animate = function (this: HTMLElement, frames: Keyframe[], how: KeyframeAnimationOptions) {
    let over = (): void => {};
    const finished = new Promise<void>((yes) => (over = yes));
    const run: Run = { el: this, says: `${frames.map(say).join(' > ')}, ${how.duration} ${how.easing} ${how.fill ?? 'none'}`, on: true, end: over };
    runs.push(run);
    return { startTime: null, finished, onfinish: null, effect: { getComputedTiming: () => ({ progress: null }) }, cancel: () => ((run.on = false), over()) };
  };
  const key = (k: string, more: { shiftKey?: boolean; repeat?: boolean; on?: Element } = {}): boolean => {
    const e = new win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, shiftKey: !!more.shiftKey, repeat: !!more.repeat });
    let heard = false;
    const hear = (): void => void (heard = true);
    doc.addEventListener('keydown', hear);
    (more.on ?? doc.body).dispatchEvent(e);
    doc.removeEventListener('keydown', hear);
    return heard;
  };
  const of = (el: HTMLElement): string => (el.matches('div.aeF') ? 'email' : el.matches('div.aeH') ? 'buttons' : el.closest('.tidings-cursor-layer') ? 'cursor' : 'something else');
  w.sched.advance(10_000);
  if (labels.length) w.app.core.show(labelView(labels[0]!));
  key('Enter');
  w.sched.advance(4000);
  runs.length = 0;
  return {
    w,
    doc,
    runs,
    key,
    core: w.app.core,
    /** What is on its way of the email, its buttons and the cursor. */
    moves: (): string[] => runs.filter((r) => r.on && of(r.el) !== 'something else').map((r) => `${of(r.el)}: ${r.says}`),
    /** The same without the cursor. */
    email: (): string[] => runs.filter((r) => r.on && ['email', 'buttons'].includes(of(r.el))).map((r) => `${of(r.el)}: ${r.says}`),
    /** What moves comes to its end, as it does in the browser by itself. */
    async ended(): Promise<void> {
      for (const r of runs) if (r.on) (r.on = false), r.end();
      for (let i = 0; i < 10; i++) await Promise.resolve();
    },
    up: (): string => num(w.gmail.opened),
    /** The email Gmail's address names: the one it was asked for last. */
    asked: (): string => ['1', '2', '3', '4', '5', '6'].find((n) => w.gmail.address.endsWith('inbox/' + longId(t(Number(n))))) ?? '-',
    /** The key that was held down is let go. */
    letGo: (k: string): void => void doc.body.dispatchEvent(new win.KeyboardEvent('keyup', { key: k, bubbles: true, cancelable: true })),
    stage: (): string | null => doc.documentElement.getAttribute(STAGE),
    /** The emails that come up in Gmail's reader in the next `ms`, each once, the one that is up first. */
    ups(ms: number): string {
      const seen = [this.up()];
      for (let i = 0; i < ms; i += 5) {
        w.sched.advance(5);
        if (this.up() !== seen[seen.length - 1]) seen.push(this.up());
      }
      return seen.join(' ');
    },
    /** What is unread: as the core has it, and as Gmail does. */
    unread: (): string[] => [w.app.core.rows().filter((id) => w.app.core.facts(id)!.unread), [...w.gmail.box.values()].filter((f) => f.unread).map((f) => f.id)].map((ids) => ids.map(num).sort().join(' ')),
    /** The email has a layout from now on: it is 2000 high, 600 of it are in sight. Returns what it was told to scroll. */
    laidOut(): string[] {
      const told: string[] = [];
      const p = proto!;
      let top = 0;
      Object.defineProperty(p, 'scrollTop', { configurable: true, get: () => top, set: (v: number) => (top = Math.max(0, Math.min(1400, v))) });
      Object.defineProperty(p, 'scrollHeight', { configurable: true, get: () => 2000 });
      Object.defineProperty(p, 'clientHeight', { configurable: true, get: () => 600 });
      p.scrollBy = (by: ScrollToOptions) => void told.push(`by ${by.top} ${by.behavior}`);
      p.scrollTo = (to: ScrollToOptions) => void told.push(`to ${to.top} ${to.behavior}`);
      return told;
    },
  };
}

/** A page, and the time of a world that has none. */
function clock(w: World, doc: Document): Env {
  const env = {
    doc,
    now: () => w.sched.now,
    after: (ms: number, fn: () => void) => {
      let on = true;
      w.sched.after(ms, () => on && fn());
      return () => void (on = false);
    },
    frame: (fn: (at: number) => void) => env.after(16, () => fn(w.sched.now)),
    watch: () => () => {},
    sizes: () => () => {},
  };
  return env as unknown as Env;
}

/** A press of the mouse on one of Gmail's own buttons. */
function press(el: Element): void {
  const { MouseEvent: Mouse } = el.ownerDocument.defaultView as unknown as { MouseEvent: typeof MouseEvent };
  for (const type of ['mousedown', 'mouseup']) el.dispatchEvent(new Mouse(type, { bubbles: true, cancelable: true }));
}

/** What is not displayed has no boxes, as in a browser. (happy-dom has one for everything.) */
function laidOutOnly(doc: Document): void {
  const at = doc.defaultView!.HTMLElement.prototype;
  const own = at.getClientRects;
  vi.spyOn(at, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    for (let el: HTMLElement | null = this; el; el = el.parentElement) if (el.style.display === 'none') return [] as unknown as DOMRectList;
    return own.call(this);
  });
}

const both = (says: string): string[] => ['email', 'buttons'].map((x) => `${x}: ${says}`);
const IN = (by: number): string[] => both(`0 ${by}px 0 > 0 0px 1, 220 cubic-bezier(.2,0,0,1) none`);
/** The one that was up goes out as the next one comes in, from how much was seen of it. */
const OUT = (by: number, seen = 1): string[] => both(`0 0px ${seen} > 0 ${by}px 0, 110 ease-in forwards`);
/** The next one takes long: the one that was up goes pale where it is. */
const DIM = both('0 0px 1 > 0 0px 0.4, 150 ease-out none');
/** The user is back at it. */
const BACK = both('0 0px 0.4 > 0 0px 1, 150 ease-out none');
const NUDGE = (by: number): string[] => both(`0 0px > 0 ${by}px > 0 0px, 260 ease-out none`);
const CURSOR = 'cursor: translateY(0px) > none, 150 cubic-bezier(.2,0,0,1) none';

describe('from one email to the next beside our list', () => {
  it('back at the email they went on from while Gmail is on its way to the other one: it is there at once, and stays until Gmail has it again', () => {
    const s = reading();
    const still = (): HTMLElement | null => s.doc.getElementById('tidings-email-still');
    s.w.gmail.newAfter = [900, 900];
    s.key('j');
    // Gmail was sent to the next one, and shows the first one still. What is seen of it is its picture, pale once that takes long.
    s.w.sched.advance(LONG_MS + 20);
    const pale = (): number => [...still()!.querySelectorAll<HTMLElement>('*')].filter((el) => el.style.opacity === '0.4').length;
    /** A press on its text is for nobody: not while it is on its way out. */
    const dead = (): boolean => {
      const press = new (s.doc.defaultView!.MouseEvent)('click', { bubbles: true, cancelable: true });
      still()!.querySelector('div.a3s')!.dispatchEvent(press as unknown as Event);
      return press.defaultPrevented;
    };
    expect([s.up(), pale(), dead()]).toEqual(['6', 2, true]);
    s.key('k');
    expect([pale(), dead()]).toEqual([0, false]);
    expect([num(s.core.view.open), still()?.querySelector('h2.hP')?.textContent]).toEqual(['6', s.doc.querySelector('div[role="main"] h2.hP')!.textContent]);
    expect(s.runs.filter((r) => r.on && still()!.contains(r.el)).map((r) => r.says)).toEqual(BACK.map((x) => x.slice(x.indexOf(':') + 2)));
    // Nothing on it is found for Gmail's own, and no press on it reaches what is behind it.
    expect(still()!.querySelectorAll('[role="main"], [act], [gh], [data-thread-perm-id], [id]')).toHaveLength(0);
    const press = new (s.doc.defaultView!.MouseEvent)('click', { bubbles: true, cancelable: true });
    still()!.querySelector('h2.hP')!.dispatchEvent(press as unknown as Event);
    expect(press.defaultPrevented).toBe(true);
    const seen: string[] = [];
    for (let i = 0; i < 4000; i += 5) {
      const is = still() ? 'picture' : s.up();
      if (is !== seen.at(-1)) seen.push(is);
      s.w.sched.advance(5);
    }
    expect([seen, s.moves().filter((x) => !x.startsWith('cursor')), s.doc.querySelectorAll('div.nH.bkK > div.nH').length]).toEqual([['picture', '6'], [], 1]);
  });

  it('the picture goes only once the email stands as it does: Gmail has the text too high at first (lib/engine/giveWay.ts)', () => {
    const s = reading();
    const still = (): boolean => !!s.doc.getElementById('tidings-email-still');
    const at = s.doc.defaultView!.HTMLElement.prototype as unknown as HTMLElement;
    const own = at.getBoundingClientRect;
    let off = 0;
    at.getBoundingClientRect = function (this: HTMLElement): DOMRect {
      const top = 200 + (this.closest('#tidings-email-still') ? 0 : off);
      return this.matches('div.a3s') ? ({ top, bottom: top + 800 } as DOMRect) : own.call(this);
    };
    try {
      s.key('j');
      s.w.sched.advance(200);
      s.key('k');
      off = -88;
      // (Gmail has been to the other one, and is back.)
      while (s.up() === '6') s.w.sched.advance(5);
      while (s.up() !== '6') s.w.sched.advance(5);
      s.w.sched.advance(100);
      expect([still(), s.stage()]).toEqual([true, 'read-split']);
      off = 0;
      s.w.sched.advance(20);
      expect([still(), s.up(), s.stage()]).toEqual([false, '6', 'read-split']);
    } finally {
      at.getBoundingClientRect = own;
    }
  });

  it('gone on from it once more the picture stays, and goes pale if that takes long. Closed it is gone', () => {
    for (const k of ['j', 'Escape']) {
      const s = reading();
      const still = (): HTMLElement | null => s.doc.getElementById('tidings-email-still');
      s.w.gmail.newAfter = [900, 900];
      s.key('j');
      s.w.sched.advance(200);
      s.key('k');
      s.w.sched.advance(k === 'j' ? 155 : 20);
      const el = still();
      expect([k, !!el]).toEqual([k, true]);
      s.key(k);
      expect([k, still() === (k === 'j' ? el : null), s.email()]).toEqual([k, true, []]);
      s.w.sched.advance(LONG_MS + 5);
      expect([k, s.email()]).toEqual([k, k === 'j' ? DIM : []]);
      s.w.sched.advance(4000);
      expect([k, still(), s.stage()]).toEqual([k, null, k === 'j' ? 'read-split' : 'list']);
      s.w.dispose();
      world = null;
    }
  });

  it('the cursor glides, the email that is up stays in full, and goes out as the next one rises in from below, once that can be read', () => {
    for (const k of ['j', 'ArrowDown']) {
      const s = reading();
      expect([s.stage(), s.up()]).toEqual(['read-split', '6']);
      // (Less than it takes the one before to go pale.)
      s.w.gmail.newAfter = [120, 120];
      s.key(k);
      expect([num(s.core.view.open), num(s.core.view.cursor)]).toEqual(['5', '5']);
      expect(s.moves()).toEqual([CURSOR]);
      // (The new row's own colour waits for the copy that glides there.)
      expect(s.doc.querySelectorAll('.tidings-cursor-glides')).toHaveLength(1);
      // Gmail holds the page up as it opens an email: it is asked once the first frame of this was painted.
      expect(s.core.passing).toBe(true);
      s.w.sched.advance(20);
      expect(s.core.passing).toBe(false);
      while (s.up() !== '5') s.w.sched.advance(1);
      // It is up, and a frame with its text is painted first.
      expect([s.stage(), !!s.doc.getElementById('tidings-email-still'), s.email()]).toEqual(['read-split', true, []]);
      s.w.sched.advance(20);
      expect([s.stage(), s.doc.getElementById('tidings-email-still'), s.email()]).toEqual(['read-split', null, [...OUT(-10), ...IN(18)]]);
      world!.dispose();
    }
  });

  it('an email whose text comes later than its head: the one before stays in full until a frame with that text was painted, and nothing goes by a clock', () => {
    const s = reading();
    Object.assign(s.w.gmail, { newAfter: [40, 40], textAfter: 100 });
    laidOutOnly(s.doc);
    s.key('j');
    const still = (): HTMLElement | null => s.doc.getElementById('tidings-email-still');
    const text = (): boolean => (s.doc.querySelector('div[role="main"] div.a3s')?.getClientRects().length ?? 0) > 0;
    while (s.up() !== '5') s.w.sched.advance(1);
    let without = 0;
    while (!text()) {
      expect([!!still(), s.email()]).toEqual([true, []]);
      s.w.sched.advance(1);
      without++;
    }
    expect(without).toBeGreaterThan(80);
    expect([!!still(), s.email()]).toEqual([true, []]);
    // (It is looked for every 15 ms, and a frame is 16.)
    s.w.sched.advance(35);
    expect([!!still(), s.email()]).toEqual([false, [...OUT(-10), ...IN(18)]]);
  });

  it('the one on its way out goes when it is out of sight, however long the page is held up in that', async () => {
    const s = reading();
    s.key('j');
    s.w.sched.advance(2000);
    const last = (): HTMLElement | null => s.doc.getElementById('tidings-email-still-last');
    // (The browser has not come to paint it: its motion is not over.)
    expect([s.up(), !!last(), s.email().length]).toEqual(['5', true, 4]);
    await s.ended();
    expect(last()).toBeNull();
  });

  it('an email that has no text is waited for no longer than that takes', () => {
    const s = reading();
    Object.assign(s.w.gmail, { newAfter: [40, 40], textAfter: 5000 });
    laidOutOnly(s.doc);
    s.key('j');
    while (s.up() !== '5') s.w.sched.advance(1);
    s.w.sched.advance(TEXT_MS - 20);
    expect(s.email()).toEqual(DIM);
    s.w.sched.advance(40);
    expect(s.email()).toEqual([...OUT(-10, 0.4), ...IN(18)]);
  });

  it('an email with an attachment alone comes up as soon as it is laid out, and not where Gmail only has its text hidden yet', () => {
    for (const laid of [true, false]) {
      const s = reading();
      s.w.gmail.newAfter = [40, 40];
      // (Hidden from its first moment on.)
      s.doc.head.append(Object.assign(s.doc.createElement('style'), { textContent: 'div.a3s { display: none }' }));
      const at = s.doc.defaultView!.HTMLElement.prototype;
      const [own, boxes] = [at.getBoundingClientRect, at.getClientRects];
      vi.spyOn(at, 'getClientRects').mockImplementation(function (this: HTMLElement) {
        return this.matches('div.a3s') ? ([] as unknown as DOMRectList) : boxes.call(this);
      });
      vi.spyOn(at, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        return this.matches('div.adn') ? ({ ...own.call(this), top: 200, height: laid ? 197 : 0 } as DOMRect) : own.call(this);
      });
      s.key('j');
      while (s.up() !== '5') s.w.sched.advance(1);
      s.w.sched.advance(50);
      expect(s.email(), `laid out: ${laid}`).toEqual(laid ? [...OUT(-10), ...IN(18)] : []);
      s.w.dispose();
      world = null;
      vi.restoreAllMocks();
    }
  });

  it('a step in the middle of the motion goes on from what is seen: the email there is more of stays', () => {
    for (const [out, comes, stays] of [['0.7', '0.2', '6'], ['0.1', '0.8', '5']] as const) {
      const s = reading();
      const view = s.doc.defaultView!;
      s.w.gmail.newAfter = [120, 120];
      s.key('j');
      s.w.sched.advance(400);
      const last = s.doc.getElementById('tidings-email-still-last')!;
      const subject = (el: Element | null): string | null | undefined => el?.querySelector('h2.hP')?.textContent;
      const want = stays === '6' ? subject(last) : subject(s.doc.querySelector('div[role="main"]'));
      const own = view.getComputedStyle.bind(view);
      vi.spyOn(view, 'getComputedStyle').mockImplementation(((el: Element) => {
        const at = last.contains(el) ? out : el.matches('div.aeF, div.aeH') && !el.closest('#tidings-email-still') ? comes : null;
        return at === null ? own(el as never) : { ...own(el as never), opacity: at, translate: '0px 5px' };
      }) as never);
      s.runs.length = 0;
      s.key('j');
      const still = s.doc.getElementById('tidings-email-still');
      // (The one that stays hides what is behind it again.)
      expect(clear(still!), stays).toEqual({ still: [false], moves: [false] });
      expect([subject(still), still === last, s.doc.querySelectorAll('[id^="tidings-email-still"]').length], stays).toEqual([want, stays === '6', 1]);
      expect(s.email(), stays).toEqual(both(`0 5px ${stays === '6' ? out : comes} > 0 0px 1, 150 ease-out none`));
      vi.restoreAllMocks();
      world!.dispose();
    }
  });

  it('the next email comes as the one before is still going pale: that goes out from how much of it is seen', () => {
    const s = reading();
    const view = s.doc.defaultView!;
    s.w.gmail.newAfter = [900, 900];
    s.key('j');
    s.w.sched.advance(LONG_MS + 20);
    const own = view.getComputedStyle.bind(view);
    // (As a browser has it: what an email shows in the middle of a motion is gone with that motion, and it is as pale as it was to be.)
    vi.spyOn(view, 'getComputedStyle').mockImplementation(((el: Element) => {
      const pales = s.runs.some((r) => r.on && r.el === el && r.says === DIM[0]!.slice(DIM[0]!.indexOf(':') + 2));
      return pales ? { ...own(el as never), opacity: '0.8', translate: 'none' } : own(el as never);
    }) as never);
    s.w.sched.advance(4000);
    vi.restoreAllMocks();
    expect([s.up(), s.email()]).toEqual(['5', [...OUT(-10, 0.8), ...IN(18)]]);
  });

  it('upwards it runs the other way', async () => {
    const s = reading();
    s.key('j');
    s.w.sched.advance(4000);
    await s.ended();
    s.runs.length = 0;
    s.key('k');
    expect(s.moves()).toEqual([CURSOR]);
    s.w.gmail.againAfter = 120;
    s.w.sched.advance(4000);
    expect(s.up()).toBe('6');
    expect(s.email().slice(-2)).toEqual(IN(-18));
    expect(s.email()[0]).toMatch(/> 0 10px 0, 110 ease-in forwards$/);
  });

  it('after [ the one below comes up from below, after ] the one above from above', async () => {
    for (const [k, to, out, comes] of [['[', '4', -10, 18], [']', '6', 10, -18]] as const) {
      const s = reading();
      s.key('j');
      s.w.sched.advance(4000);
      await s.ended();
      s.runs.length = 0;
      s.key(k);
      expect(s.email(), k).toEqual([]);
      s.w.sched.advance(4000);
      expect([s.up(), s.email().slice(-2)], k).toEqual([to, IN(comes)]);
      expect(s.email()[0], k).toContain(`> 0 ${out}px 0, 110 ease-in forwards`);
      world!.dispose();
    }
  });

  it('past the first or the last row the email only gives a little, and Gmail is asked for nothing', () => {
    const s = reading();
    s.key('k');
    expect([s.moves(), s.core.passing]).toEqual([NUDGE(10), false]);
    expect(s.ups(2000)).toBe('6');
    s.core.move(5);
    s.w.sched.advance(4000);
    s.runs.length = 0;
    s.key('ArrowDown');
    expect([s.moves(), num(s.core.view.open)]).toEqual([NUDGE(-10), '1']);
    // Not when the key is held down, or pressed again within a moment.
    s.w.sched.advance(100);
    s.runs.length = 0;
    s.key('ArrowDown');
    s.w.sched.advance(400);
    s.key('ArrowDown', { repeat: true });
    expect(s.runs).toEqual([]);
  });

  it('the next email takes its time: the one before stays there, pale after a while, however long that is, and whatever took it away', async () => {
    const s = reading();
    // (Gmail takes longer than anyone waits: the steps are tried on its page as it stands.)
    const w = started([mail('a'), mail('b'), mail('c')]);
    let up: string | null = 'a';
    const r = new Reading(clock(w, s.doc), w.core, { step: (go) => go() }, { showing: () => up, moving: () => true, beside: () => true, mayLeave: () => true });
    w.core.open('a');
    r.look();
    r.step(1, false);
    w.sched.advance(LONG_MS - 5);
    expect([r.pictured, s.moves()]).toEqual([true, []]);
    w.sched.advance(10);
    for (const is of ['a', null] as const) {
      up = is;
      r.look();
      w.sched.advance(10_000);
      expect([r.pictured, s.moves()]).toEqual([true, DIM]);
    }
    up = 'b';
    r.look();
    w.sched.advance(20);
    expect([r.pictured, s.moves()]).toEqual([false, [...OUT(-10, 0.4), ...IN(18)]]);
    await s.ended();
    w.core.act({ type: 'archive' }, 'next');
    r.changed('b');
    r.look();
    w.sched.advance(10_000);
    expect([w.core.view.open, r.pictured, s.moves()]).toEqual(['c', true, DIM]);
    r.stop();
    expect([r.pictured, s.moves()]).toEqual([false, []]);
  });

  it('back to the email that is still up: its picture is all there at once, and gives way to it once Gmail is not on its way to the other one', () => {
    const s = reading();
    const w = started([mail('a'), mail('b'), mail('c')]);
    let moving = true;
    const r = new Reading(clock(w, s.doc), w.core, { step: (go) => go() }, { showing: () => 'a', moving: () => moving, beside: () => true, mayLeave: () => true });
    w.core.open('a');
    r.look();
    for (const way of [1, -1] as const) {
      r.step(way, false);
      r.look();
      w.sched.advance(LONG_MS + 5);
    }
    const pictures = (): number => s.doc.querySelectorAll('#tidings-email-still').length;
    expect([w.core.view.open, s.moves(), pictures()]).toEqual(['a', BACK, 1]);
    moving = false;
    r.look();
    expect([s.moves(), pictures()]).toEqual([[], 0]);
    r.stop();
  });

  it('back at the email that Gmail could not be sent on from: that one itself is there again, with no picture over it', () => {
    const s = reading();
    const w = started([mail('a'), mail('b'), mail('c')]);
    const r = new Reading(clock(w, s.doc), w.core, { step: (go) => go() }, { showing: () => 'a', moving: () => false, beside: () => true, mayLeave: () => false });
    w.core.open('a');
    r.look();
    r.step(1, false);
    r.look();
    w.sched.advance(LONG_MS + 5);
    expect([w.core.view.open, s.moves()]).toEqual(['b', DIM]);
    r.step(-1, false);
    // (On the page the picture first comes to its place: giveWay.ts.)
    expect(s.moves()).toEqual(BACK);
    r.look();
    expect([w.core.view.open, s.moves(), s.doc.querySelectorAll('#tidings-email-still').length]).toEqual(['a', [], 0]);
    r.stop();
  });

  it('gone on again before the next email is up: that one stays out of sight as it comes, and the wanted one rises in', () => {
    const s = reading();
    const w = started([mail('a'), mail('b'), mail('c')]);
    let up = 'a';
    const r = new Reading(clock(w, s.doc), w.core, { step: (go) => go() }, { showing: () => up, moving: () => true, beside: () => true, mayLeave: () => true });
    w.core.open('a');
    r.look();
    for (let i = 0; i < 2; i++) {
      r.step(1, false);
      r.look();
      w.sched.advance(300);
    }
    up = 'b';
    r.look();
    w.sched.advance(100);
    // (Counted from the first step, which took them off it.)
    expect([w.core.view.open, r.pictured, s.moves()]).toEqual(['c', true, DIM]);
    up = 'c';
    r.look();
    w.sched.advance(20);
    expect(s.moves()).toEqual([...OUT(-10, 0.4), ...IN(18)]);
    r.stop();
  });

  it('back at one that came up as they had gone on from it: a picture of that comes in at once, and gives way to it once Gmail has it again', () => {
    const s = reading();
    const w = started([mail('a'), mail('b'), mail('c')]);
    let up = 'a';
    const r = new Reading(clock(w, s.doc), w.core, { step: (go) => go() }, { showing: () => up, moving: () => true, beside: () => true, mayLeave: () => true });
    w.core.open('a');
    r.look();
    for (const [way, is] of [[1, 'a'], [1, 'b'], [-1, 'b']] as const) {
      r.step(way, false);
      up = is;
      r.look();
      w.sched.advance(300);
    }
    expect([w.core.view.open, r.pictured, s.moves()]).toEqual(['b', true, [...OUT(10, 0.4), ...IN(-18)]]);
    up = 'c';
    r.look();
    expect(r.pictured).toBe(true);
    up = 'b';
    r.look();
    expect([r.pictured, s.moves()]).toEqual([false, []]);
    r.stop();
  });

  it('k, and e on the one above at once: the email they came from is there again at once, and stays', async () => {
    const s = reading();
    s.key('j');
    s.w.sched.advance(4000);
    await s.ended();
    const still = (): HTMLElement | null => s.doc.getElementById('tidings-email-still');
    for (const gap of [100, 200]) {
      expect(s.up()).toBe(gap === 100 ? '5' : '4');
      s.key('k');
      s.w.sched.advance(gap);
      const el = still();
      s.key('e');
      expect([num(s.core.view.open), !!el, still() === el, s.email()]).toEqual([gap === 100 ? '5' : '4', true, true, []]);
      for (let i = 0; i < 6000; i += 5) {
        s.w.sched.advance(5);
        expect([s.stage(), !!still() || s.up() === num(s.core.view.open)]).toEqual(['read-split', true]);
      }
      expect(still()).toBeNull();
      await s.ended();
      if (gap === 100) s.key('j');
      s.w.sched.advance(6000);
      await s.ended();
    }
  });

  it('there and back before Gmail was asked: the email that is up is there again at once', () => {
    const s = reading();
    s.key('j');
    // (Before the first frame.)
    s.w.sched.advance(5);
    s.key('k');
    expect([num(s.core.view.open), s.moves().filter((m) => !m.startsWith('cursor'))]).toEqual(['6', []]);
    expect(s.ups(2000)).toBe('6');
  });

  it('e and d on the email that is up: the next one takes its place in the same way', () => {
    for (const k of ['e', 'd']) {
      const s = reading();
      s.key(k);
      expect([num(s.core.view.open), s.moves()]).toEqual(['5', []]);
      expect(s.ups(4000)).toBe('6 - 5');
      expect(s.email().slice(-2)).toEqual(IN(18));
      expect(s.email()[0]).toContain('> 0 -10px 0, 110 ease-in forwards');
      world!.dispose();
    }
  });

  describe('an email that has left the list', () => {
    const still = (s: ReturnType<typeof reading>): HTMLElement | null => s.doc.getElementById('tidings-email-still');
    /** That picture, with the next email up behind it. */
    const last = (s: ReturnType<typeof reading>): HTMLElement | null => s.doc.getElementById('tidings-email-still-last');
    const subject = (s: ReturnType<typeof reading>): string | null => still(s)?.querySelector('h2.hP')?.textContent ?? null;
    /** What stands in the email's place in the next `ms`, each once: the picture, the email that is up, or nothing. */
    const seen = (s: ReturnType<typeof reading>, ms: number): string => {
      const all: string[] = [];
      for (let i = 0; i < ms; i++) {
        const is = s.stage() !== 'read-split' ? `nothing, ${s.stage()}` : still(s) ? 'picture' : s.up();
        if (is !== all.at(-1)) all.push(is);
        s.w.sched.advance(1);
      }
      return all.join(' ');
    };

    it('stays there until the very moment the next one can be read, with the page as it was, and pale once that takes long', () => {
      for (const less of [false, true]) {
        const s = reading({}, less);
        const was = s.doc.querySelector('div[role="main"] h2.hP')!.textContent;
        const pale = (): number => [...still(s)!.querySelectorAll<HTMLElement>('*')].filter((el) => el.style.opacity === '0.4').length;
        s.w.gmail.newAfter = [900, 900];
        s.key('e');
        expect([subject(s), pale()]).toEqual([was, 0]);
        s.w.sched.advance(LONG_MS + 5);
        expect([subject(s), pale(), s.moves()]).toEqual([was, 2, less ? [] : DIM]);
        expect(seen(s, 4000)).toBe('picture 5');
        expect(s.moves()).toEqual(less ? [] : [...OUT(-10, 0.4), ...IN(18)]);
        world!.dispose();
      }
    });

    it('and on its way out over the next one, just as it stood, with nothing in front of that and no press for it', async () => {
      const s = reading();
      s.key('e');
      while (still(s)) s.w.sched.advance(1);
      const el = last(s)!;
      expect(s.up()).toBe('5');
      // (What scrolls the email is white by itself in Gmail.)
      expect(clear(el)).toEqual({ still: [true], moves: [false] });
      expect([el.style.pointerEvents, el.style.background.split(' ')[0], s.email().slice(-2)]).toEqual(['none', 'none', IN(18)]);
      await s.ended();
      expect(last(s)).toBeNull();
      // Whatever comes next does not wait for it.
      for (const k of ['j', 'e', 'Escape']) {
        s.w.sched.advance(3000);
        await s.ended();
        const from = s.up();
        s.key('e');
        while (s.up() === from || s.up() === '-' || still(s)) s.w.sched.advance(1);
        expect(!!last(s), k).toBe(true);
        s.key(k);
        expect(last(s), k).toBeNull();
        if (k === 'Escape') break;
        s.w.sched.advance(3000);
        await s.ended();
        expect(s.doc.querySelectorAll('[id^="tidings-email-still"]').length).toBe(0);
      }
    });

    it('so it does by a label, and by a button of Gmail\'s', () => {
      for (const by of ['label', 'button'] as const) {
        const s = reading({}, false, ['Work']);
        if (by === 'label') s.core.actOn([s.core.view.open!], { type: 'label', label: 'Work', on: false });
        else s.w.gmail.byUser(() => press(s.doc.querySelector('div.aeH .T-I[act="7"]')!));
        expect(seen(s, 6000), by).toMatch(by === 'label' ? /^picture 5$/ : /^6 picture 5$/);
        world!.dispose();
      }
    });

    it('as far down as it was read, and the next one starts at its top', () => {
      const s = reading();
      s.laidOut();
      // (Each part of the page that scrolls has a place of its own here.)
      const at = new WeakMap<object, number>();
      Object.defineProperty(proto!, 'scrollTop', { configurable: true, get(this: object) { return at.get(this) ?? 0; }, set(this: object, v: number) { at.set(this, v); } });
      const el = s.doc.querySelector<HTMLElement>('div.Tm')!;
      el.scrollTop = 700;
      el.dispatchEvent(new (s.doc.defaultView!.Event)('scroll') as unknown as Event);
      s.key('e');
      expect(still(s)!.querySelector<HTMLElement>('div.Tm')!.scrollTop).toBe(700);
      s.w.sched.advance(4000);
      expect([s.up(), s.doc.querySelector<HTMLElement>('div.Tm')!.scrollTop]).toEqual(['5', 0]);
    });

    it('a run of steps after it: it stays until the one the keys rest on can be read, and that one comes in as ever', () => {
      const s = reading();
      s.key('e');
      s.w.sched.advance(30);
      s.key('j');
      s.w.sched.advance(60);
      s.key('j');
      expect(num(s.core.view.open)).toBe('3');
      expect(seen(s, 6000)).toBe('picture 3');
      expect(s.email().slice(-2)).toEqual(IN(18));
    });

    it('it goes at once where the list ends, and where the email is closed', () => {
      const s = reading();
      s.key('e');
      s.w.sched.advance(200);
      s.key('Escape');
      expect([still(s), s.stage()]).toEqual([null, 'list']);
      world!.dispose();
      const t = reading();
      t.core.move(5);
      t.w.sched.advance(4000);
      for (let i = 0; i < 6; i++) {
        t.key('e');
        t.w.sched.advance(i < 5 ? 4000 : 0);
      }
      expect([t.core.view.open, still(t)]).toEqual([null, null]);
    });
  });

  it('a key that leaves the email where it is moves nothing. A click on another row has it stay until the next one can be read, which just shows', () => {
    const s = reading();
    s.key('s');
    expect([s.moves(), s.doc.getElementById('tidings-email-still')]).toEqual([[], null]);
    s.core.open(t(3));
    expect(s.moves()).toEqual([]);
    while (s.up() !== '3') {
      expect([s.stage(), !!s.doc.getElementById('tidings-email-still')]).toEqual(['read-split', true]);
      s.w.sched.advance(1);
    }
    s.w.sched.advance(20);
    expect([s.stage(), s.moves(), s.doc.querySelectorAll('[id^="tidings-email-still"]').length]).toEqual(['read-split', [], 0]);
  });

  it('closed on the way: nothing of the motion is left', () => {
    const s = reading();
    s.key('j');
    s.w.sched.advance(60);
    s.key('u');
    expect(s.moves().filter((m) => !m.startsWith('cursor'))).toEqual([]);
    s.w.sched.advance(4000);
    expect([s.stage(), s.moves().filter((m) => !m.startsWith('cursor'))]).toEqual(['list', []]);
  });
});

describe('quick steps', () => {
  /** Four steps down, `gap` ms apart: the emails that come up from the first on. */
  const run = (s: ReturnType<typeof reading>, k: string, gap: number, held = false): string => {
    let seen = '';
    for (let i = 0; i < 4; i++) {
      s.key(k, { repeat: held && i > 0 });
      expect(num(s.core.view.cursor)).toBe(String(5 - i));
      const more = s.ups(gap);
      seen = seen ? (seen.split(' ').pop() === more.split(' ')[0] ? [...seen.split(' '), ...more.split(' ').slice(1)].join(' ') : `${seen} ${more}`) : more;
    }
    return seen;
  };

  it('only the first one goes at once, and the one the keys rest on: what is passed by never comes up, and stays unread', () => {
    const s = reading();
    let seen = run(s, 'j', 100);
    // (The last of them was 100ms ago: 40ms later nothing more was asked for, and 20ms after that it is.)
    expect(s.core.passing).toBe(true);
    s.w.sched.advance(40);
    expect(s.core.passing).toBe(true);
    s.w.sched.advance(20);
    expect(s.core.passing).toBe(false);
    seen += ' ' + s.ups(6000);
    expect([...new Set(seen.split(' '))].join(' ')).toBe('6 5 2');
    // (The first one came up as the cursor was further down already: nobody has seen it, and it is unread again once the list is there.)
    expect(s.unread()).toEqual(['1 3 4 5', '1 3 4']);
    s.key('Escape');
    s.w.sched.advance(6000);
    expect(s.unread()).toEqual(['1 3 4 5', '1 3 4 5']);
  });

  it('a key held down is one run, however slow the keyboard repeats it, and no pane is ever empty', async () => {
    const s = reading();
    s.key('ArrowDown');
    s.w.sched.advance(500);
    expect(s.up()).toBe('5');
    for (let i = 0; i < 20; i++) {
      s.key('ArrowDown', { repeat: true });
      s.w.sched.advance(30);
      expect([s.stage(), s.up()]).toEqual(['read-split', '5']);
      // It stays where it stands, and is pale after a while.
      if (i === 0) await s.ended();
      expect(s.email()).toEqual(i * 30 + 30 < LONG_MS ? [] : DIM);
    }
    expect(s.ups(4000)).toBe('5 1');
    // (Nobody has seen 5, either.)
    s.key('Escape');
    s.w.sched.advance(6000);
    expect(s.unread()).toEqual(['2 3 4 5', '2 3 4 5']);
  });

  it('onto emails that are read already each asks Gmail at once: it is sent on from the one before, and only the last one comes up', () => {
    const s = reading({}, false, [], { unread: false });
    for (const n of ['5', '4', '3', '2']) {
      s.key('j');
      s.w.sched.advance(30);
      expect([s.asked(), s.up(), s.core.passing]).toEqual([n, '6', false]);
      s.w.sched.advance(70);
    }
    expect(s.ups(4000)).toBe('6 2');
    expect([num(s.core.view.open), s.stage()]).toEqual(['2', 'read-split']);
  });

  it('there and back while Gmail is on its way: the email that is still up is the one that is read in the end', () => {
    const s = reading({}, false, [], { unread: false });
    s.key('j');
    s.w.sched.advance(100);
    s.key('k');
    s.w.sched.advance(4000);
    expect([num(s.core.view.open), s.up(), s.asked()]).toEqual(['6', '6', '6']);
  });

  it('a key held down asks for nothing before it is let go: then at once for an email that is read, and once the keys rest for one that is not', () => {
    for (const unread of [false, true]) {
      const s = reading({}, false, [], { unread });
      s.key('j');
      s.w.sched.advance(2000);
      expect(s.up()).toBe('5');
      for (let i = 0; i < 3; i++) {
        s.key('j', { repeat: true });
        s.w.sched.advance(30);
        expect(s.asked()).toBe('5');
      }
      s.letGo('j');
      s.w.sched.advance(20);
      expect(s.asked()).toBe(unread ? '5' : '2');
      s.w.sched.advance(4000);
      expect(s.up()).toBe('2');
      world!.dispose();
    }
  });

  it('the cursor makes no motion of them, and the email that was up stays through all of them: the one the keys rest on comes in as after any step', () => {
    const s = reading();
    const still = (): HTMLElement | null => s.doc.getElementById('tidings-email-still');
    s.key('j');
    const el = still();
    s.w.sched.advance(60);
    s.key('j');
    expect([!!el, still() === el, s.email()]).toEqual([true, true, []]);
    s.w.sched.advance(4000);
    expect([s.up(), s.email().slice(-2)]).toEqual(['4', IN(18)]);
  });

  it('the cursor that was gliding fades out where it is, once, and is gone', () => {
    const s = reading();
    const copies = (): string[] => s.runs.filter((r) => r.el.closest('.tidings-cursor-layer')).map((r) => r.says);
    s.key('j');
    for (const n of [1, 2, 2]) {
      expect(copies()).toHaveLength(n);
      s.w.sched.advance(50);
      s.key('j');
    }
    expect(copies()).toEqual([CURSOR.replace('cursor: ', ''), '1 > 0, 100 undefined forwards']);
    s.w.sched.advance(30);
    expect(s.doc.querySelector('.tidings-cursor-layer')).toBe(null);
  });

  it('e right after them is about the row the cursor is on', () => {
    const s = reading();
    s.key('j');
    s.w.sched.advance(50);
    s.key('j');
    s.w.sched.advance(50);
    s.key('j');
    s.key('e');
    expect([s.core.rows().map(num).join(' '), num(s.core.view.open)]).toEqual(['6 5 4 2 1', '2']);
    s.w.sched.advance(8000);
    expect(s.up()).toBe('2');
    // (Gmail was still on its way: the email went first, and it hears of the e once that is left.)
    s.key('Escape');
    s.w.sched.advance(8000);
    expect([[...s.w.gmail.box.values()].filter((f) => !f.inbox).map((f) => num(f.id)), s.core.failures()]).toEqual([['3'], []]);
  });

  it('with an email up alone it goes by the same rule, and nothing moves', () => {
    const s = reading({ split: false });
    expect(s.stage()).toBe('read');
    const seen = run(s, 'j', 100) + ' ' + s.ups(6000);
    // (The first one was still on its way as the keys came to rest: Gmail was sent on, and it stays unread as well.)
    expect([...new Set(seen.split(' '))].join(' ')).toBe('6 2');
    expect([s.runs, s.unread()]).toEqual([[], ['1 3 4 5', '1 3 4 5']]);
  });

  it('who asked for less motion gets none, and the emails go by the same rule', () => {
    const s = reading({}, true);
    s.key('j');
    // (With no motion there is no frame to wait for.)
    expect(s.core.passing).toBe(false);
    s.w.sched.advance(4000);
    s.key('k');
    s.w.sched.advance(4000);
    const seen = run(s, 'j', 100) + ' ' + s.ups(6000);
    expect([...new Set(seen.split(' '))].join(' ')).toBe('6 5 2');
    expect(s.runs).toEqual([]);
  });
});

describe('an email that Gmail may not leave yet', () => {
  it('stays up with the cursor on the next one, which is asked for as soon as it may be', () => {
    const w = started([mail('a'), mail('b'), mail('c')]);
    const env = clock(w, (world = appWorld([])).gmail.doc);
    let free = false;
    let asked = 0;
    const r = new Reading(env, w.core, { step: (go) => go() }, { showing: () => w.gmail.opened, moving: () => false, beside: () => false, mayLeave: () => (asked++, free) });
    w.core.open('a');
    w.sched.advance(3000);
    r.step(1, false);
    w.sched.advance(400);
    expect([w.core.view.open, w.core.passing, w.gmail.opened, asked]).toEqual(['b', true, 'a', 9]);
    // Another step meanwhile: the same.
    r.step(1, false);
    w.sched.advance(400);
    expect([w.core.view.open, w.gmail.opened]).toEqual(['c', 'a']);
    free = true;
    w.sched.advance(3000);
    expect(w.calls.flatMap((c) => (c.type === 'open' ? [c.id] : []))).toEqual(['a', 'c']);
    expect(w.gmail.opened).toBe('c');
    r.stop();
  });
});

describe('through the email that is up', () => {
  it('Space goes a page down and Shift+Space a page up, in both layouts, and Gmail hears neither', () => {
    for (const split of [true, false]) {
      const s = reading({ split });
      const told = s.laidOut();
      expect([s.key(' '), s.key(' ', { shiftKey: true }), s.key(' ', { repeat: true })]).toEqual([false, false, false]);
      expect(told).toEqual(['by 520 smooth', 'by -520 smooth', 'by 520 smooth']);
      // It never goes on to the next email.
      expect([num(s.core.view.open), s.ups(1000)]).toEqual(['6', '6']);
      world!.dispose();
    }
  });

  it('on a button or a link of the email Space is that one’s, and it types where something is typed', () => {
    const s = reading();
    const told = s.laidOut();
    const email = s.doc.querySelector('h2.hP')!.parentElement!;
    for (const html of ['<button>x</button>', '<a href="#x">x</a>', '<div role="button" tabindex="0">x</div>', '<div contenteditable="true" tabindex="0">x</div>']) {
      email.insertAdjacentHTML('beforeend', html);
      const el = email.lastElementChild as HTMLElement;
      el.focus();
      expect(s.key(' ', { on: el }), html).toBe(true);
      el.remove();
    }
    expect(told).toEqual([]);
  });

  it('up alone, the arrows scroll it: quick presses add up, and it goes no further than its end', () => {
    const s = reading({ split: false });
    const told = s.laidOut();
    expect(s.key('ArrowDown')).toBe(false);
    s.w.sched.advance(100);
    s.key('ArrowDown');
    s.key('ArrowDown', { repeat: true });
    expect(told).toEqual(['to 96 smooth', 'to 192 smooth', 'to 288 auto']);
    // Half a second later it goes by where the email is.
    s.w.sched.advance(500);
    s.key('ArrowUp');
    expect(told.pop()).toBe('to 0 smooth');
    s.doc.querySelector<HTMLElement>('div.Tm')!.scrollTop = 1390;
    s.w.sched.advance(500);
    s.key('ArrowDown');
    expect(told.pop()).toBe('to 1400 smooth');
    expect([num(s.core.view.open), s.stage()]).toEqual(['6', 'read']);
  });

  it('less motion: at once', () => {
    const s = reading({}, true);
    const told = s.laidOut();
    s.key(' ');
    expect(told).toEqual(['by 520 auto']);
  });

  it('the next one starts at its top, and so does the same one after the list; a place Gmail chose in it stays', () => {
    const s = reading();
    s.laidOut();
    const el = s.doc.querySelector<HTMLElement>('div.Tm')!;
    /** The user scrolls the email there. */
    const to = (top: number): void => {
      el.scrollTop = top;
      el.dispatchEvent(new (s.doc.defaultView!.Event)('scroll') as unknown as Event);
    };
    to(700);
    s.key('j');
    s.w.sched.advance(4000);
    expect([s.up(), el.scrollTop]).toEqual(['5', 0]);
    to(300);
    s.key('u');
    s.w.sched.advance(4000);
    s.key('Enter');
    s.w.sched.advance(4000);
    expect([s.up(), el.scrollTop]).toEqual(['5', 0]);
    // Gmail goes to the first unread message of the next one by itself, a moment later.
    to(300);
    s.key('j');
    while (s.up() === '5') s.w.sched.advance(1);
    el.scrollTop = 200;
    s.w.sched.advance(4000);
    expect([s.up(), el.scrollTop]).toEqual(['4', 200]);
  });

  it('the next one starts at its top also where a picture in the one before gets its height just as it comes up, and the browser has scrolled for that and told nobody yet', () => {
    const s = reading();
    s.laidOut();
    const el = s.doc.querySelector<HTMLElement>('div.Tm')!;
    const anchors = (): boolean => el.style.getPropertyValue('overflow-anchor') !== 'none';
    /** As the browser does it: the text stays where it is seen. The event for it comes a frame later. */
    const grows = (): void => void (anchors() && (el.scrollTop += 262));
    el.scrollTop = 700;
    el.dispatchEvent(new (s.doc.defaultView!.Event)('scroll') as unknown as Event);
    expect(anchors()).toBe(true);
    s.key('j');
    grows();
    while (s.up() === '6') s.w.sched.advance(1);
    // (That one is held in its place by the browser, as ever, also with the picture of the one before still over it.)
    expect([s.up(), !!s.doc.getElementById('tidings-email-still'), el.scrollTop, anchors()]).toEqual(['5', true, 0, true]);
    s.w.sched.advance(4000);
    expect([s.up(), !!s.doc.getElementById('tidings-email-still'), el.scrollTop, anchors()]).toEqual(['5', false, 0, true]);
    // Back at the one they had left, before the next one was there: that is read on.
    s.key('j');
    expect(anchors()).toBe(false);
    s.key('k');
    expect(anchors()).toBe(true);
    s.w.sched.advance(4000);
    expect([s.up(), anchors()]).toEqual(['5', true]);
    // And with the list alone.
    s.key('j');
    s.key('u');
    s.w.sched.advance(4000);
    expect(anchors()).toBe(true);
  });

  it('the same one once more, with Gmail alone having been away from it: the user reads on where they were', () => {
    const s = reading();
    s.laidOut();
    const w = started([mail('a'), mail('b'), mail('c')]);
    const el = s.doc.querySelector<HTMLElement>('div.Tm')!;
    let up: string | null = 'a';
    const r = new Reading(clock(w, s.doc), w.core, { step: (go) => go() }, { showing: () => up, moving: () => false, beside: () => true, mayLeave: () => true });
    /** The user scrolls it to 300, and Gmail shows none for a moment, or another one. `does`: what the user does meanwhile. */
    const after = (does: () => void = () => {}): number => {
      el.scrollTop = 300;
      el.dispatchEvent(new (s.doc.defaultView!.Event)('scroll') as unknown as Event);
      up = null;
      r.look();
      does();
      up = 'a';
      r.look();
      return el.scrollTop;
    };
    w.core.open('a');
    r.look();
    expect(after()).toBe(300);
    expect(after(() => (w.core.close(), r.look(), w.core.open('a'), r.look()))).toBe(0);
    r.stop();
  });

  it('a place Gmail itself went to before anybody looked stays too, one left over from the email before does not, also where this one is shorter', () => {
    const s = reading();
    s.laidOut();
    const el = s.doc.querySelector<HTMLElement>('div.Tm')!;
    const scroll = new EmailScroll(s.w.gmail.env, () => s.core.view.open);
    /** The email before was read as far down as 300, and the next one is there with the part that scrolls at `top`. */
    const next = (top: number): number => {
      el.scrollTop = 300;
      el.dispatchEvent(new (s.doc.defaultView!.Event)('scroll') as unknown as Event);
      el.scrollTop = top;
      scroll.anew(s.core.view.open!);
      return el.scrollTop;
    };
    expect([next(200), next(700), next(300)]).toEqual([200, 700, 0]);
    // (The browser gave it its old place back, and its head is higher or lower than the one before had: Chromium, 640 and then 654.)
    expect([next(314), next(272)]).toEqual([0, 0]);
    Object.defineProperty(proto!, 'scrollHeight', { configurable: true, get: () => 700 });
    expect(next(100)).toBe(0);
    scroll.stop();
  });
});
