/**
 * The caret that Gmail puts in a saved draft goes back (draftCaret.ts): on
 * a page with the parts of Gmail's that matter here, a draft in the email
 * that is up and a message in a window of its own. The scenes with the app
 * around it are in lib/screen/reply.test.ts.
 */
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BEHIND, setStage } from './column';
import { BACK_MS, DraftCaret, HOLD_MS } from './draftCaret';
import type { Env } from './env';

let win: Window;
let doc: Document;
let caret: DraftCaret;
let now: number;
let address: string;
/** What is to run in a later task. */
let later: (() => void)[];
const el = (id: string): HTMLElement => doc.getElementById(id)!;
const focus = (): string => doc.activeElement?.id ?? '';
const next = (): void => {
  for (const fn of later.splice(0)) fn();
};
/** Gmail puts the caret there. */
const puts = (id = 'draft'): string => {
  el(id).focus();
  next();
  return focus();
};
const key = (k: string, more: KeyboardEventInit = {}): void => {
  const { KeyboardEvent } = doc.defaultView!;
  (doc.activeElement ?? doc.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...more }));
};
const fire = (id: string, type: string): void => void el(id).dispatchEvent(new (doc.defaultView!.Event)(type, { bubbles: true }));

beforeEach(() => {
  win = new Window({ url: 'https://mail.google.com/mail/u/0/' });
  doc = win.document as unknown as Document;
  later = [];
  now = 1000;
  address = 'inbox/x';
  doc.body.innerHTML = `
    <div role="dialog"><div id="message" contenteditable="true">a message</div></div>
    <button id="button"></button>
    <div class="nH bkK"><div class="nH"><div class="nH"><div role="main"><h2 class="hP" data-thread-perm-id="thread-f:1"></h2><div class="M9"><input id="to"><div id="draft" contenteditable="true">a draft</div></div></div></div></div></div>`;
  caret = new DraftCaret({ doc, hash: () => address, now: () => now, after: (_ms: number, fn: () => void) => (later.push(fn), () => {}) } as unknown as Env);
  caret.start();
  setStage(doc, 'read');
});
afterEach(() => {
  caret.stop();
  void win.happyDOM.close();
});

describe('the caret in a saved draft, after an email was opened', () => {
  it('goes back in the same step to what had the focus, or to nothing', () => {
    expect(puts()).toBe('draft');
    el('draft').blur();
    caret.opens();
    expect(puts()).toBe('');
    expect(puts('to')).toBe('');
    el('button').focus();
    let left = '';
    el('draft').addEventListener('focus', () => (left = focus()));
    el('draft').focus();
    expect([left, focus()]).toEqual(['draft', 'button']);
    now += HOLD_MS;
    expect(puts()).toBe('draft');
  });

  it('is only held for as long as the user does nothing but read: not once the mouse or another key went down', () => {
    for (const k of ['j', 'k', ' ', 'ArrowDown', 'Shift']) {
      caret.opens();
      key(k);
      expect(puts(), k).toBe('');
    }
    // (While Korean is typed the letter on the key counts.)
    caret.opens();
    key('ㅓ', { code: 'KeyJ' });
    expect(puts()).toBe('');
    for (const [k, more] of [['r', {}], ['ㄱ', { code: 'KeyR' }], ['Tab', {}], ['j', { ctrlKey: true }]] as const) {
      caret.opens();
      key(k, more);
      expect(puts(), k).toBe('draft');
      el('draft').blur();
    }
    caret.opens();
    fire('draft', 'mousedown');
    expect(puts()).toBe('draft');
  });

  it('goes back into the message that is being typed in a window of its own, with what was selected there', () => {
    el('message').focus();
    const text = el('message').firstChild!;
    doc.getSelection()!.setBaseAndExtent(text, 2, text, 5);
    doc.dispatchEvent(new (doc.defaultView!.Event)('selectionchange'));
    caret.opens();
    // (Gmail selects where it puts the caret.)
    el('draft').addEventListener('focus', () => doc.getSelection()!.setBaseAndExtent(el('draft').firstChild!, 0, el('draft').firstChild!, 0));
    expect(puts()).toBe('message');
    const at = doc.getSelection()!;
    expect([at.anchorNode === text, at.anchorOffset, at.focusOffset]).toEqual([true, 2, 5]);
    // The other way round it is nobody's business here.
    el('message').blur();
    expect(puts('message')).toBe('message');
  });
});

describe('a draft that is out of sight', () => {
  it('has no caret, however long ago its email was opened', () => {
    for (const s of ['list', 'list-split'] as const) {
      setStage(doc, s);
      expect(puts(), s).toBe('');
    }
    // What was opened behind Gmail's own empty list, for a change to it.
    setStage(doc, 'native');
    doc.documentElement.setAttribute(BEHIND, '');
    expect(puts()).toBe('');
    doc.documentElement.removeAttribute(BEHIND);
    setStage(doc, 'read');
    expect(puts()).toBe('draft');
    // It goes out of sight with the caret in it.
    setStage(doc, 'list');
    caret.tend();
    expect(focus()).toBe('');
  });

  it('a syllable that is being put together in it is not broken off', () => {
    expect(puts()).toBe('draft');
    fire('draft', 'compositionstart');
    setStage(doc, 'list');
    caret.tend();
    expect(focus()).toBe('draft');
    fire('draft', 'compositionend');
    caret.tend();
    expect(focus()).toBe('');
  });
});

describe('the caret of a reply, over a way to the settings and back', () => {
  const PLACE = 'settings/labels';
  const LINES = 'one<div>two</div><div><br></div>';
  const text = (n: number): Node => el('draft').childNodes[n]!;
  const select = (...[a, i, b, j]: [Node, number, Node, number]): void => doc.getSelection()!.setBaseAndExtent(a, i, b, j);
  /** From where to where it is selected: the nodes by their place in the box. */
  const selected = (): unknown[] => {
    const { anchorNode, anchorOffset, focusNode, focusOffset } = doc.getSelection()!;
    const at = (n: Node | null): number => [...el('draft').childNodes].findIndex((c) => c.contains(n));
    return [at(anchorNode), anchorOffset, at(focusNode), focusOffset];
  };
  const START = [0, 0, 0, 0];

  /** The user is writing this, with that selected, and the tab goes. */
  function goes(at: () => [Node, number, Node, number] = () => [text(1).firstChild!, 2, text(1).firstChild!, 2]): (back: boolean) => void {
    el('draft').innerHTML = LINES;
    fire('draft', 'mousedown');
    el('draft').focus();
    select(...at());
    const back = caret.leaves(PLACE);
    address = PLACE;
    gone = el('draft');
    gone.blur();
    gone.remove();
    return back;
  }
  let gone: HTMLElement;
  /** Gmail has the box there again. `same`: that very element. */
  function comes(html = LINES, same = false): void {
    address = 'inbox/x';
    const box = same ? gone : (gone.cloneNode() as HTMLElement);
    box.innerHTML = html;
    doc.querySelector('.M9')!.append(box);
  }
  /** Gmail puts the caret at the start of it. */
  const given = (): unknown[] => {
    el('draft').focus();
    select(text(0), 0, text(0), 0);
    caret.tend();
    return selected();
  };

  it.each([
    ['a new element', false],
    ['the same one', true],
  ])('stands where it was in the text: %s', (_name, same) => {
    goes()(true);
    comes(LINES, same);
    expect(focus()).toBe('');
    expect(given()).toEqual([1, 2, 1, 2]);
  });

  it('what was selected is selected again, from the same end, also in an empty line and where the lines are put into others', () => {
    goes(() => [text(2), 0, text(0), 1])(true);
    comes();
    expect(given()).toEqual([2, 0, 0, 1]);
    goes(() => [text(0), 1, text(1).firstChild!, 1])(true);
    comes('<div dir="ltr">one<div>two</div><div><br></div></div>');
    el('draft').focus();
    caret.tend();
    const { anchorNode, anchorOffset, focusNode, focusOffset } = doc.getSelection()!;
    expect([anchorNode!.nodeValue, anchorOffset, focusNode!.nodeValue, focusOffset]).toEqual(['one', 1, 'two', 1]);
  });

  it('also where the browser tells of the selection alone, and where Gmail puts the caret at the start once more', () => {
    goes()(true);
    comes();
    given();
    select(text(0), 0, text(0), 0);
    doc.dispatchEvent(new (doc.defaultView!.Event)('selectionchange'));
    expect(selected()).toEqual([1, 2, 1, 2]);
  });

  it('and it keeps the focus while our list still stands in front of it, but not for ever', () => {
    const back = goes();
    caret.opens();
    back(true);
    comes();
    setStage(doc, 'list-split');
    expect(given()).toEqual([1, 2, 1, 2]);
    expect(focus()).toBe('draft');
    now += BACK_MS;
    caret.tend();
    expect(focus()).toBe('');
  });

  it('is left where Gmail put it in another text, in another email, too late, and where the user has gone somewhere else', () => {
    goes()(true);
    comes(LINES + 'x');
    expect(given()).toEqual(START);
    goes()(true);
    comes();
    doc.querySelector('h2')!.setAttribute('data-thread-perm-id', 'thread-f:2');
    expect(given()).toEqual(START);
    goes()(true);
    comes();
    now += BACK_MS;
    expect(given()).toEqual(START);
    goes()(false);
    comes();
    expect(given()).toEqual(START);
  });

  it.each([
    ['the mouse', () => fire('button', 'mousedown'), START],
    ['a key', () => key('ArrowRight'), START],
    ['a syllable that is begun', () => fire('button', 'compositionstart'), START],
    ['Shift by itself, which is nothing', () => key('Shift'), [1, 2, 1, 2]],
  ])('the last word is the hand of the user: %s', (_name, does, at) => {
    goes()(true);
    comes();
    el('draft').focus();
    does();
    expect(given()).toEqual(at);
  });

  /** Whether anybody else hears of a key, down and up. */
  const hears = (k: string, more: KeyboardEventInit = {}, types = ['keydown', 'keyup']): boolean[] => {
    const { KeyboardEvent } = doc.defaultView!;
    return types.map((type) => {
      let heard = false;
      const listen = (): void => void (heard = true);
      doc.addEventListener(type, listen);
      (doc.activeElement ?? doc.body).dispatchEvent(new KeyboardEvent(type, { key: k, code: k, bubbles: true, cancelable: true, ...more }));
      doc.removeEventListener(type, listen);
      return heard;
    });
  };
  const [NOBODY, ALL] = [[false, false], [true, true]];

  it('nobody hears what is typed until the box is there, and the caret stands where it was all the same', () => {
    expect(hears('e')).toEqual(ALL);
    const back = goes();
    for (const k of ['e', 'c', 'Enter', 'ArrowDown', 'Process']) expect(hears(k), k).toEqual(NOBODY);
    back(true);
    expect(hears('e')).toEqual(NOBODY);
    comes();
    expect(hears('e')).toEqual(NOBODY);
    expect(given()).toEqual([1, 2, 1, 2]);
    expect(hears('e')).toEqual(ALL);
  });

  it.each<[string, () => void]>([
    ['the user has gone somewhere else', () => (address = 'sent')],
    ['the box does not come', () => (now += BACK_MS)],
    ['Escape', () => key('Escape')],
    ['they type in a window at the corner', () => el('message').focus()],
  ])('keys are heard again: %s', (_name, does) => {
    goes()(true);
    expect(hears('e')).toEqual(NOBODY);
    does();
    expect(hears('e')).toEqual(ALL);
  });

  it.each<[string, () => void, KeyboardEventInit, boolean]>([
    ['held down since then', () => (now += BACK_MS), { repeat: true }, false],
    ['pressed again, where nobody was told that it went up', () => (now += BACK_MS), {}, true],
    ['going up after the extension was turned off and on', () => (caret.stop(), caret.start()), { repeat: true }, true],
  ])('of a key that was taken, %s', (_name, does, more, heard) => {
    goes()(true);
    expect(hears('e', {}, ['keydown'])).toEqual([false]);
    does();
    expect(hears('e', more, ['keydown', 'keypress', 'keyup'])).toEqual([heard, heard, heard]);
  });

  it('keys are heard on the way where nothing was being written', () => {
    for (const id of ['to', 'button']) {
      el(id).focus();
      caret.leaves(PLACE);
      el(id).blur();
      expect(hears('e'), id).toEqual(ALL);
    }
  });

  it('a draft that comes back with an email that was only read does not get the caret', () => {
    el('button').focus();
    caret.leaves(PLACE)(true);
    expect(puts()).toBe('button');
    now += HOLD_MS;
    caret.leaves(PLACE)(false);
    expect(puts()).toBe('draft');
  });

  it('what is typed right behind it, with our list still in front, does not cost it the focus', () => {
    goes()(true);
    comes();
    setStage(doc, 'list-split');
    given();
    key('x');
    caret.tend();
    expect(focus()).toBe('draft');
    // In sight once it is a box like any other.
    setStage(doc, 'read-split');
    caret.tend();
    setStage(doc, 'list-split');
    caret.tend();
    expect(focus()).toBe('');
  });
});

describe('the caret of a message in a window of its own, over the same way', () => {
  const PLACE = 'settings/labels';
  /** The user is writing in this field, with "mes" selected in a text, and Gmail takes the focus to a link of its settings. */
  function goes(id: string): (back: boolean) => void {
    el(id).focus();
    const text = el('message').firstChild!;
    if (id === 'message') doc.getSelection()!.setBaseAndExtent(text, 5, text, 2);
    const back = caret.leaves(PLACE);
    address = PLACE;
    el('button').focus();
    return back;
  }
  const home = (back: (back: boolean) => void): void => {
    address = 'inbox/x';
    back(true);
  };
  beforeEach(() => {
    el('message').insertAdjacentHTML('beforebegin', '<input id="who"><input id="subject">');
  });

  it.each(['message', 'who', 'subject'])('is in the field it was in as soon as the tab is back: %s', (id) => {
    const back = goes(id);
    caret.tend();
    expect(focus()).toBe('button');
    home(back);
    expect(focus()).toBe(id);
  });

  it('with what was selected there, from the same end', () => {
    home(goes('message'));
    const { anchorOffset, focusOffset, focusNode } = doc.getSelection()!;
    expect([focusNode === el('message').firstChild, anchorOffset, focusOffset]).toEqual([true, 5, 2]);
  });

  it('is there again each time Gmail takes it, also where the browser tells of no focus', () => {
    home(goes('message'));
    expect([puts('button'), puts('who'), puts('draft')]).toEqual(['message', 'message', 'message']);
    // (A tab that is not in front.)
    const silent = (e: Event): void => e.stopImmediatePropagation();
    win.addEventListener('focusin', silent as never, true);
    caret.stop();
    caret.start();
    el('button').focus();
    expect(focus()).toBe('button');
    home(goes('message'));
    el('button').focus();
    expect(focus()).toBe('button');
    caret.tend();
    expect(focus()).toBe('message');
  });

  it.each<[string, () => void]>([
    ['the user clicks somewhere', () => fire('button', 'mousedown')],
    ['they press Tab', () => key('Tab')],
    ['the time is over', () => (now += BACK_MS)],
    ['the tab is somewhere else', () => (address = 'sent')],
  ])('but not once %s', (_name, does) => {
    home(goes('message'));
    does();
    expect(puts('button')).toBe('button');
  });

  it('nor where the user has gone somewhere else on the way, or the window is closed', () => {
    const back = goes('message');
    address = 'sent';
    back(false);
    expect(focus()).toBe('button');
    address = 'inbox/x';
    const again = goes('message');
    el('message').remove();
    home(again);
    expect(focus()).not.toBe('draft');
  });

  it('no key typed meanwhile is heard by anybody', () => {
    const back = goes('message');
    let heard = 0;
    doc.addEventListener('keydown', () => void heard++);
    key('e');
    expect(heard).toBe(0);
    home(back);
    key('e');
    expect(heard).toBe(1);
  });
});
