/**
 * What an earlier version left in a browser: copies of mail, the option to
 * use the structure it had beside this one, and the notes that went with it.
 * It goes, nothing is done by it any more, and what the user set stays as it is.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX } from '../core/types';
import { PANEL, PANEL_ID, STAGE } from '../engine/column';
import { SECOND_MS, switchWorld, type SwitchWorld } from '../fakepage/switchWorld';
import { ACCOUNT, appWorld, TestKept, type AppWorld } from '../fakepage/world';
import { Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { jobKey, listKey, reqKey } from '../sort/protocol';
import { DARK_NOTE, HINT_KEY, OFF_NOTE } from './atHand';
import { FIRST_NOTE, SLOT_NOTE } from './firstLook';
import { noteKey } from './inboxNote';
import { logKey } from './labelLog';
import { SHAPE_KEY } from './lastHome';
import { EARLIER, emptyLeftovers, forgetEarlier, LATER_MS, LEFT, SITE_LEFT } from './leftovers';
import { ON_KEY } from './onOff';
import { OWED_KEY, TOLD_KEY } from './owedNotes';
import { PREFS_KEY, settingsKey } from './stored';
import { TAB_KEY } from './tabs';

let world: AppWorld | SwitchWorld | null = null;
afterEach(() => {
  world?.dispose();
  world = null;
});

const COPY = [{ id: '1', html: '<tr>Subject</tr>' }];

describe('the copies of mail', () => {
  it('go, by the names they were kept under, for the account in use alone, and not in the first seconds of the tab', () => {
    const sched = new Sched();
    const kept = new TestKept(sched);
    const mine = ['local:rowcopies:', 'local:homecopies:', 'local:homecount:'].map((name) => name + ACCOUNT);
    for (const name of mine) kept.set(name, COPY);
    const others = { 'local:rowcopies:other@example.com': ['theirs'], ['local:labellog:' + ACCOUNT]: ['mine'], ['local:inbox:' + ACCOUNT]: { at: 1, rows: [] } };
    for (const [key, value] of Object.entries(others)) kept.set(key, value);
    emptyLeftovers({ after: (ms, fn) => (sched.after(ms, fn), () => {}) }, kept, ACCOUNT);
    sched.advance(LATER_MS - 1);
    expect(mine.map((key) => kept.get(key))).toEqual([COPY, COPY, COPY]);
    sched.advance(2_000);
    expect(mine.map((key) => kept.get(key))).toEqual([null, null, null]);
    for (const [key, value] of Object.entries(others)) expect(kept.get(key), key).toEqual(value);
  });

  it('go in the tab of the user, and nothing is written where there are none', () => {
    const w = appWorld([mail('thread-f:1', ['Work'])], {});
    world = w;
    w.kept.set(LEFT[0] + ACCOUNT, COPY);
    w.sched.advance(LATER_MS + 15_000);
    expect(w.kept.get(LEFT[0] + ACCOUNT)).toBeNull();
    expect(w.kept.written.filter(([key]) => LEFT.some((name) => key.startsWith(name))).map(([key]) => key)).toEqual([LEFT[0] + ACCOUNT]);
  });
});

describe('the option to use the earlier version', () => {
  const MAILS = [mail('thread-f:3', ['Work']), mail('thread-f:2', ['News']), mail('thread-f:1', ['Bills'])];
  /** What the user set, with fields in it that nothing reads any more. */
  const SETTINGS = { pinned: ['News', 'Work'], hidden: ['Ads'], countMode: 'unread', showNoLabel: false, nested: 'leaf', home: [{ id: 'a', name: 'Mine', query: 'is:starred' }], homeLayout: 'list', labelForms: { Work: 'hyphen' } };
  const PREFS = { width: 320, collapsed: false, autoAdvance: false, keysOff: ['pin'], logMax: 50, theme: 'dark' };
  const SLOT = '{"w":320,"bg":"color-mix(in srgb, rgb(255, 255, 255) 96%, #6f8fbf)","mb":"16px"}';
  const siteOf = (site: Map<string, string>) => () => ({ removeItem: (key: string) => void site.delete(key) });

  /** A tab in a browser where it was set, as gmail.content starts it. */
  function tab(on: boolean): SwitchWorld {
    const w = switchWorld(MAILS, { off: !on, settings: SETTINGS as never, prefs: PREFS as never, site: { 'tidings-v2': '0', 'gb-slot': SLOT, 'gb-home-shape': '[{"n":"Mine","c":3}]', 'gb-dark': '1', 'gb-q-hint': 'Search mail' } });
    world = w;
    w.kept.set('local:earlierVersion', true);
    w.sched.advance(SECOND_MS - 1);
    forgetEarlier(w.kept, siteOf(w.site));
    return w;
  }

  it('brings back neither plain Gmail nor an empty tab: ours is on show, with the bundles as the user has them', () => {
    const w = tab(true);
    w.sched.advance(10_000);
    const { doc } = w.gmail;
    expect([doc.documentElement.getAttribute(STAGE), doc.documentElement.getAttribute(PANEL), w.tab.app !== null]).toEqual(['list', 'wide', true]);
    expect([...doc.getElementById(PANEL_ID)!.shadowRoot!.querySelectorAll('[data-key^="label:"]')].map((b) => b.getAttribute('data-key')!.slice(6))).toEqual(['News', 'Work', 'Bills']);
    // (Home, where the tab starts, has nothing on it here.)
    w.app.core.show(INBOX);
    w.sched.advance(1_000);
    expect(doc.querySelectorAll('#tidings-list [data-tidings-row]').length).toBe(3);
  });

  it('goes at the start with its note, and what the user set stays exactly as it was', () => {
    for (const on of [true, false]) {
      const w = tab(on);
      // (Before this tab has written any note of its own.)
      expect([...w.site.keys()].filter((key) => (SITE_LEFT as readonly string[]).includes(key))).toEqual([]);
      expect([w.site.get(SLOT_NOTE), w.site.get(SHAPE_KEY), w.site.get(DARK_NOTE), w.site.get(HINT_KEY)]).toEqual([SLOT, '[{"n":"Mine","c":3}]', '1', 'Search mail']);
      w.sched.advance(30_000);
      expect([w.kept.get(EARLIER), w.site.has('tidings-v2')]).toEqual([null, false]);
      expect([w.kept.get(ON_KEY), w.kept.get(PREFS_KEY), w.kept.get(settingsKey(ACCOUNT))]).toEqual([on, PREFS, SETTINGS]);
      expect(w.kept.written.filter(([key]) => key === EARLIER || key === ON_KEY || key.startsWith('sync:'))).toEqual([['local:earlierVersion', null]]);
      w.dispose();
    }
  });

  it('is looked for once, and nothing is written where it was never touched', () => {
    const sched = new Sched();
    const kept = new TestKept(sched);
    forgetEarlier(kept, siteOf(new Map()));
    sched.advance(1_000);
    expect(kept.written).toEqual([]);
    // Taken back it was kept too.
    kept.set(EARLIER, false);
    forgetEarlier(kept, siteOf(new Map()));
    sched.advance(1_000);
    expect(kept.written).toEqual([[EARLIER, null]]);
  });

  it("goes also where the storage of Gmail's site is blocked", () => {
    const sched = new Sched();
    const kept = new TestKept(sched, { [EARLIER]: true });
    expect(() =>
      forgetEarlier(kept, () => {
        throw new Error('storage is blocked');
      }),
    ).not.toThrow();
    sched.advance(1_000);
    expect(kept.get(EARLIER)).toBeNull();
  });
});

describe('what is stored today', () => {
  /** By the names of the files that keep it. */
  const SITE = [SLOT_NOTE, FIRST_NOTE, SHAPE_KEY, OFF_NOTE, DARK_NOTE, HINT_KEY, `${OWED_KEY}:0`, `${TOLD_KEY}:0`, `${TAB_KEY}1`];
  const BROWSER = [ON_KEY, PREFS_KEY, ...[settingsKey, noteKey, logKey, reqKey, listKey, jobKey].map((key) => key(ACCOUNT)), 'local:optionsAccount', 'local:optionsIntent'];

  it('stays as it is over a start, all of it', () => {
    const sched = new Sched();
    const site = new Map([...SITE, ...SITE_LEFT].map((name) => [name, `what ${name} says`]));
    const kept = new TestKept(sched, Object.fromEntries([...BROWSER, EARLIER, ...LEFT.map((name) => name + ACCOUNT)].map((name) => [name, `what ${name} says`])));
    forgetEarlier(kept, () => ({ removeItem: (key: string) => void site.delete(key) }));
    emptyLeftovers({ after: (ms, fn) => (sched.after(ms, fn), () => {}) }, kept, ACCOUNT);
    sched.advance(LATER_MS + 5_000);
    expect([...site]).toEqual(SITE.map((name) => [name, `what ${name} says`]));
    expect(BROWSER.map((name) => kept.get(name))).toEqual(BROWSER.map((name) => `what ${name} says`));
    expect(kept.written.map(([key]) => key).sort()).toEqual([EARLIER, ...LEFT.map((name) => name + ACCOUNT)].sort());
  });

  it('has none of the names that are cleared: no other file of ours says one of them', () => {
    const files = ['lib', 'ui', 'entrypoints'].flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .map((file) => join(dir, file))
        .filter((file) => /\.tsx?$/.test(file) && !/\.test\.ts$|^lib\/(sim|fakepage)\/|^lib\/app\/leftovers\.ts$/.test(file)),
    );
    expect(files.length).toBeGreaterThan(100);
    const says = (name: string): string[] => files.filter((file) => new RegExp(`['"\`]${name}`).test(readFileSync(file, 'utf8').replace(/\/\*[^]*?\*\//g, '')));
    expect([...LEFT, EARLIER].flatMap(says)).toEqual([]);
    // (The word that makes one tab plain Gmail has this name in the storage of the tab, which nothing here clears.)
    expect(SITE_LEFT.flatMap(says)).toEqual(['lib/app/flag.ts']);
    // It does see a name that is in use.
    expect([SLOT_NOTE, SHAPE_KEY].map(says)).toEqual([['lib/app/firstLook.ts'], ['lib/app/lastHome.ts']]);
  });
});
