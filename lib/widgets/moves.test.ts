/** What moves in the panel of bundles, and for what: from where, by how much, when, and what does not. */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { BundleInfo } from '../core/panel';
import { HOME, labelView } from '../core/types';
import { KEY, Panel, type PanelState } from './panel';

interface Run {
  el: HTMLElement;
  frames: Keyframe[];
  o: KeyframeAnimationOptions;
  playState: string;
  startTime: number;
  onfinish: (() => void) | null;
  cancel(): void;
}

const home = (total: number): BundleInfo => ({ key: HOME, kind: 'home', name: 'Home', total, unread: 0, color: '', pinned: true, done: false });
const label = (name: string, more: Partial<BundleInfo> = {}): BundleInfo => ({ key: labelView(name), kind: 'label', label: name, name, total: 2, unread: 0, color: '', pinned: false, done: false, ...more });
const [A, B, C, D] = ['A', 'B', 'C', 'D'].map((n) => label(n)) as [BundleInfo, BundleInfo, BundleInfo, BundleInfo];

/**
 * A panel on a page with as much of a layout as the motions go by: a row
 * is 35px high, a line 16, and a row that is leaving takes no room. What
 * moves is written down, and is over when the test says so.
 */
function made() {
  const win = new Window();
  const proto = win.HTMLElement.prototype as unknown as HTMLElement;
  Object.defineProperty(proto, 'offsetTop', {
    get(this: HTMLElement): number {
      if (this.classList.contains('leaving')) return parseInt(this.style.top);
      let top = 2;
      for (let el = this.previousElementSibling; el; el = el.previousElementSibling) top += el.className === 'sep' ? 16 : el.classList.contains('leaving') ? 0 : 35;
      return top;
    },
  });
  /** The panel is on show: it has a height. */
  const on = { show: true };
  Object.defineProperty(proto, 'clientHeight', { get: () => (on.show ? 400 : 0) });
  const runs: Run[] = [];
  proto.animate = function (this: HTMLElement, frames, o) {
    const run: Run = { el: this, frames: frames as Keyframe[], o: o as KeyframeAnimationOptions, playState: 'running', startTime: win.performance.now(), onfinish: null, cancel: () => void (run.playState = 'idle') };
    runs.push(run);
    return run as unknown as Animation;
  };
  /** How everything shows that is in motion when the page is asked. */
  const shows = { transform: 20, opacity: '0.3', translate: '7px', scale: 'none' };
  Object.assign(win, {
    DOMMatrix: class {
      m42: number;
      constructor(of: number) {
        this.m42 = of;
      }
    },
    getComputedStyle: () => shows,
  });
  const host = win.document.createElement('div') as unknown as HTMLElement;
  win.document.body.append(host as never);
  const panel = new Panel(host, { pick: () => {}, fold: () => {}, compose: () => {}, pin: () => {}, drag: () => {}, menu: () => {}, choose: () => {}, close: () => {} });
  const list = host.shadowRoot!.querySelector('.list')!;
  const name = (el: Element): string => (el.className === 'sep' ? '-' : (el.getAttribute(KEY) ?? '').replace('label:', ''));
  const told = (r: Run): string => {
    const [from, to] = r.frames as [Keyframe, Keyframe];
    const what = 'transform' in from ? String(from.transform).replace(/translateY\((.*)px\)/, '$1') : `${from.opacity}>${to.opacity}${from.scale !== undefined && from.scale !== to.scale ? ` ${from.scale}>${to.scale}` : ''}${from.translate !== undefined && from.translate !== to.translate ? ` ${from.translate}>${to.translate}` : ''}`;
    return `${name(r.el)} ${what} ${r.o.delay ?? 0}+${r.o.duration}`;
  };
  return {
    win,
    host,
    panel,
    shows,
    on,
    /** The panel is drawn. Returns what began to move for it, a word each: what, from where (px down, or how strong), after how long, for how long. */
    draw(bundles: BundleInfo[], more: Partial<PanelState> = {}): string[] {
      const had = runs.length;
      panel.render({ bundles, inbox: { total: 9, unread: 3 }, on: HOME, focused: false, rail: false, dark: false, more: { open: null, lit: null, on: null, views: [], rows: [] }, known: true, read: true, ...more });
      return runs.slice(had).map(told);
    },
    /** What is in the list, top to bottom, a row that is leaving in brackets. */
    list: () => [...list.querySelectorAll(':scope > [role]')].map((el) => (el.classList.contains('leaving') ? `(${name(el)})` : name(el))).join(' '),
    row: (of: string) => [...list.children].find((el) => name(el) === of) as HTMLElement,
    /** What leaves is out of sight. */
    over(): void {
      for (const r of runs) {
        r.playState = 'finished';
        r.onfinish?.();
      }
    },
  };
}

describe('the panel of bundles', () => {
  it('lets a bundle that is gone fade where it stood, and closes up under it once it is out of sight', () => {
    const p = made();
    p.draw([home(8), A, B, C, D]);
    const row = p.row('B');
    // It goes 14px aside. What stands above it does not move.
    expect(p.draw([home(6), A, C, D])).toEqual(['B 0.6>0 0 0>14px 0 0+210', 'C 35 200+250', 'D 35 200+250']);
    // It is still there, struck through, over the room that the others have already.
    expect([p.list(), row.isConnected, row.classList.contains('done'), row.style.top]).toEqual(['(B) home - A C D', true, true, '88px']);
    p.over();
    expect([p.list(), row.isConnected]).toEqual(['home - A C D', false]);
  });

  it('makes room for a bundle that came in, which shows once the room is there', () => {
    const p = made();
    p.draw([home(6), A, C]);
    expect(p.draw([home(8), A, B, C])).toEqual(['C -35 0+220', 'B 0>1 200+160']);
    // One with nothing in it is as pale from the start as it stays.
    expect(p.draw([home(8), label('P', { pinned: true, total: 0, done: true }), A, B, C]).slice(-1)).toEqual(['P 0>0.5 200+160']);
  });

  it('turns a bundle round that comes back while it is still leaving, from how it shows', () => {
    const p = made();
    p.draw([home(8), A, B, C]);
    const row = p.row('B');
    p.draw([home(6), A, C]);
    // (C had 20px to go.)
    expect(p.draw([home(8), A, B, C])).toEqual(['C -15 0+220', 'B 0.3>1 none>1 7px>0 0 0+160']);
    expect([p.list(), p.row('B') === row, row.className, row.style.top]).toEqual(['home - A B C', true, 'bun label', '']);
    // What was to take it away when it was out of sight does not any more.
    p.over();
    expect(p.list()).toBe('home - A B C');
    // Once it is gone, it comes in like any other.
    p.draw([home(6), A, C]);
    p.over();
    expect(p.draw([home(8), A, B, C])).toEqual(['C -35 0+220', 'B 0>1 200+160']);
  });

  it('glides to another order from where things show, the lines with the rows', () => {
    const p = made();
    p.draw([home(8), A, B, C]);
    expect(p.draw([home(8), C, A, B])).toEqual(['C 70 0+220', 'A -35 0+220', 'B -35 0+220']);
    // Again, halfway: everything had 20px to go.
    expect(p.draw([home(8), A, B, C])).toEqual(['A 55 0+220', 'B 55 0+220', 'C -50 0+220']);
    p.over();
    // Pinned where it stands already: only the line below it is new, and what is below that makes way.
    const pinned = label('A', { pinned: true });
    expect(p.draw([home(8), pinned, B, C])).toEqual(['B -16 0+220', 'C -16 0+220']);
    p.over();
    // The next one goes under it, and the line under both goes down.
    expect(p.draw([home(8), pinned, label('C', { pinned: true }), B])).toEqual(['C 51 0+220', '- -35 0+220', 'B -35 0+220']);
  });

  it('counts in that the browser pulls a list back that got shorter at the end of its scroll', () => {
    const p = made();
    const list = p.host.shadowRoot!.querySelector('.list')!;
    p.draw([home(8), A, B, C, D]);
    let scroll = 60;
    // (35px shorter, it can only be scrolled 25px down.)
    Object.defineProperty(list, 'scrollTop', { get: () => (list.querySelector('.leaving') ? Math.min(25, scroll) : scroll), set: (v: number) => (scroll = v), configurable: true });
    expect(p.draw([home(6), A, B, D], { on: labelView('B') })).toEqual(['C 0.6>0 0 0>14px 0 0+210', 'home -35 200+250', '- -35 200+250', 'A -35 200+250', 'B -35 200+250']);
  });

  it('moves the marks of the rail the same way: they shrink as they go and grow as they come', () => {
    const p = made();
    p.draw([home(8), A, B], { rail: true });
    expect(p.draw([home(6), B], { rail: true })).toEqual(['A 1>0 1>0.6 0+210', 'B 35 200+250']);
    p.over();
    expect(p.draw([home(8), A, B], { rail: true })).toEqual(['B -35 0+220', 'A 0>1 0.6>1 200+160']);
  });

  it('stands still when it is first drawn, however often that is put right as the page loads', () => {
    const p = made();
    // (Before the inbox was read there is no more than its own entry.)
    expect(p.draw([home(0)])).toEqual([]);
    expect(p.draw([home(8), A, B, C], { known: false })).toEqual([]);
    // The user's own settings come in: one bundle is pinned, one is no bundle.
    expect(p.draw([home(8), label('C', { pinned: true }), A])).toEqual([]);
    expect(p.list()).toBe('home - C - A');
    p.panel.stop();
  });

  it('moves for nothing but other bundles or another order: not when it folds, not for another count, another bundle on screen or another theme', () => {
    const p = made();
    expect(p.draw([home(8), A, B, C])).toEqual([]);
    expect(p.draw([home(9), label('A', { total: 7, unread: 3 }), label('B', { total: 0, done: true }), C], { on: labelView('B'), focused: true, dark: true })).toEqual([]);
    expect(p.draw([home(8), A, B, C], { rail: true })).toEqual([]);
    expect(p.draw([home(8), B, C], { rail: false })).toEqual([]);
    expect(p.list()).toBe('home - B C');
    // The last bundle leaves an empty inbox behind, and the next one comes into it.
    expect(p.draw([home(0)])).toEqual(['B 0.6>0 0 0>14px 0 0+210', 'C 0.6>0 0 0>14px 0 0+210']);
    p.over();
    expect(p.draw([home(0)])).toEqual([]);
    expect(p.draw([home(4), B, C])).toEqual(['B 0>1 200+160', 'C 0>1 200+160']);
  });

  it('moves nothing where the system asks for less motion, or while the panel is not on show: what is gone is gone at once', () => {
    for (const why of ['less motion', 'not on show']) {
      const p = made();
      if (why === 'less motion') p.win.happyDOM.settings.device.prefersReducedMotion = 'reduce';
      else p.on.show = false;
      p.draw([home(8), A, B, C]);
      expect(p.draw([home(6), A, C]), why).toEqual([]);
      expect(p.list(), why).toBe('home - A C');
      expect(p.draw([home(8), C, A, B]), why).toEqual([]);
    }
  });

  it('leaves nothing behind when it folds or is taken away while a bundle is leaving', () => {
    const p = made();
    p.draw([home(8), A, B]);
    p.draw([home(6), A]);
    expect(p.list()).toBe('(B) home - A');
    p.draw([home(6), A], { rail: true });
    expect(p.list()).toBe('home - A');
  });
});
