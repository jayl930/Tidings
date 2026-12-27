/** The browser's focus in the first seconds of a tab: the keys stay with our list. (keysStay.ts; in a real browser, where a frame has a page of its own: e2e/v2-first-keys.mjs) */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { HOST_ID, PANEL_ID, stageOf } from './column';
import { MOST, START_MS } from './keysStay';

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

  it('stays in a frame once the user has done something on Gmail\'s part of the page, by the mouse or by a key, until they are with our list again', () => {
    for (const does of [() => mouse(w.gmail.homeRow(t(3))!), () => press('Tab'), () => press('/')]) {
      up();
      const frame = put(CHAT);
      does();
      takes(frame);
      expect(has()).toBe('chat');
      frame.blur();
      mouse(doc().getElementById(HOST_ID)!);
      takes(frame);
      expect(has()).toBe('nowhere');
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

  it('is let be after the first seconds, with an email on show, and by one who asks for it again and again', () => {
    up();
    mouse(doc().getElementById(PANEL_ID)!);
    const frame = put(CHAT);
    for (let i = 0; i < MOST; i++) {
      takes(frame);
      expect(has(), String(i)).toBe('nowhere');
    }
    takes(frame);
    expect(has()).toBe('chat');
    frame.blur();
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
