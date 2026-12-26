/**
 * The star in the head of the email in Gmail's reader: Gmail draws it once
 * more as it was, some 2s after it changed (the page in lib/fakepage does it
 * too). Nobody gets to see that, and what stays that way is seen.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { pageStarted, type PageWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { STAYS_MS } from './blink';
import { STAR } from './headStar';

const t = (n: number): ThreadId => 'thread-f:' + n;
const m = (n: number, more: Partial<Facts> = {}): Facts => mail(t(n), [], { unread: false, ...more });

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

/** The email 2 is up, and has these stars, one for each of its messages. */
function scene(stars: boolean[], seed = 1) {
  const w = pageStarted([m(3), m(2, { starred: stars.some(Boolean) }), m(1)], { seed, quirks: { bySelf: 0 } });
  w.gmail.keys = true;
  w.gmail.messages.set(t(2), stars);
  const { doc } = w.gmail;
  const css = doc.createElement('style');
  css.textContent = '.T-KT { background-image: url("none.png"); } .T-KT.T-KT-Jp { background-image: url("yellow.png"); }';
  doc.head.append(css);
  w.core.open(t(2));
  w.sched.advance(4000);
  expect(w.gmail.opened).toBe(t(2));
  const all = (): HTMLElement[] => [...doc.querySelectorAll<HTMLElement>('.adn [data-star]')];
  const look = (star: HTMLElement): string => (/(\w+)\.png/.exec(doc.defaultView!.getComputedStyle(star).backgroundImage)?.[1] === 'yellow' ? 'on' : 'off');
  /** What the user sees of the stars, and what Gmail's own say, each time that was another thing than before. */
  const seen: string[] = [];
  const gmails: string[] = [];
  const note = (list: string[], now: string): void => void (list.at(-1) !== now && list.push(now));
  return {
    w,
    all,
    seen,
    gmails,
    /** As the core has it done when s is pressed. */
    star: (on: boolean) => w.core.actOn([t(2)], { type: 'star', on }),
    pass(ms: number): void {
      for (let i = 0; i < ms; i += 2) {
        note(seen, all().map(look).join(' '));
        note(gmails, all().map((s) => (s.classList.contains('T-KT-Jp') ? 'on' : 'off')).join(' '));
        w.sched.advance(2);
      }
    },
    /** Nothing of ours is left on Gmail's page. */
    clean: () => !doc.querySelector(`[${STAR}], #tidings-head-star`),
  };
}
type Scene = ReturnType<typeof scene>;
const end = ({ w }: { w: PageWorld }): void => w.dispose();

describe('the star in the head of the email that is up', () => {
  it.each([
    [true, 'off', 'on'],
    [false, 'on', 'off'],
  ])('put on (%s) is steady from the key on, though Gmail draws it once more as it was', (on, was, is) => {
    for (const seed of [1, 2, 3]) {
      const s = scene([!on], seed);
      s.pass(20);
      s.star(on);
      s.pass(6000);
      expect(s.gmails).toEqual([was, is, was, is]);
      expect(s.seen).toEqual([was, is]);
      expect(s.clean()).toBe(true);
      end(s);
    }
  });

  it('of several messages the one that changed is held, and the others look as they are', () => {
    const s = scene([false, false, false]);
    s.pass(20);
    s.star(true);
    s.pass(6000);
    expect(s.gmails).toEqual(['off off off', 'off off on', 'off off off', 'off off on']);
    expect(s.seen).toEqual(['off off off', 'off off on']);
    expect(s.clean()).toBe(true);
    end(s);
  });

  /** Gmail draws the star as it says, whatever its mailbox has. */
  const says = (s: Scene, on: boolean): void => {
    s.all()[0]!.className = on ? 'T-KT byM T-KT-Jp' : 'T-KT';
    // (That is how the page of the test is seen to have changed.)
    (s.w.gmail as unknown as { touch(el: Element): void }).touch(s.w.gmail.doc.querySelector('div[role="main"]')!);
    s.w.sched.advance(1);
  };

  it('that Gmail takes off again for good is seen to be off a moment later', () => {
    const s = scene([false]);
    s.pass(20);
    s.star(true);
    s.pass(1000);
    says(s, false);
    s.pass(STAYS_MS - 50);
    expect(s.seen.at(-1)).toBe('on');
    s.pass(100);
    expect([s.seen, s.clean()]).toEqual([['off', 'on', 'off'], true]);
    end(s);
  });

  it('changed anew by the user shows what they did at once, also while it is held', () => {
    for (const how of ['key', 'click']) {
      const s = scene([false]);
      s.pass(20);
      s.star(true);
      s.pass(1000);
      const { doc } = s.w.gmail;
      const win = doc.defaultView!;
      s.all()[0]!.dispatchEvent(how === 'key' ? new win.KeyboardEvent('keydown', { key: 's', bubbles: true }) : new win.MouseEvent('click', { bubbles: true }));
      says(s, false);
      s.pass(20);
      expect([how, s.seen.at(-1), s.clean()]).toEqual([how, 'off', true]);
      end(s);
    }
  });

  it('clicked on by the user is never drawn as it was, not for a moment', () => {
    const s = scene([false]);
    s.pass(20);
    s.star(true);
    s.pass(1000);
    let held = false;
    s.w.sched.onMoment = () => void (held ||= !s.clean());
    // (Gmail is a moment behind the click.)
    const star = s.all()[0]!;
    star.addEventListener('click', (e) => e.stopPropagation());
    star.dispatchEvent(new (s.w.gmail.doc.defaultView!.MouseEvent)('click', { bubbles: true }));
    s.pass(60);
    says(s, false);
    s.pass(500);
    expect([held, s.seen.at(-1)]).toEqual([false, 'off']);
    end(s);
  });

  it('is let go of once another email is up, or bundles are switched off', () => {
    for (const how of ['another', 'off']) {
      const s = scene([false]);
      s.star(true);
      s.pass(1000);
      says(s, false);
      s.pass(20);
      expect(s.clean()).toBe(false);
      if (how === 'off') s.w.engine.stop();
      else {
        s.w.core.open(t(1));
        s.pass(3000);
      }
      expect([how, s.clean()]).toEqual([how, true]);
      end(s);
    }
  });
});
