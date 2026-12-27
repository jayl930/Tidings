/**
 * The email a tab was opened on, in the moment in which Gmail is at its list
 * for it (lib/engine/arrival.ts): a picture of it stands in its place from the
 * moment Gmail had it up (lib/engine/firstEmail.ts), and what is pressed on it
 * is done to it (lib/screen/shownKeys.ts). In a browser that had a tab before,
 * for until then nobody knows how the first moment is to look.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID, STAGE } from '../engine/column';
import { STILL_ID } from '../engine/emailStill';
import { TEXT_MS } from '../engine/textStands';
import { legacyOf } from '../fakepage/page';
import { SECOND_MS, switchWorld, type SwitchWorld } from '../fakepage/switchWorld';
import { ACCOUNT } from '../fakepage/world';
import { mail } from '../sim/world';
import { firstLooks, type FirstLooks } from './firstLook';

const t = (n: number): ThreadId => 'thread-f:' + n;
const MAILS: Facts[] = [mail(t(9), [], { inbox: false }), ...[5, 4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? [] : ['Work'], { unread: true }))];

let w: SwitchWorld;
afterEach(() => w.dispose());

const num = (id: string | null): string => (id ?? 'none').replace('thread-f:', '');
const still = (): HTMLElement | null => w.gmail.doc.getElementById(STILL_ID);
/** Which email is in sight, and whether that is Gmail's reader or the picture of it. */
function sight(): string {
  const stage = w.gmail.doc.documentElement.getAttribute(STAGE);
  if (still()) return `picture of ${still()!.querySelector('h2.hP')!.textContent}`;
  if (stage === 'list' || stage === 'list-split') return 'our list';
  if (stage === 'boot') return 'nothing';
  return w.gmail.onShow === 'reader' ? `email ${num(w.gmail.opened)}` : 'something else';
}
const title = (n: number): string => `picture of ${w.gmail.box.get(t(n))!.subject}`;
/** How the screen stood, as that tab has it noted down for the next one. */
const noted = ({ site }: SwitchWorld): FirstLooks => firstLooks(() => ({ getItem: (key) => site.get(key) ?? null, setItem: (key, value) => void site.set(key, value) }));
function tab(n: number, split: boolean, foot?: number): void {
  const before = switchWorld(MAILS, { split });
  before.sched.advance(15_000);
  if (foot !== undefined) noted(before).keep({ ...noted(before).read()!, foot });
  before.dispose();
  w = switchWorld(MAILS, { split, beside: before, at: 'inbox/' + legacyOf(t(n)) });
  w.sched.after(SECOND_MS + 100, () => w.gmail.signIn(ACCOUNT));
}
/** On to the moment the picture is there. */
function pictured(): void {
  for (let ms = 0; ms < 10_000 && !still(); ms++) w.sched.advance(1);
  expect(still()).not.toBeNull();
}
function press(...keys: string[]): void {
  const { doc } = w.gmail;
  for (const key of keys)
    for (const type of ['keydown', 'keyup']) (doc.body ?? doc.documentElement).dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key, code: key, bubbles: true, cancelable: true }) as unknown as Event);
}
const view = (): string => `reads ${num(w.app.core.view.open)}, cursor ${num(w.app.core.view.cursor)}`;
const inbox = (n: number): boolean => w.gmail.box.get(t(n))!.inbox;

describe.each([
  ['alone on show', false],
  ['in the split layout', true],
])('the email a tab was opened on, %s', (_, split) => {
  it('is seen from the moment Gmail has it up, with nothing in between until it is there itself', () => {
    tab(3, split);
    const seen: string[] = [];
    let up = 0;
    for (let ms = 0; ms < 8_000; ms++) {
      w.sched.advance(1);
      if (!up && w.gmail.onShow === 'reader') up = ms;
      const now = sight();
      if (now === seen.at(-1)) continue;
      // (There is no layout here: nothing tells that its text has come to its place.)
      if (now.startsWith('picture')) expect(ms - up).toBeLessThan(TEXT_MS + 30);
      seen.push(now);
    }
    expect(seen).toEqual(['nothing', title(3), 'email 3']);
    expect([view(), still()]).toEqual(['reads 3, cursor 3', null]);
  });

  it('is seen with its text in its place: Gmail has it 88px too high for a moment (lib/engine/textStands.ts)', () => {
    tab(3, split);
    const proto = w.gmail.doc.defaultView!.HTMLElement.prototype as unknown as HTMLElement;
    const own = proto.getBoundingClientRect;
    let top = 112;
    proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
      return this.matches('div.a3s') ? ({ top, bottom: top + 800 } as DOMRect) : own.call(this);
    };
    try {
      while (w.gmail.onShow !== 'reader') w.sched.advance(1);
      w.sched.advance(90);
      expect([sight(), w.app.engine.arriving]).toEqual(['nothing', 'due']);
      top = 200;
      w.sched.advance(16);
      expect(sight()).toBe(title(3));
    } finally {
      proto.getBoundingClientRect = own;
    }
  });

  it('has its text where the email has it, also where what stands above that is nothing a copy can have (lib/engine/firstEmail.ts)', () => {
    tab(3, split);
    const proto = w.gmail.doc.defaultView!.HTMLElement.prototype as unknown as HTMLElement;
    const own = proto.getBoundingClientRect;
    proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
      const top = this.closest('#' + STILL_ID) ? 112 + parseFloat((this.previousElementSibling as HTMLElement | null)?.style.height || '0') : 200;
      return this.matches('div.a3s') ? ({ top, bottom: top + 800 } as DOMRect) : own.call(this);
    };
    try {
      pictured();
      expect(still()!.querySelector('div.a3s')!.getBoundingClientRect().top).toBe(200);
    } finally {
      proto.getBoundingClientRect = own;
    }
  });

  it('ends where our list beside it ends, though Gmail has the email 48px less high until it knows that no toolbar stands over it', () => {
    tab(3, split);
    const proto = w.gmail.doc.defaultView!.HTMLElement.prototype as unknown as HTMLElement;
    const own = proto.getBoundingClientRect;
    proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
      const high = this.id === HOST_ID ? 800 : this.id === STILL_ID ? parseFloat(this.style.height) : this.matches('div.nH.bkK > div.nH') ? 752 : 0;
      return high ? ({ top: 64, bottom: 64 + high, left: 0, right: 500, width: 500, height: high } as DOMRect) : own.call(this);
    };
    w.sched.after(SECOND_MS, () => (w.gmail.doc.querySelector<HTMLElement>('div.Tm')!.style.height = '740px'));
    try {
      pictured();
      expect([still()!.style.height, still()!.querySelector<HTMLElement>('div.Tm')!.style.height]).toEqual(split ? ['800px', '788px'] : ['752px', '740px']);
    } finally {
      proto.getBoundingClientRect = own;
    }
  });

  it('is drawn as it will be there: with the rules for the pane beside our list only where it stands in one, and none is left behind', () => {
    tab(3, split);
    pictured();
    const rules = (): string | undefined => w.gmail.doc.getElementById('tidings-first-email')?.textContent ?? undefined;
    expect([/\[data-tidings-stage="boot"\] div\.nH\.bkK\b[^{]* div\[role="main"\]:has\(h2\.hP\)/.test(rules()!), rules()!.includes('read-split')]).toEqual([split, false]);
    w.sched.advance(8_000);
    expect(rules()).toBeUndefined();
  });

  it('gives way to it only once that stands there just so: Gmail has the text too high at first (lib/engine/giveWay.ts)', () => {
    tab(3, split);
    pictured();
    const proto = w.gmail.doc.defaultView!.HTMLElement.prototype as unknown as HTMLElement;
    const own = proto.getBoundingClientRect;
    let off = -88;
    proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
      const top = 200 + (this.closest('#' + STILL_ID) ? 0 : off);
      return this.matches('div.a3s') ? ({ top, bottom: top + 800 } as DOMRect) : own.call(this);
    };
    try {
      while (w.app.core.view.open === null || w.gmail.onShow !== 'reader') w.sched.advance(1);
      w.sched.advance(100);
      expect([sight(), w.gmail.doc.documentElement.getAttribute(STAGE)]).toEqual([title(3), split ? 'read-split' : 'read']);
      off = 0;
      w.sched.advance(20);
      expect(sight()).toBe('email 3');
    } finally {
      proto.getBoundingClientRect = own;
    }
  });

  it('has the room its label chips will take from the start, as the last tab noted it, in the picture and in itself (lib/engine/reader.ts)', () => {
    tab(4, split, 34);
    const room = (): string => (still() ?? w.gmail.doc).querySelector('.ha')!.getAttribute('style') ?? '';
    // (The page has no layout here, so the head begins where the card does: down to the line of the buttons, 72px, and what was noted.)
    const kept = split ? '--tidings-chips-room: 106px;' : '';
    pictured();
    expect(room()).toBe(kept);
    while (still()) w.sched.advance(1);
    expect([sight(), room()]).toEqual(['email 4', kept]);
    // (The number is noted for the tab after this one too.)
    w.sched.advance(4_000);
    expect(noted(w).read()!.foot).toBe(34);
  });

  it('e pressed on the picture archives that email, and no other', () => {
    tab(3, split);
    pictured();
    press('e');
    w.sched.advance(10_000);
    expect([1, 2, 3, 4, 5].filter((n) => !inbox(n))).toEqual([3]);
    expect(view()).toBe(split ? 'reads 2, cursor 2' : 'reads none, cursor 2');
  });

  it.each(['Escape', 'u', 'ArrowLeft'])('%s pressed on the picture closes it: our list, the cursor on its row, and it does not come up any more', (by) => {
    tab(3, split);
    pictured();
    press(by);
    const seen: string[] = [];
    for (let ms = 0; ms < 8_000; ms++) {
      w.sched.advance(1);
      if (sight() !== seen.at(-1)) seen.push(sight());
    }
    expect([seen, view(), w.gmail.address]).toEqual([[title(3), 'our list'], 'reads none, cursor 3', 'inbox']);
  });

  it('r, and at once a few words: they are the reply, and nothing is done to mail (lib/screen/replyKeys.ts)', () => {
    tab(3, split);
    w.gmail.keys = w.gmail.replies.on = true;
    pictured();
    press('r');
    for (const key of ['d', 'e']) {
      w.sched.advance(20);
      press(key);
    }
    w.sched.advance(4_000);
    expect([view(), w.gmail.replies.text, w.gmail.did]).toEqual(['reads 3, cursor 3', 'de', []]);
  });

  it('several keys are done in the order they were pressed: j, and e to the email that leads to', () => {
    tab(4, split);
    pictured();
    press('j', 'e');
    w.sched.advance(15_000);
    // (Beside our list the next email is up by now, and stays up: Gmail is told in a quiet moment.)
    expect([[1, 2, 3, 4, 5].filter((n) => !inbox(n)), num(w.app.core.view.open), num(w.gmail.opened)]).toEqual([[3], split ? '2' : '-', split ? '2' : '-'].map((x) => (x === '-' ? 'none' : x)));
    press('Escape');
    w.sched.advance(10_000);
    expect([1, 2, 3, 4, 5].filter((n) => !inbox(n))).toEqual([3]);
  });

  it('an email that is not in the inbox: e does nothing, to it or to any other', () => {
    tab(9, split);
    pictured();
    press('e');
    w.sched.advance(15_000);
    expect([[1, 2, 3, 4, 5].filter((n) => !inbox(n)), num(w.app.core.view.guest), still()]).toEqual([[], '9', null]);
  });

  it('the user takes Gmail elsewhere meanwhile: the picture is gone, and what was pressed on it is not done to anything', () => {
    tab(3, split);
    pictured();
    press('e');
    w.gmail.visit('sent');
    w.sched.advance(15_000);
    expect([still(), [1, 2, 3, 4, 5].filter((n) => !inbox(n)), w.gmail.address]).toEqual([null, [], 'sent']);
  });
});
