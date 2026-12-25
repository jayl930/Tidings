/**
 * Gmail sent somewhere behind our list, and back (away.ts), in the loop
 * that runs it and on the page made for tests: that nothing of it is told
 * as the user's doing, that our screen stands all the while, and that Gmail
 * is back in the end whatever it does by itself meanwhile.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { PortEvent } from '../core/port';
import { INBOX, type Facts, type ThreadId } from '../core/types';
import { NO_QUIRKS, type Quirks } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { STRAY_MS, type Away, type Trip } from './away';
import { BEHIND } from './column';
import { emailIn, isList, mainView } from './dom';
import { BACK_MS, GmailPort, OPEN_MS } from './gmailPort';
import { longId } from './token';

const t = (n: number): string => 'thread-f:' + n;
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
/** Three conversations of the inbox, and one that is archived. */
const MAILS = [mail(t(4)), mail(t(3), [], { inbox: false }), mail(t(2)), mail(t(1))];
const ALL = /^all(\/|$)/;

const short = (ev: PortEvent): string => ev.type + ('id' in ev ? ` ${ev.id}` : '');

function scene(seed = 1, quirks: Partial<Quirks> = {}, mails: readonly Facts[] = MAILS) {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(seed), { ...NO_QUIRKS, bySelf: 0, ...quirks }, DEFAULT_GROUPING);
  for (const f of mails) {
    gmail.box.set(f.id, f);
    gmail.order.push(f.id);
  }
  const said: string[] = [];
  let stamp = 0;
  const engine = new GmailPort(gmail.env, (ev) => said.push(short(ev)), () => ++stamp);
  gmail.start();
  engine.start();
  sched.drain();
  said.length = 0;
  const { behind: away } = engine as unknown as { behind: Away };
  const s = {
    sched,
    gmail,
    engine,
    away,
    said,
    home: engine.homeView()!,
    view: () => mainView(gmail.doc),
    /** Gmail is sent to a conversation by its id, for nobody the loop knows of. */
    out: (id: ThreadId): Trip => away.go('all/' + longId(id), s, { makes: ALL }),
    /** Time passes, one ms after the other, until `is` holds. `each`: at every one of them. */
    until(is: () => boolean, each: () => void = () => {}): number {
      const from = sched.now;
      while (!is()) {
        if (sched.now - from > 60_000) throw new Error('it never came to that');
        sched.advance(1);
        each();
      }
      return sched.now - from;
    },
    /** Sent there, and the conversation is up. */
    up(id: ThreadId, each?: () => void): Trip {
      const trip = s.out(id);
      s.until(() => !!trip.view && emailIn(trip.view) === id, each);
      return trip;
    },
    /** Gmail is at its inbox's list again. */
    isHome: () => gmail.address === 'inbox' && s.view() === s.home && !away.on,
    /** One of the buttons of Gmail's reader is pressed. */
    press(act: number): void {
      const b = gmail.doc.querySelector(`div.aeH div[gh="mtb"] [act="${act}"]`)!;
      for (const type of ['mousedown', 'mouseup']) b.dispatchEvent(new (b.ownerDocument.defaultView!.MouseEvent)(type, { bubbles: true }));
    },
    steps: () => gmail.history.map((h, i) => (i === gmail.step ? '>' : '') + h.hash + (h.ours ? '*' : '')),
  };
  return s;
}

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe('Gmail sent behind our list', () => {
  it('goes there and comes back: our screen stands all the while, and nothing is told of it', () => {
    const s = scene();
    const still = (): void => {
      expect(s.engine.atHome()).toBe(true);
      expect(s.engine.showing()).toBe(null);
    };
    const trip = s.up(t(3), still);
    expect(trip).toMatchObject({ left: false, late: false, over: false });
    expect(isList(trip.view!)).toBe(false);
    s.sched.advance(300);
    still();
    s.away.back(trip);
    expect(trip).toMatchObject({ view: null, over: true });
    expect(s.gmail.address).toBe('inbox');
    s.until(s.isHome, still);
    s.sched.drain();
    expect(s.said).toEqual([]);
    // The way back is written over the step it took: the browser's Back leads where it did.
    expect(s.steps()).toEqual(['inbox', '>inbox*']);
    // However often: one step is all the tab's history grows by.
    s.away.back(s.up(t(2)));
    s.sched.drain();
    expect(s.steps()).toEqual(['inbox', '>inbox*']);
    expect(s.said).toEqual([]);
  });

  it('is for one request: nothing else is asked of Gmail before its list is on show again', () => {
    const s = scene();
    const trip = s.up(t(3));
    s.engine.open(t(2));
    s.sched.advance(2000);
    expect(s.gmail.address).toBe('all/' + longId(t(3)));
    s.away.back(trip);
    s.until(() => s.gmail.address !== 'inbox', () => expect(s.gmail.address === 'inbox' || s.view() === s.home).toBe(true));
    s.sched.drain();
    expect(s.gmail.address).toBe('inbox/' + longId(t(2)));
    expect(s.said).toEqual([`opened ${t(2)}`]);
    expect(() => scene().away.back(trip)).not.toThrow();
  });

  it('it can be told to come back at once: whatever it had opened by then is not taken for the user\'s', () => {
    for (const seed of SEEDS) {
      const s = scene(seed);
      const trip = s.out(t(3));
      s.sched.advance(seed * 40);
      s.away.back(trip);
      s.until(s.isHome, () => expect([s.engine.atHome(), s.engine.showing()]).toEqual([true, null]));
      s.sched.drain();
      expect(s.said, `seed ${seed}`).toEqual([]);
      expect(s.steps(), `seed ${seed}`).toEqual(['inbox', '>inbox*']);
    }
  });

  it('Gmail goes on by itself from what it was told to change: that is seen, and it is brought back past its own step', () => {
    const ways = new Set<string>();
    for (const seed of SEEDS) {
      const s = scene(seed);
      const trip = s.up(t(3));
      s.press(8);
      s.until(() => trip.left, () => expect(s.engine.atHome()).toBe(true));
      expect(s.gmail.address).toBe('all');
      expect(trip.over).toBe(false);
      s.away.back(trip);
      s.until(s.isHome, () => expect([s.engine.atHome(), s.engine.showing()]).toEqual([true, null]));
      s.sched.drain();
      expect(s.said.filter((x) => x === 'left' || x.startsWith('opened')), `seed ${seed}`).toEqual([]);
      // Whether Gmail wrote over our step or added one of its own: the browser's Back does not lead to what was done there.
      ways.add(s.steps().join(' '));
    }
    expect([...ways].sort()).toEqual(['>inbox all/' + longId(t(3)) + '* all', 'inbox >inbox']);
  });

  it('Gmail goes on by itself just as it was told to come back: it is told once more', () => {
    let crossed = 0;
    for (const seed of SEEDS) {
      const s = scene(seed);
      const trip = s.up(t(3));
      s.press(8);
      // (Gmail puts its own address in the place of ours, as when its step was on the way already.)
      s.away.back(trip);
      s.gmail.tab.go('all', seed % 2 === 0, false);
      if (s.gmail.address === 'all') crossed++;
      s.until(s.isHome, () => expect([s.engine.atHome(), s.engine.showing()]).toEqual([true, null]));
      s.sched.drain();
      expect(s.gmail.address, `seed ${seed}`).toBe('inbox');
      expect(s.view(), `seed ${seed}`).toBe(s.home);
      expect(s.said.filter((x) => x === 'left' || x === 'stale' || x.startsWith('opened')), `seed ${seed}`).toEqual([]);
    }
    expect(crossed).toBe(SEEDS.length);
  });

  it('a list of all mail that comes up late, under the address of the inbox, is not taken for the inbox', () => {
    let seen = 0;
    for (const seed of SEEDS) {
      const s = scene(seed, { lateAll: 1 });
      const trip = s.up(t(3));
      s.press(8);
      s.until(() => trip.left);
      s.away.back(trip);
      let late = false;
      for (let ms = 0; ms < 3000; ms++) {
        s.sched.advance(1);
        const view = s.view();
        if (view && view !== s.home && isList(view) && s.gmail.address === 'inbox') late = true;
        expect([s.engine.atHome(), s.engine.homeView() === s.home]).toEqual([true, true]);
      }
      if (late) seen++;
      expect(s.isHome(), `seed ${seed}`).toBe(true);
      // (What is told of the inbox is told of its own list: the conversation is in it again.)
      expect(s.said.filter((x) => !['page', 'news', 'rows', 'silent'].includes(x)), `seed ${seed}`).toEqual([]);
      expect(s.engine.kept([t(4), t(3), t(2), t(1)]), `seed ${seed}`).toEqual([t(4), t(3), t(2), t(1)]);
    }
    expect(seen).toBeGreaterThan(5);
  });

  it("the page is told for as long as what Gmail has on show is not the user's: an empty inbox has nothing of ours in front of it", () => {
    let seen = 0;
    for (const seed of SEEDS) {
      const s = scene(seed, { lateAll: 0.5 });
      const told = (): boolean => s.gmail.doc.documentElement.hasAttribute(BEHIND);
      expect(told()).toBe(false);
      const trip = s.out(t(3));
      // From the call on: Gmail may show what it is sent to in the next moment.
      expect(told()).toBe(true);
      s.until(() => !!trip.view, () => expect(told()).toBe(true));
      s.press(8);
      s.until(() => trip.left);
      s.away.back(trip);
      let [there, late] = [true, false];
      for (let ms = 0; ms < 3000; ms++) {
        s.sched.advance(1);
        const strange = s.view() !== null && s.view() !== s.home;
        if (!there && strange) late = true;
        if (!strange && s.gmail.address === 'inbox') there = false;
        expect(told(), `seed ${seed}, ${ms} ms on`).toBe(there || strange);
      }
      if (late) seen++;
      expect(told()).toBe(false);
    }
    // (The list of all mail came up late, with Gmail back at its inbox already.)
    expect(seen).toBeGreaterThan(3);
    // The user takes Gmail somewhere else: until that is in, what is on show is still ours.
    const s = scene();
    const told = (): boolean => s.gmail.doc.documentElement.hasAttribute(BEHIND);
    s.up(t(3));
    s.gmail.tab.go('sent', true, false);
    s.until(() => emailIn(s.view()!) === null, () => expect(told()).toBe(emailIn(s.view()!) !== null));
    expect(told()).toBe(false);
    // The engine is stopped in the middle of it.
    const { away, gmail, engine } = scene();
    away.go('sent', gmail);
    engine.stop();
    expect(gmail.doc.documentElement.hasAttribute(BEHIND)).toBe(false);
  });

  it('a new list of the inbox is taken for it all the same, once it has stood for longer than one that was only late', () => {
    const s = scene();
    const trip = s.up(t(3));
    s.away.back(trip);
    s.until(s.isHome);
    // Gmail puts another list in the place of the one it kept, which stays in the page.
    const other = s.home.cloneNode(true) as HTMLElement;
    s.home.removeAttribute('role');
    s.home.parentElement!.append(other);
    s.sched.advance(STRAY_MS - 200);
    expect(s.engine.homeView()).toBe(s.home);
    s.sched.advance(400);
    expect(s.engine.homeView()).toBe(other);
  });

  it('the user takes Gmail somewhere else: it is over at once, and our screen gives way when that is in', () => {
    const s = scene();
    const trip = s.up(t(3));
    s.gmail.tab.go('sent', true, false);
    s.until(() => trip.over);
    expect([trip.view, s.away.on]).toEqual([null, false]);
    // What we had opened is still on show: our screen stands in front of it until the user's view is in.
    s.until(() => emailIn(s.view()!) === null, () => {
      if (emailIn(s.view()!) !== null) expect([s.engine.atHome(), s.engine.showing()]).toEqual([true, null]);
    });
    expect(s.engine.atHome()).toBe(false);
    s.sched.drain();
    expect([s.gmail.address, s.engine.atHome()]).toEqual(['sent', false]);
    expect(s.said).toEqual([]);
    // (An answer that is no longer waited for changes nothing: Gmail is where the user wants it.)
    s.away.back(trip);
    s.sched.drain();
    expect(s.gmail.address).toBe('sent');
  });

  it('the user opens an email of the inbox: what we had opened is not told as that one, though it is still on show under its address', () => {
    const s = scene();
    s.up(t(3));
    s.gmail.tab.go('inbox/' + longId(t(2)), true, false);
    s.until(() => s.engine.showing() !== null, () => expect(s.engine.atHome()).toBe(true));
    s.sched.drain();
    expect(s.said).toEqual([`entered ${t(2)}`]);
  });

  it("the browser's Back brings it to the inbox: it is over, and nothing was opened or left", () => {
    const s = scene();
    const trip = s.up(t(3));
    s.gmail.browserBack();
    s.until(() => trip.over);
    s.until(() => s.view() === s.home, () => expect([s.engine.atHome(), s.engine.showing()]).toEqual([true, null]));
    s.sched.drain();
    expect(s.said).toEqual([]);
    expect(s.steps()[0]).toBe('>inbox');
  });

  it('what it was sent for does not come: that is seen when its time is up', () => {
    const s = scene(1, { refused: 1 });
    const trip = s.out(t(3));
    s.sched.advance(OPEN_MS - 10);
    expect(trip.late).toBe(false);
    s.sched.advance(20);
    expect(trip).toMatchObject({ view: null, late: true, over: false });
    s.away.back(trip);
    s.sched.drain();
    expect(s.isHome()).toBe(true);
    expect(s.said).toEqual([]);
  });

  it('Gmail does not come back: it is sent there again, and nothing it shows is gone by until its list is in and read', () => {
    const s = scene();
    const trip = s.up(t(3));
    const { go } = s.gmail.env;
    // Gmail is deaf to it for a while.
    s.gmail.env.go = () => {};
    s.away.back(trip);
    s.sched.advance(BACK_MS - 10);
    expect([s.away.on, s.engine.atHome()]).toEqual([true, true]);
    s.gmail.env.go = go;
    s.sched.advance(20);
    expect(s.away.on).toBe(false);
    s.sched.drain();
    expect(s.gmail.address).toBe('inbox');
    expect(s.said).toContain('stale');
  });

  it('it stays there while it is needed, and comes back by itself when it is not', () => {
    const s = scene();
    const trip = s.up(t(3));
    let needed = true;
    s.away.backAfter(trip, () => needed);
    s.sched.advance(3000);
    expect(s.gmail.address).toBe('all/' + longId(t(3)));
    needed = false;
    expect(s.until(() => s.gmail.address === 'inbox')).toBeLessThan(60);
    s.sched.drain();
    expect(s.isHome()).toBe(true);
  });

  it('something else waits for Gmail: it stays there half a second longer at most', () => {
    const s = scene();
    s.away.backAfter(s.up(t(3)), () => true);
    s.engine.act(1, { type: 'star', on: true }, [t(2)], 1);
    expect(s.until(() => s.gmail.address === 'inbox')).toBeLessThan(700);
    s.sched.drain();
    expect(s.said.filter((x) => x === 'told' || x === 'acked')).toEqual(['told', 'acked']);
    // (An email is gone to from there: next.test.ts has all that can follow.)
    s.away.backAfter(s.up(t(3)), () => true);
    s.engine.open(t(2));
    expect(s.until(() => s.gmail.address !== 'all/' + longId(t(3)))).toBeLessThan(700);
    expect(s.gmail.address).toBe('inbox/' + longId(t(2)));
    s.sched.drain();
    expect(s.engine.showing()).toBe(t(2));
  });

  it('a Refresh of our own that Gmail was still at is pressed again when it is back', () => {
    const s = scene();
    s.engine.read(INBOX, 1);
    s.sched.drain();
    const had = s.gmail.presses;
    s.said.length = 0;
    s.engine.freshen();
    s.until(() => s.gmail.presses === had + 1);
    const trip = s.up(t(3));
    // (It comes back while the list is not on show: whether that is fresh by now, nothing tells.)
    s.sched.advance(5000);
    expect(s.said).toEqual([]);
    s.away.back(trip);
    s.sched.drain();
    expect(s.gmail.presses).toBe(had + 2);
    expect(s.said).toContain('rows');
  });

  it('the caret stays in the box someone types in while Gmail opens something behind our list, and only then', () => {
    const s = scene();
    const { doc } = s.gmail;
    const box = doc.createElement('input');
    doc.body.append(box);
    /** Gmail gives the focus to what it has on show. */
    const taken = (): boolean => {
      const el = doc.createElement('input');
      s.view()!.append(el);
      el.focus();
      const got = doc.activeElement === el;
      el.remove();
      box.focus();
      return got;
    };
    box.focus();
    expect(taken()).toBe(true);
    const trip = s.up(t(3));
    expect(taken()).toBe(false);
    s.away.back(trip);
    s.until(s.isHome);
    // (What was opened may still get the focus when Gmail is back already.)
    expect(taken()).toBe(false);
    s.sched.advance(STRAY_MS + 200);
    expect(taken()).toBe(true);
    // An email that is opened to be read has the focus, however soon after it that is.
    s.away.back(s.up(t(3)));
    s.until(s.isHome);
    s.engine.open(t(2));
    s.until(() => s.engine.showing() === t(2));
    expect(taken()).toBe(true);
  });

  it('is brought back also from where it went by itself: our screen stands from that moment, and nobody was anywhere', () => {
    for (const seed of SEEDS) {
      const s = scene(seed);
      s.gmail.visit('all');
      s.away.fetch();
      expect(s.engine.atHome(), `seed ${seed}`).toBe(true);
      expect(s.until(s.isHome, () => expect(s.engine.atHome(), `seed ${seed}`).toBe(true)), `seed ${seed}`).toBeLessThan(1000);
      s.sched.advance(STRAY_MS + 200);
      // (Over the step Gmail made: the browser's Back does not lead there.)
      expect([s.isHome(), s.said, s.steps()], `seed ${seed}`).toEqual([true, [], ['inbox', '>inbox']]);
      // Asked for while Gmail is behind our list already: that trip is its own way home.
      const trip = s.up(t(3));
      s.away.fetch();
      expect([trip.over, s.away.on]).toEqual([false, true]);
      s.away.back(trip);
      s.until(s.isHome);
    }
  });

  it('the engine is stopped: Gmail is not left behind', () => {
    const s = scene();
    s.up(t(3));
    s.engine.stop();
    s.sched.drain();
    expect([s.gmail.address, s.view()]).toEqual(['inbox', s.home]);
  });
});
