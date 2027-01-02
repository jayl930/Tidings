/**
 * What is typed right behind the click on Reply, or r, before the box of the
 * reply is there (replyKeys.ts): it is for the box, and no key of ours. And the
 * same behind c, or a click on Compose, and behind /, l and v.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID, PANEL_ID } from '../engine/column';
import { STILL_ID } from '../engine/emailStill';
import { PLACING } from '../engine/menu';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';
import { PICKER_ID } from './picker';
import { COMES_MS, PAUSE_MS, SEARCH_MS, WINDOW_MS } from './replyKeys';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: ThreadId | null): string => id?.slice(9) ?? '-';
const MAILS: Facts[] = [6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? ['Work'] : []));

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
function tab(o: AppWorldOptions = {}, keys = true): AppWorld {
  const w = appWorld(MAILS, { split: true, ...o, quirks: { bySelf: 0, ...o.quirks } });
  worlds.push(w);
  w.gmail.replies.on = true;
  w.gmail.keys = keys;
  w.sched.advance(10_000);
  return w;
}
const did = (w: AppWorld): string => w.gmail.did.map((d) => `${d.op.type} ${d.ids.map(num).join(' ')}`).join(', ');
const still = (w: AppWorld): HTMLElement | null => w.gmail.doc.getElementById(STILL_ID);
/** The email that is up in Gmail, the one the user reads, and the text of the reply that is being written. */
const now = (w: AppWorld): string => `${num(w.gmail.opened)} ${num(w.app.core.view.open)} ${w.gmail.replies.text ?? 'no box'}`;

/** One key where the caret is. Where the box has it, it writes what it says. */
function key(w: AppWorld, k: string, code = /^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : k, more: KeyboardEventInit = {}): void {
  const { doc } = w.gmail;
  const { KeyboardEvent } = doc.defaultView!;
  const at = doc.activeElement ?? doc.body;
  const goes = ['keydown', 'keypress', 'keyup'].map((type) => at.dispatchEvent(new KeyboardEvent(type, { key: k, code, bubbles: true, cancelable: true, ...more }) as unknown as Event));
  if (goes[0] && ([w.gmail.replies.editor, w.gmail.message.to, w.gmail.search.input].includes(at as HTMLInputElement) || at.matches('[role="menu"] input')) && k.length === 1) doc.execCommand('insertText', false, k);
}
/** So many letters, one every `ms`. */
function types(w: AppWorld, text: string, ms = 15): void {
  for (const c of text) {
    key(w, c);
    w.sched.advance(ms);
  }
}
function click(w: AppWorld, el: Element): void {
  const { MouseEvent } = w.gmail.doc.defaultView!;
  for (const type of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, composed: true }) as unknown as Event);
}
function open(w: AppWorld, n: number): void {
  w.app.core.open(t(n));
  w.sched.advance(3000);
}
/** 4 is up with a reply button under it, and Gmail has just left it for what it is owed: the picture of it stands there. */
function onTrip(): AppWorld {
  const w = tab();
  open(w, 6);
  for (let i = 0; i < 2; i++) {
    key(w, 'e');
    w.sched.advance(2500);
  }
  w.sched.advance(60_000);
  key(w, 'z');
  w.sched.advance(100);
  key(w, 'z');
  for (let i = 0; i < 9000 && !(still(w) && w.app.engine.showing() !== t(4)); i += 5) w.sched.advance(5);
  expect([still(w) !== null, num(w.app.engine.showing()) === '4', num(w.app.core.view.open)]).toEqual([true, false, '4']);
  return w;
}
const inbox = (w: AppWorld): string => w.gmail.query('inbox').map((f) => num(f.id)).join(' ');

describe.each([
  ['beside our list', true],
  ['alone', false],
])('an email %s', (_name, split) => {
  it.each([['r'], ['a'], ['Reply']])('%s, and at once a few words: they are the reply, and nothing is done to mail', (by) => {
    const w = tab({ split });
    open(w, 4);
    if (by === 'Reply') click(w, w.gmail.doc.querySelector('.ams.bkH')!);
    else key(w, by);
    expect(now(w)).toBe('4 4 no box');
    types(w, 'dear #ezs, jkul');
    expect(now(w)).toBe('4 4 dear #ezs, jkul');
    w.sched.advance(5000);
    expect([now(w), did(w), w.gmail.replies.saved.get(t(4))]).toEqual(['4 4 dear #ezs, jkul', '', 'dear #ezs, jkul']);
    // What was typed counts as the user's: the email is left once it is saved, and none of it is lost.
    key(w, 'e');
    key(w, 'Escape');
    key(w, 'Escape');
    w.sched.advance(6000);
    expect([num(w.app.core.view.open), did(w), w.gmail.replies.saved.get(t(4)), w.gmail.replies.lost]).toEqual(['-', '', 'dear #ezs, jkule', []]);
  });
});

describe('before the box of a reply is there', () => {
  it('f: what is typed is there beside the email that is forwarded', () => {
    const w = tab();
    open(w, 4);
    key(w, 'f');
    types(w, 'de', 10);
    w.sched.advance(200);
    expect(w.gmail.replies.text).toMatch(/Forwarded message -+de$/);
    expect(did(w)).toBe('');
  });

  it('Enter and Backspace write as in the box, the arrows do nothing, and r held down is no letter', () => {
    const w = tab();
    open(w, 4);
    key(w, 'r');
    key(w, 'r', 'KeyR', { repeat: true });
    for (const k of ['d', 'x', 'Backspace', 'Enter', 'ArrowDown', 'ArrowLeft', 'e']) key(w, k);
    w.sched.advance(200);
    expect([now(w), did(w)]).toEqual(['4 4 d\ne', '']);
  });

  it('letters that are put together as they are typed (Korean) are not typed for the user, and do nothing either', () => {
    const w = tab();
    open(w, 4);
    key(w, 'r');
    key(w, 'ㅇ', 'KeyD');
    key(w, 'ㄷ', 'KeyE');
    w.sched.advance(200);
    expect([now(w), did(w)]).toEqual(['4 4 ', '']);
  });

  it('Escape is Escape: the email closes, and nothing that was typed is anywhere', () => {
    const w = tab();
    open(w, 4);
    key(w, 'r');
    types(w, 'de', 10);
    key(w, 'Escape');
    expect([num(w.app.core.view.open), did(w)]).toEqual(['-', '']);
    // (Gmail has it up still. The keys are for our list.)
    key(w, 'j');
    expect([num(w.gmail.opened), num(w.app.core.view.cursor)]).toEqual(['4', '3']);
    w.sched.advance(4000);
    expect([w.gmail.replies.text, did(w)]).toEqual([null, '']);
  });

  it('Gmail opens none: what was typed goes nowhere, and neither do the letters right behind it. After a pause the keys are ours again', () => {
    const w = tab();
    open(w, 4);
    w.gmail.replies.on = false;
    key(w, 'r');
    types(w, 'd'.repeat(30), 100);
    expect(did(w)).toBe('');
    w.sched.advance(PAUSE_MS);
    expect([now(w), did(w)]).toEqual(['4 4 no box', '']);
    key(w, 'e');
    w.sched.advance(3000);
    expect(did(w)).toBe('archive 4');
    // (And without a letter, after a while.)
    key(w, 'r');
    w.sched.advance(COMES_MS);
    key(w, 'e');
    w.sched.advance(3000);
    expect(did(w)).toBe('archive 4, archive 3');
  });

  it("with Gmail's keys turned off r asks for nothing, and every key is what it is", () => {
    const w = tab({}, false);
    open(w, 4);
    expect(w.app.engine.keysOff()).toBe(true);
    key(w, 'r');
    key(w, 'e');
    w.sched.advance(300);
    expect(num(w.app.core.view.open)).toBe('3');
  });

  it('r right behind j is for the next email, and is pressed there once that is up', () => {
    const w = tab();
    open(w, 5);
    key(w, 'j');
    w.sched.advance(10);
    key(w, 'r');
    types(w, 'de', 10);
    w.sched.advance(2000);
    expect([now(w), did(w)]).toEqual(['4 4 de', '']);
  });
});

describe('while Gmail is away from the email for what it is owed', () => {
  const ASKS: [string, (w: AppWorld) => void][] = [
    ['a click on Reply', (w) => click(w, still(w)!.querySelector('.ams.bkH')!)],
    ['r', (w) => key(w, 'r')],
  ];

  it.each(ASKS)('%s, and at once a few words: the box opens once the email is back, with the words in it', (_by, asks) => {
    const w = onTrip();
    asks(w);
    w.sched.advance(30);
    types(w, 'dear #ez', 20);
    w.sched.advance(4000);
    expect([now(w), still(w)]).toEqual(['4 4 dear #ez', null]);
    expect(did(w)).not.toContain('trash');
    // (What the trip was for waits until they are done with the reply, and nothing else was done to mail.)
    key(w, 'Escape');
    key(w, 'Escape');
    w.sched.advance(20_000);
    expect([inbox(w), w.gmail.replies.saved.get(t(4)), w.app.core.failures()]).toEqual(['6 5 4 3 2 1', 'dear #ez', []]);
  });

  it.each(ASKS)('%s, and nothing is typed: the box is a new one like any other, and goes with the first Escape', (_by, asks) => {
    const w = onTrip();
    asks(w);
    w.sched.advance(4000);
    expect(now(w)).toBe('4 4 ');
    key(w, 'Escape');
    w.sched.advance(100);
    key(w, 'Escape');
    w.sched.advance(3000);
    expect([num(w.app.core.view.open), w.gmail.replies.discarded.length, w.gmail.replies.blank]).toEqual(['-', 1, 0]);
  });

  it.each(ASKS)('%s, and the user goes on to another email with the mouse: no box, no words, and the keys are for that one', (_by, asks) => {
    const w = onTrip();
    asks(w);
    types(w, 'de', 10);
    click(w, w.gmail.doc.getElementById(HOST_ID)!.querySelector(`[${ROW}="${t(2)}"]`)!);
    w.sched.advance(2000);
    expect(now(w)).toBe('2 2 no box');
    key(w, 'e');
    w.sched.advance(20_000);
    expect(inbox(w)).toBe('6 5 4 3 1');
  });

  it('Reply is not found again in the email: nothing that was typed for it does anything, up to the first pause', () => {
    const w = onTrip();
    click(w, still(w)!.querySelector('.ams.bkH')!);
    w.gmail.replies.on = false;
    for (let i = 0; i < 40; i++) types(w, 'd', 100);
    expect([now(w), still(w)]).toEqual(['4 4 no box', null]);
    w.sched.advance(PAUSE_MS);
    key(w, 'e');
    w.sched.advance(20_000);
    expect(inbox(w)).toBe('6 5 3 2 1');
  });

  it('a click on Reply is still to be pressed: what is typed after a pause is for the box as well', () => {
    const w = onTrip();
    // (The picture stays as long as something is selected in it.)
    w.gmail.doc.getSelection()!.selectAllChildren(still(w)!.querySelector('div.a3s')!);
    click(w, still(w)!.querySelector('.ams.bkH')!);
    w.sched.advance(COMES_MS + PAUSE_MS);
    key(w, 'd');
    w.gmail.doc.getSelection()!.removeAllRanges();
    w.gmail.doc.dispatchEvent(new (w.gmail.doc.defaultView!.Event)('selectionchange') as unknown as Event);
    w.sched.advance(1000);
    expect(now(w)).toBe('4 4 d');
  });

  it('a click on something else there keeps no key: e archives', () => {
    const w = onTrip();
    click(w, still(w)!.querySelector('h2.hP')!);
    key(w, 'e');
    expect(num(w.app.core.view.open)).toBe('3');
  });
});

describe('before the window of a new message is there', () => {
  /** Our list is on show, with the cursor on 6, and a message takes Gmail so long. Its Compose button stands in its menu. */
  function writer(ms = 400, o: AppWorldOptions = {}, keys = true): AppWorld {
    const w = tab(o, keys);
    w.gmail.message.comes = ms;
    const button = w.gmail.doc.createElement('div');
    button.className = 'T-I T-I-KE L3';
    w.gmail.doc.body.append(button);
    w.sched.advance(500);
    return w;
  }
  const ours = (w: AppWorld): Element => w.gmail.doc.getElementById(PANEL_ID)!.shadowRoot!.querySelector('.compose')!;
  const ASKS: [string, (w: AppWorld) => void][] = [
    ['c', (w) => key(w, 'c')],
    ['our own Compose button', (w) => click(w, ours(w))],
    ["Gmail's Compose button", (w) => click(w, w.gmail.doc.querySelector('.T-I-KE')!)],
  ];
  /** Who the message goes to, where the caret is, and what was done to mail. */
  const written = (w: AppWorld): (string | boolean)[] => [w.gmail.message.to?.value ?? 'no window', w.gmail.doc.activeElement === w.gmail.message.to, did(w)];

  it.each(ASKS)('%s, and at once who it goes to: it stands there, in order, and nothing is done to mail', (_by, asks) => {
    const w = writer();
    asks(w);
    types(w, 'dexter#', 40);
    expect(written(w)).toEqual(['no window', false, '']);
    w.sched.advance(400);
    types(w, 'e');
    expect(written(w)).toEqual(['dexter#e', true, '']);
    w.sched.advance(20_000);
    expect([did(w), inbox(w), num(w.app.core.view.cursor), num(w.app.core.view.open)]).toEqual(['', '6 5 4 3 2 1', '6', '-']);
  });

  it.each(ASKS)('%s with an email up beside our list: the email stays, and so does its mail', (_by, asks) => {
    const w = writer();
    open(w, 4);
    asks(w);
    types(w, 'ed ru', 30);
    w.sched.advance(2000);
    expect([...written(w), num(w.app.core.view.open), w.gmail.replies.text]).toEqual(['ed ru', true, '', '4', null]);
  });

  it('while Gmail is away for what it is owed: the same', () => {
    const w = onTrip();
    w.gmail.message.comes = 600;
    const was = did(w);
    key(w, 'c');
    types(w, 'deed', 60);
    w.sched.advance(4000);
    expect([written(w).slice(0, 2), num(w.app.core.view.open)]).toEqual([['deed', true], '4']);
    // (What the trip was for waits until they are done with the message, as with a reply.)
    w.gmail.message.small(true);
    w.sched.advance(20_000);
    expect([w.gmail.message.to!.value, w.gmail.message.twice, inbox(w), w.app.core.failures()]).toEqual(['deed', [], '6 5 4 3 2 1', []]);
    expect(did(w).startsWith(was)).toBe(true);
    expect(did(w)).not.toContain('trash');
  });

  it('the keys were with the panel: d deletes no bundle', () => {
    const w = writer();
    key(w, 'ArrowLeft');
    expect(w.app.core.view.zone).toBe('panel');
    key(w, 'c');
    types(w, 'de', 40);
    w.sched.advance(400);
    expect(written(w)).toEqual(['de', true, '']);
  });

  it('the caret goes into the saved draft of an email meanwhile: what is typed is for the new message, and not in that', () => {
    const w = writer(400);
    w.gmail.replies.saved.set(t(4), 'half');
    w.app.core.open(t(4));
    for (let i = 0; i < 3000 && w.gmail.opened !== t(4); i++) w.sched.advance(1);
    key(w, 'c');
    types(w, 'ed', 20);
    w.gmail.replies.editor?.focus();
    w.sched.advance(2000);
    expect([w.gmail.replies.saved.get(t(4)), w.gmail.message.to?.value, did(w)]).toEqual(['half', 'ed', '']);
  });

  it('Escape is Escape, and a press of the mouse is what it is: from there on the keys are ours, and nothing typed before is in the window', () => {
    for (const goes of [(w: AppWorld) => key(w, 'Escape'), (w: AppWorld) => click(w, w.gmail.doc.getElementById(HOST_ID)!.querySelector(`[${ROW}="${t(4)}"]`)!)]) {
      const w = writer(1500);
      key(w, 'c');
      types(w, 'dd', 20);
      goes(w);
      w.sched.advance(300);
      key(w, 'j');
      expect([did(w), w.app.core.view.cursor === t(6)]).toEqual(['', false]);
      w.sched.advance(3000);
      expect(w.gmail.message.to!.value).toBe('');
    }
  });

  it('no window comes: the keys do nothing for some seconds, nor in the middle of a word, and are ours again after that', () => {
    const w = writer(Infinity);
    key(w, 'c');
    types(w, 'd'.repeat(50), 100);
    expect(did(w)).toBe('');
    w.sched.advance(PAUSE_MS);
    key(w, 'c');
    w.sched.advance(WINDOW_MS);
    key(w, 'e');
    w.sched.advance(3000);
    expect(did(w)).toBe('archive 6');
  });

  it("with Gmail's keys turned off c asks for nothing, and our own button does", () => {
    const w = writer(400, {}, false);
    expect(w.app.engine.keysOff()).toBe(true);
    key(w, 'c');
    key(w, 'j');
    expect(num(w.app.core.view.cursor)).toBe('5');
    click(w, ours(w));
    types(w, 'e');
    w.sched.advance(400);
    expect(written(w)).toEqual(['e', true, '']);
  });

  it('what is typed behind a Tab is for another box: it is not typed at who the message goes to, and does nothing to mail', () => {
    const w = writer();
    key(w, 'c');
    types(w, 'de');
    key(w, 'Tab');
    types(w, 'ed');
    w.sched.advance(400);
    expect(written(w)).toEqual(['de', true, '']);
  });

  it('letters that are put together as they are typed (Korean) are not typed for the user, and do nothing either', () => {
    const w = writer();
    key(w, 'c');
    key(w, 'ㅇ', 'KeyD');
    key(w, 'ㄷ', 'KeyE');
    w.sched.advance(400);
    expect(written(w)).toEqual(['', true, '']);
  });
});

describe("with Shift, which asks for a window of the browser's own", () => {
  const shift = (w: AppWorld, k: string): void => key(w, k.toUpperCase(), 'Key' + k.toUpperCase(), { shiftKey: true });
  it.each([['c'], ['r'], ['a'], ['f']])('%s: what is typed before it is in front does nothing to mail', (k) => {
    const w = tab();
    w.gmail.message.comes = 100;
    if (k !== 'c') open(w, 4);
    const { cursor, open: up } = w.app.core.view;
    shift(w, k);
    types(w, 'edj', 60);
    expect([did(w), w.app.core.view.cursor, w.app.core.view.open, w.gmail.message.to]).toEqual(['', cursor, up, null]);
    // The window is there, and has the keys. Back here they are ours at once.
    const win = w.gmail.doc.defaultView!;
    win.dispatchEvent(new win.Event('blur'));
    key(w, 'e');
    w.sched.advance(3000);
    expect(did(w)).toBe(k === 'c' ? 'archive 6' : 'archive 4');
  });
});

describe("before Gmail's search box has the caret", () => {
  const boxIs = (w: AppWorld): [string, boolean] => [w.gmail.search.input.value, w.gmail.doc.activeElement === w.gmail.search.input];

  it.each([0, 150])('/ and at once a few words, with the caret there %s ms later: they are in the box, and nothing is done to mail', (ms) => {
    for (const n of [null, 4]) {
      const w = tab();
      w.gmail.search.keyMs = ms;
      if (n) open(w, n);
      const { cursor, open: up } = w.app.core.view;
      key(w, '/');
      types(w, 'ed# x', 40);
      w.sched.advance(200);
      types(w, 'e');
      expect([boxIs(w), did(w), w.app.core.view.cursor, w.app.core.view.open]).toEqual([['ed# xe', true], '', cursor, up]);
    }
  });

  it('Escape, or no caret within a second, and the keys are ours', () => {
    const w = tab();
    key(w, '/');
    key(w, 'j');
    expect(num(w.app.core.view.cursor)).toBe('6');
    key(w, 'Escape');
    key(w, 'j');
    expect(num(w.app.core.view.cursor)).toBe('5');
    key(w, '/');
    w.sched.advance(SEARCH_MS);
    key(w, 'j');
    expect([num(w.app.core.view.cursor), boxIs(w), did(w)]).toEqual(['4', ['', false], '']);
  });
});

describe('where l does not open the label picker, for nobody has seen the row yet', () => {
  const picker = (w: AppWorld): HTMLElement | null => w.gmail.doc.getElementById(PICKER_ID);

  // (Before the first rows of a tab: lib/app/firstMoment.test.ts.)
  it('as the next bundle comes by itself after the last mail of one: the same', () => {
    const w = tab();
    w.app.core.show('label:Work');
    w.sched.advance(3000);
    for (let i = 0; i < 3; i++) {
      key(w, 'e');
      if (i < 2) w.sched.advance(400);
    }
    w.sched.advance(20);
    key(w, 'l');
    expect(picker(w)).toBe(null);
    types(w, 'e'.repeat(20), 60);
    w.sched.advance(5000);
    expect([w.app.core.view.key === 'label:Work', inbox(w)]).toEqual([false, '6 4 2']);
    key(w, 'l');
    expect(picker(w)).not.toBe(null);
    // (Open, it has every key from there on.)
    types(w, 'ed', 0);
    w.sched.advance(3000);
    expect([inbox(w), picker(w)?.isConnected]).toEqual(['6 4 2', true]);
  });
});

describe("before Gmail's menu Move to is there", () => {
  /** The row of 6 is ticked. */
  function ticked(): AppWorld {
    const w = tab();
    w.gmail.moves = true;
    key(w, 'x');
    w.sched.advance(500);
    expect(w.app.core.view.picked).toEqual([t(6)]);
    return w;
  }
  const box = (w: AppWorld): HTMLInputElement | null => w.gmail.doc.querySelector('body > .aX2[role="menu"] input');
  /** What stands in its box, whether that has the caret, what was done to mail, and what is ticked. */
  const now = (w: AppWorld): unknown[] => [box(w)?.value ?? 'no menu', !!box(w) && w.gmail.doc.activeElement === box(w), did(w), w.app.core.view.picked.map(num)];

  it('v, and at once the name of a label: it stands in the box of the menu, in order, whenever each letter was typed', () => {
    for (const ms of [0, 5, 12, 20, 40, 90]) {
      const w = ticked();
      key(w, 'v');
      types(w, 'wedd', ms);
      w.sched.advance(300);
      types(w, 'e');
      expect(now(w), `${ms}ms`).toEqual(['wedde', true, '', ['6']]);
      expect([num(w.app.core.view.cursor), w.gmail.doc.documentElement.hasAttribute(PLACING)]).toEqual(['6', false]);
    }
  });

  it('while Gmail is still at something else, for longer than a pause between two letters', () => {
    const w = tab();
    w.gmail.moves = true;
    w.gmail.noticeMs = [1500, 1500];
    key(w, 'e');
    w.sched.advance(50);
    key(w, 'x');
    key(w, 'v');
    types(w, 'de', 30);
    w.sched.advance(PAUSE_MS + 100);
    expect(w.app.engine.gmails.moveComes).toBe(true);
    w.sched.advance(4000);
    expect(now(w)).toEqual(['de', true, 'archive 6', ['5']]);
  });

  it('with the menu there and not yet seen, for it is still too wide: the letters keep their order, and call nothing off', () => {
    const w = ticked();
    const el = (w.gmail.doc.defaultView as unknown as { HTMLElement: { prototype: HTMLElement } }).HTMLElement.prototype;
    const was = el.getBoundingClientRect;
    el.getBoundingClientRect = function () {
      return this.matches('.aX2') ? ({ left: 0, top: 0, right: 1130, bottom: 160, width: 1130, height: 160 } as DOMRect) : was.call(this);
    };
    try {
      key(w, 'v');
      key(w, 'w');
      w.sched.advance(120);
      expect([w.gmail.doc.activeElement === box(w), w.gmail.doc.documentElement.hasAttribute(PLACING), box(w)!.value]).toEqual([true, true, '']);
      types(w, 'ed', 10);
      w.sched.advance(1000);
      expect([...now(w), w.gmail.doc.documentElement.hasAttribute(PLACING)]).toEqual(['wed', true, '', ['6'], false]);
    } finally {
      el.getBoundingClientRect = was;
    }
  });

  it('the letters up to Enter are in the box, and Enter takes no label nobody has seen lit', () => {
    const w = ticked();
    key(w, 'v');
    for (const k of ['w', 'o', 'Enter', 'e']) key(w, k);
    w.sched.advance(3000);
    expect(now(w)).toEqual(['wo', true, '', ['6']]);
  });

  it('Escape calls the menu off, and the keys are ours', () => {
    const w = ticked();
    key(w, 'v');
    // (Before it is up: it was there 10ms after the v.)
    types(w, 'wo', 2);
    expect(box(w)).toBe(null);
    key(w, 'Escape');
    key(w, 'j');
    w.sched.advance(4000);
    expect([box(w)?.closest<HTMLElement>('[role="menu"]')?.style.display ?? 'none', num(w.app.core.view.cursor), did(w), w.app.core.view.picked.map(num)]).toEqual(['none', '5', '', ['6']]);
  });

  it('with nothing ticked v asks for no menu, and every key is what it is', () => {
    const w = tab();
    w.gmail.moves = true;
    key(w, 'v');
    key(w, 'j');
    expect(num(w.app.core.view.cursor)).toBe('5');
  });
});
