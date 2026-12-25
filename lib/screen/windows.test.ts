/**
 * What Gmail opens over its page has the keys to itself until it is gone:
 * its help of keyboard shortcuts, a question. Our list takes them back then,
 * and stands as it did. On the page made for tests (lib/fakepage/windows.ts
 * has the windows).
 */
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { STAGE } from '../engine/column';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const MAILS = [6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? ['Work'] : [], {}));

function up(o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(MAILS, { ...o, quirks: { bySelf: 0 } });
  w.gmail.keys = true;
  w.sched.advance(10_000);
  return w;
}
const doc = (w: AppWorld): Document => w.gmail.doc;
/** The user presses a key and lets go of it. Whether Gmail heard of it: all of it, or none. */
function key(w: AppWorld, k: string, o: { shift?: boolean; on?: Element } = {}): boolean {
  const win = doc(w).defaultView!;
  let heard = 0;
  const hear = (): void => void heard++;
  const types = ['keydown', 'keypress', 'keyup'];
  for (const type of types) doc(w).addEventListener(type, hear);
  for (const type of types) {
    const num = k.length === 1 ? (type === 'keypress' ? k : k.toUpperCase()).charCodeAt(0) : 0;
    (o.on ?? doc(w).activeElement ?? doc(w).body).dispatchEvent(new win.KeyboardEvent(type, { key: k, code: /[a-z]/.test(k) && k.length === 1 ? 'Key' + k.toUpperCase() : k, keyCode: num, shiftKey: !!o.shift, bubbles: true, cancelable: true, composed: true }) as unknown as Event);
  }
  for (const type of types) doc(w).removeEventListener(type, hear);
  expect([0, 3], k).toContain(heard);
  return heard > 0;
}
/** Everything the keys could have changed: what is on show, where the cursor is, the ticks, where the keys are, what was done to mail. */
const stands = (w: AppWorld): string => {
  const { key: on, cursor, open, picked, zone } = w.app.core.view;
  return JSON.stringify([doc(w).documentElement.getAttribute(STAGE), on, cursor, open, picked, zone, w.gmail.did.length, w.gmail.address]);
};

/** The places a user can be in as a window comes up: [name, how they get there]. */
const PLACES: [string, AppWorldOptions, (w: AppWorld) => void][] = [
  ['our list', {}, (w) => key(w, 'j')],
  ['our list beside the empty pane', { split: true }, (w) => key(w, 'j')],
  ['the panel', {}, (w) => key(w, 'ArrowLeft')],
  ['an email', {}, (w) => key(w, 'Enter')],
  ['an email beside our list', { split: true }, (w) => key(w, 'Enter')],
];

describe("Gmail's help of keyboard shortcuts", () => {
  it.each(PLACES)('from %s: Escape closes it and does nothing else, and the next key is what it was before', (from, o, go) => {
    const w = up(o);
    go(w);
    w.sched.advance(3000);
    // (From the panel ? is our own card.)
    if (from === 'the panel') w.gmail.windows.explain();
    else expect(key(w, '?', { shift: true })).toBe(true);
    expect(w.gmail.windows.up).toBe('help');
    const was = stands(w);
    expect(key(w, 'Escape')).toBe(true);
    w.sched.advance(3000);
    expect([w.gmail.windows.up, stands(w)]).toEqual([null, was]);
    // (The next Escape is ours again.)
    expect(key(w, 'Escape')).toBe(false);
    w.sched.advance(3000);
    const v = w.app.core.view;
    expect([v.open, v.zone]).toEqual([null, 'list']);
    const at = v.cursor;
    expect(key(w, 'j')).toBe(false);
    expect(w.app.core.view.cursor).not.toBe(at);
    w.dispose();
  });

  it.each(PLACES.slice(0, 3))("from %s: no key that Gmail's list could act on reaches it out of sight, nor does ours act on one", (_from, o, go) => {
    const w = up(o);
    go(w);
    w.sched.advance(3000);
    w.gmail.windows.explain();
    const was = stands(w);
    for (const k of ['j', 'k', 'ArrowDown', 'ArrowRight', 'Enter', 'x', 'e', 'd', '#', 's', 'z', 'l', 'b', 'p', 'r', '\\']) {
      key(w, k);
      w.sched.advance(1500);
      expect([k, stands(w), w.gmail.windows.up]).toEqual([k, was, 'help']);
    }
    // ? closes it as it opened it, and is not our card's.
    expect(key(w, '?', { shift: true })).toBe(true);
    expect([w.gmail.windows.up, stands(w)]).toEqual([null, was]);
    w.dispose();
  });
});

describe('a question of Gmail\'s', () => {
  it.each(PLACES)('from %s: every key is its own while it is up, also with the focus gone from it', (_from, o, go) => {
    const w = up(o);
    go(w);
    w.sched.advance(3000);
    const was = stands(w);
    w.gmail.windows.ask('Discard draft?');
    for (const k of ['Enter', 'e', 'ArrowDown', 'Tab', ' ']) expect(key(w, k), k).toBe(true);
    (doc(w).activeElement as HTMLElement).blur();
    expect(key(w, 'Escape')).toBe(true);
    w.sched.advance(3000);
    expect([w.gmail.windows.up, stands(w)]).toEqual([null, was]);
    w.dispose();
  });
});

describe("a menu of Gmail's that is open, with the focus elsewhere", () => {
  it.each(PLACES)('from %s: Escape is for it alone', (_from, o, go) => {
    const w = up(o);
    go(w);
    w.sched.advance(3000);
    const was = stands(w);
    doc(w).body.insertAdjacentHTML('beforeend', '<div class="J-M" role="menu" id="menu">x</div>');
    doc(w).getElementById('menu')!.getBoundingClientRect = () => ({ left: 0, right: 100, top: 0, bottom: 100, width: 100, height: 100 }) as DOMRect;
    expect([key(w, 'Escape'), stands(w)]).toEqual([true, was]);
    doc(w).getElementById('menu')!.remove();
    expect(key(w, 'Escape')).toBe(false);
    w.dispose();
  });
});

describe('what is no window over the page', () => {
  /** Something of Gmail's that can be seen, with a place on the page. */
  function put(w: AppWorld, html: string, box: Partial<DOMRect>): HTMLElement {
    doc(w).body.insertAdjacentHTML('beforeend', html);
    const el = doc(w).body.lastElementChild as HTMLElement;
    el.getBoundingClientRect = () => ({ width: 100, height: 100, ...box }) as DOMRect;
    return el;
  }
  const W = 1024;
  const H = 768;
  const MIDDLE = { left: 300, right: W - 300, top: 100, bottom: H - 100 };
  it.each<[string, string, Partial<DOMRect>, boolean]>([
    ['a message being written at the corner', '<div role="dialog"><div class="M9"><div contenteditable="true"></div></div></div>', { left: 500, right: W, top: 300, bottom: H }, true],
    ['one that has the whole window', '<div role="dialog"><div class="M9"><div contenteditable="true"></div></div></div>', MIDDLE, true],
    ['the card of a sender under the mouse', '<div role="dialog">someone@example.com</div>', { left: 20, right: 320, top: 200, bottom: 340 }, true],
    ['a dialog Gmail keeps out of sight', '<div role="dialog" style="visibility: hidden"></div>', MIDDLE, true],
    ['a dialog in the middle', '<div role="dialog"></div>', MIDDLE, false],
    ['one that is to be answered first, wherever it stands', '<div aria-modal="true"></div>', { left: 0, right: 100, top: 0, bottom: 100 }, false],
  ])('%s: the keys are our list\'s: %s', (_what, html, box, ours) => {
    const w = up();
    const win = doc(w).defaultView!;
    Object.assign(win, { innerWidth: W, innerHeight: H });
    const at = w.app.core.view.cursor;
    const el = put(w, html, box);
    expect(key(w, 'j', { on: doc(w).body })).toBe(false);
    expect(w.app.core.view.cursor !== at).toBe(ours);
    // With the focus in it they are its own, whatever it is.
    el.tabIndex = -1;
    if (el.style.visibility !== 'hidden') expect(key(w, 'j', { on: el.querySelector('[contenteditable]') ?? el })).toBe(true);
    w.dispose();
  });
});
