/** The user's own hand in random use (randomHands.ts): it presses the Undo in Gmail's notice where that is in sight, and only there. */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { noticeUp } from '../engine/notice';
import { mail } from '../sim/world';
import { ownHand, type Fingers } from './randomHands';
import { pageStarted, type PageWorld } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
let w: PageWorld;
afterEach(() => w.dispose());

/** What the user pressed, as words. */
const pressed: string[] = [];
const fingers: Fingers = {
  mouse: (_page, el) => void pressed.push(el.id || el.className),
  key: (_page, name) => void pressed.push(name),
};
/** The hand does the first thing there is to do: the Undo comes before all. */
function hand(): string[] {
  pressed.length = 0;
  ownHand(w, false, () => 0, () => {}, fingers);
  return [...pressed];
}
/** The notice that is up comes to say this. */
function says(words: string): void {
  for (let i = 0; i < 8000 && !noticeUp(w.gmail.doc)?.words.includes(words); i++) w.sched.advance(1);
  expect(noticeUp(w.gmail.doc)?.words).toContain(words);
}

describe("the Undo in Gmail's notice, in random use", () => {
  it('is pressed for what the user did, and not for what was done behind our list, which they do not see', () => {
    // (With our screen: it says which changes no key was pressed for.) Three to a page. The mail that is unread is on the second: archived by its id it is read in Gmail, and made unread again.
    w = pageStarted([6, 5, 4, 3, 2, 1].map((n) => mail(t(n), [], { unread: n < 3 })), { page: 3, quirks: { bySelf: 0 }, screen: true });
    w.sched.advance(10_000);
    w.core.actOn([t(2)], { type: 'archive' });
    says('archived');
    expect(hand()).toEqual(['link_undo']);
    says('marked as unread');
    // (It is there, and out of sight.)
    expect(w.gmail.doc.querySelector('.b8.UC.bAp #link_undo')).not.toBeNull();
    expect(hand()).toEqual([]);
  });
});
