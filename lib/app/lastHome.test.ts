/**
 * Home as it was when it was last known what is on it: what is kept of it,
 * and what a tab shows by it until Gmail has said what is on Home now.
 */
import { describe, expect, it } from 'vitest';
import { HOME, INBOX, type Facts } from '../core/types';
import { ACCOUNT, appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { lastHome, SHAPE_KEY } from './lastHome';
import { settingsKey } from './stored';

const t = (n: number): string => 'thread-f:' + n;
const m = (n: number, more: Partial<Facts> = {}): Facts => mail(t(n), [], { unread: false, ...more });
const OUT = { inbox: false, trash: false };
/** Two with a star in the inbox, one that is archived, and one Gmail marked important. */
const MAILS = [m(6), m(5, { starred: true, unread: true }), m(4, { important: true }), m(3, { starred: true, ...OUT }), m(2, { starred: true }), m(1)];

/** A tab that starts on Home. `kept`: what the browser has kept of Home. `less`: the user asked for less motion, and what goes is gone in one step. */
function tab(kept: unknown, o: AppWorldOptions = {}, less = true): AppWorld {
  const w = appWorld(MAILS, { home: true, quirks: { bySelf: 0 }, ...o });
  Object.assign(w.gmail.doc.defaultView!, { matchMedia: () => ({ matches: less }) });
  if (kept !== undefined) store(w).setItem(SHAPE_KEY, JSON.stringify(kept));
  return w;
}
const store = (w: AppWorld): Storage => w.gmail.doc.defaultView!.localStorage;
const until = (w: AppWorld, so: () => boolean): void => {
  for (let i = 0; !so(); i++) {
    if (i > 6_000) throw new Error('that never came to be');
    w.sched.advance(10);
  }
};
/** The cards that stand there in grey: each name, its number, and how many rows are drawn for it. Null: none do. */
const grey = (w: AppWorld): string[] | null => {
  const root = [...w.gmail.doc.querySelectorAll('.tidings-band > [aria-hidden]')].map((x) => x.shadowRoot!).find((r) => r.querySelector('.cards'));
  return root ? [...root.querySelectorAll('.card')].map((c) => `${c.querySelector('.name')!.firstChild!.textContent} ${c.querySelector('.name span')!.textContent}/${c.querySelectorAll('.row').length}`) : null;
};
const rows = (w: AppWorld): number => w.gmail.doc.querySelectorAll('#tidings-list [data-tidings-row]').length;
/** What the panel says is on Home, and whether anything of it is new. */
const count = (w: AppWorld): [string, boolean] => {
  const row = w.gmail.doc.getElementById('tidings-panel')!.shadowRoot!.querySelector(`[data-key="${HOME}"]`)!;
  return [row.querySelector('.c')?.textContent ?? '', !!row.querySelector('.new')];
};
const up = (w: AppWorld): void => until(w, () => w.gmail.doc.documentElement.getAttribute('data-tidings-stage') === 'list');

describe('Home while it is not known what is on it', () => {
  it('has the cards it had last, and the panel says how much was on it; then its rows are there, in one step', () => {
    const w = tab([{ n: 'Starred', c: 8, u: 2 }, { n: 'Mine', c: 1, u: 0 }]);
    up(w);
    expect([grey(w), rows(w), count(w)]).toEqual([['Starred 8/6', 'Mine 1/1'], 0, ['9', true]]);
    until(w, () => rows(w) > 0);
    expect([grey(w), rows(w), count(w)]).toEqual([null, 4, ['4', true]]);
    w.dispose();
  });

  it('has a card for each section the user set when nothing is known of it, and none where Home is one list', () => {
    for (const [settings, cards] of [[undefined, ['Starred 2/2', 'Important 2/2']], [{ home: [{ id: 'a', name: 'Mine', query: 'is:starred' }] }, ['Mine 2/2']], [{ homeLayout: 'list' }, null]] as const) {
      const w = tab(undefined, { settings });
      up(w);
      w.sched.advance(300);
      expect([grey(w), rows(w), count(w)[0]]).toEqual([cards, 0, '']);
      w.dispose();
    }
  });

  it('has none before it is known which sections the user set', () => {
    // (They are kept for the account, and Gmail's page does not say yet whose mail it is.)
    const w = tab(undefined, { account: null });
    w.kept.set(settingsKey(ACCOUNT), { home: [{ id: 'a', name: 'Mine', query: 'is:starred' }] });
    up(w);
    expect([grey(w), rows(w)]).toEqual([null, 0]);
    w.gmail.signIn(ACCOUNT);
    until(w, () => grey(w) !== null);
    expect([grey(w), rows(w)]).toEqual([['Mine 2/2'], 0]);
    w.dispose();
  });

  it('is no matter to a bundle picked meanwhile: its rows are there at once and nothing of Home', () => {
    const w = tab(undefined, {}, false);
    up(w);
    w.app.core.show(INBOX);
    expect([grey(w), rows(w) > 0]).toEqual([null, true]);
    w.app.core.show(HOME);
    expect([grey(w)?.length, rows(w)]).toEqual([2, 0]);
    w.dispose();
  });

  it("counts in the panel as it did last also where the tab starts elsewhere, not by the inbox's part of it", () => {
    const w = tab([{ n: 'Starred', c: 7, u: 0 }], { at: 'inbox/p2', page: 4 });
    up(w);
    expect([w.app.core.view.key, count(w)]).toEqual([INBOX, ['7', false]]);
    // On screen, what is known of it is there, and the count goes by that.
    w.app.core.show(HOME);
    expect(count(w)[0]).toBe(String(rows(w)));
    w.app.core.show(INBOX);
    until(w, () => count(w)[0] !== '7');
    expect(count(w)).toEqual(['4', true]);
    w.dispose();
  });
});

describe('what is kept of Home', () => {
  const kept = (w: AppWorld): unknown => JSON.parse(store(w).getItem(SHAPE_KEY)!);

  it('is each card with what belongs in it, from when that is known and whatever is on screen', () => {
    const w = tab([{ n: 'Starred', c: 8 }]);
    up(w);
    expect(kept(w)).toEqual([{ n: 'Starred', c: 8 }]);
    until(w, () => rows(w) > 0);
    expect(kept(w)).toEqual([{ n: 'Starred', c: 3, u: 1 }, { n: 'Important', c: 1, u: 0 }]);
    // A row that only stays there is none of the next tab's.
    w.app.core.actOn([t(2)], { type: 'star', on: false });
    expect([rows(w), kept(w)]).toEqual([4, [{ n: 'Starred', c: 2, u: 1 }, { n: 'Important', c: 1, u: 0 }]]);
    w.app.core.show(INBOX);
    w.app.core.actOn([t(6)], { type: 'star', on: true });
    expect(kept(w)).toEqual([{ n: 'Starred', c: 3, u: 1 }, { n: 'Important', c: 1, u: 0 }]);
    w.dispose();
  });

  it('is read as versions before this one wrote it, and written under the same name in the same words', () => {
    // (They had no number for what is unread.)
    const site = new Map([['gb-home-shape', '[{"n":"Starred","c":3},{"n":"Important","c":0}]']]);
    const last = lastHome(() => ({ getItem: (key) => site.get(key) ?? null, setItem: (key, value) => void site.set(key, value) }));
    expect(last.read()).toEqual([{ name: 'Starred', total: 3, unread: 0 }, { name: 'Important', total: 0, unread: 0 }]);
    last.keep([{ name: 'Starred', total: 2, unread: 1 }, { name: 'Bills', total: 5, unread: 0 }]);
    expect([...site]).toEqual([['gb-home-shape', '[{"n":"Starred","c":2,"u":1},{"n":"Bills","c":5,"u":0}]']]);
  });

  it('is nothing where it cannot be kept, or is no such thing', () => {
    const held = (value: string | null) => lastHome(() => ({ getItem: () => value, setItem: () => {} })).read();
    expect([held(null), held('no'), held('{}'), held('[{"n":"A"}]'), held('[{"n":"A","c":1},7]')]).toEqual([null, null, null, null, null]);
    expect(held('[{"n":"A","c":3}]')).toEqual([{ name: 'A', total: 3, unread: 0 }]);
    const blocked = lastHome(() => {
      throw new Error('blocked');
    });
    expect(blocked.read()).toBeNull();
    expect(() => blocked.keep([{ name: 'A', total: 1, unread: 0 }])).not.toThrow();
  });

  it('is written where it is another than what stands there, whoever wrote that, and also when nothing is on Home', () => {
    const wrote: string[] = [];
    let there: string | null = null;
    const last = lastHome(() => ({ getItem: () => there, setItem: (_key, value) => void wrote.push((there = value)) }));
    const cards = [{ name: 'A', total: 1, unread: 0 }];
    last.keep(cards);
    last.keep([...cards]);
    expect(wrote).toEqual(['[{"n":"A","c":1,"u":0}]']);
    // Another tab has counted more.
    there = '[{"n":"A","c":3}]';
    last.keep(cards);
    last.keep([]);
    expect([wrote.slice(1), last.read()]).toEqual([['[{"n":"A","c":1,"u":0}]', '[]'], []]);
  });

  it('is not the word of a tab nobody looks at, and the one that is looked at puts it right', () => {
    const w = tab([{ n: 'Starred', c: 8 }]);
    let sight = 'hidden';
    Object.defineProperty(w.gmail.doc, 'visibilityState', { configurable: true, get: () => sight });
    until(w, () => rows(w) > 0);
    expect(kept(w)).toEqual([{ n: 'Starred', c: 8 }]);
    sight = 'visible';
    w.app.core.show(INBOX);
    expect(kept(w)).toEqual([{ n: 'Starred', c: 3, u: 1 }, { n: 'Important', c: 1, u: 0 }]);
    w.dispose();
  });

  it('says that nothing was on Home: the next tab has no number for it, and its cards say 0', () => {
    const w = tab([]);
    up(w);
    expect([grey(w), count(w)]).toEqual([['Starred 0/1', 'Important 0/1'], ['', false]]);
    w.dispose();
  });
});
