/**
 * Where a tab starts, and when Home asks Gmail, on a page made for the
 * test. How long a search takes is for each scene to say: it is answered
 * in the engine's place, as Gmail would, after `slow` ms.
 */
import { describe, expect, it } from 'vitest';
import { isSearch } from '../core/home';
import { HOME, INBOX, type Facts, type ListKey } from '../core/types';
import { PART } from '../engine/bar';
import { stageOf } from '../engine/column';
import { settingsKey } from './stored';
import { ACCOUNT, appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { HOME_OLD_MS } from './homeSearch';

const t = (n: number): string => 'thread-f:' + n;
const starred = (n: number, more: Partial<Facts> = {}): Facts => mail(t(n), [], { starred: true, ...more });
const MAILS = [mail(t(5), ['Work']), starred(4), mail(t(3)), starred(2)];
/** Starred, and archived long ago. */
const OLD = starred(1, { inbox: false, trash: false });

/** A tab on Gmail whose searches are answered `slow` ms after they are asked (null: they come to nothing, at once). What is in the inbox, and what else there is. */
function tab(slow: number | null, o: AppWorldOptions = {}, mails: Facts[] = MAILS, others: Facts[] = [OLD]): { w: AppWorld; asked: ListKey[] } {
  const w = appWorld(mails, { home: true, quirks: { bySelf: 0 }, ...o });
  const { engine, runner } = w.app;
  const read = engine.read.bind(engine);
  const asked: ListKey[] = [];
  engine.read = (list, stamp) => {
    if (!isSearch(list)) return read(list, stamp);
    asked.push(list);
    if (slow === null) return void w.sched.after(0, () => runner.handle({ type: 'rows', list, stamp, rows: [], complete: false, asked: true }));
    const rows = [...w.gmail.box.values(), ...others].filter((f) => f.starred);
    w.sched.after(slow, () => runner.handle({ type: 'rows', list, stamp, rows, complete: true, asked: true }));
  };
  return { w, asked };
}
const num = (w: AppWorld): string => w.app.core.rows().map((id) => id.replace('thread-f:', '')).join(' ');
/** Time passes until that is so. Says how long it took. */
const until = (w: AppWorld, so: () => boolean): number => {
  const from = w.sched.now;
  while (!so()) {
    if (w.sched.now - from > 60_000) throw new Error('that never came to be');
    w.sched.advance(10);
  }
  return w.sched.now - from;
};

describe('where a tab starts', () => {
  it("on Home when Gmail opens on its bare inbox, and where the user asked to be when it opens on anything else", () => {
    const at = (address: string): string => {
      const { w } = tab(null, { at: address });
      const { key } = w.app.core.view;
      w.dispose();
      return key;
    };
    expect(['', 'inbox', 'inbox/p2', 'inbox/FMfcgz', 'sent', 'inbox?compose=new', 'search/is%3Astarred'].map(at)).toEqual([HOME, HOME, INBOX, INBOX, INBOX, INBOX, INBOX]);
  });

  it('Home shows nothing until its search was answered, and then all of it at once, before the inbox is read', () => {
    const { w } = tab(3000);
    const { core } = w.app;
    until(w, () => core.rows(INBOX).length > 0);
    expect([core.waiting, num(w), core.rows(INBOX).length]).toEqual([true, '', 4]);
    const seen = new Set<string>();
    until(w, () => (seen.add(num(w)), !core.waiting));
    expect(core.resorting).toBe(true);
    w.sched.advance(10_000);
    expect([[...seen], num(w)]).toEqual([['', '4 2 1'], '4 2 1']);
    w.dispose();
  });

  it("Home waits 10 s after Gmail's list is there at most: then it shows what that has of it", () => {
    const { w } = tab(20_000);
    const { core } = w.app;
    until(w, () => core.rows(INBOX).length > 0);
    // (HOME_WAIT_MS.)
    expect(until(w, () => !core.waiting)).toBe(10_000);
    expect(num(w)).toBe('4 2');
    // What it finds in the end joins the rows that are there.
    w.sched.advance(20_000);
    expect(num(w)).toBe('4 2 1');
    w.dispose();
  });

  it('a search that comes to nothing holds nothing up, and neither does one that is not needed', () => {
    for (const settings of [undefined, { home: [{ id: 's', name: 'Starred', query: 'is:starred in:inbox' }] }]) {
      const { w, asked } = tab(null, { settings });
      until(w, () => !w.app.core.resorting);
      expect(until(w, () => !w.app.core.waiting)).toBeLessThan(100);
      expect([num(w), asked.length > 0]).toEqual(['4 2', !settings]);
      w.dispose();
    }
  });

  it('while Home waits the arrows stay with it, and lead on to the bundles once it is known to be empty', () => {
    const { w } = tab(null);
    const win = w.gmail.doc.defaultView!;
    const down = (): void => void w.gmail.doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }) as unknown as Event);
    w.sched.advance(10_000);
    for (const id of [t(4), t(2)]) w.gmail.elsewhere(id, { type: 'star', on: false });
    w.app.core.resort();
    w.app.runner.refresh();
    w.sched.advance(10_000);
    w.app.core.show(HOME);
    w.app.core.await(true);
    down();
    expect([num(w), w.app.core.view.key, w.app.core.view.zone]).toEqual(['', HOME, 'list']);
    w.app.core.await(false);
    down();
    expect([w.app.core.view.key, w.app.core.view.zone]).toEqual(['label:Work', 'panel']);
    w.dispose();
  });

  it('Home is there with an empty inbox too: with what is on it from outside the inbox, and when that is nothing Gmail says that there is no new mail', () => {
    for (const [others, stages, rows] of [[[OLD], ['boot', 'list'], '1'], [[], ['boot', 'list', 'native'], '']] as const) {
      const { w } = tab(1500, {}, [], [...others]);
      const seen = new Set<string | null>();
      until(w, () => (seen.add(stageOf(w.gmail.doc)), !w.app.core.waiting));
      expect(w.app.core.waiting).toBe(false);
      w.sched.advance(10_000);
      seen.add(stageOf(w.gmail.doc));
      expect([[...seen], num(w)]).toEqual([stages, rows]);
      w.dispose();
    }
  });

  it('with an empty inbox its rows are drawn: our list has the frame of the one that says that there is nothing', () => {
    const w = appWorld([OLD], { home: true, quirks: { bySelf: 0 } });
    w.sched.advance(10_000);
    const drawn = [...w.gmail.doc.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => r.getAttribute('data-tidings-row'));
    expect([stageOf(w.gmail.doc), num(w), drawn]).toEqual(['list', '1', [t(1)]]);
    w.dispose();
  });

  it('a bundle picked meanwhile shows at once', () => {
    const { w } = tab(3000);
    until(w, () => w.app.core.rows(INBOX).length > 0);
    w.app.core.show('label:Work', 'list');
    expect([w.app.core.waiting, num(w)]).toEqual([true, '5']);
    w.dispose();
  });
});

describe('when Home asks Gmail', () => {
  it('when the user asks for a refresh, after the inbox', () => {
    const { w, asked } = tab(1000);
    const win = w.gmail.doc.defaultView!;
    w.sched.advance(20_000);
    w.app.core.show(INBOX);
    w.app.core.zone('panel');
    w.gmail.doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true }) as unknown as Event);
    expect(asked.length).toBe(1);
    w.sched.advance(10_000);
    expect(asked.length).toBe(2);
    w.dispose();
  });

  it('when it comes on screen and the last search is more than a minute old', () => {
    const { w, asked } = tab(1000);
    const { core } = w.app;
    w.shown = false;
    w.sched.advance(10_000);
    core.show(INBOX);
    expect(asked.length).toBe(1);
    w.sched.advance(HOME_OLD_MS - 20_000);
    core.show(HOME);
    w.sched.advance(5000);
    expect(asked.length).toBe(1);
    core.show(INBOX);
    w.sched.advance(20_000);
    core.show(HOME);
    // Moving about on it is no coming on screen.
    core.move(1);
    core.show(HOME);
    w.sched.advance(HOME_OLD_MS * 3);
    core.move(-1);
    w.sched.advance(5000);
    expect(asked.length).toBe(2);
    w.dispose();
  });

  it('whenever the inbox is brought up to date while it is on screen, and not while something else is', () => {
    const { w, asked } = tab(1000);
    w.sched.advance(20_000);
    expect(asked.length).toBe(1);
    w.wake();
    w.sched.advance(20_000);
    expect(asked.length).toBe(2);
    w.app.core.show(INBOX);
    w.wake();
    w.sched.advance(20_000);
    expect(asked.length).toBe(2);
    w.dispose();
  });

  it('for other sections as soon as they are set, and what the old ones found counts no more', () => {
    const { w, asked } = tab(1000);
    w.sched.advance(20_000);
    w.kept.set(settingsKey(ACCOUNT), { home: [{ id: 'w', name: 'Old', query: 'is:starred -in:inbox' }] });
    w.sched.advance(5000);
    expect([asked.length, asked.at(-1), num(w)]).toEqual([2, 'search:is:starred -in:inbox', '1']);
    w.dispose();
  });
});

describe('a refresh the user asked for', () => {
  const band = (w: AppWorld): HTMLElement => w.gmail.doc.querySelector<HTMLElement>('#tidings-list .tidings-band')!;
  /** The round sign that stands in the place of Refresh. */
  const sign = (w: AppWorld): Element | null => band(w).querySelector('[data-tidings-busy]');
  const press = (w: AppWorld): void => {
    const win = w.gmail.doc.defaultView!;
    for (const type of ['mousedown', 'mouseup', 'click']) band(w).querySelector(`[${PART}="refresh"]`)!.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event);
  };
  /** Which signs were there until all was done, and what of it was still to come as the last one went. */
  const signs = (w: AppWorld): { many: number; left: boolean } => {
    const seen = new Set<Element | null>([sign(w)]);
    until(w, () => (seen.add(sign(w)), !sign(w)));
    const left = w.app.core.resorting || w.app.runner.seeks;
    for (let i = 0; i < 1000; i++) w.sched.advance(10), seen.add(sign(w));
    return { many: seen.size - 1, left };
  };

  it('has one sign, from the press until the inbox is in and the search for Home was answered', () => {
    const { w, asked } = tab(3000);
    w.sched.advance(20_000);
    const before = asked.length;
    press(w);
    expect(sign(w)).not.toBeNull();
    until(w, () => !w.app.core.resorting);
    expect([sign(w) !== null, w.app.runner.seeks]).toEqual([true, true]);
    expect(signs(w)).toEqual({ many: 1, left: false });
    expect(asked.length).toBe(before + 1);
    w.dispose();
  });

  it('has it no longer than that where the search comes to nothing, or where the inbox says it all', () => {
    for (const settings of [undefined, { home: [{ id: 's', name: 'Starred', query: 'is:starred in:inbox' }] }]) {
      const { w } = tab(null, { settings });
      w.sched.advance(20_000);
      press(w);
      expect(sign(w)).not.toBeNull();
      expect(signs(w)).toEqual({ many: 1, left: false });
      w.dispose();
    }
  });

  it('has none for a search nobody pressed anything for', () => {
    const { w, asked } = tab(3000);
    w.sched.advance(20_000);
    const before = asked.length;
    w.app.core.show(INBOX);
    w.sched.advance(HOME_OLD_MS + 1000);
    w.app.core.show(HOME);
    until(w, () => asked.length > before);
    for (let i = 0; i < 500; i++) w.sched.advance(10), expect(sign(w)).toBeNull();
    w.dispose();
  });
});
