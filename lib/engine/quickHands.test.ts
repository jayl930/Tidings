/**
 * Two or three changes the user makes with Gmail's own buttons and menus
 * within a moment, and z right behind them. Gmail has one notice for two
 * labels 23ms apart (live round 26), and nothing tells the user why the
 * first z should take four seconds.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { headStars, mainView } from './dom';
import { readersButton } from '../fakepage/hands';
import { pageStarted, type PageWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
const t = (n: number): ThreadId => 'thread-f:' + n;
const mails = (): Facts[] => [mail(t(5), ['B', 'C', 'D'], { unread: false }), ...[4, 3, 2, 1].map((n) => mail(t(n), ['A'], { unread: false }))];

let w: PageWorld;
afterEach(() => w.dispose());

/** The user presses this with the mouse. At this point: a press where the last one was does nothing in a menu. */
function byMouse(el: Element | null | undefined, y = 0): void {
  if (!el) throw new Error('there is nothing to press');
  const { MouseEvent } = w.gmail.doc.defaultView as unknown as { MouseEvent: typeof globalThis.MouseEvent };
  w.gmail.byUser(() => {
    for (const type of ['mousedown', 'mouseup', 'click']) if (el.isConnected) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: y, clientY: y }));
  });
}
const press = (act: string): void => byMouse(readersButton(w.gmail, act));
function label(name: string): void {
  const item = (): Element | undefined => [...w.gmail.doc.querySelectorAll('.J-LC')].find((e) => e.getAttribute('title') === name && e.closest<HTMLElement>('[role="menu"]')!.style.display !== 'none');
  press('Labels');
  until(() => !!item() && w.gmail.doc.querySelector('.mw')?.getAttribute('aria-expanded') !== 'false');
  byMouse(item(), 60);
}
const star = (): void => byMouse(headStars(mainView(w.gmail.doc)!)[0]);
/** How long it took, ms. */
function until(so: () => boolean, ms = 6000): number {
  for (let n = 0; ; n++) {
    if (so()) return n;
    if (n > ms) return n;
    w.sched.advance(1);
  }
}
const box = (): Facts => w.gmail.box.get(t(4))!;
const labels = (): string => box().labels.join(' ');
/** Email 4 is up, for a while, with the times of real Gmail (after a label its notice comes within 36 to 120ms, and the chip at the subject within 24 to 44: live round 14 and December 24). */
function reading(seed: number, noNotice = 0): void {
  w = pageStarted(mails(), { seed, quirks: { noNotice } });
  w.gmail.noticeMs = [36, 120];
  w.gmail.chipMs = [24, 44];
  w.core.goes = () => 'list';
  w.core.open(t(4));
  until(() => w.gmail.opened === t(4));
  w.sched.advance(4000);
}

const DOES: Record<string, () => void> = { B: () => label('B'), C: () => label('C'), D: () => label('D'), star, archive: () => press('7'), unread: () => press('2'), spam: () => press('9') };
const state = (): string => {
  const f = box();
  return [f.labels.join(''), f.starred && 'starred', !f.inbox && 'out', f.unread && 'unread'].filter(Boolean).join(' ');
};
/** They do all of `what` as fast as it goes, and z for each `wait` ms after that. How long the slowest z took to be done in Gmail. */
function backAgain(what: string, wait: number, say: string): number {
  const was: string[] = [];
  for (const k of what.split(' ')) {
    was.push(state());
    DOES[k]!();
  }
  w.sched.advance(wait);
  let slowest = 0;
  for (const back of was.reverse()) {
    w.core.undo();
    slowest = Math.max(slowest, until(() => state() === back));
    expect(state(), say).toBe(back);
  }
  w.sched.advance(12_000);
  const f = w.core.facts(t(4))!;
  expect([state(), f.labels.join(''), f.starred, f.inbox, f.unread, w.core.commands.failures], say).toEqual(['A', 'A', false, true, false, []]);
  return slowest;
}

describe('several changes with Gmail\'s own buttons within a moment, and a z for each', () => {
  it.each([
    // (By our own label picker it takes 45 to 108ms, live round 26. Here Gmail's label menu may come later than there.)
    ['B C', 400],
    ['B C D', 400],
    ['star B', 1000],
    ['B star', 1000],
    // (Archived mail is brought back by its address where nobody can say whose notice it was.
    // And after that our own Move to Inbox has a notice that could still be a late one for the archive: it proves nothing,
    // and the label waits until something else shows that the mail is back.)
    ['B archive', 3500],
    ['B C archive', 3500],
    ['star B archive', 3500],
    ['B unread', 2000],
  ])('%s: each z takes back the last one, and none waits for a notice that never comes', (what, most) => {
    for (const seed of SEEDS) {
      for (const wait of [0, 100, 300]) {
        reading(seed);
        const say = `seed ${seed}, z after ${wait} ms`;
        expect(backAgain(what, wait, say), say).toBeLessThan(most);
        w.dispose();
      }
    }
  });

  it('Archive, and z in that very moment, before any timer has run: it is about the archive, and not about an older change', () => {
    reading(1);
    w.core.actOn([t(4)], { type: 'label', label: 'C', on: true });
    w.sched.advance(8000);
    expect(state()).toBe('AC');
    press('7');
    w.core.undo();
    w.sched.advance(12_000);
    expect([state(), w.core.commands.failures]).toEqual(['AC', []]);
  });

  it('B, and Report spam, each with its notice: the second one is for the spam, and z has Gmail take that back', () => {
    let both = 0;
    for (const seed of SEEDS) {
      reading(seed);
      const before = w.gmail.noticesShown;
      label('B');
      press('9');
      w.sched.advance(400);
      const two = w.gmail.noticesShown - before === 2;
      if (two) {
        both++;
        w.core.undo();
        until(() => state() === 'AB');
        expect([state(), w.core.commands.failures], `seed ${seed}`).toEqual(['AB', []]);
      }
      w.dispose();
    }
    expect(both).toBeGreaterThan(2);
  });

  it('B and Archive with a slow Gmail, and e on the next mail: the Undo that comes late for their archive is not taken for the one of ours', () => {
    let late = 0;
    const out = (n: number): boolean => !w.gmail.box.get(t(n))!.inbox;
    for (const seed of SEEDS) {
      reading(seed);
      const before = w.gmail.noticesShown;
      label('B');
      w.gmail.noticeMs = [1500, 1500];
      press('7');
      w.sched.advance(300);
      // (B has its own, which could be for either: only then is the other one waited for no longer than that.)
      const one = w.gmail.noticesShown - before === 1;
      w.core.actOn([t(3)], { type: 'archive' });
      until(() => out(3));
      if (one && w.gmail.noticesShown - before === 1) {
        until(() => w.gmail.noticesShown - before === 2);
        w.sched.advance(20);
        late++;
        w.core.undo();
        until(() => !out(3));
        w.sched.advance(12_000);
        expect([seed, out(3), out(4), labels(), w.core.commands.failures]).toEqual([seed, false, true, 'A B', []]);
      }
      w.dispose();
    }
    expect(late).toBeGreaterThan(2);
  });
});
