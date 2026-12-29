/**
 * An email is open in the pane of Gmail's split layout as bundles are switched
 * on: it is closed before our list stands in front of it, and nothing that is
 * written under it is lost by that (lib/engine/theirPane.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { STAGE } from '../engine/column';
import { DISCARD } from '../engine/draft';
import { pick, pressKey } from '../engine/press';
import { switchWorld, type SwitchWorld } from '../fakepage/switchWorld';
import type { TestPage } from '../fakepage/testPage';
import { mail } from '../sim/world';
import { ON_KEY } from './onOff';

const t = (n: number): ThreadId => 'thread-f:' + n;
const IT = t(6);

let w: SwitchWorld;
afterEach(() => w.dispose());

/** Bundles are off, and the email is up in the pane beside the inbox. */
function reading(first: (gmail: TestPage) => void = () => {}): void {
  w = switchWorld([8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n))), { split: true, off: true, first: (gmail) => (Object.assign(gmail, { keys: true }), (gmail.paneAgain.on = gmail.replies.on = true), first(gmail)) });
  w.sched.advance(8000);
  w.gmail.doc.querySelector(`[data-thread-id="#${IT}"]`)!.dispatchEvent(new (w.gmail.doc.defaultView!.MouseEvent)('click', { bubbles: true }));
  w.sched.advance(3000);
  expect(pane()).toBe(IT);
}
const pane = (): string | null => w.gmail.doc.querySelector('div[role="main"] .Nu.S3 h2.hP')?.getAttribute('data-thread-perm-id') ?? null;
const stage = (): string | null => w.gmail.doc.documentElement.getAttribute(STAGE);
/** Bundles are switched on, or off, and so long passes. */
const turn = (on: boolean, ms: number): void => {
  w.kept.set(ON_KEY, on);
  w.sched.advance(ms);
};
/** The user asks for a reply, and types this in its box. */
const reply = (): void => {
  pressKey(w.gmail.doc, 'r');
  w.sched.advance(300);
};
function type(text: string): void {
  const editor = w.gmail.replies.editor!;
  const { KeyboardEvent, Event } = w.gmail.doc.defaultView!;
  editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
  editor.textContent = text;
  editor.dispatchEvent(new Event('input', { bubbles: true }));
}
/** What became of what was written: with Gmail, lost, thrown away, and the empty windows that came of it. */
const became = (): unknown[] => [w.gmail.replies.saved.get(IT), w.gmail.replies.lost, w.gmail.replies.discarded, w.gmail.replies.blank];
/** Nothing of ours is there, and the email is up with this in its box. */
const stands = (text: string): void => expect([w.tab.app, stage(), pane(), w.gmail.replies.text]).toEqual([null, null, IT, text]);
const came = (): void => expect([stage(), pane()]).toEqual(['list', null]);

describe('what is written under it', () => {
  it('was typed just now: our list comes once Gmail has saved it', () => {
    reading();
    reply();
    type('one two');
    w.sched.advance(500);
    turn(true, 1500);
    stands('one two');
    w.sched.advance(8000);
    came();
    expect(became()).toEqual(['one two', [], [], 0]);
  });

  it('was saved a while ago: our list comes a moment later', () => {
    reading();
    reply();
    type('one two');
    w.sched.advance(10_000);
    turn(true, 8000);
    came();
    expect(became()).toEqual(['one two', [], [], 0]);
  });

  it('goes on being written after the switch was turned in another tab: all of it is saved first', () => {
    reading();
    reply();
    type('one');
    turn(true, 1000);
    for (const text of ['one two', 'one two three', 'one two three four']) {
      type(text);
      w.sched.advance(1500);
      stands(text);
    }
    w.sched.advance(10_000);
    came();
    expect(became()).toEqual(['one two three four', [], [], 0]);
  });

  it('is never saved: the email stays with it, for as long as its box is there', () => {
    reading((gmail) => (gmail.replies.online = false));
    reply();
    type('one two');
    turn(true, 60_000);
    stands('one two');
    expect(became()).toEqual([undefined, [], [], 0]);
    pick(w.gmail.replies.editor!.closest('.M9')!.querySelector(DISCARD)!);
    w.sched.advance(8000);
    came();
  });

  it('is nothing yet, in a new box: that goes, our list comes, and no empty window does', () => {
    reading((gmail) => (gmail.replies.online = false));
    reply();
    turn(true, 8000);
    came();
    expect(became()).toEqual([undefined, [], [{ id: IT, text: '' }], 0]);
  });

  /** A file is dropped on the box, or one more is put to those it goes to. */
  const puts = {
    'a file': (box: Element) => box.dispatchEvent(Object.assign(new (w.gmail.doc.defaultView!.Event)('drop', { bubbles: true }), { dataTransfer: { files: [{}] } })),
    'one more it goes to': (box: Element) => box.querySelector('.agP')!.dispatchEvent(new (w.gmail.doc.defaultView!.Event)('input', { bubbles: true })),
  };
  it.each(Object.entries(puts))('is no word, but %s: Gmail saves that first, and nothing is thrown away', (_what, put) => {
    reading();
    reply();
    put(w.gmail.replies.editor!.closest('.M9')!);
    turn(true, 10_000);
    came();
    expect(became()).toEqual(['', [], [], 0]);
  });

  it.each(['one two', ''])('is a draft from before, with "%s" in it, that came up with its email: our list comes, and the draft is kept', (text) => {
    reading((gmail) => gmail.replies.saved.set(IT, text));
    expect(w.gmail.replies.text).toBe(text);
    turn(true, 8000);
    came();
    expect(became()).toEqual([text, [], [], 0]);
  });

  it('is waited for, and bundles are switched off again: the email is as it was, and stays', () => {
    reading();
    reply();
    type('one two');
    turn(true, 1000);
    turn(false, 20_000);
    stands('one two');
    expect(became()).toEqual(['one two', [], [], 0]);
    // Nothing of ours has a hand in it any more: Gmail leaves the focus on the box after an Escape, and there it stays.
    w.gmail.replies.lingers = true;
    const editor = w.gmail.replies.editor!;
    editor.focus();
    editor.dispatchEvent(new (w.gmail.doc.defaultView!.KeyboardEvent)('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    w.sched.advance(1000);
    expect(w.gmail.doc.activeElement).toBe(editor.closest('.M9'));
  });
});

it('switched off again, Gmail has its inbox on show with no email beside it, and its Refresh, and opens none', () => {
  reading();
  turn(true, 8000);
  came();
  turn(false, 10_000);
  const refresh = w.gmail.doc.querySelector('div[role="main"] [act="20"]')!.closest<HTMLElement>('.G-Ni')!;
  expect([w.tab.app, stage(), pane(), w.gmail.address, refresh.style.display]).toEqual([null, null, null, 'inbox', '']);
  expect([w.gmail.paneAgain.opened, w.gmail.did]).toEqual([[], []]);
});

it("where Gmail's keys are turned off it stays in the pane, and our list comes all the same", () => {
  reading((gmail) => (gmail.keys = false));
  turn(true, 8000);
  expect([stage(), pane()]).toEqual(['list', IT]);
});

it("an email in the pane of another list of Gmail's stays: ours does not stand in front of that", () => {
  reading();
  w.gmail.visit('sent');
  w.sched.advance(3000);
  const open = (): string | null => w.gmail.doc.querySelector('div[role="main"] .Nu.S3 h2.hP')?.getAttribute('data-thread-perm-id') ?? null;
  w.gmail.doc.querySelector('div[role="main"] tr.zA [data-thread-id]')?.dispatchEvent(new (w.gmail.doc.defaultView!.MouseEvent)('click', { bubbles: true }));
  w.sched.advance(3000);
  const id = open();
  expect(id).not.toBe(null);
  turn(true, 5000);
  expect([stage(), open()]).toEqual(['native', id]);
});
