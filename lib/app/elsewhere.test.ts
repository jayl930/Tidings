/**
 * Mail changed in another tab, on the phone or by a rule, on a page made for
 * the test: when our list has it. Gmail's own list never says so by itself, and
 * the numbers in its menu do after 100 s (lib/fakepage/numbers.ts).
 */
import { describe, expect, it } from 'vitest';
import { isSearch } from '../core/home';
import { INBOX, type Facts, type ListKey, type Op } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { NUMBERS_MS } from '../fakepage/numbers';
import { mail } from '../sim/world';
import { PACE_MS } from './elsewhere';

const t = (n: number): string => 'thread-f:' + n;
const LABELS = [['Work'], ['Home/a'], []];
/** 36 conversations, 12 to a page: 41 to 30, 29 to 18, 17 to 6. Every fourth is unread. */
const box = (): Facts[] => Array.from({ length: 36 }, (_, i) => 41 - i).map((n) => mail(t(n), LABELS[n % 3], { unread: n % 4 === 0 }));

interface Tab {
  w: AppWorld;
  /** What was asked of Gmail since `from`. */
  asked: ListKey[];
  /** Until our list has it, s. Null: not within ten minutes. */
  until(so: () => boolean): number | null;
  facts(n: number): Facts;
}

/** A tab that has been open for two minutes, with its inbox read. */
function tab(o: AppWorldOptions = {}, mails = box()): Tab {
  const w = appWorld(mails, { page: 12, quirks: { bySelf: 0 }, home: true, ahead: false, ...o });
  w.gmail.titles = true;
  w.gmail.numbers.start();
  const asked: ListKey[] = [];
  const { engine } = w.app;
  const read = engine.read.bind(engine);
  engine.read = (list, stamp, page) => (asked.push(list), read(list, stamp, page));
  w.app.core.show(INBOX);
  w.sched.advance(130_000);
  asked.length = 0;
  return {
    w,
    asked,
    until(so) {
      const from = w.sched.now;
      while (!so()) {
        if (w.sched.now - from > 600_000) return null;
        w.sched.advance(100);
      }
      return Math.round((w.sched.now - from) / 1000);
    },
    facts: (n) => w.app.core.facts(t(n))!,
  };
}
const READ: Op = { type: 'read', on: true };
const UNREAD: Op = { type: 'read', on: false };
const ARCHIVE: Op = { type: 'archive' };
const label = (name: string, on: boolean): Op => ({ type: 'label', label: name, on });
const s = NUMBERS_MS / 1000;

describe('mail changed elsewhere, on a further page of the inbox', () => {
  const seen = (op: Op, n: number, so: (f: Facts) => boolean, o: AppWorldOptions = {}, show = INBOX): { after: number | null; asked: ListKey[] } => {
    const g = tab(o);
    g.w.app.core.show(show);
    g.w.sched.advance(5_000);
    g.w.gmail.elsewhere(t(n), op);
    const after = g.until(() => so(g.facts(n)));
    g.w.dispose();
    return { after, asked: g.asked };
  };

  it("read or unread there, or its label changed: a search for that label's mail has it a few seconds after Gmail's number moved", () => {
    for (const [op, n, so] of [
      [READ, 24, (f) => !f.unread],
      [UNREAD, 27, (f) => f.unread],
      [label('Home/a', true), 24, (f) => f.labels.includes('Home/a')],
    ] as [Op, number, (f: Facts) => boolean][]) {
      const { after, asked } = seen(op, n, so);
      expect(after).toBeGreaterThanOrEqual(s);
      expect(after).toBeLessThan(s + 25);
      expect(asked.map(isSearch)).toEqual([true]);
    }
  });

  it('with no label: the whole inbox is read for it', () => {
    const { after, asked } = seen(UNREAD, 26, (f) => f.unread);
    expect(after).toBeLessThan(s + 25);
    expect(asked).toEqual([INBOX]);
  });

  it('a label taken off: the search does not have it, so the whole inbox is read, and no sooner than a minute later', () => {
    const { after, asked } = seen(label('Work', false), 24, (f) => !f.labels.length);
    expect(after).toBeLessThan(s + 25 + PACE_MS / 1000);
    expect(asked.map(isSearch)).toEqual([true, false]);
  });

  it('while Gmail stands at a search, loading mail ahead, it is no later: read, and archived (Gmail stays at its inbox until its count is sure)', () => {
    const o = { ahead: undefined };
    expect(seen(READ, 24, (f) => !f.unread, o, 'label:Work').after).toBeLessThan(s + 25);
    expect(seen(ARCHIVE, 27, (f) => !f.inbox, o, 'label:Work').after).toBeLessThan(125);
  });

  it('Gmail is back at its list after it, and our list, its cursor and the title never showed anything of it', () => {
    const g = tab();
    const { core } = g.w.app;
    const was = JSON.stringify([core.rows(), core.view]);
    g.w.gmail.elsewhere(t(24), READ);
    const shown = new Set<string>();
    g.until(() => (shown.add(JSON.stringify([core.rows(), core.view])), shown.add(g.w.gmail.doc.title.replace(/\d+/, 'n')), !g.facts(24).unread));
    g.w.sched.advance(5_000);
    expect(g.w.gmail.address).toBe('inbox');
    expect([...shown]).toEqual([was, 'Inbox (n) - someone@example.com - Gmail']);
    g.w.dispose();
  });
});

describe('what it costs', () => {
  it('nothing is read for what the user did here, nor for new mail', () => {
    const g = tab();
    const { core } = g.w.app;
    core.actOn([t(40)], { type: 'archive' });
    core.actOn([t(39)], { type: 'read', on: false });
    core.actOn([t(38)], label('Work', true));
    g.w.gmail.arrive(mail(t(50), ['Work']));
    g.w.sched.advance(600_000);
    expect([g.asked, core.rows(INBOX).includes(t(50))]).toEqual([[], true]);
    g.w.dispose();
  });

  it('at the most once a minute, and three times for a label whose mail never comes to the inbox', () => {
    const g = tab({}, [...box(), ...Array.from({ length: 12 }, (_, i) => mail(t(100 + i), ['News'], { inbox: false, unread: false }))]);
    const at: number[] = [];
    const { engine } = g.w.app;
    const read = engine.read.bind(engine);
    engine.read = (list, stamp, page) => (at.push(g.w.sched.now), read(list, stamp, page));
    for (let n = 0; n < 12; n++) {
      g.w.gmail.elsewhere(t(100 + n), UNREAD);
      g.w.sched.advance(60_000);
    }
    g.w.sched.advance(600_000);
    expect(at).toHaveLength(3);
    for (const [i, ms] of at.slice(1).entries()) expect(ms - at[i]!).toBeGreaterThanOrEqual(PACE_MS);
    g.w.dispose();
  });

  it('a label that is never a bundle is not looked for', () => {
    const g = tab({ settings: { hidden: ['Home/a'] } });
    g.w.gmail.elsewhere(t(24), label('Home/a', true));
    g.w.sched.advance(400_000);
    expect(g.asked).toEqual([]);
    g.w.dispose();
  });

  it("an inbox that Gmail splits: the number beside it is about Primary alone, and ours is not held against it", () => {
    const g = tab({ divided: 'tabs', categories: { [t(40)]: 'Social', [t(32)]: 'Promotions' }, page: 50 });
    const { core } = g.w.app;
    core.actOn([t(32)], READ);
    g.w.sched.advance(20_000);
    g.asked.length = 0;
    g.w.gmail.arrive(mail(t(50)));
    g.w.sched.advance(300_000);
    expect([g.asked, core.rows(INBOX).includes(t(50))]).toEqual([[], true]);
    g.w.dispose();
  });

  it('what Gmail is in the middle of goes first, and it is asked for in the very step in which that is done', () => {
    const g = tab();
    const { core, runner, engine } = g.w.app;
    const said = engine.numbers.inbox;
    g.w.gmail.elsewhere(t(24), READ);
    g.until(() => engine.numbers.inbox !== said);
    // (Until long after that number has settled.)
    const { idle } = runner;
    runner.idle = () => false;
    g.w.sched.advance(20_000);
    expect(g.asked).toEqual([]);
    runner.idle = idle;
    core.move(1);
    expect(g.asked.filter(isSearch).length).toBe(1);
    g.w.dispose();
  });

  it('with an email up Gmail is sent nowhere, and it is made up for when that is closed', () => {
    const g = tab();
    const { core } = g.w.app;
    core.open(t(40));
    g.w.sched.advance(5_000);
    g.w.gmail.elsewhere(t(24), READ);
    g.w.sched.advance(300_000);
    expect([g.asked, g.facts(24).unread]).toEqual([[], true]);
    core.close();
    expect(g.until(() => !g.facts(24).unread)).toBeLessThan(20);
    g.w.dispose();
  });

  it('nor does anything wait for Gmail while they read, whenever that email was opened', () => {
    for (let ms = 0; ms <= 3_000; ms += 500) {
      const g = tab();
      const said = g.w.app.engine.numbers.inbox;
      g.w.gmail.elsewhere(t(24), READ);
      g.until(() => g.w.app.engine.numbers.inbox !== said);
      g.w.sched.advance(ms);
      g.w.app.core.open(t(41));
      g.w.sched.advance(20_000);
      expect(g.w.app.runner.idle(), `opened ${ms} ms after the number moved`).toBe(true);
      g.w.dispose();
    }
  });

  it('also where the number is what it was before: one mail less for the email they opened, one more from elsewhere', () => {
    const g = tab();
    const { core } = g.w.app;
    const said = g.w.app.engine.numbers.inbox;
    expect(g.facts(40).unread).toBe(true);
    core.open(t(40));
    g.w.sched.advance(5_000);
    g.w.gmail.elsewhere(t(26), UNREAD);
    g.w.sched.advance(300_000);
    core.close();
    g.w.sched.advance(500);
    expect([g.w.app.engine.numbers.inbox, g.facts(26).unread]).toEqual([said, false]);
    expect(g.until(() => g.facts(26).unread)).toBeLessThan(20);
    g.w.dispose();
  });
});

/** Mail 24 was read elsewhere, and the search for that has just gone to Gmail. */
function searching(o: AppWorldOptions = {}): Tab {
  const g = tab(o);
  g.w.gmail.elsewhere(t(24), READ);
  g.until(() => g.asked.some(isSearch));
  g.w.sched.advance(100);
  return g;
}

describe('what the user does while it is under way', () => {
  it('an email opens as soon as at any time, and the search is made again once it is closed', () => {
    const opens = (g: Tab): number => {
      const from = g.w.sched.now;
      g.w.app.core.open(t(30));
      while (g.w.gmail.opened !== t(30)) g.w.sched.advance(10);
      return g.w.sched.now - from;
    };
    const still = tab();
    const free = opens(still);
    still.w.dispose();
    const g = searching();
    expect(opens(g)).toBeLessThan(free + 700);
    g.w.sched.advance(5_000);
    g.w.app.core.close();
    expect(g.until(() => !g.facts(24).unread)).toBeLessThan(PACE_MS / 1000 + 10);
    g.w.dispose();
  });

  it('archives a mail of that very label: it goes, Gmail is told at once, and nothing brings it back', () => {
    const g = searching();
    const { core } = g.w.app;
    const from = g.w.sched.now;
    core.actOn([t(27)], { type: 'archive' });
    const back = new Set<boolean>();
    while (g.w.sched.now < from + 200_000) {
      g.w.sched.advance(100);
      back.add(core.rows().includes(t(27)));
      if (g.w.sched.now === from + 5_000) expect(g.w.gmail.box.get(t(27))!.inbox).toBe(false);
    }
    expect([...back]).toEqual([false]);
    expect(g.facts(24).unread).toBe(false);
    g.w.dispose();
  });

  it('takes an archive back with z: it stays back', () => {
    const g = tab();
    const { core } = g.w.app;
    core.actOn([t(27)], { type: 'archive' });
    g.w.sched.advance(4_000);
    g.w.gmail.elsewhere(t(24), READ);
    g.until(() => g.asked.some(isSearch));
    core.undo();
    const there = new Set<boolean>();
    for (let n = 0; n < 2_000; n++) {
      g.w.sched.advance(100);
      there.add(core.rows().includes(t(27)));
    }
    expect([[...there], g.w.gmail.box.get(t(27))!.inbox]).toEqual([[true], true]);
    g.w.dispose();
  });
});

describe('what the user did a moment before', () => {
  it("is not undone by a search that goes by what Gmail's server knew before it", () => {
    const g = tab({ quirks: { bySelf: 0, oldFound: 1 } });
    const { core } = g.w.app;
    g.w.gmail.elsewhere(t(24), READ);
    g.w.sched.advance(NUMBERS_MS - 5_000);
    core.actOn([t(33)], { type: 'archive' });
    const back = new Set<boolean>();
    for (let n = 0; n < 1000; n++) {
      g.w.sched.advance(100);
      back.add(core.rows().includes(t(33)));
    }
    expect([g.asked.map(isSearch), g.facts(24).unread, [...back]]).toEqual([[true], false, [false]]);
    g.w.dispose();
  });
});
