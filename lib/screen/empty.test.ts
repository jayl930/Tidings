/**
 * Nothing is left in the inbox: Gmail's own empty list is on show, with
 * what Gmail says there, and the screen is ours all the same. Which keys
 * are ours then, and that Home still shows what else it has. And the way
 * into it: our list stands, empty, until Gmail's own is.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts } from '../core/types';
import { HOST_ID, PANEL, PANEL_ID, STAGE } from '../engine/column';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';
import { WINDOW_MS } from './replyKeys';

const m = (n: number, more: Partial<Facts> = {}): Facts => mail('thread-f:' + n, [], more);
const num = (id: string): string => id.replace('thread-f:', '');

let world: AppWorld | null = null;
afterEach(() => {
  world?.dispose();
  world = null;
});

function start(mails: readonly Facts[], o: AppWorldOptions = {}) {
  const w = (world = appWorld(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } }));
  w.sched.advance(10_000);
  const { doc } = w.gmail;
  const root = doc.documentElement;
  const panel = (): ShadowRoot => doc.getElementById(PANEL_ID)!.shadowRoot!;
  return {
    w,
    doc,
    /** A key goes down and up. True: Gmail heard it. */
    key(k: string): boolean {
      let heard = false;
      const gmail = (): void => void (heard = true);
      doc.body.addEventListener('keydown', gmail);
      for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
      doc.body.removeEventListener('keydown', gmail);
      return heard;
    },
    stage: (): string | null => root.getAttribute(STAGE),
    side: (): string | null => root.getAttribute(PANEL),
    keysInPanel: (): boolean => panel().querySelector('aside')!.classList.contains('focused'),
    /** The entry of the panel that is marked as the one on screen. */
    marked: (): string => [...panel().querySelectorAll('[data-key].on')].map((e) => e.getAttribute('data-key')).join(' '),
    rows: (): string => [...doc.getElementById(HOST_ID)!.querySelectorAll(`[${ROW}]`)].map((r) => num(r.getAttribute(ROW)!)).join(' '),
  };
}
type Scene = ReturnType<typeof start>;

/** What is in sight at this moment: our list with these rows, or Gmail's own column with what is in it. */
function sight({ stage, rows, doc }: Scene): string {
  if (stage() !== 'native') return `${stage()}: ${rows() || 'nothing'}`;
  const main = doc.querySelector('div[role="main"]')!;
  const theirs = [...main.querySelectorAll('tr.zA')].map((r) => num(r.querySelector('[data-thread-id]')!.getAttribute('data-thread-id')!.replace('#', '')));
  return `Gmail: ${main.querySelector('h2.hP') ? 'an email' : theirs.join(' ') || (main.querySelector('td.TC') ? 'nothing' : '?')}`;
}

/** The same from here on, one after the other, looked at every 5ms. */
function film(s: Scene, ms: number): string[] {
  const out = [sight(s)];
  for (let t = 0; t < ms; t += 5) {
    s.w.sched.advance(5);
    const now = sight(s);
    if (now !== out.at(-1)) out.push(now);
  }
  return out;
}

describe('the last mail leaves the inbox: our list, empty, until Gmail has taken it out too', () => {
  const SLOW: [number, number] = [2000, 2000];
  const gone = (split: boolean): string[] => [split ? 'list-split: nothing' : 'list: nothing', 'Gmail: nothing'];

  describe.each([false, true])('split layout: %s', (split) => {
    it.each(['e', 'd'])('by %s in the list, however long Gmail takes', (key) => {
      for (const ms of [undefined, SLOW]) {
        const s = start([m(1)], { split, prefs: { hideEmptyPane: false } });
        if (ms) s.w.gmail.rowsMs = ms;
        expect(s.key(key)).toBe(false);
        expect(film(s, 3000)).toEqual(gone(split));
        expect([s.w.gmail.box.get('thread-f:1')!.inbox, s.w.gmail.did.length]).toEqual([false, 1]);
        s.w.dispose();
      }
    });

    it.each(['e', 'd'])('by %s with the email open: it is not in sight again either, while Gmail is on its way out of its reader', (key) => {
      const s = start([m(1)], { split, prefs: { hideEmptyPane: false } });
      s.w.gmail.rowsMs = SLOW;
      s.key('Enter');
      s.w.sched.advance(3000);
      expect(s.stage()).toBe(split ? 'read-split' : 'read');
      s.key(key);
      expect(film(s, 4000)).toEqual(gone(split));
    });

    it.each([50, 1])('by e on the last bundle in the panel, with %i rows on a page of Gmail\'s', (page) => {
      const club = (n: number): Facts => mail('thread-f:' + n, ['Club']);
      const s = start([club(2), club(1)], { page, split, prefs: { hideEmptyPane: false } });
      s.w.app.core.show('label:Club', 'panel');
      s.w.sched.advance(500);
      s.key('e');
      expect(film(s, 10_000)).toEqual(gone(split));
    });
  });

  it.each([0, 40, 1000])('z %ims after the key, with Gmail still at it: the mail is in our list from then on, and nothing else is in sight', (ms) => {
    const s = start([m(1)]);
    s.w.gmail.rowsMs = SLOW;
    s.key('e');
    expect(film(s, ms)).toEqual(['list: nothing']);
    expect(s.key('z')).toBe(false);
    expect(film(s, 10_000)).toEqual(['list: 1']);
    expect(s.w.gmail.box.get('thread-f:1')!.inbox).toBe(true);
  });

  it('the keys are our list\'s for as long as it stands: Gmail hears of none, and e again changes nothing', () => {
    const s = start([m(1)]);
    s.w.gmail.rowsMs = SLOW;
    s.key('e');
    s.w.sched.advance(300);
    for (const k of ['e', 'd', 'j', 'k', 'ArrowDown', 'Enter', 'Escape', 'x', 's', 'l']) expect(s.key(k), k).toBe(false);
    expect([s.key('ArrowLeft'), s.keysInPanel(), s.key('ArrowRight'), s.keysInPanel()]).toEqual([false, true, false, false]);
    expect(film(s, 3000)).toEqual(gone(false));
    expect(s.w.gmail.did.map((d) => d.op.type)).toEqual(['archive']);
  });

  it('a change that Gmail does not make: the mail is in our list again', () => {
    const s = start([m(1)], { quirks: { dropped: 1 } });
    s.key('e');
    expect(film(s, 20_000)).toEqual(['list: nothing', 'list: 1']);
  });

  it('a row that Gmail keeps in its list though the mail is out of the inbox: our list stands until the list is loaded afresh', () => {
    const s = start([m(1)]);
    s.w.gmail.rowsMs = [600_000, 600_000];
    s.key('e');
    expect(film(s, 20_000)).toEqual(['list: nothing']);
    s.w.wake();
    expect(film(s, 5000)).toEqual(gone(false));
  });

  it.each([
    ['while Gmail still has the last one in its list', 600_000, 'list: nothing'],
    ['after that', 100, 'Gmail: nothing'],
  ])('mail that comes in %s is in our list as soon as Gmail has it in its own', (_, ms, before) => {
    const s = start([m(1)]);
    s.w.gmail.rowsMs = [ms, ms];
    s.key('e');
    s.w.sched.advance(1000);
    s.w.gmail.arrive(m(2));
    s.w.wake();
    expect(film(s, 20_000)).toEqual([before, 'list: 2']);
  });
});

describe('nothing is left in the inbox', () => {
  it('z right after the last mail was archived brings it back, and Gmail does not hear of the key', () => {
    const s = start([m(1)]);
    s.key('e');
    s.w.sched.advance(3000);
    expect([s.stage(), s.w.app.core.rows('inbox')]).toEqual(['native', []]);
    expect(s.key('z')).toBe(false);
    // Ours at once, and Gmail's own list has it too a moment later.
    expect([s.stage(), s.rows(), s.w.app.core.view.cursor]).toEqual(['list', '1', 'thread-f:1']);
    s.w.sched.advance(10_000);
    expect([s.rows(), s.w.gmail.box.get('thread-f:1')!.inbox]).toEqual(['1', true]);
  });

  it("z with nothing of ours to take back is Gmail's, and so is every key that needs a row", () => {
    const s = start([]);
    expect(s.stage()).toBe('native');
    // (Each by itself: what is typed right behind c or / is for the box that is to come, replyKeys.ts.)
    for (const k of ['z', 'j', 'k', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'Enter', 'Escape', 'e', 'x', 's', 'l', 'u', 'r', 'g', 'c', '/', '?']) expect(s.key(k), k).toBe(true), s.w.sched.advance(/[c/]/.test(k) ? WINDOW_MS : 0);
  });

  it('the left arrow hands the keys to the panel, folded or not; there they are as in the panel of any bundle, r too', () => {
    const s = start([], { prefs: { collapsed: true } });
    expect([s.side(), s.keysInPanel()]).toEqual(['rail', false]);
    expect(s.key('ArrowLeft')).toBe(false);
    expect([s.side(), s.keysInPanel()]).toEqual(['wide', true]);
    s.w.sched.advance(10_000);
    const presses = s.w.gmail.presses;
    expect(s.key('r')).toBe(false);
    s.w.sched.advance(3000);
    expect(s.w.gmail.presses).toBe(presses + 1);
    // Back to the list: Gmail has the keys again.
    expect([s.key('ArrowRight'), s.keysInPanel(), s.key('j')]).toEqual([false, false, true]);
  });

  it('the backslash folds the panel', () => {
    const s = start([]);
    expect([s.side(), s.key('\\'), s.side()]).toEqual(['wide', false, 'rail']);
  });

  it("beside a view of Gmail's own z is Gmail's, and the left arrow hands the keys to the panel, as beside any", () => {
    const s = start([m(1)]);
    s.key('e');
    s.w.sched.advance(3000);
    s.w.gmail.visit('sent');
    s.w.sched.advance(5000);
    expect([s.key('z'), s.keysInPanel(), s.key('ArrowLeft'), s.keysInPanel()]).toEqual([true, false, false, true]);
  });

  describe('Gmail is sent to an email by its address, one that is not in the inbox', () => {
    /** Which entry of the panel is marked from here on, one after the other. */
    const marks = (s: Scene, hash: string): string[] => {
      const out = [s.marked()];
      s.w.gmail.visit(hash);
      for (let t = 0; t < 3000; t += 5) {
        s.w.sched.advance(5);
        if (s.marked() !== out.at(-1)) out.push(s.marked());
      }
      return out;
    };
    const email = 'inbox/' + gmailLongId('thread-f:1');

    it("from a view of Gmail's own: that is on show until the email is, and no bundle is marked for a moment on the way", () => {
      const s = start([m(1, { inbox: false })], { home: true });
      expect(marks(s, 'sent')).toEqual(['home', '']);
      expect(marks(s, email)).toEqual(['']);
      expect([sight(s), s.w.app.core.view.guest]).toEqual(['Gmail: an email', 'thread-f:1']);
      // Closed again, by the key or by a click on Gmail's own Inbox: marked at once, however long Gmail takes to be there.
      expect([s.key('u'), s.marked()]).toEqual([false, 'home']);
      s.w.sched.advance(3000);
      expect([sight(s), s.marked()]).toEqual(['Gmail: nothing', 'home']);
      expect(marks(s, email)).toEqual(['home', '']);
      expect(marks(s, 'inbox')).toEqual(['', 'home']);
    });

    it("from a view of Gmail's own the keys are Gmail's on the way too: z is about what it has there", () => {
      const s = start([m(2), m(1, { inbox: false })]);
      s.key('e');
      s.w.sched.advance(20_000);
      s.w.gmail.visit('sent');
      s.w.sched.advance(5000);
      s.w.gmail.visit(email);
      s.w.sched.advance(1);
      expect([s.stage(), s.w.app.core.rows('inbox'), s.key('z'), s.w.app.core.rows('inbox')]).toEqual(['native', [], true, []]);
    });

    it('from the empty list of the inbox: marked until the email is up', () => {
      const s = start([m(1, { inbox: false })], { home: true });
      expect(marks(s, email)).toEqual(['home', '']);
    });
  });
});

describe('Home, with nothing in the inbox', () => {
  const OLD = { inbox: false, starred: true };

  it.each([false, true])('shows what else it has, also in a tab whose inbox was empty from the start (split layout: %s)', (split) => {
    const s = start([m(2, OLD), m(1, OLD)], { home: true, split });
    expect([s.w.app.core.rows('inbox'), s.stage(), s.rows(), s.marked()]).toEqual([[], 'list', '2 1', 'home']);
    // The keys are the list's.
    expect([s.key('j'), s.w.app.core.view.cursor]).toEqual([false, 'thread-f:1']);
    // It stays the same list when mail comes.
    const frame = s.doc.getElementById(HOST_ID)!.querySelector('table.F.zt');
    s.w.gmail.arrive(m(3, { starred: true }));
    s.w.wake();
    s.w.sched.advance(20_000);
    expect([s.stage(), s.rows(), s.doc.getElementById(HOST_ID)!.querySelector('table.F.zt') === frame]).toEqual(['list', '3 2 1', true]);
  });

  it("with nothing on it either it is Gmail's own empty list, Home is marked in the panel, and the keys are as they are there", () => {
    const s = start([], { home: true });
    expect([s.stage(), s.marked()]).toEqual(['native', 'home']);
    expect([s.key('j'), s.key('ArrowLeft'), s.keysInPanel()]).toEqual([true, false, true]);
  });
});
