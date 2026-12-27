/**
 * What is typed right behind the click on Reply, or r, before the box of the
 * reply is there (replyKeys.ts): it is for the box, and no key of ours.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID } from '../engine/column';
import { STILL_ID } from '../engine/emailStill';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';
import { COMES_MS, PAUSE_MS } from './replyKeys';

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
  if (goes[0] && at === w.gmail.replies.editor && k.length === 1) doc.execCommand('insertText', false, k);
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
