/**
 * Letters typed in Gmail's search box stay there, and the caret with them
 * (searchBox.ts, caret.ts), whatever Gmail is sent to do, or does by itself,
 * just before, meanwhile or right after: on the whole of the new structure.
 * And from the first letter, or the click into the box, until the user leaves
 * it, Gmail goes nowhere behind our list.
 *
 * The caret comes there by the user's own hand here: the mouse goes down on the
 * box, and the browser puts it there. (It was only put there before. In the first
 * seconds of a tab a caret in that box with no press and no key behind it, right
 * after a key of our list, is one Gmail put there by itself: keysStay.ts.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import { mouseDown } from '../fakepage/userHand';
import { letGo, t, watchedTab } from '../fakepage/watchedTab';
import { mainView } from './dom';
import { WARY_MS } from './searchBox';

afterEach(letGo);

type Tab = ReturnType<typeof watchedTab>;
const box = (s: Tab): HTMLInputElement => s.gmail.search.input;
/** The browser puts a letter where the caret is. */
function letter(s: Tab, key: string): void {
  const view = s.doc.defaultView!;
  if (s.doc.activeElement !== box(s)) return;
  box(s).dispatchEvent(new view.KeyboardEvent('keydown', { key, bubbles: true }));
  box(s).value += key;
  box(s).dispatchEvent(new view.Event('input', { bubbles: true }));
}
/** The user clicks into the box and types, 80ms from letter to letter. */
function types(s: Tab, word = 'abcd'): void {
  mouseDown(box(s));
  box(s).focus();
  for (const key of word) {
    letter(s, key);
    s.pass(80);
  }
}
const stands = (s: Tab, where: string): void => expect([box(s).value, s.doc.activeElement === box(s)], where).toEqual(['abcd', true]);

describe("letters typed in Gmail's search box", () => {
  it.each([
    ['before a change by id is due', (s: Tab) => (types(s, ''), s.core.act({ type: 'archive' }))],
    ['during that trip', (s: Tab) => (s.key('e'), s.until(() => s.gmail.address.startsWith('all/')))],
    ['as Gmail comes back from it', (s: Tab) => (s.key('e'), s.until(() => s.gmail.address.startsWith('all/')), s.until(() => s.gmail.address === 'inbox'))],
    ['right after it', (s: Tab) => (s.key('e'), s.until(() => s.gmail.address.startsWith('all/')), s.until(() => s.gmail.address === 'inbox' && s.gmail.onShow === 'home'), s.pass(30))],
    ['as the inbox is refreshed', (s: Tab) => (s.w.app.engine.freshen(), s.pass(20))],
  ] as [string, (s: Tab) => unknown][])('%s: they stay, and so does the caret', (_, first) => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = watchedTab(seed, 0);
      s.to(4);
      first(s);
      types(s);
      s.pass(4000);
      stands(s, `seed ${seed}`);
    }
  });

  it("right after a click on Gmail's Inbox: Gmail empties its box half a second later, and gives the focus to its list", () => {
    for (const seed of [1, 2, 3]) {
      const s = watchedTab(seed, 0);
      s.gone = true;
      s.gmail.visit('sent');
      s.pass(1500);
      s.gmail.visit('inbox');
      s.pass(120);
      types(s);
      s.pass(100);
      s.gmail.search.write('');
      // (To a row of it, or to all of it: which was not seen.)
      const to = seed % 2 ? mainView(s.doc)! : s.gmail.homeRow(t(9))!;
      to.tabIndex = -1;
      to.focus();
      s.pass(200);
      stands(s, `seed ${seed}`);
      s.pass(WARY_MS + 1000);
      stands(s, `seed ${seed}, later`);
    }
  });

  it('with the caret there a change to mail of a further page waits, and is made once they have left the box', () => {
    const s = watchedTab(1, 0);
    s.to(4);
    s.key('e');
    types(s, 'ab');
    const from = s.gmail.address;
    // (On its way already, or not begun: from here on Gmail is sent out no more.)
    s.until(() => s.gmail.address === 'inbox');
    s.pass(8000, () => expect(s.gmail.address, from).toBe('inbox'));
    box(s).blur();
    s.pass(4000);
    expect([s.gmail.box.get(t(4))!.inbox, s.core.commands.open().length, box(s).value]).toEqual([false, 0, 'ab']);
  });
});
