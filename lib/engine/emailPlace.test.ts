/**
 * The place the user reads at in an email, while Gmail builds that anew. The
 * page has no layout here: how long the email is and where its texts stand is
 * said by the test, and so is what the browser would tell: of a box that came to
 * another size, and of no other. The one child of what scrolls is never such a
 * box, as on real Gmail. In a real browser, frame by frame: e2e/v2-rebuilt.mjs.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { Sched } from '../sim/sched';
import { EmailPlace, LATE_MS, LONG_MS, OPENING_MS, SETTLE_MS, WAIT_MS } from './emailPlace';
import { STILL_ID } from './reader';

const A: ThreadId = 'thread-f:1';
/** An email as Gmail writes it: `texts` messages, each 1000px high, below a head of 100px. */
const written = (texts: number): string => `<div class="aeF"><div role="main"><div class="ha"><h2 class="hP" data-thread-perm-id="${A}">Subject</h2></div><div class="h7">${Array.from({ length: texts }, (_, i) => `<div class="adn" data-legacy-message-id="m${i}"><div class="a3s"><p>Text</p><img src="line"></div></div>`).join('')}</div></div></div>`;

/** `hidden`: an attachment stands in each message, and Gmail hides its text. */
function email({ texts = 2, waits = OPENING_MS, hidden = false } = {}) {
  const sched = new Sched();
  const doc = new Window().document as unknown as Document;
  const win = doc.defaultView!;
  doc.body.innerHTML = `<div class="nH bkK"><div class="nH"><div class="Tm">${written(texts)}</div></div></div>`;
  /** What stands above the text, how high a message is, how far down in it there is a line to go by (a picture stands for it here; null: none has a place), and how often anything was measured. */
  const state = { head: 100, high: 1000, line: null as number | null, asked: 0, open: A as ThreadId | null };
  const tops = new WeakMap<Element, number>();
  const proto = win.HTMLElement.prototype as unknown as HTMLElement;
  const long = (el: Element): number => (el.querySelector('.h7') ? state.head : 0) + el.querySelectorAll('.a3s').length * state.high;
  const scrollTop = (el: Element): number => Math.max(0, Math.min(tops.get(el) ?? 0, long(el) - 500));
  Object.defineProperty(proto, 'clientHeight', { configurable: true, get: () => 500 });
  Object.defineProperty(proto, 'scrollHeight', { configurable: true, get: function (this: Element) { return long(this); } });
  Object.defineProperty(proto, 'scrollTop', {
    configurable: true,
    get: function (this: Element) { return state.asked++, scrollTop(this); },
    set: function (this: Element, v: number) { tops.set(this, v), tops.set(this, scrollTop(this)); },
  });
  proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
    state.asked++;
    if (this.matches('img')) {
      const text = this.closest<HTMLElement>('.a3s')!;
      const its = text.getBoundingClientRect().top + (parseFloat(text.style.paddingTop) || 0) + (state.line ?? 0);
      return (state.line === null ? { top: 0, bottom: 0, width: 0, height: 0 } : { top: its, bottom: its + 20, width: 20, height: 20 }) as DOMRect;
    }
    if (hidden && this.matches('.a3s')) return { top: 0, bottom: 0, width: 0, height: 0 } as DOMRect;
    if (this.matches('.Tm')) return { top: 64, bottom: 564, height: 500 } as DOMRect;
    const el = this.closest('.Tm')!;
    const at = this.matches('.a3s') ? state.head + [...el.querySelectorAll('.a3s')].indexOf(this) * state.high : 0;
    const rises = parseFloat(el.querySelector<HTMLElement>('.aeF')!.style.getPropertyValue('translate').split(' ')[1]!) || 0;
    const top = 64 + at - scrollTop(el) + rises;
    return { top, bottom: top + state.high, height: state.high } as DOMRect;
  };
  /** How high the browser would say a box is: what scrolls and its one child as high as the window has it, all else as high as what is in it. */
  const high = (el: Element): number => (!el.isConnected ? 0 : el.matches('.Tm, .aeF') ? 500 : el.matches('.ha, h2') ? state.head : el.closest('.a3s') ? state.high + (state.line ?? 0) : long(el));
  const watchers = new Set<() => void>();
  const sizes = new Set<() => void>();
  const after = (ms: number, fn: () => void) => {
    let on = true;
    sched.after(ms, () => on && fn());
    return () => void (on = false);
  };
  const hears = (set: Set<() => void>) => (_: unknown, fn: () => void) => (set.add(fn), () => set.delete(fn));
  const resized = (els: readonly Element[], fn: () => void) => {
    let was: string | null = null;
    const look = (): void => {
      const now = els.map(high).join();
      if (now !== was) (was = now), fn();
    };
    sizes.add(look);
    // (Once soon after it is asked, as the browser does.)
    const first = after(0, look);
    return () => (first(), void sizes.delete(look));
  };
  const hide = (): void => doc.querySelectorAll<HTMLElement>('.a3s').forEach((text) => hidden && (text.style.display = 'none'));
  hide();
  const place = new EmailPlace({ doc, now: () => sched.now, after, watch: hears(watchers), sizes: resized }, () => state.open);
  const el = doc.querySelector<HTMLElement>('.Tm')!;
  const all = (set: Set<() => void>) => [...set].forEach((fn) => fn());
  const e = {
    sched, doc, state, place, el,
    /** The page is another than before, and whoever watches it is told. */
    changed: () => all(watchers),
    sized: () => all(sizes),
    scrolled: (of: Element = el) => void of.dispatchEvent(new win.Event('scroll') as unknown as Event),
    hand: (type: 'wheel' | 'mousedown', on: Element = el) => void on.dispatchEvent(new win.MouseEvent(type, { bubbles: true }) as unknown as Event),
    key: (key: string) => void doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true }) as unknown as Event),
    /** The user turns the wheel until the email is there. */
    read: (top: number) => (e.hand('wheel'), (el.scrollTop = top), e.scrolled()),
    /** The messages go, and the email is at its top. */
    empties: () => (doc.querySelector('.h7')?.remove(), void (el.scrollTop = el.scrollTop)),
    fills: (n = texts) => {
      const now = new win.DOMParser().parseFromString(written(n), 'text/html') as unknown as Document;
      doc.querySelector('[role="main"]')!.append(now.querySelector('.h7')!);
      hide();
    },
    /** Gmail builds it anew, in one go. */
    rebuilt: (n = texts) => (e.empties(), e.fills(n), e.changed()),
    down: () => scrollTop(el),
  };
  place.fresh(A);
  sched.advance(waits);
  return e;
}

describe('the place the user reads at', () => {
  it('is there again in the step in which Gmail built the email anew, each time it does', () => {
    const e = email();
    e.read(200);
    e.sched.advance(5000);
    for (const ms of [0, 60, 900, 4000]) {
      e.sched.advance(ms);
      e.empties();
      expect(e.down()).toBe(0);
      e.fills();
      e.changed();
      expect([ms, e.down()]).toEqual([ms, 200]);
      e.scrolled();
    }
  });

  it('is where the text stands, not where it is drawn while the email rises into its place', () => {
    const e = email();
    const all = e.doc.querySelector<HTMLElement>('.aeF')!;
    all.style.setProperty('translate', '0 18px');
    e.read(200);
    all.style.removeProperty('translate');
    e.rebuilt();
    expect(e.down()).toBe(200);
  });

  it('as soon as its text is there, where that comes later, and not further than it goes until then', () => {
    const e = email();
    e.read(1300);
    e.empties();
    e.changed();
    e.scrolled();
    e.sched.advance(WAIT_MS - 100);
    e.fills(1);
    e.changed();
    expect(e.down()).toBe(0);
    e.fills(2);
    e.doc.querySelector('.h7')!.remove();
    e.changed();
    expect(e.down()).toBe(1300);
    // From then on Gmail has as long as ever to go on with it.
    e.sched.advance(SETTLE_MS - 100);
    e.el.scrollTop = 0;
    e.scrolled();
    expect(e.down()).toBe(1300);
    // Its pictures are not loaded yet, and it is shorter for that.
    e.state.high = 400;
    e.rebuilt();
    expect(e.down()).toBe(400);
    e.state.high = 1000;
    e.sized();
    expect(e.down()).toBe(1300);
    // It never comes: after a while the email stands as it is, whatever else changes on the page.
    e.empties();
    for (let i = 0; i < 6; i++) (e.changed(), e.sched.advance(WAIT_MS / 6 + 1));
    e.fills();
    e.scrolled();
    e.changed();
    expect(e.down()).toBe(0);
  });

  it('is where the text stands: what stands above it comes later, and nothing the user sees moves', () => {
    const e = email();
    e.read(200);
    e.state.head = 12;
    e.rebuilt();
    expect(e.down()).toBe(112);
    e.scrolled();
    e.state.head = 100;
    e.sized();
    expect(e.down()).toBe(200);
  });

  it('at the top the text keeps the room for that, until it is there, and not for long', () => {
    const e = email();
    const room = (): string => e.doc.querySelector<HTMLElement>('.a3s')!.style.paddingTop;
    for (const [down, px] of [[0, '88px'], [50, '38px']] as const) {
      e.read(down);
      e.sched.advance(3000);
      e.state.head = 12;
      e.rebuilt();
      expect([down, e.down(), room()]).toEqual([down, 0, px]);
      e.sched.advance(50);
      e.state.head = 100;
      e.sized();
      expect([down, e.down(), room()]).toEqual([down, down, '']);
      // It does not come: the text is where Gmail has it.
      e.sched.advance(3000);
      e.state.head = 12;
      e.rebuilt();
      e.sched.advance(LATE_MS + 1);
      expect([down, room()]).toEqual([down, '']);
      e.changed();
      expect([down, room()]).toEqual([down, '']);
      e.state.head = 100;
      e.sized();
    }
  });

  it('is the line the user reads, though its message begins where it did: the pictures above it come one by one', () => {
    const e = email();
    e.state.line = 400;
    e.read(300);
    e.state.line = 96;
    e.rebuilt();
    expect(e.down()).toBe(0);
    e.state.line = 138;
    e.sized();
    expect(e.down()).toBe(38);
    e.scrolled();
    // Longer than an email is held that stands as it did.
    e.sched.advance(SETTLE_MS + 400);
    e.el.scrollTop = 0;
    e.scrolled();
    expect(e.down()).toBe(38);
    e.state.line = 400;
    e.sized();
    expect(e.down()).toBe(300);
    // One that never comes: after a while the email is whoever's scrolls it.
    e.sched.advance(3000);
    e.state.line = 200;
    e.rebuilt();
    expect(e.down()).toBe(100);
    e.sched.advance(LONG_MS + 1);
    e.el.scrollTop = 60;
    e.scrolled();
    expect(e.down()).toBe(60);
  });

  it('is waited for where it is a picture that has no place yet', () => {
    const e = email();
    e.state.line = 250;
    e.read(355);
    e.state.line = null;
    e.rebuilt();
    expect(e.down()).toBe(355);
    e.sched.advance(SETTLE_MS + 400);
    // (By then something above it is 50px higher as well.)
    e.state.line = 300;
    e.sized();
    expect(e.down()).toBe(405);
  });

  it('and the wheel wins over that as over all else', () => {
    const e = email();
    e.state.line = 400;
    e.read(300);
    e.state.line = 138;
    e.rebuilt();
    e.hand('wheel');
    e.el.scrollTop = 90;
    e.scrolled();
    // (The browser itself holds the text as the picture comes.)
    e.state.line = 400;
    e.el.scrollTop = 352;
    e.scrolled();
    e.sized();
    expect(e.down()).toBe(352);
  });

  it('at the top the line has room above it for as long as the text would', () => {
    const e = email();
    const room = (): string => e.doc.querySelector<HTMLElement>('.a3s')!.style.paddingTop;
    e.state.line = 60;
    e.read(0);
    e.state.line = 18;
    e.rebuilt();
    expect(room()).toBe('42px');
    e.changed();
    expect(room()).toBe('42px');
    e.state.line = 60;
    e.sized();
    expect([room(), e.down()]).toEqual(['', 0]);
  });

  it.each([['its size', false], ['its scrolling', true]])('what the layout alone cuts short is there again with it, but not what the user made shorter; %s is told first', (_, first) => {
    const e = email();
    e.read(1300);
    e.rebuilt();
    e.sched.advance(3000);
    const hidden = (high: number): void => {
      e.state.high = high;
      e.el.scrollTop = e.down();
      if (first) e.scrolled();
      e.sized();
      if (!first) e.scrolled();
    };
    hidden(0);
    expect(e.down()).toBe(0);
    hidden(1000);
    expect(e.down()).toBe(1300);
    e.sched.advance(3000);
    expect(e.down()).toBe(1300);
    e.hand('mousedown', e.doc.querySelector('.a3s')!);
    hidden(400);
    hidden(1000);
    expect(e.down()).toBe(400);
  });

  it.each<[string, (e: ReturnType<typeof email>) => void]>([
    ['the wheel', (e) => e.hand('wheel')],
    ['a click in the email, or on its scroll bar', (e) => e.hand('mousedown')],
    ['a key that scrolls', (e) => e.key('End')],
    ["Gmail's n", (e) => e.key('n')],
    ['a key of ours', (e) => e.place.moved()],
  ])('%s ends it at once', (_, does) => {
    const e = email();
    e.read(200);
    e.rebuilt();
    does(e);
    e.el.scrollTop = 40;
    e.scrolled();
    e.changed();
    expect(e.down()).toBe(40);
    // And from there it is kept.
    e.rebuilt();
    expect(e.down()).toBe(40);
  });

  it('any other key does not, nor a press beside the email, nor Gmail scrolling it', () => {
    const e = email();
    e.read(200);
    e.rebuilt();
    e.key('z');
    e.hand('mousedown', e.doc.body);
    e.hand('wheel', e.doc.body);
    e.el.scrollTop = 0;
    e.scrolled();
    expect(e.down()).toBe(200);
  });

  it('with nothing built anew it goes along with whatever scrolls the email: the search in the page, a link in the text', () => {
    const e = email();
    e.read(200);
    e.sched.advance(SETTLE_MS + 1);
    e.el.scrollTop = 900;
    e.scrolled();
    expect(e.down()).toBe(900);
    e.sched.advance(1000);
    e.rebuilt();
    expect(e.down()).toBe(900);
  });

  it.each([['nothing built anew just before', 3000], ['Gmail still building it', 100]])('a label put on makes the head higher and one taken off lower, and Gmail scrolls by as much: the text stays; with %s', (_, waits) => {
    const e = email();
    e.read(200);
    e.rebuilt();
    e.sched.advance(waits);
    for (const [head, down] of [[128, 228], [100, 200]] as const) {
      e.state.head = head;
      e.el.scrollTop = down;
      e.changed();
      e.sized();
      e.scrolled();
      e.changed();
      expect([head, e.down()]).toEqual([head, down]);
      // And that is the place it is kept in.
      e.sched.advance(waits);
      e.rebuilt();
      expect([head, e.down()]).toEqual([head, down]);
      e.sched.advance(waits);
    }
  });

  it('also in an email with attachments alone, whose text is hidden', () => {
    const e = email({ hidden: true });
    e.read(200);
    e.sched.advance(5000);
    e.rebuilt();
    expect(e.down()).toBe(200);
  });

  it('Gmail may send the email to its top first, and build it a moment later', () => {
    const e = email();
    e.read(200);
    e.sched.advance(3000);
    e.el.scrollTop = 0;
    e.scrolled();
    e.sched.advance(50);
    e.rebuilt();
    expect(e.down()).toBe(200);
    // (Long after it that is a place like any other.)
    e.sched.advance(3000);
    e.el.scrollTop = 0;
    e.scrolled();
    e.sched.advance(1000);
    e.rebuilt();
    expect(e.down()).toBe(0);
  });

  // (Live round 25: `Space` and `z z` behind it, 751px to 0, in the quick runs alone.)
  it.each([
    ['Gmail sends it to its top first', false],
    ['the layout alone cuts it short first', true],
  ])('nor is it lost right after a Space, a wheel or an arrow that leads down; %s', (_, cut) => {
    const hands: ((e: ReturnType<typeof email>) => void)[] = [(e) => e.place.moved(true), (e) => e.key('PageDown'), (e) => e.key(' ')];
    for (const hand of hands)
      for (const ms of [0, 100, 450, 900]) {
        const e = email();
        hand(e);
        // (Smoothly: it is on its way for a while.)
        for (const top of [200, 500, 751]) (e.el.scrollTop = top), e.scrolled(), e.sched.advance(16);
        e.sched.advance(ms);
        if (cut) {
          e.state.high = 60;
          e.el.scrollTop = e.down();
          e.sized();
        } else e.el.scrollTop = 0;
        e.scrolled();
        e.sched.advance(30);
        e.state.high = 1000;
        e.rebuilt();
        e.sized();
        expect([ms, e.down()]).toEqual([ms, 751]);
      }
  });

  it('one that leads up is the user going up', () => {
    for (const hand of [(e: ReturnType<typeof email>) => e.place.moved(), (e: ReturnType<typeof email>) => e.key('Home')]) {
      const e = email();
      e.read(751);
      e.sched.advance(3000);
      hand(e);
      e.el.scrollTop = 0;
      e.scrolled();
      e.sched.advance(50);
      e.rebuilt();
      expect(e.down()).toBe(0);
    }
  });

  it('an email that has just come up is scrolled by Gmail as it likes, until the user touches it', () => {
    const e = email({ waits: 0 });
    e.el.scrollTop = 700;
    e.scrolled();
    e.rebuilt();
    e.el.scrollTop = 900;
    e.scrolled();
    expect(e.down()).toBe(900);
    e.hand('wheel');
    e.rebuilt();
    expect(e.down()).toBe(900);
  });

  it('a reply at the end moves nothing, and the text is known by its message', () => {
    const e = email();
    e.read(1300);
    e.fills(3);
    e.doc.querySelector('.h7')!.remove();
    e.changed();
    expect(e.down()).toBe(1300);
    // The first message is folded now: the one the user reads is the first with a text.
    e.sched.advance(100);
    e.empties();
    e.fills(3);
    e.doc.querySelector('.adn')!.remove();
    e.changed();
    expect(e.down()).toBe(300);
  });

  it('the picture over an email has the place, and the email stays there once that went', () => {
    const e = email();
    e.read(200);
    const card = e.doc.querySelector('.bkK > .nH')!;
    const still = card.cloneNode(true) as HTMLElement;
    still.id = STILL_ID;
    card.after(still);
    const its = still.querySelector<HTMLElement>('.Tm')!;
    its.scrollTop = 200;
    e.changed();
    e.empties();
    e.changed();
    its.scrollTop = 340;
    e.scrolled(its);
    e.fills();
    e.changed();
    expect(e.down()).toBe(0);
    e.el.scrollTop = 340;
    e.scrolled();
    still.remove();
    e.changed();
    e.sched.advance(60);
    e.rebuilt();
    expect(e.down()).toBe(340);
  });

  it('but not a picture of the email before, which stands there until the text of this one is there', () => {
    for (const behind of [true, false]) {
      const e = email();
      const card = e.doc.querySelector('.bkK > .nH')!;
      const still = card.cloneNode(true) as HTMLElement;
      still.id = STILL_ID;
      card.after(still);
      still.querySelector<HTMLElement>('.Tm')!.scrollTop = 200;
      e.place.fresh(A, behind ? 'thread-f:2' : A);
      e.changed();
      still.remove();
      e.changed();
      expect([behind, e.down()]).toEqual([behind, behind ? 0 : 200]);
    }
  });

  it('nor is it lost where the picture goes in the very step in which the email is there again, and Gmail builds that anew after it', () => {
    const e = email({ waits: 0 });
    const card = e.doc.querySelector('.bkK > .nH')!;
    const still = card.cloneNode(true) as HTMLElement;
    still.id = STILL_ID;
    card.after(still);
    still.querySelector<HTMLElement>('.Tm')!.scrollTop = 200;
    // (Nobody tells of a change in between.)
    e.place.fresh(A, A);
    e.el.scrollTop = 200;
    still.remove();
    e.changed();
    e.scrolled();
    e.sched.advance(70);
    e.rebuilt();
    expect(e.down()).toBe(200);
  });

  it('it is nothing to another email, nor to one the user has left', () => {
    const e = email();
    e.read(200);
    e.state.open = 'thread-f:2';
    e.rebuilt();
    expect(e.down()).toBe(0);
    e.state.open = A;
    e.read(200);
    e.doc.querySelector('h2')!.setAttribute('data-thread-perm-id', 'thread-f:2');
    e.rebuilt();
    expect(e.down()).toBe(0);
  });

  it('nothing is measured while nothing falls, and nothing at all is heard after the end', () => {
    const e = email();
    e.read(200);
    e.sched.advance(3000);
    e.state.asked = 0;
    for (let i = 0; i < 50; i++) e.changed();
    expect(e.state.asked).toBe(0);
    e.place.stop();
    e.rebuilt();
    e.sized();
    e.scrolled();
    expect(e.down()).toBe(0);
  });
});
