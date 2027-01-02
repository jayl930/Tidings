/**
 * What is being written under the email that is up, and whether that email
 * may be left (draft.ts): what counts as typed, and which words of Gmail's
 * line under a box mean that all of it is saved. The scenes with the app
 * and Gmail's page around it are in lib/screen/reply.test.ts.
 */
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Draft, EARLY_MS, FILE_MS, GONE_MS, SAID_MS, SAVE_MS, SLOW_SAVE_MS, SURE_MS, onlyWriting, throwsAway } from './draft';
import type { Env } from './env';

let win: Window;
let doc: Document;
let draft: Draft;
let now: number;
/** How many looks the user's own typing asked for. */
let looks: number;
const view = (): HTMLElement => doc.querySelector('[role="main"]')!;
const box = (): HTMLElement | null => doc.querySelector('.M9');
const editor = (): HTMLElement => doc.querySelector('.M9 [contenteditable]')!;
const send = (at: Element, type: string, more: KeyboardEventInit = {}): void => {
  const { Event, KeyboardEvent } = doc.defaultView!;
  at.dispatchEvent(type.startsWith('key') ? new KeyboardEvent(type, { bubbles: true, ...more }) : new Event(type, { bubbles: true }));
};
/** A box is drawn at the end of the email. */
const draw = (text = '', line = ''): void => {
  view().insertAdjacentHTML('beforeend', `<div class="M9"><div><input class="agP"><div contenteditable="true">${text}</div><div class="ajR" role="button"></div><div class="oh J-Z-I" aria-label="Discard draft"></div></div>${line && `<span class="oG">${line}</span>`}</div>`);
};
/** The line under the box says this from now on: in a text of its own, as Gmail writes it. */
const says = (words: string, into = box()!): void => {
  if (!into.querySelector('.oG')) into.insertAdjacentHTML('beforeend', '<span class="oG"></span>');
  into.querySelector('.oG')!.textContent = words;
  draft.tend(view());
};
/** The user's hand is on a key in the box, and this is what is in it then. */
const type = (text: string, into: HTMLElement = editor()): void => {
  send(into, 'keydown', { key: 'x' });
  into.textContent = text;
  send(into, 'input');
};
/** A file is dropped there, or chosen in the box there is for that. */
const file = (at: Element, how: 'drop' | 'change'): void => {
  const e = new (doc.defaultView!.Event)(how, { bubbles: true });
  Object.defineProperty(how === 'drop' ? e : at, how === 'drop' ? 'dataTransfer' : 'files', { value: how === 'drop' ? { files: [{}] } : [{}], configurable: true });
  at.dispatchEvent(e);
};
/** `ms` go by, and Gmail is looked at. */
const later = (ms: number): void => {
  now += ms;
  draft.tend(view());
};
const may = (): string => draft.may(view());

beforeEach(() => {
  win = new Window({ url: 'https://mail.google.com/mail/u/0/' });
  doc = win.document as unknown as Document;
  now = 1_000_000;
  looks = 0;
  doc.body.innerHTML = '<div role="main"><h2 class="hP" data-thread-perm-id="thread-f:1">Subject</h2></div>';
  draft = new Draft({ doc, now: () => now } as unknown as Env, () => void looks++, () => {});
  draft.start();
  draft.tend(view());
  later(EARLY_MS);
});
afterEach(() => {
  draft.stop();
  void win.happyDOM.close();
});

describe('what counts as written', () => {
  it('is input right after the hand of the user, and not what Gmail tells of by itself', () => {
    draw();
    draft.tend(view());
    editor().textContent = 'Forwarded message';
    send(editor(), 'input');
    expect([draft.writing, may()]).toEqual([false, 'yes']);
    type('hello');
    expect([draft.writing, may()]).toEqual([true, 'soon']);
  });

  it('is a paste, a line that was cut and a name put to those who get it as well', () => {
    for (const how of ['paste', 'cut', 'beforeinput', 'drop']) {
      draw('there');
      draft.tend(view());
      send(editor(), how);
      editor().textContent = how;
      send(editor(), 'input');
      expect(may(), how).toBe('soon');
      box()!.remove();
      expect(may(), how).toBe('yes');
    }
    draw('there');
    draft.tend(view());
    const to = box()!.querySelector('input')!;
    send(to, 'keydown', { key: 's' });
    to.value = 's';
    send(to, 'input');
    expect(may()).toBe('soon');
  });

  it('is a file that is put to it, until Gmail has saved it', () => {
    doc.body.insertAdjacentHTML('beforeend', '<input type="file" id="chosen">');
    for (const how of ['drop', 'change'] as const) {
      draw('there', 'Draft saved');
      draft.tend(view());
      file(how === 'drop' ? editor() : doc.getElementById('chosen')!, how);
      expect([draft.writing, may()], how).toEqual([true, 'soon']);
      says('Draft saving\u2026');
      expect(may(), how).toBe('soon');
      says('Draft saved');
      expect(may(), how).toBe('yes');
      box()!.remove();
    }
  });

  it('is no file Gmail does not take, after a while, and none that goes to a message in a window of its own', () => {
    draw('there', 'Draft saved');
    draft.tend(view());
    file(editor(), 'drop');
    later(FILE_MS - 1);
    expect(draft.writing).toBe(true);
    later(1);
    expect([draft.writing, may()]).toEqual([false, 'yes']);
    // What was typed since is another matter.
    file(editor(), 'drop');
    type('there you are');
    later(FILE_MS);
    expect(draft.writing).toBe(true);
    says('Draft saving\u2026');
    says('Draft saved');
    doc.body.insertAdjacentHTML('beforeend', '<div role="dialog"><input type="file" id="chosen"></div>');
    file(doc.getElementById('chosen')!, 'change');
    expect([draft.writing, may()]).toEqual([false, 'yes']);
  });

  it('is nothing once it is as it was before Gmail had any of it', () => {
    draw('<br>');
    draft.tend(view());
    type('no');
    expect(may()).toBe('soon');
    editor().innerHTML = '<div><br></div>&nbsp;';
    send(editor(), 'input');
    expect([may(), draft.writing]).toEqual(['yes', false]);
  });

  it('stays with the box when Gmail draws that anew, and goes with the box when that is sent or discarded', () => {
    draw();
    draft.tend(view());
    type('hello');
    later(500);
    box()!.remove();
    draw('hello');
    expect(may()).toBe('soon');
    // (What the new line says counts as with any other: a save that began since the last key.)
    says('Draft saving\u2026');
    expect(may()).toBe('soon');
    says('Draft saved');
    expect(may()).toBe('yes');
    type('hello!');
    expect(may()).toBe('soon');
    box()!.remove();
    expect(may()).toBe('yes');
  });

  it('is that of the email that is up: another one is not held up by it', () => {
    draw();
    draft.tend(view());
    type('hello');
    // Its head is drawn anew: for a moment nothing says which email it is.
    const head = view().firstElementChild!;
    head.remove();
    expect(may()).toBe('soon');
    view().prepend(head);
    expect(may()).toBe('soon');
    head.setAttribute('data-thread-perm-id', 'thread-f:2');
    expect(may()).toBe('yes');
  });
});

describe('all of it is saved', () => {
  beforeEach(() => {
    draw();
    draft.tend(view());
    type('hello');
  });

  it('once a save that began after the last key is over', () => {
    later(2000);
    says('Draft saving\u2026');
    expect(may()).toBe('soon');
    later(60);
    says('Draft saved');
    expect([draft.writing, may()]).toEqual([false, 'yes']);
  });

  it('not when the save that is over began before that key, until another would have begun by then', () => {
    says('Draft saving\u2026');
    type('hello you');
    later(60);
    says('Draft saved');
    expect(may()).toBe('soon');
    later(SURE_MS - 100);
    expect(draft.writing).toBe(true);
    later(100);
    expect([draft.writing, may()]).toEqual([false, 'yes']);
  });

  it('not by words that were there before the key', () => {
    says('Draft saving\u2026');
    says('Draft saved');
    type('hello you');
    later(SURE_MS);
    expect(draft.writing).toBe(true);
    // The very same words, said again.
    says('Draft saved');
    expect(draft.writing).toBe(false);
  });

  it('each box by its own line', () => {
    says('Draft saving\u2026');
    draw();
    draft.tend(view());
    const [one, two] = [...doc.querySelectorAll<HTMLElement>('.M9')];
    type('more', two!.querySelector<HTMLElement>('[contenteditable]')!);
    says('Draft saved', one);
    expect(may()).toBe('soon');
    says('Draft saving\u2026', two);
    says('Draft saved', two);
    expect(may()).toBe('yes');
  });
});

describe('the wait', () => {
  beforeEach(() => {
    draw();
    draft.tend(view());
    type('hello');
  });

  it('is over after a while, and whatever else is asked for by the same key gets the same answer', () => {
    expect(may()).toBe('soon');
    later(SAVE_MS - 1);
    expect(may()).toBe('soon');
    later(1);
    expect(may()).toBe('no');
    later(100);
    expect(may()).toBe('no');
    // The next key waits for it as long as the first.
    send(doc.body, 'keydown', { key: 'Escape' });
    expect(may()).toBe('soon');
    later(SAVE_MS);
    expect(may()).toBe('no');
    later(1000);
    expect(may()).toBe('soon');
  });

  it('is longer while Gmail says that it is saving', () => {
    says('Draft saving\u2026');
    expect(may()).toBe('soon');
    later(SLOW_SAVE_MS - 1);
    expect(may()).toBe('soon');
    later(1);
    expect(may()).toBe('no');
  });

  it('ends with the user typing on, and that is looked at right away', () => {
    expect([may(), looks]).toEqual(['soon', 0]);
    // (A key that changes nothing is no typing.)
    send(editor(), 'keydown', { key: 'ArrowLeft' });
    send(editor(), 'input');
    expect([may(), looks]).toEqual(['soon', 0]);
    type('hello you');
    expect([looks, may()]).toEqual([1, 'no']);
  });
});

describe('a box with nothing written in it', () => {
  /** The box's own Discard button takes it away, as Gmail does it, a moment later. */
  const armed = (): string[] => {
    const heard: string[] = [];
    const button = box()!.querySelector('.oh')!;
    for (const one of ['mousedown', 'mouseup', 'click']) button.addEventListener(one, () => heard.push(one));
    return heard;
  };
  const ask = (k = 'r', more: KeyboardEventInit = {}): void => send(doc.body, 'keydown', { key: k, ...more });

  it('that the user asked for is discarded, and waited for until it is gone', () => {
    ask();
    later(120);
    draw();
    draft.tend(view());
    const heard = armed();
    expect([may(), heard, draft.writing]).toEqual(['soon', ['mousedown', 'mouseup', 'click'], false]);
    later(100);
    // Once is enough.
    expect([may(), heard.length]).toEqual(['soon', 3]);
    box()!.remove();
    expect(may()).toBe('yes');
  });

  it("that the user asked for with Gmail's button is discarded, whichever of its two names the button goes by", () => {
    for (const names of ['aria-label="Reply"', 'data-tooltip="Reply"', 'aria-label="" data-tooltip="Reply"', 'class="ams"']) {
      view().insertAdjacentHTML('beforeend', `<div role="button" ${names}></div>`);
      const button = view().lastElementChild!;
      send(button, 'click');
      button.remove();
      later(120);
      draw();
      draft.tend(view());
      const heard = armed();
      expect([names, may(), heard.length]).toEqual([names, 'soon', 3]);
      box()!.remove();
      expect(may()).toBe('yes');
    }
  });

  it.each([
    ["with the email that is forwarded in it, for a change Gmail's notice about it is waited for", '<br><div class="gmail_quote">Forwarded message</div>', SAID_MS],
    ['with nothing in it, there is none', '<br>', 0],
  ])('is left alone for an Undo. Discarded %s', (_what, text, ms) => {
    ask('f');
    later(120);
    draw(text);
    draft.tend(view());
    const heard = armed();
    expect([draft.may(view(), 'undo'), heard]).toEqual(['yes', []]);
    expect([draft.may(view(), 'change'), heard.length]).toEqual(['soon', 3]);
    box()!.remove();
    if (ms) {
      later(ms - 1);
      expect(draft.may(view(), 'change')).toBe('soon');
      later(1);
    }
    expect(draft.may(view(), 'change')).toBe('yes');
  });

  it("that is gone holds a change no longer once Gmail's notice about it is up: another than the one that was up before", () => {
    const notice = (words: string): void => {
      doc.querySelector('.b8.UC')?.remove();
      doc.body.insertAdjacentHTML('beforeend', `<div class="b8 UC bAp"><div class="vh"><span class="aT"><span class="bAq">${words}</span><span class="bAo"><span id="link_undo">Undo</span></span></span></div></div>`);
    };
    notice('Conversation archived');
    ask('f');
    later(120);
    draw('<br><div class="gmail_quote">Forwarded message</div>');
    draft.tend(view());
    expect(draft.may(view(), 'change')).toBe('soon');
    box()!.remove();
    later(30);
    expect(draft.may(view(), 'change')).toBe('soon');
    // No time goes by from here on.
    notice('Draft discarded');
    expect(draft.may(view(), 'change')).toBe('yes');
  });

  it('is one with nothing in it but what Gmail puts there: a signature, the email that is forwarded', () => {
    ask('f');
    later(120);
    draw('<div><br></div><span class="gmail_signature_prefix">-- </span><div class="gmail_signature">Someone</div><div class="gmail_quote">Forwarded message <img></div>');
    draft.tend(view());
    const heard = armed();
    expect([may(), heard.length]).toEqual(['soon', 3]);
  });

  it('is not waited for where it stays', () => {
    ask();
    later(120);
    draw();
    expect(may()).toBe('soon');
    later(GONE_MS);
    expect(may()).toBe('yes');
  });

  it.each<[string, () => void]>([
    ['nobody asked for (a saved draft comes with its email)', () => draw()],
    ['that came with other keys held down', () => (ask('r', { ctrlKey: true }), draw())],
    ['that came long after the key', () => (ask(), later(5000), draw())],
    ['asked for as its email came up: that may be a saved draft', () => ((view().firstElementChild as Element).setAttribute('data-thread-perm-id', 'thread-f:3'), draft.tend(view()), ask(), draw())],
    ['with a word in it: that is a saved draft that came late', () => (ask(), draw('Dear you'))],
    ['with a picture in it', () => (ask(), draw('<div><img></div>'))],
    ['that was there already as r was pressed: the caret goes into that one', () => (draw(), draft.tend(view()), ask())],
    ['asked for while another was there', () => (draw('kept'), draft.tend(view()), ask(), draw())],
    ['that Gmail had once', () => (ask(), draw('', 'Draft saved'))],
    ['one of whose buttons was pressed', () => (ask(), draw(), draft.tend(view()), send(box()!.querySelector('.ajR')!, 'mousedown'))],
    ['one of whose buttons was pressed by a key', () => (ask(), draw(), draft.tend(view()), send(box()!.querySelector('.ajR')!, 'keydown', { key: 'Enter' }))],
    ['that something was dropped on', () => (ask(), draw(), draft.tend(view()), send(editor(), 'drop'))],
  ])('%s is left as it is', (_what, how) => {
    how();
    draft.tend(view());
    const heard = armed();
    expect([may(), heard]).toEqual(['yes', []]);
  });

  it('is one with what was typed in it, once that is typed', () => {
    ask();
    draw();
    draft.tend(view());
    const heard = armed();
    type('hello');
    expect([may(), heard]).toEqual(['soon', []]);
    says('Draft saving\u2026');
    says('Draft saved');
    expect([may(), heard]).toEqual(['yes', []]);
    // Emptied after that it is still what Gmail has saved.
    type('');
    later(2000);
    says('Draft saving\u2026');
    says('Draft saved');
    says('');
    expect([may(), heard]).toEqual(['yes', []]);
  });
});

describe('what is thrown away', () => {
  const key = (at: Element, more: KeyboardEventInit): boolean => {
    let is = false;
    const heard = (e: Event): void => void (is = throwsAway(e));
    doc.addEventListener('keydown', heard);
    send(at, 'keydown', more);
    doc.removeEventListener('keydown', heard);
    return is;
  };

  it('is asked of the key first: the text, which can be long, is read for no letter', () => {
    // (What is typed is read by the draft itself, once.)
    draft.stop();
    draw('words');
    let read = 0;
    Object.defineProperty(editor(), 'innerHTML', { get: () => (read++, 'words') });
    expect([key(editor(), { key: 'd' }), key(editor(), { key: 'Enter' }), key(editor(), { key: 'd', ctrlKey: true }), read]).toEqual([false, false, false, 0]);
    expect([key(editor(), { key: 'D', ctrlKey: true, shiftKey: true }), key(box()!.querySelector('.oh')!, { key: 'Enter' }), read]).toEqual([true, true, 2]);
  });

  it('is nothing where the box is empty', () => {
    draw('<br>');
    expect(key(editor(), { key: 'D', metaKey: true, shiftKey: true })).toBe(false);
  });
});

describe('a change that is only the writing', () => {
  /** Whether what this does to the page is. */
  const is = (does: () => void): boolean => {
    const seen = new doc.defaultView!.MutationObserver(() => {});
    seen.observe(doc.body, { childList: true, subtree: true, attributes: true, characterData: true });
    does();
    const changes = seen.takeRecords();
    seen.disconnect();
    expect(changes.length).toBeGreaterThan(0);
    return onlyWriting(changes);
  };
  const line = (): Element => box()!.querySelector('.oG')!;
  beforeEach(() => draw('words', 'Draft saved'));

  it.each<[string, () => void]>([
    ['a letter', () => void ((editor().firstChild as Text).data += 'x')],
    ['a line more', () => editor().insertAdjacentHTML('beforeend', '<div><br></div>')],
    ['all of it taken out', () => editor().replaceChildren()],
    ['a mark on the editor', () => editor().setAttribute('aria-expanded', 'false')],
    ['a mark on the line under the box, which Gmail writes at every key', () => line().setAttribute('class', 'oG aOy')],
    ['a button of the box', () => box()!.querySelector('.oh')!.setAttribute('class', 'oh J-Z-I J-Z-I-JW')],
  ])('%s', (_, does) => expect(is(does)).toBe(true));

  it.each<[string, () => void]>([
    ['the line under the box', () => void (line().textContent = 'Draft saving...')],
    ['the words in that line', () => void ((line().firstChild as Text).data = 'Draft saving...')],
    ['that line going', () => line().remove()],
    ['the box going', () => box()!.remove()],
    ['another box', () => draw()],
    ['the box drawn anew from inside', () => void (box()!.firstElementChild!.innerHTML = '<div contenteditable="true"></div>')],
    ['an editor that can be written in from now on, or no more', () => editor().setAttribute('contenteditable', 'false')],
    ['the email over it, with a letter', () => (((editor().firstChild as Text).data += 'x'), view().setAttribute('class', 'new'))],
  ])('not %s', (_, does) => expect(is(does)).toBe(false));

  it('nor where it is not known what changed', () => expect(onlyWriting([])).toBe(false));
});
