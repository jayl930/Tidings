/**
 * Nothing is left in the inbox: Gmail's own empty list is on show, with
 * what Gmail says there, and the screen is ours all the same. Which keys
 * are ours then, and that Home still shows what else it has.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts } from '../core/types';
import { HOST_ID, PANEL, PANEL_ID, STAGE } from '../engine/column';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';

const m = (n: number, more: Partial<Facts> = {}): Facts => mail('thread-f:' + n, [], more);
const num = (id: string): string => id.replace('thread-f:', '');

let world: AppWorld | null = null;
afterEach(() => {
  world?.dispose();
  world = null;
});

function start(mails: readonly Facts[], o: AppWorldOptions = {}) {
  const w = (world = appWorld(mails, { ...o, quirks: { bySelf: 0 } }));
  w.sched.advance(10_000);
  const { doc } = w.gmail;
  const root = doc.documentElement;
  const panel = (): ShadowRoot => doc.getElementById(PANEL_ID)!.shadowRoot!;
  return {
    w,
    doc,
    /** A key goes down and up. True: Gmail heard it. */
    key(k: string): boolean {
      let heard = false;
      const gmail = (): void => void (heard = true);
      doc.body.addEventListener('keydown', gmail);
      for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
      doc.body.removeEventListener('keydown', gmail);
      return heard;
    },
    stage: (): string | null => root.getAttribute(STAGE),
    side: (): string | null => root.getAttribute(PANEL),
    keysInPanel: (): boolean => panel().querySelector('aside')!.classList.contains('focused'),
    /** The entry of the panel that is marked as the one on screen. */
    marked: (): string => [...panel().querySelectorAll('[data-key].on')].map((e) => e.getAttribute('data-key')).join(' '),
    rows: (): string => [...doc.getElementById(HOST_ID)!.querySelectorAll(`[${ROW}]`)].map((r) => num(r.getAttribute(ROW)!)).join(' '),
  };
}

describe('nothing is left in the inbox', () => {
  it('z right after the last mail was archived brings it back, and Gmail does not hear of the key', () => {
    const s = start([m(1)]);
    s.key('e');
    s.w.sched.advance(3000);
    expect([s.stage(), s.w.app.core.rows('inbox')]).toEqual(['native', []]);
    expect(s.key('z')).toBe(false);
    // Ours at once, and Gmail's own list has it too a moment later.
    expect([s.stage(), s.rows(), s.w.app.core.view.cursor]).toEqual(['list', '1', 'thread-f:1']);
    s.w.sched.advance(10_000);
    expect([s.rows(), s.w.gmail.box.get('thread-f:1')!.inbox]).toEqual(['1', true]);
  });

  it("z with nothing of ours to take back is Gmail's, and so is every key that needs a row", () => {
    const s = start([]);
    expect(s.stage()).toBe('native');
    for (const k of ['z', 'j', 'k', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'Enter', 'Escape', 'e', 'x', 's', 'l', 'u', 'r', 'g', 'c', '/', '?']) expect(s.key(k), k).toBe(true);
  });

  it('the left arrow hands the keys to the panel, folded or not; there they are as in the panel of any bundle, r too', () => {
    const s = start([], { prefs: { collapsed: true } });
    expect([s.side(), s.keysInPanel()]).toEqual(['rail', false]);
    expect(s.key('ArrowLeft')).toBe(false);
    expect([s.side(), s.keysInPanel()]).toEqual(['wide', true]);
    s.w.sched.advance(10_000);
    const presses = s.w.gmail.presses;
    expect(s.key('r')).toBe(false);
    s.w.sched.advance(3000);
    expect(s.w.gmail.presses).toBe(presses + 1);
    // Back to the list: Gmail has the keys again.
    expect([s.key('ArrowRight'), s.keysInPanel(), s.key('j')]).toEqual([false, false, true]);
  });

  it('the backslash folds the panel', () => {
    const s = start([]);
    expect([s.side(), s.key('\\'), s.side()]).toEqual(['wide', false, 'rail']);
  });

  it("beside a view of Gmail's own z is Gmail's, and the left arrow hands the keys to the panel, as beside any", () => {
    const s = start([m(1)]);
    s.key('e');
    s.w.sched.advance(3000);
    s.w.gmail.visit('sent');
    s.w.sched.advance(5000);
    expect([s.key('z'), s.keysInPanel(), s.key('ArrowLeft'), s.keysInPanel()]).toEqual([true, false, false, true]);
  });
});

describe('Home, with nothing in the inbox', () => {
  const OLD = { inbox: false, starred: true };

  it.each([false, true])('shows what else it has, also in a tab whose inbox was empty from the start (split layout: %s)', (split) => {
    const s = start([m(2, OLD), m(1, OLD)], { home: true, split });
    expect([s.w.app.core.rows('inbox'), s.stage(), s.rows(), s.marked()]).toEqual([[], 'list', '2 1', 'home']);
    // The keys are the list's.
    expect([s.key('j'), s.w.app.core.view.cursor]).toEqual([false, 'thread-f:1']);
    // It stays the same list when mail comes.
    const frame = s.doc.getElementById(HOST_ID)!.querySelector('table.F.zt');
    s.w.gmail.arrive(m(3, { starred: true }));
    s.w.wake();
    s.w.sched.advance(20_000);
    expect([s.stage(), s.rows(), s.doc.getElementById(HOST_ID)!.querySelector('table.F.zt') === frame]).toEqual(['list', '3 2 1', true]);
  });

  it("with nothing on it either it is Gmail's own empty list, Home is marked in the panel, and the keys are as they are there", () => {
    const s = start([], { home: true });
    expect([s.stage(), s.marked()]).toEqual(['native', 'home']);
    expect([s.key('j'), s.key('ArrowLeft'), s.keysInPanel()]).toEqual([true, false, true]);
  });
});
