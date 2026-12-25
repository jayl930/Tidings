/**
 * The caret that Gmail puts in a saved draft goes back (draftCaret.ts): on
 * a page with the parts of Gmail's that matter here, a draft in the email
 * that is up and a message in a window of its own. The scenes with the app
 * around it are in lib/screen/reply.test.ts.
 */
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BEHIND, setStage } from './column';
import { DraftCaret, HOLD_MS } from './draftCaret';
import type { Env } from './env';

let win: Window;
let doc: Document;
let caret: DraftCaret;
let now: number;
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
  doc.body.innerHTML = `
    <div role="dialog"><div id="message" contenteditable="true">a message</div></div>
    <button id="button"></button>
    <div class="nH bkK"><div class="nH"><div class="nH"><div role="main"><div class="M9"><input id="to"><div id="draft" contenteditable="true">a draft</div></div></div></div></div></div>`;
  caret = new DraftCaret({ doc, now: () => now, after: (_ms: number, fn: () => void) => (later.push(fn), () => {}) } as unknown as Env);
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
