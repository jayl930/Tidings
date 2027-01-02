/**
 * What is on Home, in which card and in what order: by what is known of the
 * mail, and by Gmail's last search for what is not in the inbox. And that
 * its rows stay while it is on screen.
 */
import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Core } from './core';
import type { HomeSection } from './home';
import { DEFAULT_PANEL, type PanelSettings } from './panel';
import { HOME, INBOX, labelView, searchOf, type Facts, type Op } from './types';

const ARCHIVE: Op = { type: 'archive' };
const TRASH: Op = { type: 'trash' };
const star = (on: boolean): Op => ({ type: 'star', on });
const section = (name: string, query: string): HomeSection => ({ id: name.toLowerCase(), name, query });

const starred = (id: string, more: Partial<Facts> = {}) => mail(id, [], { starred: true, ...more });
const marked = (id: string, more: Partial<Facts> = {}) => mail(id, [], { important: true, ...more });
const out = (f: Facts): Facts => ({ ...f, inbox: false, trash: false });

/** An inbox that was read, with s1, s2 starred, m1, m2 important, b1 both, and x1, x2 neither. */
const INBOX_ROWS = [mail('x1'), marked('m1'), starred('s1', { unread: false }), marked('b1', { starred: true }), marked('m2'), mail('x2', ['A']), starred('s2')];
function core(more: Partial<PanelSettings> = {}, rows: Facts[] = INBOX_ROWS) {
  const settings = { now: { ...DEFAULT_PANEL, ...more } };
  const c = new Core(() => settings.now);
  c.loaded(INBOX, c.mail.tick(), rows, true, true);
  return {
    c,
    set: (change: Partial<PanelSettings>) => ((settings.now = { ...settings.now, ...change }), c.regroup()),
    /** Gmail answers the search it is asked for now. `meanwhile`: what happens while it is on its way. */
    search: (found: Facts[], complete = true, meanwhile = () => {}) => {
      const stamp = c.mail.tick();
      const list = c.homeSearch()!;
      meanwhile();
      c.loaded(list, stamp, found, complete, true);
    },
  };
}
const cards = (c: Core) => c.groups(HOME)!.map((g) => `${g.name}: ${g.ids.join(' ')}`);
const entry = (c: Core) => c.bundles()[0]!;
const told = (c: Core, op: Op) => {
  const cmd = c.act(op)!;
  c.update((cs) => {
    cs.start(cmd, cmd.ids);
    cs.told(cmd);
  });
  return cmd;
};

describe('what is on Home', () => {
  it('is the mail of the inbox a section takes, card by card, newest first, each in the first card that takes it', () => {
    const { c } = core();
    expect(c.groups(HOME)).toEqual([
      { id: 'starred', name: 'Starred', ids: ['s1', 'b1', 's2'] },
      { id: 'important', name: 'Important', ids: ['m1', 'm2'] },
    ]);
    expect(c.rows(HOME)).toEqual(['s1', 'b1', 's2', 'm1', 'm2']);
    expect([entry(c).key, entry(c).total, entry(c).unread, entry(c).done]).toEqual([HOME, 5, 4, false]);
    // The other screens have no cards.
    expect([c.groups(), c.groups(labelView('A')), c.groups(INBOX)]).toEqual([null, null, null]);
    // A card with nothing in it is not there.
    expect(cards(core({}, [marked('m1')]).c)).toEqual(['Important: m1']);
    expect(core({}, [mail('x1')]).c.groups(HOME)).toEqual([]);
  });

  it('is one list, newest first, when the user set it so', () => {
    const { c } = core({ homeLayout: 'list' });
    c.show(HOME);
    expect([c.groups(), c.rows()]).toEqual([null, ['m1', 's1', 'b1', 'm2', 's2']]);
  });

  it('is what the search found too, wherever that is, at its place in the order, and the inbox stands as it stood', () => {
    const { c, search } = core();
    const before = c.rows(INBOX);
    search([out(starred('o1')), marked('m1'), starred('s1', { unread: false }), out(starred('o2')), marked('b1', { starred: true }), marked('m2'), starred('s2'), out(starred('o3'))]);
    expect(cards(c)).toEqual(['Starred: o1 s1 o2 b1 s2 o3', 'Important: m1 m2']);
    expect(c.rows(INBOX)).toEqual(before);
    expect(entry(c).total).toBe(8);
  });

  it('is not what a search that was complete did not hold, whatever its last row said: its star was taken off elsewhere', () => {
    const { c, search } = core();
    search([out(starred('o1')), out(starred('o2'))]);
    expect(cards(c)[0]).toBe('Starred: s1 b1 s2 o1 o2');
    // (Mail in the inbox goes by its own row.)
    search([out(starred('o2'))]);
    expect(cards(c)[0]).toBe('Starred: s1 b1 s2 o2');
    // One that could not be made says nothing: the last one stands.
    search([], false);
    expect(cards(c)[0]).toBe('Starred: s1 b1 s2 o2');
    search([]);
    expect(cards(c)[0]).toBe('Starred: s1 b1 s2');
  });

  it('is mail that was archived and still has its star, and not what lost it or was deleted', () => {
    const { c, search } = core();
    search([starred('s1'), starred('s2'), marked('b1', { starred: true })]);
    c.point('s1');
    c.act(ARCHIVE);
    c.point('m1');
    c.act(ARCHIVE);
    c.point('s2');
    c.act(TRASH);
    // (Important mail is on Home in the inbox alone.)
    expect(cards(c)).toEqual(['Starred: s1 b1', 'Important: m2']);
    c.undo();
    c.undo();
    expect(cards(c)).toEqual(['Starred: s1 b1 s2', 'Important: m1 m2']);
    c.point('b1');
    c.act(star(false));
    expect(cards(c)).toEqual(['Starred: s1 s2', 'Important: m1 b1 m2']);
  });

  it('goes by what Gmail was told after the search was asked for, which the search does not show', () => {
    const { c, search } = core();
    search([out(starred('o1')), out(mail('o2', ['A'], { starred: true })), out(mail('o3', [], { starred: true }))]);
    // A star put on mail outside the inbox while a search is on its way that does not hold it yet.
    c.show(HOME);
    c.point('o3');
    told(c, star(false));
    search([out(starred('o1')), out(mail('o2', ['A'], { starred: true }))]);
    c.show(INBOX);
    expect(cards(c)[0]).toBe('Starred: s1 b1 s2 o1 o2');
    c.show(HOME);
    c.point('o1');
    c.act(star(false));
    search([out(mail('o2', ['A'], { starred: true }))], true, () => c.undo());
    c.show(HOME);
    expect(cards(c)[0], 'taken back while the search was on its way').toBe('Starred: s1 b1 s2 o2');
    // Archived behind the search's back: it holds the mail as it was, or not at all. And told before it: what it says counts.
    c.show(INBOX);
    c.point('s1');
    search([out(mail('o2', ['A'], { starred: true }))], true, () => told(c, ARCHIVE));
    expect(cards(c)[0]).toBe('Starred: s1 b1 s2 o2');
    search([out(mail('o2', ['A'], { starred: true }))]);
    expect(cards(c)[0]).toBe('Starred: b1 s2 o2');
  });

  it('keeps mail that left the inbox since a search that found more than it reports, and drops other mail it does not hold', () => {
    const { c, search } = core();
    search([out(starred('o1')), out(starred('o2'))]);
    search([out(starred('o1'))], false);
    expect(cards(c)[0]).toBe('Starred: s1 b1 s2 o1');
    // Archived on a phone.
    c.left(['s2']);
    expect(cards(c)[0]).toBe('Starred: s1 b1 s2 o1');
    // A search that holds everything it finds says that s2 lost its star.
    search([out(starred('o1')), starred('s1'), marked('b1', { starred: true })]);
    expect(cards(c)[0]).toBe('Starred: o1 s1 b1');
  });

  it('is in "Other" when the search found it and no section can say it is its own, until the next search', () => {
    const { c, search, set } = core({ home: [section('Starred', 'is:starred'), section('Boss', 'from:boss')] });
    search([mail('x1'), starred('s1'), marked('b1', { starred: true }), starred('s2'), out(mail('o1')), out(starred('o2'))]);
    expect(cards(c)).toEqual(['Starred: s1 b1 s2 o2', 'Other: x1 o1']);
    // A star puts it in the section that now takes it, when Home is next worked out.
    c.point('x1');
    c.act(star(true));
    expect(cards(c)).toEqual(['Starred: x1 s1 b1 s2 o2', 'Other: o1']);
    // What lost its star was found for that: it is not the boss's.
    c.point('s1');
    c.act(star(false));
    expect(cards(c)).toEqual(['Starred: x1 b1 s2 o2', 'Other: o1']);
    search([out(starred('o2'))]);
    expect(cards(c)).toEqual(['Starred: x1 b1 s2 o2']);
    // Where a row can answer for every section, what none of them takes is not on Home.
    set({ home: [section('Starred', 'is:starred')] });
    search([mail('x1'), out(mail('o1')), out(starred('o2'))]);
    expect(cards(c)).toEqual(['Starred: x1 b1 s2 o2']);
  });

  it('is everything with a star, in "Other", when the user has no section', () => {
    const { c, search } = core({ home: [] });
    expect(c.homeSearch()).toBe(searchOf('is:starred'));
    search([out(starred('o1')), starred('s1')]);
    expect(c.groups(HOME)!.map((g) => g.id)).toEqual(['__other']);
    expect(cards(c)).toEqual(['Other: o1 s1 b1 s2']);
  });

  it('is asked of Gmail in one search, or not at all when the inbox says it', () => {
    expect(core().c.homeSearch()).toBe(searchOf('(is:starred) OR (is:important in:inbox)'));
    expect(core({ home: [section('Important', 'is:important in:inbox')] }).c.homeSearch()).toBeNull();
  });

  it('shows nothing while it is waited for: until the search was answered, could not be made, or took too long', () => {
    for (const over of [(x: ReturnType<typeof core>) => x.search([out(starred('o1'))]), (x: ReturnType<typeof core>) => x.search([], false), (x: ReturnType<typeof core>) => x.c.await(false)]) {
      const x = core();
      x.c.show(HOME);
      x.c.await(true);
      expect([x.c.waiting, x.c.rows(), x.c.groups(), x.c.view.cursor, entry(x.c).total]).toEqual([true, [], [], null, 0]);
      // The rest of the screen does not wait.
      x.c.show(labelView('A'));
      expect(x.c.rows()).toEqual(['x2']);
      x.c.show(HOME);
      over(x);
      expect([x.c.waiting, x.c.view.cursor, x.c.rows().includes('s1')]).toEqual([false, x.c.rows()[0], true]);
    }
    // With nothing to search for, the inbox says it all.
    const x = core({ home: [section('Important', 'is:important in:inbox')] });
    x.c.show(HOME);
    x.c.await(true);
    x.c.loaded(INBOX, x.c.mail.tick(), INBOX_ROWS, true, true);
    expect([x.c.waiting, x.c.rows()]).toEqual([false, ['m1', 'b1', 'm2']]);
  });
});

describe('Home on screen', () => {
  it('keeps every row where it is, whatever becomes of it, and counts what still belongs there', () => {
    const { c, search } = core();
    search([out(starred('o1')), starred('s1', { unread: false }), marked('b1', { starred: true }), starred('s2')]);
    c.show(HOME);
    const rows = c.rows();
    expect(cards(c)).toEqual(['Starred: o1 s1 b1 s2', 'Important: m1 m2']);
    c.point('b1');
    c.act(star(false));
    c.point('m1');
    c.act({ type: 'read', on: true });
    c.act(ARCHIVE);
    expect(c.rows()).toEqual(rows);
    expect(cards(c), 'an unstarred row does not go to the next card either').toEqual(['Starred: o1 s1 b1 s2', 'Important: m1 m2']);
    expect([entry(c).total, entry(c).unread, c.facts('m1')!.inbox]).toEqual([5, 4, false]);
    // New mail that fits joins at its place.
    c.news(INBOX, [marked('m0'), mail('x0')]);
    expect(cards(c)[1]).toContain('m0');
    expect(c.rows()).not.toContain('x0');
    // Archived somewhere else, or not found by a search nobody asked for: it stays as well.
    c.left(['s2']);
    search([starred('s1'), marked('b1')]);
    expect(rows.every((id) => c.rows().includes(id))).toBe(true);
    // Another screen, and Home again: worked out anew.
    c.show(labelView('A'));
    c.show(HOME);
    expect(cards(c)).toEqual(['Starred: s1', 'Important: b1 m2 m0']);
  });

  it('a step to it in the panel works it out anew as well, and so does the user asking for a refresh, at once and as the answers come in', () => {
    const { c, search } = core();
    c.show(HOME);
    c.act(star(false));
    c.step(1);
    c.step(-1);
    expect(c.view.key).toBe(HOME);
    expect(cards(c)[0]).toBe('Starred: b1 s2');
    c.act(star(false));
    expect(cards(c)[0]).toBe('Starred: b1 s2');
    c.resort();
    expect(cards(c)).toEqual(['Starred: s2', 'Important: m1 b1 m2']);
    c.loaded(INBOX, c.mail.tick(), [marked('m1'), mail('m2'), starred('s2')], true, true);
    expect(cards(c)).toEqual(['Starred: s2', 'Important: m1']);
    search([]);
    expect(cards(c)).toEqual(['Starred: s2', 'Important: m1']);
    c.left(['s2']);
    search([]);
    // (The refresh is over: what comes in now takes nothing from under the user.)
    expect(cards(c)).toEqual(['Starred: s2', 'Important: m1']);
  });

  it('is worked out anew when its sections or its layout are set anew, and not for any other setting', () => {
    const { c, set } = core();
    c.show(HOME);
    c.act(star(false));
    set({ pinned: ['A'] });
    expect(cards(c)[0]).toBe('Starred: s1 b1 s2');
    set({ home: [...DEFAULT_PANEL.home].map((s) => ({ ...s })) });
    expect(cards(c)[0], 'the same sections, read again').toBe('Starred: s1 b1 s2');
    set({ homeLayout: 'list' });
    expect(c.rows()).toEqual(['m1', 'b1', 'm2', 's2']);
    set({ home: [section('All', 'in:inbox')], homeLayout: 'sections' });
    expect(cards(c)).toEqual(['All: x1 m1 s1 b1 m2 x2 s2']);
  });

  it('deleted mail goes, the cursor to the row below, and z puts it back in its card with the cursor on it', () => {
    const { c } = core();
    c.show(HOME);
    c.point('b1');
    c.act(star(false));
    c.act(TRASH);
    expect([c.rows(), c.view.cursor]).toEqual([['s1', 's2', 'm1', 'm2'], 's2']);
    c.move(2);
    c.undo();
    expect([cards(c)[0], c.view.cursor]).toEqual(['Starred: s1 b1 s2', 'b1']);
    // The last row of all: Home stays on screen, with nothing on it.
    const d = core({}, [starred('s1'), mail('x1', ['A'])]).c;
    d.show(HOME);
    d.act(TRASH);
    expect([d.view.key, d.rows(), d.view.cursor]).toEqual([HOME, [], null]);
  });

  it('e leaves the cursor on the row, and z on a change brings it back there', () => {
    const { c } = core();
    c.show(HOME);
    c.move(1);
    c.act(ARCHIVE);
    expect([c.view.cursor, c.rows().length]).toEqual(['b1', 5]);
    c.move(2);
    c.undo();
    expect([c.view.cursor, c.facts('b1')!.inbox]).toEqual(['b1', true]);
  });

  it('e on an email that has the screen to itself is back at the list, on its row; beside the list the email stays up', () => {
    const { c } = core();
    c.show(HOME);
    c.open('s1');
    c.act(ARCHIVE, 'list');
    expect([c.view.open, c.view.cursor]).toEqual([null, 's1']);
    c.open('b1');
    c.act(ARCHIVE, 'next');
    expect([c.view.open, c.view.cursor]).toEqual(['b1', 'b1']);
    // Deleted, the reading goes on to the next one, or is over.
    c.act(TRASH, 'next');
    expect([c.view.open, c.view.cursor]).toEqual(['s2', 's2']);
    c.act(TRASH, 'list');
    expect([c.view.open, c.view.cursor]).toEqual([null, 'm1']);
    // A label or a star changes nothing about the reading.
    c.open('m1');
    c.act(star(true), 'list');
    expect(c.view.open).toBe('m1');
  });

  it('only what is deleted would be taken out of it', () => {
    const { c } = core();
    c.show(HOME);
    expect([ARCHIVE, star(false), { type: 'label', label: 'A', on: true } as Op, TRASH].map((op) => c.takesOut(['s1'], op))).toEqual([false, false, false, true]);
  });

  it('the screen never goes on to it when a bundle has nothing left', () => {
    const { c } = core();
    c.show(labelView('A'));
    c.act(ARCHIVE);
    expect(c.view.key).toBe('nolabel');
    const d = core({ showNoLabel: false }).c;
    d.show(labelView('A'));
    d.act(ARCHIVE);
    expect(d.view.key).toBe(INBOX);
  });
});

describe('Home at the start of a tab', () => {
  /** Gmail's first page is on show and Home waits. Then its search is answered (`found`), and the further pages come one after the other, each said as Gmail draws it. */
  function start(first: Facts[], more: Partial<PanelSettings> = {}, whole = false) {
    const settings = { ...DEFAULT_PANEL, ...more };
    const c = new Core(() => settings);
    c.show(HOME);
    c.await(true);
    c.observed(INBOX, 0, first, whole);
    const all = [...first];
    return {
      c,
      search: (found: Facts[], complete: boolean) => c.loaded(c.homeSearch()!, c.mail.tick(), found, complete, true),
      page: (rows: Facts[]) => (all.push(...rows), c.news(INBOX, rows)),
      read: () => c.loaded(INBOX, c.mail.tick(), all, true, true),
    };
  }
  const s = [1, 2, 3, 4].map((n) => starred('s' + n));
  const m = [1, 2, 3, 4].map((n) => marked('m' + n));

  it('is what the search found, before the inbox was read, and all there is where it found no more than it shows', () => {
    const { c, search, page, read } = start([mail('x1'), s[0]!]);
    expect([c.rows(HOME), c.waiting]).toEqual([[], true]);
    search([s[0]!, m[0]!, out(starred('o1'))], true);
    expect([cards(c), c.waiting, entry(c).total, c.homeShape()?.length]).toEqual([['Starred: s1 o1', 'Important: m1'], false, 3, 2]);
    page([m[0]!, mail('x2')]);
    read();
    expect(cards(c)).toEqual(['Starred: s1 o1', 'Important: m1']);
  });

  it('keeps back what the further pages bring where it would push rows down, until Home is worked out anew', () => {
    for (const anew of [(c: Core) => (c.show(INBOX), c.show(HOME)), (c: Core) => c.resort()]) {
      const { c, search, page, read } = start([s[0]!]);
      search([s[0]!, m[0]!], false);
      expect(c.homeShape()).toBeNull();
      page([m[0]!, m[1]!, s[1]!]);
      // (Below everything on screen, the important one joins. The starred one belongs above it.)
      expect([cards(c), entry(c).total]).toEqual([['Starred: s1', 'Important: m1 m2'], 3]);
      page([s[2]!, m[2]!]);
      read();
      expect([cards(c), entry(c).total, c.homeShape()?.map((x) => x.total)]).toEqual([['Starred: s1', 'Important: m1 m2 m3'], 4, [3, 3]]);
      c.point('m1');
      c.update(() => {});
      expect(cards(c)).toEqual(['Starred: s1', 'Important: m1 m2 m3']);
      anew(c);
      expect([cards(c), entry(c).total]).toEqual([['Starred: s1 s2 s3', 'Important: m1 m2 m3'], 6]);
    }
  });

  it('keeps it back as well with an email up that the tab was opened on, for which the rows are looked at before that is known', () => {
    const { c, search, page } = start([s[0]!]);
    search([s[0]!, m[0]!], false);
    c.entered('g');
    page([m[0]!, s[1]!]);
    expect([cards(c), c.rows(), entry(c).total]).toEqual([['Starred: s1', 'Important: m1'], ['s1', 'm1'], 2]);
  });

  it('a read that is made again in a while, because a page of it did not come, is not the end of that', () => {
    const { c, search, page } = start([s[0]!, m[0]!]);
    search([s[0]!, m[0]!], false);
    page([s[1]!]);
    c.loaded(INBOX, c.mail.tick(), [s[0]!, m[0]!, s[1]!], false, true);
    expect([cards(c), c.homeShape()]).toEqual([['Starred: s1', 'Important: m1'], null]);
    page([s[2]!]);
    expect(cards(c)).toEqual(['Starred: s1', 'Important: m1']);
  });

  it('a refresh the user asked for ends with a read of a part of the inbox too, where there is nothing to search for', () => {
    const c = new Core(() => ({ ...DEFAULT_PANEL, home: [{ id: 'a', name: 'New', query: 'is:unread in:inbox' }] }));
    const news = [mail('n1', [], { unread: true }), mail('n2', [], { unread: true })];
    c.loaded(INBOX, c.mail.tick(), news, true, true);
    c.show(HOME);
    c.resort();
    c.loaded(INBOX, c.mail.tick(), news, false, true);
    c.actOn(['n1'], { type: 'read', on: true });
    // (Read again by itself: the row stays where it is.)
    c.loaded(INBOX, c.mail.tick(), [{ ...news[0]!, unread: false }, news[1]!], true, true);
    expect(cards(c)).toEqual(['New: n1 n2']);
  });

  it('keeps no new mail back, neither while the inbox is read nor after that', () => {
    const { c, search, page } = start([s[1]!, m[0]!]);
    search([s[1]!, m[0]!], false);
    /** Gmail draws it on top of its list. */
    const comes = (f: Facts, above: Facts[]) => (c.observed(INBOX, 0, [f, ...above], false), c.news(INBOX, [f]));
    comes(starred('new'), [s[1]!, m[0]!]);
    expect(cards(c)).toEqual(['Starred: new s2', 'Important: m1']);
    page([s[2]!]);
    c.loaded(INBOX, c.mail.tick(), [starred('new'), s[1]!, m[0]!, s[2]!], true, true);
    comes(starred('newer'), [starred('new'), s[1]!, m[0]!]);
    expect([cards(c)[0], entry(c).total]).toEqual(['Starred: newer new s2', 4]);
  });

  it('a search that comes to nothing before the inbox was read leaves it waiting, and after that it does not', () => {
    const { c, search, read } = start([s[0]!]);
    search([], false);
    expect([c.waiting, c.rows(HOME)]).toEqual([true, []]);
    read();
    expect(c.waiting).toBe(true);
    search([], false);
    expect([c.waiting, c.rows(HOME)]).toEqual([false, ['s1']]);
  });

  it('is asked for also where the inbox would say it all, unless all of that stands on one page', () => {
    const home = [section('Mine', 'is:important in:inbox')];
    const { c, search } = start([m[0]!], { home });
    expect(c.homeSearch()).toBe(searchOf('is:important in:inbox'));
    search([m[0]!, m[1]!], true);
    expect([c.rows(HOME), c.homeSearch()]).toEqual([['m1', 'm2'], null]);
    const one = start([m[0]!], { home }, true);
    expect([one.c.waiting, one.c.rows(HOME), one.c.homeSearch()]).toEqual([false, ['m1'], null]);
  });

  it('a search made before the inbox was read speaks for its further pages too, not for mail that came in since', () => {
    const plain = (id: string) => mail(id, [], { important: null });
    for (const complete of [true, false]) {
      const { c, search, page, read } = start([plain('a'), plain('b')]);
      search([plain('b')], complete);
      page([plain('c')]);
      expect(c.homeUnsure).toBe(true);
      read();
      expect([c.homeUnsure, c.rows(HOME)], String(complete)).toEqual([false, ['b']]);
      c.news(INBOX, [plain('new')]);
      expect(c.homeUnsure).toBe(true);
    }
  });

  it('nor for mail that came in while the inbox was still being read', () => {
    const plain = (id: string) => mail(id, [], { important: null });
    const { c, search } = start([plain('a'), plain('b')]);
    search([plain('b')], true);
    const now = [plain('new'), plain('a'), plain('b')];
    c.observed(INBOX, 0, now, false);
    c.news(INBOX, [plain('new')]);
    c.loaded(INBOX, c.mail.tick(), [...now, plain('c')], true, true);
    expect(c.homeUnsure).toBe(true);
  });

  it('that had to come on screen without a search has all that the first one through finds, where it belongs', () => {
    const { c, search, page } = start([m[0]!]);
    c.await(false);
    page([s[0]!, m[1]!]);
    expect(cards(c)).toEqual(['Important: m1 m2']);
    search([m[0]!, s[0]!, m[1]!, s[1]!], false);
    expect(cards(c)).toEqual(['Starred: s1 s2', 'Important: m1 m2']);
    page([s[2]!]);
    expect(cards(c)).toEqual(['Starred: s1 s2', 'Important: m1 m2']);
  });

  it('in one list takes all that stands below the rows there, whatever card it would be in', () => {
    const { c, search, page } = start([s[0]!], { homeLayout: 'list' });
    search([s[0]!, m[0]!], false);
    page([m[0]!, s[1]!]);
    expect(c.rows(HOME)).toEqual(['s1', 'm1', 's2']);
  });
});

describe('an email being read whose place on its screen the settings take away', () => {
  const FEW = [{ id: 'important', name: 'Important', query: 'is:important' }];

  it('is closed, on Home by a section that is gone or has another search, and in a bundle by a label that is hidden', () => {
    for (const home of [FEW, [section('Starred', 'label:Z'), ...FEW]]) {
      const { c, set } = core();
      c.show(HOME);
      c.open('s1');
      set({ home });
      expect([c.view.open, c.view.cursor, c.rows()]).toEqual([null, 'b1', ['m1', 'b1', 'm2']]);
    }
    const { c, set } = core({ nested: 'parent' }, [mail('a1', ['A/One']), mail('a2', ['A/Two'])]);
    c.show(labelView('A'));
    c.open('a1');
    set({ hidden: ['A/One'] });
    expect([c.view.key, c.view.open, c.view.cursor]).toEqual([labelView('A'), null, 'a2']);
  });

  it('stays up where it still has one, and what the user does with it brings up the next one as before', () => {
    const { c, set } = core();
    c.show(HOME);
    c.open('m1');
    set({ home: FEW });
    expect(c.view.open).toBe('m1');
    told(c, TRASH);
    expect(c.view.open).toBe('b1');
  });
});
