/**
 * The caret stays where the user is typing (caret.ts): on a page with the
 * parts of Gmail's that matter here, its search box and its column of
 * views.
 */
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdCaret } from './caret';
import type { Env } from './env';
import { escape, press } from './press';

let win: Window;
let doc: Document;
let letGo: () => void;
/** What is to run in a later task. */
let later: (() => void)[];
const el = (id: string): HTMLElement => doc.getElementById(id)!;
const focus = (): string => doc.activeElement?.id ?? '';
const next = (): void => {
  for (const fn of later.splice(0)) fn();
};

beforeEach(() => {
  win = new Window({ url: 'https://mail.google.com/mail/u/0/' });
  doc = win.document as unknown as Document;
  later = [];
  doc.body.innerHTML = `
    <input id="search">
    <button id="other"></button>
    <div id="draft" contenteditable="true">a message</div>
    <div class="nH bkK"><div class="nH"><div class="nH"><div role="main"><div id="email" tabindex="0"></div><input id="reply"></div></div></div></div>`;
  const env = { doc, after: (_ms: number, fn: () => void) => (later.push(fn), () => {}) } as unknown as Env;
  letGo = holdCaret(env);
});
afterEach(() => {
  letGo();
  void win.happyDOM.close();
});

const fire = (id: string, type: string, key?: string): void => {
  const view = doc.defaultView!;
  el(id).dispatchEvent(key ? new view.KeyboardEvent(type, { key, bubbles: true }) : new view.MouseEvent(type, { bubbles: true }));
};

describe('the caret, while Gmail is behind our list', () => {
  it('stays in the box someone types in when Gmail gives the focus to what it opened', () => {
    el('search').focus();
    next();
    let left = '';
    el('email').addEventListener('focus', () => (left = focus()));
    el('email').focus();
    // In the very same step: no key can come in between.
    expect([left, focus()]).toEqual(['email', 'search']);
    // Again and again.
    el('email').focus();
    expect(focus()).toBe('search');
  });

  it('also when Gmail takes the focus off the box first', () => {
    el('search').focus();
    next();
    el('search').blur();
    el('email').focus();
    expect(focus()).toBe('search');
    // Left for nothing at all, and that was some time ago: nobody types there any more.
    el('search').blur();
    next();
    el('email').focus();
    expect(focus()).toBe('email');
  });

  it('Gmail does not hear of it: it takes the box for one that had the focus all the time', () => {
    const heard: string[] = [];
    for (const type of ['blur', 'focusout', 'focus', 'focusin']) for (const id of ['search', 'email']) el(id).addEventListener(type, () => heard.push(`${id} ${type}`));
    el('search').focus();
    next();
    heard.length = 0;
    el('email').focus();
    expect([focus(), heard.filter((x) => x.startsWith('search'))]).toEqual(['search', []]);
    // (What it had opened is told of both: that it got the focus, and that it lost it.)
    expect(heard).toEqual(expect.arrayContaining(['email focus', 'email blur']));
    // Where it took the focus off itself it hears that the box has it again.
    heard.length = 0;
    el('search').blur();
    el('email').focus();
    expect([focus(), heard.filter((x) => x.startsWith('search'))]).toEqual(['search', ['search blur', 'search focusout', 'search focus', 'search focusin']]);
    // And so it does wherever the box is left for good: by a click, or for something that is none of its views.
    next();
    heard.length = 0;
    fire('reply', 'mousedown');
    el('reply').focus();
    next();
    el('search').focus();
    next();
    el('other').focus();
    expect(heard.filter((x) => x.startsWith('search'))).toEqual(['search blur', 'search focusout', 'search focus', 'search focusin', 'search blur', 'search focusout']);
  });

  it("a box of Gmail's that the engine lends the focus to for one step is not one the user types in", () => {
    escape(el('search'));
    // In the same moment Gmail gives the focus to what it opens. (It went "back" into the filter box of Gmail's label
    // menu, and the user's next key with it.)
    el('email').focus();
    expect(focus()).toBe('email');
    el('other').focus();
    escape(el('search'));
    next();
    expect(focus()).toBe('other');
  });

  it('a message being written is a box too', () => {
    el('draft').focus();
    next();
    el('email').focus();
    expect(focus()).toBe('draft');
  });

  it('goes where the user takes it: by a click, by Tab, by Enter', () => {
    for (const hand of [() => fire('reply', 'mousedown'), () => fire('search', 'keydown', 'Tab'), () => fire('search', 'keydown', 'Enter')]) {
      el('search').focus();
      next();
      hand();
      el('reply').focus();
      expect(focus()).toBe('reply');
      next();
      // From there on it is held there.
      el('email').focus();
      expect(focus()).toBe('reply');
    }
  });

  it('a letter typed is no such hand, nor is a button of Gmail\'s that the engine presses', () => {
    el('search').focus();
    next();
    fire('search', 'keydown', 'a');
    el('email').focus();
    expect(focus()).toBe('search');
    press(el('email'));
    el('email').focus();
    expect(focus()).toBe('search');
  });

  it('only a move into Gmail\'s views is undone, and only one from where someone types', () => {
    el('search').focus();
    next();
    el('other').focus();
    expect(focus()).toBe('other');
    next();
    el('email').focus();
    expect(focus()).toBe('email');
  });

  it('is let go of', () => {
    el('search').focus();
    next();
    letGo();
    el('email').focus();
    expect(focus()).toBe('email');
  });
});

describe('a message in a window of its own that the user is not at, while Gmail is behind our list', () => {
  const opens = (id: string): void => doc.body.insertAdjacentHTML('beforeend', `<div role="dialog"><div class="M9"><div id="${id}-title"></div><input id="${id}"><div id="${id}-text" contenteditable="true"></div></div></div>`);
  /** Gmail gives the focus to this by itself. */
  const gives = (id: string): string => {
    el(id).focus();
    next();
    return focus();
  };
  beforeEach(() => {
    letGo();
    opens('who');
    const env = { doc, after: (_ms: number, fn: () => void) => (later.push(fn), () => {}) } as unknown as Env;
    letGo = holdCaret(env);
  });

  it('does not get the caret: it stays where it was, or nowhere', () => {
    expect(gives('who')).toBe('');
    el('other').focus();
    expect([gives('who'), gives('who-text')]).toEqual(['other', 'other']);
    el('search').focus();
    expect(gives('who')).toBe('search');
  });

  it('gets it by a click into its window, also a moment later, and until the next press elsewhere', () => {
    fire('who-title', 'mousedown');
    next();
    expect(gives('who-text')).toBe('who-text');
    el('other').focus();
    fire('other', 'keydown', 'j');
    next();
    expect(gives('who')).toBe('other');
  });

  it('goes about in it as Gmail likes while it is in there', () => {
    fire('who', 'mousedown');
    el('who').focus();
    next();
    fire('who', 'keydown', 'x');
    expect(gives('who-text')).toBe('who-text');
  });

  it('also where the caret was in it as Gmail was sent off, with no press since', () => {
    letGo();
    el('who').focus();
    letGo = holdCaret({ doc, after: (_ms: number, fn: () => void) => (later.push(fn), () => {}) } as unknown as Env);
    expect(gives('who-text')).toBe('who-text');
  });

  it('gets it where it was asked for just now: that window is new', () => {
    fire('other', 'keydown', 'c');
    next();
    opens('new');
    expect(gives('new')).toBe('new');
    // Once they are back in the list it is one like the other.
    fire('other', 'mousedown');
    el('other').focus();
    next();
    expect(gives('new')).toBe('other');
  });

  it('no key and no press has anything looked for in the page', () => {
    const asked = [vi.spyOn(doc, 'querySelector'), vi.spyOn(doc, 'querySelectorAll')];
    for (const key of ['j', 'Enter']) fire('who', 'keydown', key);
    for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click']) fire('other', type);
    expect(asked.map((a) => a.mock.calls)).toEqual([[], []]);
  });

  it('is let go of, and is nothing to who holds the caret for something else', () => {
    letGo();
    expect(gives('who')).toBe('who');
    el('who').blur();
    letGo = holdCaret({ doc, after: () => () => {} } as unknown as Env, () => false);
    expect(gives('who')).toBe('who');
  });
});
