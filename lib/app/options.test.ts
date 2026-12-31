/**
 * What is changed on the options page while Gmail is open shows in the tab at
 * once, without a reload: every option there is, from the page to the screen.
 * (Whether each option does all it says is for the tests of what it is about;
 * where a value comes from and how two tabs share it: stored.test.ts,
 * item.test.ts.) An option that has no scene here fails the last test.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { HOME, INBOX, labelView, type Facts } from '../core/types';
import { ACCOUNT, appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { DEFAULT_PANEL } from '../core/panel';
import { DEFAULT_PREFS, settingsKey } from './stored';

const m = (n: number, labels: string[], more: Partial<Facts> = {}): Facts => mail('thread-f:' + n, labels, { unread: false, ...more });
const MAILS = [m(6, ['Work/Alpha'], { unread: true, starred: true }), m(5, ['News']), m(4, ['Work/Beta'], { unread: true }), m(3, []), m(2, ['News'], { important: true }), m(1, ['Pay'])];

let world: AppWorld | null = null;
afterEach(() => {
  world?.dispose();
  world = null;
});

/** The app at rest, and the options page beside it. */
function start(o: AppWorldOptions = {}) {
  const w = (world = appWorld(MAILS, { settings: {}, ...o }));
  w.sched.advance(20_000);
  const { doc } = w.gmail;
  const panel = (): ShadowRoot => doc.getElementById('tidings-panel')!.shadowRoot!;
  /** Longer than the browser takes to tell a tab that a value changed, and shorter than anyone would call later. */
  const soon = (): void => w.sched.advance(100);
  return {
    w,
    panel,
    root: doc.documentElement,
    /** An option about the bundles or Home is set. */
    set(change: Record<string, unknown>) {
      const key = settingsKey(ACCOUNT);
      w.kept.set(key, { ...(w.kept.get(key) as object), ...change });
      soon();
    },
    /** An option about how it all is laid out is set. */
    lay(change: Record<string, unknown>) {
      w.kept.setPrefs(change);
      soon();
    },
    /** The panel's entries, top to bottom. */
    listed: (): (string | null | undefined)[] => [...panel().querySelectorAll('.bun .name')].map((x) => x.textContent),
    /** Home's cards: the name of each and how many rows are in it. Null: it is one list. */
    cards: (): string | null => w.app.core.groups()?.map((c) => `${c.name}:${c.ids.length}`).join(' ') ?? null,
    key(k: string) {
      doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)('keydown', { key: k, bubbles: true, cancelable: true }) as unknown as Event);
      w.sched.advance(50);
    },
  };
}

/** Each option, by its name in the storage: the scene is that it changes with the tab open. */
const SCENES: Record<string, () => void> = {
  // ---- General ----
  autoAdvance() {
    const s = start();
    s.lay({ autoAdvance: false });
    s.w.app.core.show(labelView('Pay'));
    s.w.app.core.clear({ type: 'archive' });
    s.w.sched.advance(3000);
    expect(s.w.app.core.view.key).toBe(labelView('Pay'));
    s.lay({ autoAdvance: true });
    s.w.app.core.show(labelView('News'));
    s.w.app.core.clear({ type: 'archive' });
    s.w.sched.advance(3000);
    expect(s.w.app.core.view.key).not.toBe(labelView('News'));
  },
  autoCollapse() {
    const s = start({ split: true });
    s.w.app.core.open('thread-f:5');
    s.w.sched.advance(3000);
    const rail = (): boolean => !!s.panel().querySelector('.rail');
    expect(rail()).toBe(true);
    s.lay({ autoCollapse: false });
    expect(rail()).toBe(false);
  },
  markReadOnOpen() {
    // (The two unread ones, one after the other. What becomes of them after that: readAtOnce.test.ts.)
    const s = start({ split: true });
    const unread = (id: string): boolean => s.w.app.core.facts(id)!.unread;
    s.lay({ markReadOnOpen: false });
    s.w.app.core.open('thread-f:6');
    s.w.sched.advance(3000);
    expect([s.w.app.runner.showing(), unread('thread-f:6')]).toEqual(['thread-f:6', true]);
    s.lay({ markReadOnOpen: true });
    s.w.app.core.open('thread-f:4');
    s.w.sched.advance(3000);
    expect([s.w.app.runner.showing(), unread('thread-f:4')]).toEqual(['thread-f:4', false]);
  },
  hideEmptyPane() {
    const s = start({ split: true });
    expect(s.root.getAttribute('data-tidings-stage')).toBe('list');
    s.lay({ hideEmptyPane: false });
    expect(s.root.getAttribute('data-tidings-stage')).toBe('list-split');
  },
  width() {
    const s = start();
    const wide = (): string => s.root.style.getPropertyValue('--tidings-panel-w');
    expect(wide()).not.toBe('320px');
    s.lay({ width: 320 });
    s.w.sched.advance(500);
    expect(wide()).toBe('320px');
  },
  // ---- Sidebar ----
  views() {
    const s = start();
    const foot = () => [...s.panel().querySelectorAll<HTMLElement>('.view')].map((v) => v.title);
    expect(foot()).toEqual(['Sent', 'Drafts']);
    s.lay({ views: ['trash', 'sent'] });
    expect(foot()).toEqual(['Trash', 'Sent']);
    s.lay({ views: [] });
    expect(foot()).toEqual([]);
  },
  // ---- Bundles ----
  countMode() {
    const s = start();
    expect(s.listed()).toContain('News');
    s.set({ countMode: 'unread' });
    expect(s.listed()).not.toContain('News');
  },
  hideDone() {
    const s = start({ settings: { countMode: 'unread' } });
    expect(s.listed()).not.toContain('News');
    s.set({ hideDone: false });
    expect(s.listed()).toContain('News');
  },
  showNoLabel() {
    const s = start();
    expect(s.listed()).toContain('No label');
    s.set({ showNoLabel: false });
    expect(s.listed()).not.toContain('No label');
  },
  nested() {
    const s = start();
    expect(s.listed()).toEqual(expect.arrayContaining(['Alpha', 'Beta']));
    s.set({ nested: 'parent' });
    expect(s.listed()).toContain('Work');
    expect(s.listed()).not.toContain('Alpha');
  },
  pinned() {
    const s = start();
    s.set({ pinned: ['Pay', 'News'] });
    expect(s.listed().slice(0, 3)).toEqual(['Home', 'Pay', 'News']);
    s.set({ pinned: ['News', 'Pay'] });
    expect(s.listed().slice(0, 3)).toEqual(['Home', 'News', 'Pay']);
  },
  hidden() {
    const s = start();
    s.set({ hidden: ['News'] });
    expect(s.listed()).not.toContain('News');
    // (Its mail is in no bundle then, and stays in the inbox.)
    expect(s.w.app.core.rows(INBOX).length).toBe(6);
  },
  // ---- Home ----
  homeLayout() {
    const s = start({ home: true });
    const before = s.cards()!;
    expect(before.split(' ').length).toBeGreaterThan(1);
    s.set({ homeLayout: 'list' });
    expect([s.w.app.core.view.key, s.cards(), s.w.app.core.rows().length]).toEqual([HOME, null, 2]);
    s.set({ homeLayout: 'sections' });
    expect(s.cards()).toBe(before);
  },
  home() {
    const s = start({ home: true });
    s.set({ home: [{ id: 'a', name: 'News', query: 'label:News' }, { id: 'b', name: 'Unread', query: 'in:inbox is:unread' }] });
    s.w.sched.advance(5000);
    expect(s.cards()).toMatch(/^News:2 Unread:2/);
    // Another order, another name, one less.
    s.set({ home: [{ id: 'b', name: 'New', query: 'in:inbox is:unread' }, { id: 'a', name: 'News', query: 'label:News' }] });
    expect(s.cards()).toMatch(/^New:2 News:2/);
    s.set({ home: [{ id: 'a', name: 'News', query: 'label:News' }] });
    s.w.sched.advance(5000);
    expect(s.cards()).toMatch(/^News:2/);
    expect(s.cards()).not.toContain('New:');
  },
  // ---- Keys ----
  keysOff() {
    const s = start();
    s.w.app.core.move(1);
    const cursor = s.w.app.core.view.cursor;
    s.lay({ keysOff: ['archiveRow', 'deleteRow', 'label', 'pin', 'refresh', 'collapse'] });
    for (const k of ['e', 'd']) s.key(k);
    s.w.sched.advance(3000);
    expect([s.w.gmail.did, s.w.app.core.view.cursor]).toEqual([[], cursor]);
    s.lay({ keysOff: [] });
    s.key('e');
    s.w.sched.advance(3000);
    expect(s.w.gmail.did.length).toBe(1);
  },
};
/** Those that show nowhere but in the label log, whose tests have them changed on the way: labelLog.test.ts. */
const ELSEWHERE = ['logOn', 'logMax'];
/** `collapsed` is no option of the page: the panel's own button folds it. */
const NONE = ['collapsed'];

describe('an option changed while Gmail is open', () => {
  it.each(Object.keys(SCENES))('%s: shows in the tab at once', (name) => SCENES[name]!());

  it('every option there is has its scene', () => {
    const all = [...Object.keys(DEFAULT_PANEL), ...Object.keys(DEFAULT_PREFS)];
    expect(all.filter((name) => !SCENES[name] && !ELSEWHERE.includes(name) && !NONE.includes(name))).toEqual([]);
  });
});

it.each([
  ['the section it stood in is gone', { home: [{ id: 'important', name: 'Important', query: 'is:important' }, { id: 'unread', name: 'Unread', query: 'label:Work/Beta' }] }],
  ['its section has another search', { home: [{ id: 'starred', name: 'Starred', query: 'label:Work/Beta' }] }],
])('an email open from Home is closed when %s, and no other comes up and is marked read', (_, change) => {
  for (const split of [false, true]) {
    const s = start({ home: true, split });
    s.w.app.core.show(HOME);
    s.w.app.core.open('thread-f:6');
    s.w.sched.advance(3_000);
    expect(s.w.app.runner.showing()).toBe('thread-f:6');
    s.set(change);
    s.w.sched.advance(8_000);
    const { core, runner } = s.w.app;
    expect([core.view.open, runner.showing() === 'thread-f:4', core.facts('thread-f:4')!.unread, s.w.gmail.box.get('thread-f:4')!.unread]).toEqual([null, false, true, true]);
    s.w.dispose();
  }
  world = null;
});
