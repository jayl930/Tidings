/** The browser's focus in the first seconds of a tab: the keys stay with our list, and a caret the user has put somewhere stays theirs. (keysStay.ts; in a real browser, where a frame has a page of its own: e2e/v2-first-keys.mjs) */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { HOST_ID, PANEL_ID, stageOf } from './column';
import { START_MS } from './keysStay';

const t = (n: number): ThreadId => 'thread-f:' + n;
const MAILS: Facts[] = Array.from({ length: 6 }, (_, i) => mail(t(6 - i), ['Work']));

let w: AppWorld;
afterEach(() => w.dispose());
const doc = (): Document => w.gmail.doc;
function up(o: AppWorldOptions = {}): void {
  w = appWorld(MAILS, { quirks: { bySelf: 0 }, ...o });
  w.sched.advance(3_000);
  expect(stageOf(doc())).toBe('list');
}
const put = (html: string): HTMLElement => {
  doc().body.insertAdjacentHTML('beforeend', html);
  return doc().body.lastElementChild as HTMLElement;
};
/** The page inside a frame takes the focus: out here the window says that it has lost it, and the frame is what has it. */
function takes(frame: HTMLElement): void {
  frame.tabIndex = -1;
  frame.focus();
  const win = doc().defaultView!;
  win.dispatchEvent(new win.Event('blur') as unknown as Event);
  w.sched.advance(5);
}
const has = (): string => ((el) => (!el || el === doc().body ? 'nowhere' : el.id || el.tagName.toLowerCase()))(doc().activeElement);
const box = (): HTMLInputElement => doc().querySelector<HTMLInputElement>('input[name="q"]')!;
function mouse(el: Element): void {
  const win = doc().defaultView!;
  for (const type of ['mousedown', 'mouseup']) el.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true, composed: true }) as unknown as Event);
}
function press(key: string): void {
  const win = doc().defaultView!;
  for (const type of ['keydown', 'keyup']) (doc().activeElement ?? doc().body).dispatchEvent(new win.KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true, composed: true }) as unknown as Event);
}
/** The browser types this letter where the caret is, unless somebody keeps the key. */
function letter(key: string): void {
  const win = doc().defaultView!;
  const at = doc().activeElement as HTMLInputElement | null;
  const on = (at ?? doc().body).dispatchEvent(new win.KeyboardEvent('keydown', { key, code: 'Key' + key.toUpperCase(), bubbles: true, cancelable: true, composed: true }) as unknown as Event);
  if (!on || !at?.matches('input')) return;
  at.value += key;
  at.dispatchEvent(new win.Event('input', { bubbles: true }) as unknown as Event);
}
/** Something else than a key or a press, at what has the focus: what is dictated, put together from several keys, dropped. */
const told = (type: string, at: Element = doc().activeElement!): void => void at.dispatchEvent(new (doc().defaultView!.Event)(type, { bubbles: true, cancelable: true }) as unknown as Event);
/** Gmail draws what has the caret anew: it loses the focus, and Gmail puts it back. */
function redraws(at: HTMLElement): void {
  at.blur();
  w.sched.advance(30);
  at.focus();
  w.sched.advance(30);
}
const CHAT = '<iframe id="chat" src="https://chat.google.com/embed"></iframe>';

describe('the focus in the first seconds of a tab, with our list on show', () => {
  it('is taken back from a frame of Google\'s that took it by itself, with nothing done yet and after a click on our panel', () => {
    for (const html of [CHAT, '<iframe id="chat"></iframe>', '<iframe id="chat" src="about:blank"></iframe>', '<iframe id="chat" src="/mail/u/0/x"></iframe>'])
      for (const clicked of [false, true]) {
        up();
        if (clicked) mouse(doc().getElementById(PANEL_ID)!);
        takes(put(html));
        expect(has(), html).toBe('nowhere');
        press('j');
        expect(w.app.core.view.cursor).toBe(w.app.core.rows()[1]);
        w.dispose();
      }
  });

  it("stays in a frame the user has the mouse over, in one of somebody else's, and in one of a message being written", () => {
    for (const html of ['<iframe id="chat" src="chrome-extension://abc/x.html"></iframe>', '<iframe id="chat" src="https://example.com/google.com"></iframe>', `<div role="dialog">${CHAT}</div>`, `<div class="M9">${CHAT}</div>`]) {
      up();
      put(html);
      takes(doc().getElementById('chat')!);
      expect(has(), html).toBe('chat');
      w.dispose();
    }
    up();
    const frame = put(CHAT);
    const { matches } = frame;
    frame.matches = (what: string) => what === ':hover' || matches.call(frame, what);
    takes(frame);
    expect(has()).toBe('chat');
  });

  it("stays in a frame that comes up after the user has done something on Gmail's part of the page, by the mouse or by a key, also where they went on with our list meanwhile", () => {
    // (The apps, the account, a chat, the side panel: a press on Gmail's page, and a frame that can take seconds to be there.)
    for (const does of [() => mouse(w.gmail.homeRow(t(3))!), () => press('Tab'), () => press('/')])
      for (const after of [() => {}, () => press('j'), () => mouse(doc().getElementById(HOST_ID)!)]) {
        up();
        does();
        w.sched.advance(1_500);
        after();
        w.sched.advance(1_500);
        takes(put(CHAT));
        expect(has()).toBe('chat');
        w.dispose();
      }
  });

  it('stays in a frame that was clicked, though the mouse has left it by the time the page hears of it, and in the one that comes up by that', () => {
    up();
    mouse(doc().getElementById(PANEL_ID)!);
    const frame = put(CHAT);
    told('mouseover', frame);
    told('mouseout', frame);
    takes(frame);
    expect(has()).toBe('chat');
    frame.blur();
    takes(put('<iframe id="talk"></iframe>'));
    expect(has()).toBe('talk');
  });

  it('stays in a frame where a finger may have been on it, or something was pressed in the tab that nobody out here has heard of', () => {
    for (const [name, is] of [['maxTouchPoints', 5], ['userActivation', { hasBeenActive: true, isActive: true }]] as const) {
      up();
      Object.defineProperty(doc().defaultView!.navigator, name, { value: is, configurable: true });
      takes(put(CHAT));
      expect(has(), name).toBe('chat');
      w.dispose();
    }
  });

  it("is taken out of Gmail's search box that has it by itself after a press on our panel or a key of our list, and the key counts", () => {
    for (const does of [() => mouse(doc().getElementById(PANEL_ID)!), () => press('k')]) {
      up();
      does();
      box().focus();
      expect(has()).toBe('nowhere');
      press('j');
      expect(w.app.core.view.cursor).toBe(w.app.core.rows()[1]);
      w.dispose();
    }
  });

  it('stays in the search box where the user went there themselves, or has done nothing yet', () => {
    for (const does of [() => {}, () => (press('j'), mouse(box())), () => (press('j'), press('/')), () => (mouse(doc().getElementById(PANEL_ID)!), press('/'), press('Shift'))]) {
      up();
      does();
      box().focus();
      expect(doc().activeElement).toBe(box());
      w.dispose();
    }
  });

  it('is let be after the first seconds, with an email on show, and where it comes again before the user has done anything', () => {
    up();
    mouse(doc().getElementById(PANEL_ID)!);
    const frame = put(CHAT);
    for (const el of [frame, box()]) {
      takes(el);
      expect(has()).toBe('nowhere');
      takes(el);
      expect(doc().activeElement).toBe(el);
      el.blur();
    }
    press('j');
    takes(frame);
    expect(has()).toBe('nowhere');
    w.dispose();
    up();
    mouse(doc().getElementById(PANEL_ID)!);
    w.sched.advance(START_MS);
    takes(put(CHAT));
    expect(has()).toBe('chat');
    w.dispose();
    up({ split: false });
    press('Enter');
    w.sched.advance(3_000);
    expect(stageOf(doc())).toBe('read');
    takes(put(CHAT));
    expect(has()).toBe('chat');
  });

  it('a window of Gmail\'s that lies in something out of sight keeps no key from our list, and one that is seen does', () => {
    for (const seen of [false, true]) {
      up();
      const win = put('<div><div role="dialog">?</div></div>').firstElementChild as HTMLElement;
      const { innerWidth, innerHeight } = doc().defaultView!;
      Object.assign(win, { getBoundingClientRect: () => ({ left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight }), checkVisibility: () => seen });
      press('j');
      expect(w.app.core.view.cursor).toBe(w.app.core.rows()[seen ? 0 : 1]);
      w.dispose();
    }
  });
});

describe('what the user types in the first seconds of a tab, right after they were with our list', () => {
  const WAYS: [string, () => void][] = [
    ['a click into the box', () => (mouse(box()), box().focus())],
    ['/', () => ((w.gmail.search.keyMs = 0), press('/'), w.sched.advance(5))],
    ['/, which Gmail takes 3 s for, and a key of our list meanwhile', () => ((w.gmail.search.keyMs = 3_000), press('/'), w.sched.advance(1_800), press('k'), w.sched.advance(2_000))],
    ['Tab', () => (press('Tab'), box().focus())],
    ['the button that empties the box', () => {
      w.gmail.search.write('old');
      const x = w.gmail.search.form.querySelector<HTMLElement>('[aria-label="Clear search"]')!;
      mouse(x);
      x.click();
    }],
    ["something of Gmail's that puts the caret there 1 s later, and a key of our list meanwhile", () => (mouse(w.gmail.homeRow(t(3))!), w.sched.advance(500), press('k'), w.sched.advance(500), box().focus())],
    ['a word dropped into it', () => (told('drop', box()), box().focus())],
    ['a screen reader, asked twice', () => (box().focus(), box().focus())],
  ];
  it.each(WAYS)("into Gmail's search box by %s: the letters stay, and the caret, also as Gmail draws the box anew", (_, goes) => {
    up();
    w.gmail.keys = true;
    press('j');
    press('k');
    goes();
    expect(has()).toBe('input');
    for (const key of 'ej') letter(key);
    redraws(box());
    for (const key of 'od') letter(key);
    w.sched.advance(2_000);
    expect([box().value, doc().activeElement === box()]).toEqual(['ejod', true]);
    expect([w.app.core.commands.open().length, w.app.core.view.cursor, w.app.core.view.open]).toEqual([0, w.app.core.rows()[0], null]);
  });

  it.each(['beforeinput', 'compositionstart'])('by voice, or put together from several keys (%s): the caret stays in a box that Gmail puts in the place of the one before', (type) => {
    up();
    press('j');
    box().focus();
    box().focus();
    told(type);
    const before = box();
    const next = before.cloneNode() as HTMLInputElement;
    before.replaceWith(next);
    next.focus();
    expect(doc().activeElement).toBe(next);
  });

  it('in a message whose window came up by itself: the letters stay, and the caret, also as Gmail draws it anew', () => {
    for (const clicked of [false, true]) {
      up();
      if (clicked) mouse(doc().getElementById(PANEL_ID)!);
      const cursor = w.app.core.view.cursor;
      w.gmail.message.open();
      const to = w.gmail.message.to!;
      to.focus();
      for (const key of 'ej') letter(key);
      redraws(to);
      for (const key of 'od') letter(key);
      w.sched.advance(2_000);
      expect([to.value, doc().activeElement === to]).toEqual(['ejod', true]);
      expect([w.app.core.commands.open().length, w.app.core.view.cursor, w.app.core.view.open]).toEqual([0, cursor, null]);
      w.dispose();
    }
  });
});
