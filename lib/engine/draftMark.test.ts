/**
 * The mark of a draft on our row, as drafts come and go in the email that is
 * up (draftMark.ts). Gmail's page draws the row of the list it keeps with it,
 * and does not draw it anew by itself (lib/fakepage/replyBox.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';
import { HOST_ID } from './column';
import { undoLink } from './dom';

const t = (n: number): ThreadId => 'thread-f:' + n;
const doc = (w: AppWorld): Document => w.gmail.doc;
const worlds: AppWorld[] = [];
/** An inbox of four, at rest. `drafts`: the mail that has one from before. */
function up(drafts: number[] = [], o: AppWorldOptions = {}): AppWorld {
  const w = appWorld([4, 3, 2, 1].map((n) => mail(t(n), ['Work'], { senders: ['Someone', 'Other'] })), {
    ...o,
    quirks: { bySelf: 0 },
  });
  worlds.push(w);
  w.gmail.replies.on = true;
  for (const n of drafts) w.gmail.replies.saved.set(t(n), 'words');
  w.sched.advance(10_000);
  return w;
}
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
  return new Promise<void>((done) => setTimeout(done, 0));
});

/** What our row and Gmail's say among the names. */
const names = (row: Element): string => row.querySelector('.yW')!.textContent!;
const ours = (w: AppWorld, n: number): string => names(doc(w).getElementById(HOST_ID)!.querySelector(`[${ROW}="${t(n)}"]`)!);
const gmails = (w: AppWorld, n: number): string => names(w.gmail.homeRow(t(n))!);
const PLAIN = 'Someone, Other';
const DRAFT = 'Someone, Other, Draft';

function key(w: AppWorld, k: string): void {
  const win = doc(w).defaultView!;
  for (const type of ['keydown', 'keypress', 'keyup']) (doc(w).activeElement ?? doc(w).body).dispatchEvent(new win.KeyboardEvent(type, { key: k, code: 'Key' + k.toUpperCase(), keyCode: type === 'keypress' ? k.charCodeAt(0) : k.toUpperCase().charCodeAt(0), bubbles: true, cancelable: true }) as unknown as Event);
}
function press(w: AppWorld, el: Element): void {
  const win = doc(w).defaultView!;
  for (const type of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event);
}
function open(w: AppWorld, n: number): void {
  w.app.core.open(t(n));
  w.sched.advance(3000);
}
/** The user writes a reply under the email that is up. */
function write(w: AppWorld, text = 'words'): void {
  key(w, 'r');
  w.sched.advance(200);
  const editor = w.gmail.replies.editor!;
  for (const c of text) {
    key(w, c);
    editor.textContent += c;
    editor.dispatchEvent(new (doc(w).defaultView!.Event)('input', { bubbles: true }) as unknown as Event);
    w.sched.advance(50);
  }
  editor.blur();
}
const discard = (w: AppWorld): void => press(w, doc(w).querySelector('.M9 .oh.J-Z-I')!);

describe('the mark of a draft on our row', () => {
  it('goes as the draft is thrown away in the open email, though the row Gmail keeps still has it', () => {
    for (const split of [false, true]) {
      const w = up([3], { split });
      expect([ours(w, 3), ours(w, 4)]).toEqual([DRAFT, PLAIN]);
      open(w, 3);
      discard(w);
      w.sched.advance(200);
      expect(gmails(w, 3)).toBe(DRAFT);
      expect(ours(w, 3)).toBe(PLAIN);
      w.app.core.close();
      w.sched.advance(3000);
      expect([ours(w, 3), ours(w, 4), w.gmail.did]).toEqual([PLAIN, PLAIN, []]);
    }
  });

  it("comes back with Gmail's Undo for it: a click on that, or Gmail's key", () => {
    for (const how of ['click', 'z']) {
      const w = up([3], { split: true });
      w.gmail.keys = true;
      open(w, 3);
      discard(w);
      w.sched.advance(1500);
      expect(ours(w, 3), how).toBe(PLAIN);
      if (how === 'click') press(w, undoLink(doc(w))!);
      else key(w, 'z');
      w.sched.advance(300);
      expect([ours(w, 3), w.gmail.replies.saved.get(t(3))], how).toEqual([DRAFT, 'words']);
    }
  });

  it("an Undo of Gmail's that is for something else brings no mark", () => {
    const w = up([3], { split: true });
    open(w, 3);
    discard(w);
    w.sched.advance(1500);
    key(w, 'e');
    w.sched.advance(3000);
    key(w, 'z');
    w.sched.advance(5000);
    expect([ours(w, 3), w.gmail.replies.saved.has(t(3))]).toEqual([PLAIN, false]);
  });

  it("nor does the Undo of a change that Gmail told of right after its notice for the draft", () => {
    const w = up([3], { split: true });
    w.gmail.keys = true;
    open(w, 3);
    discard(w);
    while (!undoLink(doc(w))) w.sched.advance(1);
    w.sched.advance(50);
    // (What Gmail says of a change made in another tab, or by another of its ways, which took less time than one of ours.)
    (w.gmail as unknown as { note(words: string, undo: object): void }).note('Conversation archived.', { op: { type: 'archive' }, ids: [], ticked: false });
    w.sched.advance(1000);
    press(w, undoLink(doc(w))!);
    w.sched.advance(3000);
    expect([ours(w, 3), w.gmail.replies.saved.has(t(3))]).toEqual([PLAIN, false]);
  });

  it('comes as a reply is saved for the first time, and goes with that one again', () => {
    const w = up([], { split: true });
    open(w, 3);
    write(w);
    w.sched.advance(1000);
    expect(ours(w, 3)).toBe(PLAIN);
    w.sched.advance(4000);
    expect([ours(w, 3), gmails(w, 3), ours(w, 4)]).toEqual([DRAFT, PLAIN, PLAIN]);
    discard(w);
    w.sched.advance(300);
    expect(ours(w, 3)).toBe(PLAIN);
  });

  it('stays with a box that is not thrown away, and where the email is left right after the press', () => {
    const w = up([3]);
    open(w, 3);
    w.app.core.close();
    w.sched.advance(3000);
    expect([ours(w, 3), w.gmail.replies.saved.has(t(3))]).toEqual([DRAFT, true]);
  });

  it("is Gmail's to say again once it has drawn the names anew", () => {
    const w = up([3], { split: true });
    open(w, 3);
    discard(w);
    w.sched.advance(300);
    expect(ours(w, 3)).toBe(PLAIN);
    w.app.core.close();
    w.sched.advance(2000);
    // Another draft is written there from somewhere else, a mail comes in with it: the names are other ones.
    w.gmail.homeRow(t(3))!.querySelector('.bA4')!.insertAdjacentHTML('beforeend', ', <span class="yP" email="someone@example.com">Third</span>, <span class="boq">Draft</span>');
    w.gmail.reword(t(3), 'more');
    w.sched.advance(3000);
    expect([gmails(w, 3), ours(w, 3)]).toEqual(['Someone, Other, Third, Draft', 'Someone, Other, Third, Draft']);
  });
});
