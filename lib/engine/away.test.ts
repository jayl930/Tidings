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
import { HOLD_MS, STRAY_MS, type Away, type Trip } from './away';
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
    /** All of this in one look of the engine's: it looks again only after it. */
    inLook(does: () => void): void {
      const e = engine as unknown as { settling: boolean; settle(): void };
      e.settling = true;
      does();
      e.settling = false;
      e.settle();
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
    // (A tab that is loaded again just now is not to begin there: lib/app/errand.ts.)
    expect(s.engine.errand).toBe('all/' + longId(t(3)));
    s.away.back(trip);
    expect(trip).toMatchObject({ view: null, over: true });
    expect([s.gmail.address, s.engine.errand]).toEqual(['inbox', null]);
    // (The browser may have begun to load the tab at that address before Gmail was back. Not once the user is there.)
    expect(s.engine.reloads).toBe('all/' + longId(t(3)));
    s.until(s.isHome, still);
    s.sched.drain();
    expect(s.said).toEqual([]);
    // The way back is written over the step it took: the browser's Back leads where it did.
    expect(s.steps()).toEqual(['inbox', '>inbox*']);
    // However often: one step is all the tab's history grows by.
    s.away.back(s.up(t(2)));
    s.sched.drain();
    expect(s.steps()).toEqual(['inbox', '>inbox*']);
    // (That one is in the inbox and was unread: Gmail has marked it as read, and its row says so.)
    expect(s.said).toEqual(['page', 'news']);
  });

  it("is no place to come back to where the user goes on to a view of Gmail's own meanwhile, however it stands below", () => {
    const s = scene();
    // (From here on it goes out over the step of ours that is there, with a plain one of Gmail's below it.)
    s.away.back(s.up(t(2)));
    s.sched.drain();
    expect(s.steps()).toEqual(['inbox', '>inbox*']);
    s.up(t(3));
    s.gmail.visit('starred');
    s.sched.advance(3000);
    expect(s.gmail.address).toBe('starred');
    s.gmail.browserBack();
    s.sched.advance(3000);
    expect([s.gmail.address, s.engine.showing(), s.engine.atHome()]).toEqual(['inbox', null, true]);
  });

  it('is for one request: nothing else is asked of Gmail before its list is on show again', () => {
    const s = scene();
    const trip = s.up(t(3));
    s.engine.act(1, { type: 'archive' }, [t(2)], 9);
    s.sched.advance(2000);
    expect(s.gmail.address).toBe('all/' + longId(t(3)));
    expect(s.said).toEqual([]);
    s.away.back(trip);
    s.until(() => s.said.length > 0, () => expect(s.said.length === 0 || (s.gmail.address === 'inbox' && s.view() === s.home)).toBe(true));
    expect(s.said).toEqual(['told']);
  });

  it('but an email the user asks for does not wait for that list: Gmail is sent on as soon as its address is the inbox\'s again', () => {
    const s = scene();
    const trip = s.up(t(3));
    s.engine.open(t(2));
    s.sched.advance(2000);
    expect(s.gmail.address).toBe('all/' + longId(t(3)));
    s.away.back(trip);
    const to = 'inbox/' + longId(t(2));
    let list = 0;
    s.until(() => s.gmail.address === to, () => void (s.view() === s.home && list++));
    expect(list).toBe(0);
    s.sched.drain();
    expect([s.gmail.address, s.said]).toEqual([to, [`opened ${t(2)}`]]);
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
    expect([...ways].sort()).toEqual(['>inbox all/' + longId(t(3)) + '* all', 'inbox >inbox*']);
  });

  it('Gmail goes on by itself just as it was told to come back: it is told once more', () => {
    let crossed = 0;
    for (const seed of SEEDS) {
      const s = scene(seed);
      const trip = s.up(t(3));
      s.press(8);
      s.sched.advance(HOLD_MS);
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
      // (As in a tab in which the mail had a row before. Else it comes with the next Refresh: rowsDue.ts.)
      s.gmail.newRows = true;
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
      // (What is told of the inbox is told of its own list: the conversation is in it again. The button was pressed by
      // the scene and not by the engine: its notice counts as one for something the user did.)
      expect(s.said.filter((x) => !['page', 'news', 'rows', 'silent', 'theirs', 'acked'].includes(x)), `seed ${seed}`).toEqual([]);
      expect(s.engine.kept([t(4), t(3), t(2), t(1)]), `seed ${seed}`).toEqual([t(4), t(3), t(2), t(1)]);
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('nor is one the user was on the way to, and left again by a click in our panel', () => {
    // (Random use, 1085,paged: g a and then Home. The mail archived before was back in the inbox.)
    let seen = 0;
    for (const seed of SEEDS) {
      const s = scene(seed, { lateAll: 1 });
      s.engine.allMail();
      s.gmail.visit('all');
      s.sched.advance(50);
      s.engine.goHome();
      let late = false;
      for (let ms = 0; ms < 3000; ms++) {
        s.sched.advance(1);
        const view = s.view();
        if (view && view !== s.home && isList(view)) late = true;
        expect([s.engine.atHome(), s.engine.homeView() === s.home, s.engine.kept([t(3)])], `seed ${seed}`).toEqual([true, true, []]);
      }
      if (late) seen++;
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
    // Within the call itself: a trip begins in the middle of a look, and the next look is another step.
    const now = scene();
    now.inLook(() => {
      now.out(t(3));
      expect(now.gmail.doc.documentElement.hasAttribute(BEHIND)).toBe(true);
    });
    // The user takes Gmail somewhere else: until that is in, what is on show is still ours.
    const s = scene();
    const told = (): boolean => s.gmail.doc.documentElement.hasAttribute(BEHIND);
    s.up(t(3));
    s.gmail.visit('sent');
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
    s.gmail.visit('sent');
    expect(s.engine.errand).toBe(null);
    s.until(() => trip.over);
    s.gmail.visit('all/' + longId(t(3)));
    expect([s.engine.errand, s.engine.reloads]).toEqual([null, null]);
    s.gmail.visit('sent');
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
    // (Whatever ends the need for it has Gmail looked at: its notice here.)
    needed = false;
    (s.gmail as unknown as { note(words: string, undo: null): void }).note('Done.', null);
    s.sched.advance(0);
    expect(s.gmail.address).toBe('inbox');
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

  describe("Gmail's search box", () => {
    /** Someone types there, letter by letter, as the browser does it. */
    function type(s: ReturnType<typeof scene>, letters: string): void {
      const { input } = s.gmail.search;
      const view = s.gmail.doc.defaultView!;
      for (const key of letters) {
        input.dispatchEvent(new view.KeyboardEvent('keydown', { key, bubbles: true }));
        const [from, to, text] = [input.selectionStart!, input.selectionEnd!, input.value];
        input.value = text.slice(0, from) + key + text.slice(to);
        input.setSelectionRange(from + 1, from + 1);
        input.dispatchEvent(new view.Event('input', { bubbles: true }));
      }
    }
    /** What the box shows whoever looks at it, in every frame that is painted from now on: each thing once, as long as it stays. */
    function watch(s: ReturnType<typeof scene>): string[] {
      const { input } = s.gmail.search;
      const root = s.gmail.doc.documentElement;
      const seen: string[] = [];
      const painted = (): void => {
        const drawn = root.hasAttribute('data-tidings-search') && s.gmail.doc.activeElement !== input;
        const now = drawn ? JSON.parse(input.parentElement!.style.getPropertyValue('--tidings-search')) : input.value || input.placeholder;
        if (seen.at(-1) !== now) seen.push(now);
      };
      // (A frame is painted once everyone who waited for it has had their turn. On this page it is counted from the moment
      // it was asked for: this is to begin in the same moment as what it watches.)
      const look = (): void => {
        s.sched.after(0, painted);
        s.gmail.env.frame(look);
      };
      s.gmail.env.frame(look);
      return seen;
    }
    const enter = (s: ReturnType<typeof scene>): void => {
      const { input, form } = s.gmail.search;
      const view = s.gmail.doc.defaultView!;
      input.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      form.dispatchEvent(new view.Event('submit', { bubbles: true, cancelable: true }));
    };
    const caret = (s: ReturnType<typeof scene>): unknown[] => {
      const { input } = s.gmail.search;
      return [s.gmail.doc.activeElement === input, input.value, input.selectionStart, input.selectionEnd, input.selectionDirection];
    };

    it('has the letters typed there and not sent, what is selected of them and the caret, all the way there and back, and its suggestions do not open', () => {
      for (const seed of SEEDS) {
        const s = scene(seed);
        const { search } = s.gmail;
        search.input.focus();
        type(s, 'lunch');
        search.input.setSelectionRange(1, 3, 'backward');
        const { opened } = search;
        const trip = s.out(t(3));
        const seen = watch(s);
        const still = (): void => expect(s.gmail.doc.activeElement === search.input, `seed ${seed}`).toBe(true);
        s.until(() => !!trip.view && emailIn(trip.view) === t(3), still);
        for (let ms = 0; ms < seed * 10; ms++) {
          s.sched.advance(1);
          still();
        }
        s.away.back(trip);
        s.until(s.isHome, still);
        for (let ms = 0; ms < 3000; ms++) {
          s.sched.advance(1);
          still();
        }
        expect(seen, `seed ${seed}`).toEqual(['lunch']);
        expect([caret(s), search.opened - opened], `seed ${seed}`).toEqual([[true, 'lunch', 1, 3, 'backward'], 0]);
        // (Gmail takes it for empty. It hears of the letters when they are to be searched for.)
        expect(search.knows).toBe('');
        enter(s);
        expect(s.gmail.address, `seed ${seed}`).toBe('search/lunch');
      }
    });

    it('loses nothing of what is typed while Gmail is away, at whatever moment', () => {
      for (const seed of SEEDS) {
        const s = scene(seed);
        const { search } = s.gmail;
        search.input.focus();
        type(s, 'ab');
        const trip = s.out(t(3));
        let typed = 'ab';
        /** A letter every 7 ms: before Gmail writes there, right after it, in the frames between. */
        const letters = (): void => {
          if (s.sched.now % 7) return;
          const key = String.fromCharCode(97 + (typed.length % 26));
          type(s, key);
          typed += key;
          expect(caret(s), `seed ${seed}`).toEqual([true, typed, typed.length, typed.length, 'none']);
        };
        s.until(() => !!trip.view && emailIn(trip.view) === t(3), letters);
        s.away.back(trip);
        s.until(s.isHome, letters);
        s.sched.advance(3000);
        expect([search.input.value, search.knows === typed || search.knows === ''], `seed ${seed}`).toEqual([typed, true]);
        enter(s);
        expect(s.gmail.address, `seed ${seed}`).toBe('search/' + typed);
      }
    });

    it('shows the letters that were left in it, and searches for them whichever way it is asked to', () => {
      for (const seed of SEEDS) {
        const s = scene(seed);
        const { search } = s.gmail;
        search.input.focus();
        type(s, 'lunch');
        search.input.setSelectionRange(2, 4);
        search.input.blur();
        const trip = s.out(t(3));
        const seen = watch(s);
        s.until(() => !!trip.view);
        s.away.back(trip);
        s.sched.advance(4000);
        expect([s.isHome(), seen], `seed ${seed}`).toEqual([true, ['lunch']]);
        // By now nothing of it is held any more.
        expect(s.gmail.doc.documentElement.hasAttribute('data-tidings-search')).toBe(false);
        expect(caret(s), `seed ${seed}`).toEqual([false, 'lunch', 2, 4, 'none']);
        const view = s.gmail.doc.defaultView!;
        if (seed % 3 === 0) {
          // Its button is pressed.
          const button = search.form.querySelector('[type="submit"]')!;
          for (const type of ['pointerdown', 'mousedown', 'mouseup']) button.dispatchEvent(new view.MouseEvent(type, { bubbles: true }));
          search.form.dispatchEvent(new view.Event('submit', { bubbles: true, cancelable: true }));
        } else {
          // The user comes into it: Gmail knows the letters from then on.
          search.input.focus();
          expect([search.knows, caret(s)]).toEqual(['lunch', [true, 'lunch', 2, 4, 'none']]);
          enter(s);
        }
        expect(s.gmail.address, `seed ${seed}`).toBe('search/lunch');
      }
    });

    it('has the letters and the caret also where Gmail left an email for all mail by itself, and is brought back from there', () => {
      for (const seed of SEEDS) {
        const s = scene(seed);
        const { search } = s.gmail;
        s.gmail.wanted = t(3);
        s.engine.open(t(3));
        s.until(() => s.engine.showing() === t(3));
        s.sched.advance(4000);
        search.input.focus();
        type(s, 'lunch');
        // Gmail's own Delete is pressed, which takes the focus, and the user is back in the box before Gmail has left the
        // email. (It writes nothing there before its address has changed.)
        s.press(10);
        search.input.focus();
        search.input.setSelectionRange(2, 2);
        const { opened } = search;
        s.until(() => s.away.on);
        const seen = watch(s);
        s.until(s.isHome);
        s.sched.advance(3000);
        expect([seen, caret(s), search.opened - opened], `seed ${seed}`).toEqual([['lunch'], [true, 'lunch', 2, 2, 'none'], 0]);
      }
    });

    it("is Gmail's alone where nothing was put back in it", () => {
      const s = scene();
      const { search } = s.gmail;
      s.away.back(s.up(t(3)));
      s.sched.drain();
      let heard = 0;
      search.input.addEventListener('input', () => heard++);
      search.input.focus();
      enter(s);
      expect([heard, search.knows, s.gmail.address]).toEqual([0, '', 'inbox']);
      // And after the letters that were put back went the way of the user's own, nothing is said of them again.
      type(s, 'abc');
      s.away.back(s.up(t(3)));
      s.sched.drain();
      search.write('of its own');
      heard = 0;
      search.input.blur();
      search.input.focus();
      expect([heard, search.input.value]).toEqual([0, 'of its own']);
    });
  });

  it('is brought back also from where it went by itself: our screen stands from that moment, and nobody was anywhere', () => {
    for (const seed of SEEDS) {
      const s = scene(seed);
      // (In the look that finds it there, as the engine does it: `homeward` in gmailPort.ts. Before that look Gmail was nowhere.)
      s.inLook(() => (s.gmail.visit('all'), s.away.fetch()));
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
