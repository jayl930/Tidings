/**
 * An email Gmail was sent on from before it had it up comes up all the same,
 * with its address over the later one (strays.ts): on the whole of the new
 * structure, looked at every ms. Nobody sees it, nothing is told of it, and
 * Gmail is at the email the user asked for, or at its list.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { rng } from '../sim/sched';
import { mail } from '../sim/world';
import { BEHIND, STAGE } from './column';
import { emailIn, mainView } from './dom';
import { GO_MS, LATE_MS, TRIES } from './strays';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: ThreadId | null): string => id?.slice(9) ?? '-';
const SEEDS = Array.from({ length: 8 }, (_, i) => i + 1);

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

/** Nine unread emails, four on a page, at rest on our list. Whatever Gmail is sent on from comes up all the same (`late`: how often). */
function tab(seed: number, late = 1, o: AppWorldOptions = {}) {
  worlds.splice(0).forEach((w) => w.dispose());
  const w = appWorld([9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n))), { split: true, page: 4, seed, ...o, quirks: { bySelf: 0, comesLate: late, ...o.quirks } });
  worlds.push(w);
  const { gmail, app } = w;
  const { doc } = gmail;
  w.sched.advance(12_000);
  /** What was on show since the last call: the emails the user saw, those Gmail had up, and the stages. */
  let [saw, had, stages] = [new Set<string>(), new Set<string>(), new Set<string>()];
  const s = {
    w,
    gmail,
    core: app.core,
    doc,
    key(...keys: string[]): void {
      for (const k of keys) for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
    },
    /** The cursor comes to this one, a row at a time, at the pace of a person. */
    to(n: number): void {
      while (num(app.core.view.cursor) !== String(n)) {
        s.key('j');
        w.sched.advance(300);
      }
    },
    /** Enter on this one, and Gmail is on its way there. */
    sentTo(n: number): void {
      s.key('Enter');
      s.until(() => s.at(n));
      s.pass(20);
    },
    /** The email in Gmail's view. */
    up: (): string => num(emailIn(mainView(doc)!)),
    pass(ms: number, each: () => void = () => {}): void {
      const by = ms > 100 ? 4 : 1;
      for (let i = 0; i < ms; i += by) {
        w.sched.advance(by);
        stages.add(doc.documentElement.getAttribute(STAGE)!);
        const [up, shows] = [s.up(), num(app.engine.showing())];
        if (up !== '-') had.add(up);
        if (shows !== '-') saw.add(shows);
        // (An email Gmail has up and the user is not at: our own screen stands, and the page is told.)
        if (up !== '-' && up !== shows) expect([app.engine.atHome(), shows]).toEqual([true, '-']);
        each();
      }
    },
    until(is: () => boolean): number {
      let ms = 0;
      while (!is()) {
        if (++ms > 20_000) throw new Error('it never came to that');
        s.pass(1);
      }
      return ms;
    },
    seen(): { saw: string; had: string; native: boolean } {
      const is = { saw: [...saw].join(' '), had: [...had].join(' '), native: stages.has('native') };
      [saw, had, stages] = [new Set(), new Set(), new Set()];
      return is;
    },
    at: (n: number, under = 'inbox'): boolean => gmail.address === `${under}/${gmailLongId(t(n))}`,
    unread: (n: number): boolean[] => [app.core.mail.believed(t(n))!.unread, gmail.box.get(t(n))!.unread],
  };
  return s;
}

describe('an email Gmail was sent on from before it was up', () => {
  it('for a star on a further page, the next one asked for right behind it: that one comes up, the other never shows, and the star is on', () => {
    let late = 0;
    for (const seed of SEEDS) {
      const s = tab(seed);
      s.to(4);
      s.key('s');
      s.until(() => s.at(4, 'all'));
      s.pass(40);
      if (s.up() === '4') continue;
      s.key('j', 'Enter');
      s.pass(1);
      expect(s.at(3), `seed ${seed}`).toBe(true);
      s.seen();
      // From the moment the other one is up Gmail is on its way again: in the same look.
      s.until(() => s.up() !== '-');
      if (s.up() === '4') {
        late++;
        expect([s.at(3), s.doc.documentElement.hasAttribute(BEHIND)], `seed ${seed}`).toEqual([true, true]);
      }
      // The user waits for the email no longer than Gmail takes to load it.
      expect(s.until(() => s.doc.documentElement.getAttribute(STAGE) === 'read-split'), `seed ${seed}`).toBeLessThan(1650);
      s.pass(8000);
      expect(s.seen(), `seed ${seed}`).toMatchObject({ saw: '3', native: false });
      expect([num(s.core.view.open), s.at(3), s.gmail.box.get(t(4))!.starred, s.gmail.did.map((d) => `${d.op.type} ${d.ids.map(num).join(' ')}`).filter((d) => d !== 'read 4')], `seed ${seed}`).toEqual(['3', true, true, ['star 4']]);
      // Gmail had it up, and nobody read it.
      expect(s.unread(4), `seed ${seed}`).toEqual([true, true]);
    }
    expect(late).toBeGreaterThan(2);
  }, 30_000);

  it('and that next one, asked for twice by then, comes up a second time in the middle of the trip for the star: Gmail goes on with the trip', () => {
    let late = 0;
    for (const seed of SEEDS) {
      const s = tab(seed);
      s.to(4);
      s.key('s');
      s.until(() => s.at(4, 'all'));
      s.pass(40);
      s.key('j', 'Enter');
      let was = false;
      s.until(() => ((was ||= s.up() === '4'), s.up() === '3'));
      s.until(() => s.at(4, 'all'));
      if (!was) continue;
      late++;
      // (With the email up in the same moment, or its address alone.)
      s.gmail.tab.go('inbox/' + gmailLongId(t(3)), seed % 2 === 0, false);
      s.pass(2);
      expect(s.at(4, 'all'), `seed ${seed}`).toBe(true);
      s.pass(12_000);
      expect([num(s.core.view.open), num(s.w.app.engine.showing()), s.at(3), s.gmail.box.get(t(4))!.starred, s.seen().native], `seed ${seed}`).toEqual(['3', '3', true, true, false]);
    }
    expect(late).toBeGreaterThan(2);
  }, 30_000);

  it('gone on from by j, email after email: only the one the user stays on comes to be seen, and the others are unread', () => {
    let late = 0;
    for (const seed of SEEDS) {
      const s = tab(seed, 1, { page: 9, prefs: { autoRead: false } as never });
      s.key('Enter');
      s.until(() => num(s.w.app.engine.showing()) === '9');
      s.pass(4000);
      s.seen();
      s.key('j');
      s.pass(30);
      s.key('j');
      s.pass(30);
      s.key('j');
      s.pass(6000);
      const { saw, had, native } = s.seen();
      if (/[87]/.test(had)) late++;
      expect([saw.replace('9 ', ''), native, num(s.core.view.open), s.at(6)], `seed ${seed}`).toEqual(['6', false, '6', true]);
      s.key('Escape');
      s.pass(6000);
      expect([s.unread(8), s.unread(7), s.unread(6)], `seed ${seed}`).toEqual([[true, true], [true, true], [false, false]]);
    }
    expect(late).toBeGreaterThan(2);
  });

  it('one the user went to by its address, and one asked for by a key before it was up: that one comes up and stays, and the other never shows', () => {
    let late = 0;
    for (const seed of SEEDS) {
      const s = tab(seed, 1, { page: 9 });
      s.key('Enter');
      s.until(() => num(s.w.app.engine.showing()) === '9');
      s.pass(4000);
      s.gmail.visit('inbox/' + gmailLongId(t(5)));
      s.pass(30);
      s.seen();
      s.key('j');
      s.pass(8000);
      const { saw, had, native } = s.seen();
      if (had.includes('5')) late++;
      expect([saw.replace('9 ', ''), native, num(s.core.view.open), s.at(8)], `seed ${seed}`).toEqual(['8', false, '8', true]);
      s.key('Escape');
      s.pass(6000);
      expect(s.unread(5), `seed ${seed}`).toEqual([true, true]);
    }
    expect(late).toBeGreaterThan(2);
  });

  it("left by the browser's Back before it was up: our list stays, and Gmail goes back to its own", () => {
    for (const seed of SEEDS) {
      const s = tab(seed, 1, { page: 9 });
      s.sentTo(9);
      s.gmail.browserBack();
      s.seen();
      s.pass(4000);
      expect(s.seen(), `seed ${seed}`).toEqual({ saw: '', had: '9', native: false });
      expect([s.gmail.address, s.gmail.onShow, num(s.core.view.open), num(s.core.view.guest), s.unread(9)], `seed ${seed}`).toEqual(['inbox', 'home', '-', '-', [true, true]]);
      // What is asked for next comes as ever, also that very email.
      s.key('Enter');
      s.pass(2500);
      expect([s.seen().saw, s.at(9)], `seed ${seed}`).toEqual(['9', true]);
    }
  });

  it("left for a view of Gmail's own: that one stays, and the email does not show in the moment it is up", () => {
    for (const seed of SEEDS) {
      const s = tab(seed, 1, { page: 9 });
      s.sentTo(9);
      s.gmail.visit('sent');
      s.pass(4000, () => {
        if (s.up() === '9') expect(s.doc.documentElement.getAttribute(STAGE), `seed ${seed}`).not.toBe('native');
      });
      expect([s.seen().saw, s.gmail.address, s.doc.documentElement.getAttribute(STAGE)], `seed ${seed}`).toEqual(['', 'sent', 'native']);
    }
  });

  it('a user in a hurry, over two pages: no email is seen but one they asked for, and Gmail is where they are in the end', () => {
    for (const seed of [1, 2, 3, 4]) {
      const s = tab(seed, 0.6);
      const rand = rng(seed);
      const asked = new Set<string>();
      for (let n = 0; n < 40; n++) {
        const k = ['j', 'j', 'k', 's', 'Enter', 'Escape', 'j', 's', 'e', 'z'][Math.floor(rand() * 10)]!;
        s.key(k);
        const step = (): void => void (s.core.view.open !== null && asked.add(num(s.core.view.open)));
        step();
        s.pass(Math.floor(rand() ** 2 * 400), step);
        const { saw, native } = s.seen();
        expect([saw.split(' ').filter((x) => x && !asked.has(x)), native, s.core.view.guest], `seed ${seed}, key ${n} ${k}`).toEqual([[], false, null]);
      }
      const { open } = s.core.view;
      // (All that waited is told in one go, behind a picture of the email that is up.)
      const there = (): boolean => num(s.w.app.engine.showing()) === num(open) && (open === null ? s.gmail.address === 'inbox' : s.at(Number(num(open))) || s.at(Number(num(open)), 'all'));
      let rests = 0;
      for (let n = 0; n < 40 && rests < 2; n++) {
        s.pass(2000);
        rests = there() ? rests + 1 : 0;
      }
      expect([rests, num(s.w.app.engine.showing()), s.gmail.address], `seed ${seed}`).toEqual([2, num(open), open === null ? 'inbox' : expect.stringContaining(gmailLongId(open))]);
      const { saw, native } = s.seen();
      expect([saw.split(' ').filter((x) => x && !asked.has(x)), native], `seed ${seed}`).toEqual([[], false]);
    }
  });

  it('the user goes to that very email by a click of their own, or by the browser: it is theirs, and shows', () => {
    for (const seed of SEEDS) {
      const s = tab(seed, 0, { page: 9 });
      s.sentTo(9);
      s.gmail.browserBack();
      s.pass(1500);
      // (A link to it in Gmail's own page.)
      const link = s.doc.createElement('a');
      mainView(s.doc)!.append(link);
      link.dispatchEvent(new (s.doc.defaultView!.MouseEvent)('click', { bubbles: true, cancelable: true }) as unknown as Event);
      s.gmail.visit('inbox/' + gmailLongId(t(9)));
      s.seen();
      s.pass(5000);
      expect([s.seen().saw, s.at(9)], `seed ${seed}, a click`).toEqual(['9', true]);

      const b = tab(seed, 0, { page: 9 });
      b.sentTo(9);
      b.gmail.visit('sent');
      b.pass(1000);
      b.gmail.browserBack();
      b.seen();
      b.pass(5000);
      expect([b.seen().saw, b.at(9)], `seed ${seed}, Back`).toEqual(['9', true]);
    }
  });

  it('a click long before, or on what is ours, is no sign of that', () => {
    for (const [on, wait] of [['a', GO_MS + 10], ['#tidings-list a', 0], ['span', 0]] as const) {
      const s = tab(1, 0, { page: 9 });
      s.sentTo(9);
      s.gmail.browserBack();
      s.pass(1500);
      const [of, tag] = on.startsWith('#') ? [s.doc.querySelector('#tidings-list')!, 'a'] : [mainView(s.doc)!, on];
      const el = of.appendChild(s.doc.createElement(tag));
      el.dispatchEvent(new (s.doc.defaultView!.MouseEvent)('click', { bubbles: true, cancelable: true }) as unknown as Event);
      s.pass(wait);
      s.seen();
      s.gmail.tab.go('inbox/' + gmailLongId(t(9)), true, false);
      s.pass(3000);
      expect([s.seen().saw, s.gmail.address], on).toEqual(['', 'inbox']);
    }
  });

  it('long after nobody holds that against it, and where Gmail insists on it, it is let have its way', () => {
    const s = tab(1, 0, { page: 9 });
    s.sentTo(9);
    s.gmail.browserBack();
    s.pass(LATE_MS + 100);
    s.gmail.tab.go('inbox/' + gmailLongId(t(9)), true, false);
    s.until(() => num(s.w.app.engine.showing()) === '9');

    for (const under of ['inbox/', 'all/']) {
      const i = tab(1, 0, { page: 9 });
      i.sentTo(9);
      i.gmail.browserBack();
      i.pass(500);
      for (let n = 0; n < TRIES; n++) {
        i.gmail.tab.go(under + gmailLongId(t(9)), true, false);
        i.pass(60);
        expect([i.gmail.address, i.seen().saw], `${under}, time ${n + 1}`).toEqual(['inbox', '']);
      }
      i.gmail.tab.go(under + gmailLongId(t(9)), true, false);
      i.until(() => num(i.w.app.engine.showing()) === '9');
      i.pass(50);
      expect(i.doc.documentElement.getAttribute(STAGE)).toBe('read-split');
      // And one Escape leads to our list, not to one of Gmail's.
      i.key('Escape');
      i.seen();
      i.pass(3000);
      expect([i.gmail.address, i.gmail.onShow, i.seen()], under).toEqual(['inbox', 'home', { saw: '', had: '9', native: false }]);
    }
  });
});
