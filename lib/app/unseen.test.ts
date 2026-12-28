/**
 * Mail nobody has seen is not read, with the whole app on the stand-in for
 * Gmail's page and real Gmail's times (lib/screen/unseen.ts, and "Mail nobody
 * has seen" in lib/core/runner.ts).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { STILL_ID } from '../engine/emailStill';
import { QUIET_MS } from '../engine/quiet';
import { GO_MS } from '../engine/strays';
import { readersButton } from '../fakepage/hands';
import { owedIn } from '../fakepage/neighbours';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { SEEN_MS } from '../screen/unseen';
import { mail } from '../sim/world';
import { LONG_MS } from './longRest';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: ThreadId | null): string => id?.slice(9) ?? '-';

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

/** Six emails, unread, and the first of them (6) up and seen. `one`: how the one below it is. */
function tab(one: Partial<Facts> = {}, o: AppWorldOptions = {}) {
  const w = appWorld([6, 5, 4, 3, 2, 1].map((n) => mail(t(n), [], n === 5 ? one : {})), { split: true, quirks: { bySelf: 0 }, ...o });
  worlds.push(w);
  Object.assign(w.gmail, { newAfter: [550, 550], allAfter: [250, 250], onAfter: [400, 400], againAfter: 125 });
  const { doc } = w.gmail;
  const s = {
    w,
    wait: (ms: number): void => w.sched.advance(ms),
    key: (k: string, more: KeyboardEventInit = {}): void => {
      for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: /^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : k, bubbles: true, cancelable: true, ...more }) as unknown as Event);
    },
    /** The mouse, or its wheel, on the text of the email. */
    mouse: (type: string): void => void doc.querySelector('div[role="main"] div.a3s')!.dispatchEvent(new (doc.defaultView!.MouseEvent)(type, { bubbles: true, cancelable: true }) as unknown as Event),
    /** Until that email is on show, with no picture over it. */
    until: (n: number): void => {
      for (let i = 0; i < 4000 && !(w.app.engine.showing() === t(n) && w.app.core.view.open === t(n) && !doc.getElementById(STILL_ID)); i++) w.sched.advance(1);
      expect(w.app.engine.showing()).toBe(t(n));
    },
    /** What is unread: on our screen, and in Gmail. */
    unread: (): string[] => [[...w.gmail.box.keys()].filter((id) => w.app.core.facts(id)!.unread), [...w.gmail.box.values()].filter((f) => f.unread).map((f) => f.id)].map((ids) => ids.map(num).sort().join(' ')),
    did: (): string => w.gmail.did.map((d) => `${d.op.type}${d.op.type === 'read' && !d.op.on ? ' off' : ''} ${d.ids.map(num).join(' ')}`).join(', '),
    owed: () => owedIn(doc.defaultView!.localStorage),
    open: () => w.app.core.commands.open(),
  };
  s.wait(10_000);
  s.key('Enter');
  s.wait(4000);
  expect(s.unread()[1]).not.toContain('6');
  return s;
}

/** 6 is taken away by e, and 5 with it `gone` ms after it came up: nobody has seen it, and Gmail has it as read. */
function passed(gone = 100, one: Partial<Facts> = {}, o: AppWorldOptions = {}) {
  const s = tab(one, o);
  s.key('e');
  s.until(5);
  s.wait(gone);
  s.key('e');
  return s;
}

describe('an email that came up when the user had gone on already', () => {
  it('shows as unread all the while, and no trip is made for it: it is unread in Gmail once the list is there', () => {
    const s = passed();
    const shown = new Set<string>();
    const ups: string[] = [];
    for (let i = 0; i < 20_000; i += 5) {
      s.wait(5);
      shown.add(s.w.app.core.facts(t(5))!.unread ? 'unread' : 'read');
      const at = num(s.w.gmail.opened);
      if (at !== ups.at(-1)) ups.push(at);
    }
    expect([...shown]).toEqual(['unread']);
    expect(ups.filter((x) => x !== '-')).toEqual(['5', '4']);
    // (4 is up, and seen.)
    expect(s.unread()).toEqual(['1 2 3 5', '1 2 3']);
    expect(s.owed()).toMatchObject([{ id: t(5), op: { type: 'read', on: false }, unseen: true }]);
    s.key('Escape');
    s.wait(5000);
    expect([s.unread(), s.did(), s.owed().filter((o) => !('told' in o)), s.open()]).toEqual([['1 2 3 5', '1 2 3 5'], 'archive 6, archive 5, read off 5', [], []]);
  });

  it('goes with the next trip: brought back, it is told both in one step', () => {
    const s = passed();
    s.wait(20_000);
    s.key('z');
    s.wait(100);
    s.key('z');
    s.wait(12_000);
    expect(num(s.w.gmail.opened)).toBe('4');
    expect([s.unread(), s.did()]).toEqual([['1 2 3 5', '1 2 3 5'], 'archive 6, archive 5, inbox 5, read off 5, inbox 6']);
  });

  it('goes after a long rest with the email up, and at once in a tab nobody looks at', () => {
    const s = passed();
    s.wait(LONG_MS);
    expect(s.unread()[1]).toBe('1 2 3');
    s.wait(QUIET_MS + 5000);
    expect([s.unread(), num(s.w.gmail.opened)]).toEqual([['1 2 3 5', '1 2 3 5'], '4']);

    const out = passed();
    out.wait(5000);
    out.w.sight(false);
    out.wait(4000);
    expect([out.unread(), num(out.w.gmail.opened)]).toEqual([['1 2 3 5', '1 2 3 5'], '4']);
  });

  it('that was read before is left as it is, and so is all of it where the user does not want mail read by its being up', () => {
    const read = passed(100, { unread: false });
    read.wait(20_000);
    expect([read.open(), read.unread()]).toEqual([[], ['1 2 3', '1 2 3']]);

    const off = passed(100, {}, { prefs: { markReadOnOpen: false } });
    off.wait(20_000);
    expect([off.open(), off.unread()[1]]).toEqual([[], '1 2 3']);
  });

  describe('and what the user does with it then counts', () => {
    it('opened again, and looked at: it is read. Gone on from too soon again: it is not', () => {
      const s = passed();
      s.wait(3000);
      s.key('z');
      s.key('k');
      s.until(5);
      s.wait(SEEN_MS + 100);
      expect(s.unread()[0]).toBe('1 2 3');
      s.wait(3000);
      s.key('Escape');
      s.wait(5000);
      expect([s.unread(), s.open()]).toEqual([['1 2 3', '1 2 3'], []]);

      const twice = passed();
      twice.wait(3000);
      twice.key('z');
      twice.key('k');
      twice.until(5);
      twice.wait(SEEN_MS - 150);
      twice.key('Escape');
      twice.wait(5000);
      expect([twice.unread(), twice.open()]).toEqual([['1 2 3 5', '1 2 3 5'], []]);
    });

    it('marked as read by them, it is read: Gmail has it so, and is told nothing', () => {
      const s = passed();
      s.wait(3000);
      s.w.app.core.actOn([t(5)], { type: 'read', on: true });
      expect(s.unread()[0]).toBe('1 2 3');
      s.wait(2000);
      s.key('Escape');
      s.wait(5000);
      expect([s.unread(), s.did(), s.open()]).toEqual([['1 2 3', '1 2 3'], 'archive 6, archive 5', []]);
      // (And z is for that.)
      s.w.app.core.undo();
      s.wait(5000);
      expect(s.unread()).toEqual(['1 2 3 5', '1 2 3 5']);
    });
  });
});

describe('an email counts as read', () => {
  /** e, and the next one is on show for `ms`. Then `then`, and Escape right behind it. */
  const seen = (ms: number, then: (s: ReturnType<typeof tab>) => void = () => {}): string[] => {
    const s = tab();
    s.key('e');
    s.until(5);
    s.wait(ms);
    then(s);
    s.key('Escape');
    s.wait(6000);
    expect(s.open()).toEqual([]);
    return s.unread();
  };
  const READ = ['1 2 3 4', '1 2 3 4'];
  const UNREAD = ['1 2 3 4 5', '1 2 3 4 5'];

  it('once it was on show for 0.3s, and not before', () => {
    expect(seen(SEEN_MS - 50)).toEqual(UNREAD);
    expect(seen(SEEN_MS + 50)).toEqual(READ);
  });

  it('and its row shows it as read from then on', () => {
    const s = tab();
    s.key('e');
    s.until(5);
    let ms = 0;
    for (; s.w.app.core.facts(t(5))!.unread && ms < 2000; ms++) s.wait(1);
    expect(ms).toBeGreaterThanOrEqual(SEEN_MS);
    // (Counted from the first frame with it: one more, and it would be 16 ms late.)
    expect(ms).toBeLessThanOrEqual(SEEN_MS + 17);
  });

  it('at once where the user does something in it: a star, a label, an answer, the wheel, a click', () => {
    for (const k of ['s', 'l', 'r', ' ']) expect(seen(60, (s) => s.key(k)), k).toEqual(READ);
    for (const type of ['wheel', 'mousedown']) expect(seen(60, (s) => s.mouse(type)), type).toEqual(READ);
  });

  it('not by a key that goes on from it, or takes it away', () => {
    for (const k of ['j', 'e']) expect(seen(60, (s) => (s.key(k), s.wait(20))).map((x) => x.includes('5')), k).toEqual([true, true]);
  });

  it("nor by Gmail's own Back button, over an email that has the page to itself", () => {
    const s = tab({}, { split: false });
    s.key('j');
    s.until(5);
    s.wait(60);
    const { doc } = s.w.gmail;
    for (const type of ['mousedown', 'mouseup', 'click']) readersButton(s.w.gmail, '19')!.dispatchEvent(new (doc.defaultView!.MouseEvent)(type, { bubbles: true, cancelable: true }) as unknown as Event);
    s.wait(6000);
    expect([num(s.w.gmail.opened), s.unread(), s.open()]).toEqual(['-', ['1 2 3 4 5', '1 2 3 4 5'], []]);
  });

  it('nor by a picture that stands over it', () => {
    const s = tab();
    s.key('e');
    s.wait(300);
    s.key('d');
    // (5 is up for Gmail, to be deleted there, behind the picture of 6.)
    for (let i = 0; i < 3000 && s.w.gmail.opened !== t(5); i++) s.wait(1);
    expect([num(s.w.gmail.opened), !!s.w.gmail.doc.getElementById(STILL_ID)]).toEqual(['5', true]);
    s.key('s');
    s.wait(3000);
    expect(s.w.app.core.facts(t(5))!.unread).toBe(true);
  });
});

/**
 * An email of a further page is asked for, left before it is up, and archived: it has no row in Gmail's list, so Gmail is
 * sent to it once more, behind our list. What it was asked for first comes up late, and Gmail writes that address over ours.
 */
describe('an email that was left before it was up, and that Gmail is at for us as it comes up late', () => {
  const X = t(2);
  function scene(seed: number, ms: number, change = 'e') {
    const w = appWorld([6, 5, 4, 3, 2, 1].map((n) => mail(t(n))), { split: true, page: 3, seed, quirks: { bySelf: 0, comesLate: 1 } });
    worlds.push(w);
    Object.assign(w.gmail, { newAfter: [1800, 1800], allAfter: [700, 700], againAfter: 300 });
    const { doc } = w.gmail;
    const key = (k: string): void => {
      for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: /^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : k, bubbles: true, cancelable: true }) as unknown as Event);
    };
    w.sched.advance(15_000);
    for (let n = 0; n < 8 && w.app.core.view.cursor !== X; n++) key('j'), w.sched.advance(50);
    expect(w.app.core.view.cursor).toBe(X);
    key('Enter');
    w.sched.advance(ms);
    w.app.engine.goHome(true);
    // (Gmail is back at its list.)
    for (let n = 0; n < 3000 && !(w.gmail.address === 'inbox' && w.gmail.onShow === 'home'); n++) w.sched.advance(1);
    key(change);
    return w;
  }
  const inGmail = (w: AppWorld) => [w.gmail.box.get(X)!.inbox, w.gmail.box.get(X)!.unread];

  it('is never put before the user, and is unread as it was', () => {
    const late = new Set<number>();
    for (const seed of [1, 2, 3, 4, 5, 6])
      for (const ms of [600, 900, 1200]) {
        const w = scene(seed, ms);
        for (let i = 0; i < 8000; i += 2) {
          w.sched.advance(2);
          const { open, guest } = w.app.core.view;
          if (w.gmail.visited === X && w.gmail.box.get(X)!.inbox) late.add(seed);
          expect([open, guest, w.app.engine.showing()], `seed ${seed}, left after ${ms}ms, ${i}ms later`).toEqual([null, null, null]);
        }
        w.sched.advance(12_000);
        expect([inGmail(w), w.app.core.commands.open()], `seed ${seed}, left after ${ms}ms`).toEqual([[false, true], []]);
      }
    expect(late.size).toBeGreaterThan(0);
  }, 60_000);

  /** With Gmail on its way to it for us since `ms` the user goes to it themselves, by a hand of theirs on Gmail's page. */
  function theirs(seed: number, ms: number) {
    const w = scene(seed, 900, 's');
    for (let i = 0; i < 4000 && w.gmail.address !== 'all/' + gmailLongId(X); i++) w.sched.advance(1);
    w.sched.advance(ms);
    expect(w.gmail.address).toBe('all/' + gmailLongId(X));
    w.gmail.visit('inbox/' + gmailLongId(X));
    return w;
  }

  it('is theirs where they go to it themselves by then: it is up beside our list, and read, though ours comes up late in its turn', () => {
    const wrote: number[] = [];
    for (const ms of [0, 300, 600])
      for (const seed of [1, 2, 3, 4]) {
        const w = theirs(seed, ms);
        const since = w.sched.now;
        const go = w.gmail.tab.go.bind(w.gmail.tab);
        vi.spyOn(w.gmail.tab, 'go').mockImplementation((hash, push, ours, door) => {
          if (!ours && hash === 'all/' + gmailLongId(X)) wrote.push(w.sched.now - since);
          go(hash, push, ours, door);
        });
        w.sched.advance(5000);
        const is = () => [w.gmail.address, w.app.core.view.open, w.app.engine.showing(), w.gmail.box.get(X)!.starred, w.gmail.box.get(X)!.unread, w.app.core.commands.open().length];
        // (What they had pressed before that is told: it waited for good with Gmail's own view of the email on show.)
        expect(is(), `seed ${seed}, ${ms}ms`).toEqual(['inbox/' + gmailLongId(X), X, X, true, false, 0]);
        w.sched.advance(300_000);
        expect(is(), `seed ${seed}, ${ms}ms, later`).toEqual(['inbox/' + gmailLongId(X), X, X, true, false, 0]);
      }
    // (So soon after their hand that it could be taken for what that led to, and later.)
    expect([Math.min(...wrote) < GO_MS, Math.max(...wrote) > GO_MS]).toEqual([true, true]);
  }, 60_000);

  it('and what Gmail writes for an email we never sent it to is left as it is', () => {
    const w = appWorld([3, 2, 1].map((n) => mail(t(n))), { split: true, quirks: { bySelf: 0 } });
    worlds.push(w);
    w.sched.advance(15_000);
    w.gmail.visit('inbox/' + gmailLongId(X));
    w.sched.advance(5000);
    expect(w.app.engine.showing()).toBe(X);
    w.gmail.tab.go('all/' + gmailLongId(X), false, false);
    w.sched.advance(5000);
    expect(w.gmail.address).toBe('all/' + gmailLongId(X));
  });

  it('and where it is the address of ours they go to, by the browser, Gmail stays at that', () => {
    const w = theirs(1, 0);
    w.gmail.quirks.comesLate = 0;
    w.sched.advance(5000);
    // (An address typed in: the browser says that it was the user.)
    const by = vi.spyOn(w.gmail.env, 'by').mockReturnValue('user');
    w.gmail.tab.go('all/' + gmailLongId(X), true, false);
    w.sched.advance(100);
    by.mockRestore();
    w.sched.advance(5000);
    expect([w.gmail.address, w.gmail.onShow, w.gmail.opened ?? w.gmail.visited]).toEqual(['all/' + gmailLongId(X), 'reader', X]);
  });
});
