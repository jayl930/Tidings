/**
 * Gmail's own blink of a star: 2.1s after it was put on, its row loses it
 * for a moment (live 2026-12-24; the page in lib/fakepage does it too). It
 * is not told, and what stays that way is.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { appWorld, pageStarted, type PageWorld } from '../fakepage/world';
import { Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { BLINK_MS, Blinks, STAYS_MS } from './blink';
import { undoLink, type Row } from './dom';
import type { Loop } from './loop';

const t = (n: number): ThreadId => 'thread-f:' + n;
const m = (n: number, more: Partial<Facts> = {}): Facts => mail(t(n), [], { unread: false, ...more });

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

function scene(mails: readonly Facts[], seed = 1) {
  const w = pageStarted(mails, { seed, quirks: { bySelf: 0 } });
  /** What the core said of the star of 2, each time it was another thing than before: with the ms since the scene began. */
  const core: string[] = [];
  /** What Gmail's own row said of it. */
  const row: string[] = [];
  const from = w.sched.now;
  const note = (list: string[], on: boolean): void => {
    const last = list.at(-1)?.split(' ')[0];
    if (last !== (on ? 'on' : 'off')) list.push(`${on ? 'on' : 'off'} ${w.sched.now - from}`);
  };
  const words = (list: string[]): string => list.map((x) => x.split(' ')[0]).join(' ');
  return {
    w,
    core,
    row,
    words,
    star: (on: boolean) => w.core.actOn([t(2)], { type: 'star', on }),
    pass(ms: number) {
      for (let i = 0; i < ms; i += 5) {
        note(core, w.core.facts(t(2))!.starred);
        const star = w.gmail.rowEl(t(2))?.querySelector('.T-KT');
        if (star) note(row, !star.classList.contains('aXw'));
        w.sched.advance(5);
      }
    },
    /** Gmail's own row says that 2 has a star, or none, whatever its mailbox has. */
    says(on: boolean) {
      const star = w.gmail.rowEl(t(2))!.querySelector('.T-KT')!;
      star.className = on ? 'T-KT T-KT-Jp' : 'aXw T-KT';
      // (A row beside it says something else as well: that is how the page is seen to have changed.)
      w.gmail.reword(t(1), `Text ${w.sched.now}`);
    },
    news: () => w.said.filter((ev) => ev.type === 'news').flatMap((ev) => ev.rows.filter((r) => r.id === t(2)).map((r) => r.starred)),
  };
}
/** The user presses this with the mouse. */
const byHand = (w: PageWorld, el: HTMLElement): void => {
  const { MouseEvent } = w.gmail.doc.defaultView as unknown as { MouseEvent: typeof globalThis.MouseEvent };
  w.gmail.byUser(() => ['mousedown', 'mouseup', 'click'].forEach((type) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }))));
};
const over = (w: PageWorld): boolean => w.runner.idle();

describe("Gmail's blink of a star that was put on", () => {
  it('is told nobody: the star is there from the key on, though Gmail\'s row lost it for a moment', () => {
    const s = scene([m(3), m(2), m(1)]);
    s.pass(20);
    s.star(true);
    s.pass(4_000);
    expect(s.words(s.row)).toBe('off on off on');
    expect(s.words(s.core)).toBe('off on');
    expect(s.news()).toEqual([true]);
    expect([over(s.w), s.w.gmail.box.get(t(2))!.starred, s.w.gmail.did.length]).toEqual([true, true, 1]);
    s.w.dispose();
  });

  it('does not show on our own row either', () => {
    const w = appWorld([m(3), m(2), m(1)], { quirks: { bySelf: 0 } });
    w.sched.advance(10_000);
    const star = (el: Element | null | undefined): string => (el?.querySelector('.T-KT:not(.aXw)') ? 'on' : 'off');
    const [ours, theirs]: string[][] = [[], []];
    w.app.core.actOn([t(2)], { type: 'star', on: true });
    for (let i = 0; i < 4_000; i += 5) {
      for (const [list, now] of [[ours, star(w.gmail.doc.querySelector(`#tidings-list [data-tidings-row="${t(2)}"]`))], [theirs, star(w.gmail.rowEl(t(2)))]] as const) if (list!.at(-1) !== now) list!.push(now);
      w.sched.advance(5);
    }
    expect([ours, theirs]).toEqual([['on'], ['off', 'on', 'off', 'on']]);
    w.dispose();
  });

  it('is told as what it is when it does not come back: off for 0.4s, it was taken off somewhere else', () => {
    const s = scene([m(3), m(2), m(1)]);
    s.star(true);
    s.pass(1_000);
    expect(s.words(s.core)).toBe('on');
    const at = s.w.sched.now;
    s.w.gmail.elsewhere(t(2), { type: 'star', on: false });
    s.w.gmail.catchUp();
    s.pass(2_000);
    expect(s.words(s.core)).toBe('on off');
    const told = Number(s.core.at(-1)!.split(' ')[1]) - (at - (s.w.sched.now - 3_000));
    expect(told).toBeGreaterThanOrEqual(STAYS_MS);
    expect(told).toBeLessThan(STAYS_MS + 50);
    expect(s.news()).toEqual([true, false]);
    s.w.dispose();
  });

  it('as often as it does it, each time for less than that', () => {
    const s = scene([m(3), m(2), m(1)]);
    s.star(true);
    s.pass(500);
    for (let i = 0; i < 3; i++) {
      s.says(false);
      s.pass(STAYS_MS - 20);
      s.says(true);
      s.pass(100);
    }
    s.pass(3_000);
    expect(s.words(s.core)).toBe('on');
    s.w.dispose();
  });

  it('is no proof that the star came off, for a user who takes it off just then: it does come off, and a label put on a moment before stays', () => {
    const took: string[] = [];
    // (In these Gmail has its notice for the label up before the label is on its row: the star is up next, in a row that is behind.)
    for (const seed of [4, 8]) {
      for (let gap = 1_100; gap <= 1_900; gap += 50) {
        const s = scene([mail(t(3), ['Work'], { unread: false }), m(2), m(1)], seed);
        s.star(true);
        s.pass(gap);
        s.w.core.actOn([t(2)], { type: 'label', label: 'Work', on: true });
        s.star(false);
        s.w.sched.onMoment = () => {
          const { starred, labels } = s.w.core.facts(t(2))!;
          const now = `${seed}, ${gap}ms:${starred ? ' the star is back' : ''}${labels.includes('Work') ? '' : ' the label is gone'}`;
          if (!now.endsWith(':') && took.at(-1) !== now) took.push(now);
        };
        s.w.sched.advance(8_000);
        const { starred, labels } = s.w.gmail.box.get(t(2))!;
        expect([seed, gap, s.w.runner.idle(), starred, labels]).toEqual([seed, gap, true, false, ['Work']]);
        s.w.sched.onMoment = null;
        s.w.dispose();
      }
    }
    expect(took).toEqual([]);
  });

  it('is only looked for as long as Gmail does it: later a star that goes is gone at once', () => {
    const s = scene([m(3), m(2), m(1)]);
    s.star(true);
    s.pass(BLINK_MS + 500);
    s.says(false);
    s.pass(20);
    expect(s.words(s.core)).toBe('on off');
    s.w.dispose();
  });

  it('of a star nobody here put on is nothing of the kind', () => {
    const s = scene([m(3), m(2, { starred: true }), m(1)]);
    s.pass(20);
    s.says(false);
    s.pass(20);
    expect(s.words(s.core)).toBe('on off');
    s.w.dispose();
  });
});

describe('a star that was taken off', () => {
  it('and shows once more for a moment is off all the while; shown for 0.4s, it is on', () => {
    const s = scene([m(3), m(2, { starred: true, star: null }), m(1)]);
    s.pass(20);
    s.star(false);
    s.pass(1_500);
    expect(s.words(s.row)).toBe('on off');
    s.says(true);
    s.pass(280);
    s.says(false);
    s.pass(500);
    expect(s.words(s.core)).toBe('on off');
    s.says(true);
    s.pass(STAYS_MS + 50);
    expect(s.words(s.core)).toBe('on off on');
    s.w.dispose();
  });

  it('and is put on again right away is on at once: what Gmail is told last counts, and its row is the proof of each', () => {
    for (const gap of [0, 150, 900]) {
      const s = scene([m(3), m(2), m(1)]);
      s.star(true);
      s.pass(gap || 500);
      for (const on of [false, true]) {
        s.star(on);
        s.pass(gap);
      }
      s.pass(4_000);
      expect([gap, s.words(s.core)]).toEqual([gap, gap ? 'on off on' : 'on']);
      expect([over(s.w), s.w.gmail.box.get(t(2))!.starred]).toEqual([true, true]);
      expect(s.w.said.filter((ev) => ev.type === 'silent' || ev.type === 'refused')).toEqual([]);
      s.w.dispose();
    }
  });
});

describe('a star that was put on and is to come off a moment later', () => {
  it("in the reader, seen to be off there: Gmail's list is gone by the moment it is back, also at the time Gmail blinks the star that was put on", () => {
    for (let back = 500; back <= 1_500; back += 100) {
      const s = scene([m(3), m(2), m(1)]);
      s.w.gmail.keys = true;
      // (Up once before, it is up again in 0.2 s.)
      s.w.core.open(t(2));
      s.pass(3_000);
      s.w.core.close();
      s.pass(1_000);
      s.star(true);
      s.pass(300);
      s.w.core.open(t(2));
      s.pass(700);
      s.star(false);
      s.pass(back);
      expect([s.w.gmail.opened, s.w.gmail.box.get(t(2))!.starred]).toEqual([t(2), false]);
      const from = s.w.said.length;
      s.w.core.close();
      while (s.w.gmail.onShow !== 'home') s.pass(5);
      s.pass(50);
      expect([back, s.w.said.slice(from).filter((ev) => ev.type === 'page').length]).toEqual([back, 1]);
      s.w.dispose();
    }
  });

  /** What is known of the star of 2, by the row as it is read at each of these moments (ms since it was put on). Told off 0.5 s after it was put on, before its row had shown anything of that. */
  function reads(at: readonly [ms: number, on: boolean][], o: { inReader?: boolean; notice?: number } = {}): string {
    const sched = new Sched();
    const after = (ms: number, fn: () => void) => {
      let on = true;
      sched.after(ms, () => on && fn());
      return () => void (on = false);
    };
    const loop = { env: { now: () => sched.now, after }, reread: () => {} } as unknown as Loop;
    const blinks = new Blinks(loop);
    const row = (on: boolean): Row => ({ id: t(2), facts: m(2, { starred: on, star: on ? 'red-bang' : null }) }) as Row;
    const is = (on: boolean): string => {
      const [r] = blinks.steady([row(on)]);
      return r!.facts.starred ? `on ${r!.facts.star}` : 'off';
    };
    blinks.told([t(2)], true);
    const from = sched.now;
    sched.advance(100);
    is(true);
    sched.advance(400);
    if (o.inReader) blinks.off(t(2));
    blinks.told([t(2)], false);
    if (o.notice !== undefined) blinks.by([t(2)], () => sched.now - from >= o.notice!);
    const words = at.map(([ms, on]) => (sched.advance(from + ms - sched.now), is(on)));
    blinks.stop();
    return words.join(', ');
  }

  it("is on until its row has said otherwise for 0.4 s, at the time Gmail blinks the star that was put on: a row that has it back a moment later has lost nothing", () => {
    expect(reads([[2_100, false], [2_170, true], [2_300, false], [2_100 + STAYS_MS + 50, false]])).toBe('on red-bang, on red-bang, on red-bang, on red-bang');
    expect(reads([[2_100, false], [2_100 + STAYS_MS - 1, false], [2_100 + STAYS_MS, false]])).toBe('on red-bang, on red-bang, off');
  });

  it('is off as soon as its row says so at any other time', () => {
    expect(reads([[600, false], [2_100, false]])).toBe('off, off');
    expect(reads([[1_700, true], [2_700, false]])).toBe('on red-bang, off');
  });

  it("is off at once where that is known: by Gmail's notice, or by the email itself, seen without one in Gmail's reader", () => {
    expect(reads([[2_100, false]], { inReader: true })).toBe('off');
    expect(reads([[2_100, false], [2_150, false]], { notice: 2_120 })).toBe('on red-bang, off');
  });
});

describe('a star that Gmail said it took off, and has put back by its own Undo before its row showed either', () => {
  for (const [who, back] of [
    ['z', (s: ReturnType<typeof scene>) => void s.w.core.undo()],
    ["the user's own press on it", (s: ReturnType<typeof scene>) => byHand(s.w, undoLink(s.w.gmail.doc)!)],
  ] as const) {
    it(`by ${who}: it is on from then on, and Gmail is told nothing more`, () => {
      for (const seed of [1, 2, 3, 4]) {
        // (With several kinds of star in use, "Remove star" of Gmail's menu takes it off: that has a notice.)
        const s = scene([m(3), m(2), m(1)], seed);
        s.w.gmail.kinds = 3;
        s.star(true);
        s.pass(300);
        s.w.gmail.rowsMs = [600, 600];
        s.star(false);
        for (let ms = 0; !undoLink(s.w.gmail.doc); ms++) {
          if (ms > 5_000) throw new Error('no Undo came');
          s.w.sched.advance(1);
        }
        s.w.sched.advance(20);
        expect([s.w.gmail.box.get(t(2))!.starred, s.w.core.facts(t(2))!.starred], `seed ${seed}`).toEqual([false, false]);
        back(s);
        const told = s.w.gmail.did.length;
        const off: number[] = [];
        for (let ms = 0; ms < 4_000; ms++) {
          s.w.sched.advance(1);
          if (!s.w.core.facts(t(2))!.starred) off.push(ms);
        }
        expect([off, s.w.gmail.box.get(t(2))!.starred, s.w.gmail.did.length - told], `seed ${seed}`).toEqual([[], true, who === 'z' ? 1 : 0]);
        s.w.dispose();
      }
    });
  }
});
