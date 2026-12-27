/**
 * z after something of the user's own that Gmail has a notice for, and that is
 * no change of ours: a draft discarded, a message sent, a filter made, mail
 * muted or moved by Gmail's menu. While Gmail's notice stands with its Undo, z
 * is for that, as in plain Gmail. Once it is gone (after some 10s) there is
 * nothing to be had for it: z is for the last change of ours then, and where
 * the user did something to mail it says that this one stays as it is.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { menuItem, readersButton } from '../fakepage/hands';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? 'none').replace('thread-f:', '');
const doc = (w: AppWorld): Document => w.gmail.doc;

let worlds: AppWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
  return new Promise((done) => setTimeout(done, 0));
});

function key(w: AppWorld, k: string): void {
  const win = doc(w).defaultView!;
  for (const type of ['keydown', 'keyup']) (doc(w).activeElement ?? doc(w).body).dispatchEvent(new win.KeyboardEvent(type, { key: k, code: 'Key' + k.toUpperCase(), bubbles: true, cancelable: true }) as unknown as Event);
}
/** The user presses this with the mouse. */
function mouse(w: AppWorld, el: Element | null | undefined): void {
  const win = doc(w).defaultView!;
  w.gmail.byUser(() => {
    for (const type of ['mousedown', 'mouseup', 'click']) if (el!.isConnected) el!.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true, detail: 1, composed: true }) as unknown as Event);
  });
}
/** Gmail says this, with an Undo that is for no mail. */
function says(w: AppWorld, words: string): void {
  (w.gmail as unknown as { note(words: string, undo: unknown): void }).note(words, { op: { type: 'archive' }, ids: [], ticked: false, undone: () => undone.push(words) });
}
/** What was taken back that is no mail. */
let undone: string[] = [];

/** The reading: the email that is up, with a reply Gmail has saved under it. */
function replied(w: AppWorld): void {
  key(w, 'r');
  w.sched.advance(200);
  const { editor } = w.gmail.replies;
  key(w, 'h');
  editor!.textContent = 'h';
  editor!.dispatchEvent(new (doc(w).defaultView!).Event('input', { bubbles: true }) as unknown as Event);
  w.sched.advance(6000);
  expect(w.gmail.replies.saved.get(t(5))).toBe('h');
}
const drafts = (w: AppWorld): string => (w.gmail.replies.saved.has(t(5)) ? 'the draft is there' : 'no draft');

/** What the user does at the email that is up, and what is to be seen once it is taken back. */
const NO_MAIL: [string, (w: AppWorld) => void, (w: AppWorld) => string, string][] = [
  ['the draft of a reply is discarded', (w) => (replied(w), mouse(w, doc(w).querySelector('.M9 .oh.J-Z-I'))), drafts, 'the draft is there'],
  ['a message is sent', (w) => says(w, 'Message sent.'), () => undone.join(), 'Message sent.'],
  ['a filter is made', (w) => says(w, 'Your filter was created.'), () => undone.join(), 'Your filter was created.'],
];
const MAIL: [string, (w: AppWorld) => void][] = [
  ['Mute', (w) => (mouse(w, readersButton(w.gmail, 'More')), w.sched.advance(300), mouse(w, menuItem(w.gmail, 'Mute')))],
  ['Move to', (w) => (mouse(w, readersButton(w.gmail, 'Move to')), w.sched.advance(300), mouse(w, menuItem(w.gmail, 'A')))],
];

/** An inbox of six, of which the user archived these with our key, one after the other, and then opened the fifth. */
function up(split: boolean, before: number[]): AppWorld {
  undone = [];
  const w = appWorld([6, 5, 4, 3, 2, 1].map((n) => mail(t(n), ['A'], { unread: false })), { split, quirks: { bySelf: 0 } });
  worlds.push(w);
  w.gmail.keys = true;
  w.gmail.replies.on = true;
  w.sched.advance(10_000);
  for (const n of before) {
    w.app.core.view.cursor = t(n);
    key(w, 'e');
    w.sched.advance(2000);
  }
  w.app.core.open(t(5));
  w.sched.advance(4000);
  expect([num(w.gmail.opened), out(w)]).toEqual(['5', before.join()]);
  return w;
}
/** The mail that is out of the inbox in Gmail. */
const out = (w: AppWorld): string => [...w.gmail.box.values()].filter((f) => !f.inbox).map((f) => num(f.id)).sort().reverse().join();
/** And in our list. */
const ours = (w: AppWorld): string => [6, 5, 4, 3, 2, 1].filter((n) => !w.app.core.facts(t(n))!.inbox).join();
const words = (w: AppWorld): string => w.app.notice.told.map((x) => x.words).join();
const undoUp = (w: AppWorld): boolean => !!doc(w).querySelector('.b8.UC.bAp #link_undo');
const all = (before: number[]): string => [...before].sort().reverse().join();

/** z, and what has come of it a while later, in our list at once. */
function z(w: AppWorld, now: string): void {
  key(w, 'z');
  expect(ours(w)).toBe(now);
  w.sched.advance(3000);
}
/** With the email closed Gmail is told whatever is still to be told. */
function told(w: AppWorld): void {
  key(w, 'u');
  w.sched.advance(20_000);
}

describe.each([false, true])('beside our list: %s', (split) => {
  describe.each([[[1]], [[2, 1]]])('after %j were archived', (before) => {
    it.each(NO_MAIL)('%s: z is for that while its notice stands', (_what, does, seen, back) => {
      for (const ms of [200, 3000, 7000]) {
        const w = up(split, before);
        does(w);
        w.sched.advance(ms);
        expect([undoUp(w), seen(w) === back]).toEqual([true, false]);
        z(w, all(before));
        expect([seen(w), words(w)], `${ms}`).toEqual([back, '']);
        const left = [...before];
        while (left.pop()) z(w, all(left));
        told(w);
        expect([out(w), ours(w), words(w)], `${ms}`).toEqual(['', '', '']);
      }
    });

    it.each(NO_MAIL)('%s: z is for our last change once the notice is gone', (_what, does, seen, back) => {
      for (const ms of [12_000, 40_000]) {
        const w = up(split, before);
        does(w);
        w.sched.advance(ms);
        expect(undoUp(w)).toBe(false);
        const left = [...before];
        while (left.pop()) z(w, all(left));
        told(w);
        expect([out(w), ours(w), words(w), seen(w) === back], `${ms}`).toEqual(['', '', '', false]);
      }
    });

    it('Gmail says something with no Undo in it (a draft is saved): z is for our last change at any time', () => {
      for (const ms of [200, 3000, 12_000, 40_000]) {
        const w = up(split, before);
        (w.gmail as unknown as { note(words: string, undo: null): void }).note('Draft saved', null);
        w.sched.advance(ms);
        const left = [...before];
        while (left.pop()) z(w, all(left));
        told(w);
        expect([out(w), ours(w), words(w)], `${ms}`).toEqual(['', '', '']);
      }
    });

    it('a draft is discarded, and mail archived right after it: each z is for mail, the last one first', () => {
      for (const ms of [200, 3000, 12_000]) {
        const w = up(split, before);
        NO_MAIL[0]![1](w);
        w.sched.advance(ms);
        key(w, 'e');
        w.sched.advance(3000);
        const left = [...before, 5];
        expect(ours(w), `${ms}`).toBe(all(left));
        while (left.pop()) z(w, all(left));
        told(w);
        expect([out(w), ours(w), words(w), drafts(w)], `${ms}`).toEqual(['', '', '', 'no draft']);
      }
    });

    it('z in the very moment the notice goes: it is for our last change, or it says so', () => {
      for (const late of [0, 1, 5]) {
        const w = up(split, before);
        NO_MAIL[0]![1](w);
        w.sched.advance(200);
        while (undoUp(w)) w.sched.advance(1);
        w.sched.advance(late);
        z(w, all(before.slice(0, -1)));
        expect(words(w), `${late}`).toBe('');
      }
    });

    it.each(MAIL)('%s: z is for that while its notice stands, and after that it says that it cannot be taken back', (_what, does) => {
      for (const ms of [200, 3000, 12_000, 40_000]) {
        const w = up(split, before);
        does(w);
        w.sched.advance(ms);
        const stands = ms < 10_000;
        expect([undoUp(w), ours(w)]).toEqual([stands || (ms === 200 && undoUp(w)), all([5, ...before])]);
        z(w, all(stands ? before : [5, ...before]));
        expect(words(w), `${ms}`).toBe(stands ? '' : "Couldn't undo.");
        const left = [...before];
        while (left.pop()) z(w, all(stands ? left : [5, ...left]));
        told(w);
        expect([out(w), ours(w)], `${ms}`).toEqual(stands ? ['', ''] : ['5', '5']);
      }
    });
  });
});
