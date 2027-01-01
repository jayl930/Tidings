/**
 * Home where Gmail's rows do not say what is important (its setting "Don't
 * show markers"): what its search for Home found and did not find says it.
 */
import { describe, expect, it } from 'vitest';
import { mail, started } from '../sim/world';
import { Core } from './core';
import type { HomeSection } from './home';
import { DEFAULT_PANEL, type PanelSettings } from './panel';
import { HOME, INBOX, searchOf, type Facts, type Op, type ThreadId } from './types';

const ARCHIVE: Op = { type: 'archive' };
const star = (on: boolean): Op => ({ type: 'star', on });
const section = (name: string, query: string): HomeSection => ({ id: name.toLowerCase(), name, query });
const plain = (id: string, more: Partial<Facts> = {}): Facts => mail(id, [], { important: null, ...more });
const starred = (id: string, more: Partial<Facts> = {}): Facts => plain(id, { starred: true, ...more });
const out = (f: Facts): Facts => ({ ...f, inbox: false, trash: false });

/** An inbox that was read: s1 has a star, m1 and m2 are important, x1 and x2 are neither. */
const ROWS = [plain('x1'), plain('m1'), starred('s1'), plain('m2', { unread: false }), plain('x2')];
const FOUND = [ROWS[1]!, ROWS[2]!, ROWS[3]!];

function core(more: Partial<PanelSettings> = {}, rows: Facts[] = ROWS) {
  let settings = { ...DEFAULT_PANEL, ...more };
  const c = new Core(() => settings);
  c.loaded(INBOX, c.mail.tick(), rows, true, true);
  return {
    c,
    set: (change: Partial<PanelSettings>) => ((settings = { ...settings, ...change }), c.regroup()),
    search: (found: Facts[], complete = true, meanwhile = () => {}) => {
      const stamp = c.mail.tick();
      const list = c.homeSearch()!;
      meanwhile();
      c.loaded(list, stamp, found, complete, true);
    },
    /** The key is pressed on that conversation, and Gmail is told and takes it. */
    does: (id: ThreadId, op: Op) => {
      c.point(id);
      const cmd = c.act(op)!;
      c.update((cs) => (cs.start(cmd, cmd.ids), cs.told(cmd), cs.acked(cmd)));
    },
  };
}
const cards = (c: Core) => c.groups(HOME)!.map((g) => `${g.name}: ${g.ids.join(' ')}`);
const entry = (c: Core) => c.bundles()[0]!;

describe('Home where no row says what is important', () => {
  it('has the card "Important" by what the search found, and counts it', () => {
    const { c, search } = core();
    expect(cards(c), 'before the search nobody can say').toEqual(['Starred: s1']);
    search(FOUND);
    expect(cards(c)).toEqual(['Starred: s1', 'Important: m1 m2']);
    expect([entry(c).total, entry(c).unread]).toEqual([3, 2]);
    expect(c.homeShape()).toEqual([
      { name: 'Starred', total: 1, unread: 1 },
      { name: 'Important', total: 2, unread: 1 },
    ]);
    c.show(HOME);
    expect([c.rows(), c.view.cursor]).toEqual([['s1', 'm1', 'm2'], 's1']);
  });

  it('asks Gmail also where every section is about the inbox alone, and waits for the answer', () => {
    const only = { home: [section('Important', 'is:important in:inbox')] };
    const { c, search } = core(only);
    expect(c.homeSearch()).toBe(searchOf('is:important in:inbox'));
    c.show(HOME);
    c.await(true);
    c.loaded(INBOX, c.mail.tick(), ROWS, true, true);
    expect([c.waiting, c.homeShape()]).toEqual([true, null]);
    search([ROWS[1]!, ROWS[3]!]);
    expect([c.waiting, cards(c)]).toEqual([false, ['Important: m1 m2']]);
    // With markers in the rows the inbox says it all, and so it does where nothing is about that.
    expect(core(only, [mail('m1', [], { important: true })]).c.homeSearch()).toBeNull();
    expect(core({ home: [section('New', 'is:unread in:inbox')] }).c.homeSearch()).toBeNull();
  });

  it('goes by the newest search: what one that holds everything did not find is not important any more, what it found is', () => {
    const { c, search } = core();
    search(FOUND);
    search([ROWS[0]!, ROWS[1]!, ROWS[2]!]);
    expect(cards(c)).toEqual(['Starred: s1', 'Important: x1 m1']);
    // One that found more than it shows says nothing of the rest, and one that could not be made says nothing at all.
    search([ROWS[2]!], false);
    expect(cards(c)).toEqual(['Starred: s1', 'Important: x1 m1']);
    search([], false);
    expect(cards(c)).toEqual(['Starred: s1', 'Important: x1 m1']);
    search([]);
    expect(cards(c)).toEqual(['Starred: s1']);
  });

  it('keeps it while the mail is archived and comes back, whatever the searches find meanwhile', () => {
    const { c, search, does } = core();
    search(FOUND);
    does('m1', ARCHIVE);
    expect(cards(c)).toEqual(['Starred: s1', 'Important: m2']);
    // (It is no mail of the inbox now: that the search does not find it says nothing of its importance.)
    search([ROWS[2]!, ROWS[3]!]);
    expect(cards(c)).toEqual(['Starred: s1', 'Important: m2']);
    c.undo();
    expect(cards(c)).toEqual(['Starred: s1', 'Important: m1 m2']);
    // On Home the archived row stays where it is, as ever.
    c.show(HOME);
    c.point('m2');
    c.act(ARCHIVE);
    expect([cards(c), entry(c).total]).toEqual([['Starred: s1', 'Important: m1 m2'], 2]);
  });

  it('puts what has a star in its card, and knows no more of it: its star taken off, it is on Home again once a search says so', () => {
    const { c, search, does } = core();
    search(FOUND);
    expect(c.homeUnsure).toBe(false);
    does('s1', star(false));
    expect(cards(c)).toEqual(['Important: m1 m2']);
    expect(c.homeUnsure, 'it may have been important besides').toBe(true);
    search([ROWS[1]!, plain('s1'), ROWS[3]!]);
    expect(cards(c)).toEqual(['Important: m1 s1 m2']);
    expect(c.homeUnsure).toBe(false);
    // A star on mail that is known to be important, and off again.
    does('m2', star(true));
    expect(cards(c)).toEqual(['Starred: m2', 'Important: m1 s1']);
    does('m2', star(false));
    expect(cards(c)).toEqual(['Important: m1 s1 m2']);
  });

  it('learns nothing from a search about mail Gmail was told to change so short before that its server may not know', () => {
    const { c, search, does } = core();
    c.served(c.mail.now());
    search(FOUND);
    // The star goes, and the search still finds the mail for it, though its row shows none.
    does('s1', star(false));
    does('m1', ARCHIVE);
    c.undo();
    c.update((cs) => {
      const z = cs.open()[0]!;
      cs.start(z, z.ids);
      cs.told(z);
      cs.acked(z);
    });
    const told = c.mail.now();
    search([plain('s1'), ROWS[3]!]);
    expect(cards(c), 'neither that s1 is important, nor that m1 is not any more').toEqual(['Important: m1 m2']);
    expect(c.homeUnsure, 'another search would say no more').toBe(false);
    // Once its server has it, a search is to be gone by again.
    c.served(told);
    expect(c.homeUnsure).toBe(true);
    search([plain('s1'), ROWS[3]!]);
    expect(cards(c)).toEqual(['Important: s1 m2']);
    expect(c.homeUnsure).toBe(false);
  });

  it('has new mail once a search has found it, and until then asks for one', () => {
    const { c, search } = core();
    expect(c.homeUnsure).toBe(true);
    search(FOUND);
    expect(c.homeUnsure).toBe(false);
    c.show(HOME);
    c.news(INBOX, [plain('n1'), starred('n2'), ROWS[0]!]);
    expect(c.homeUnsure).toBe(true);
    expect(cards(c)).toEqual(['Starred: n2 s1', 'Important: m1 m2']);
    // It came in while the search was on its way, which did not hold it yet: that says nothing.
    search([starred('n2'), ...FOUND], true, () => c.news(INBOX, [plain('n0'), plain('n1')]));
    expect(c.homeUnsure).toBe(true);
    search([plain('n0'), starred('n2'), ...FOUND]);
    expect([c.homeUnsure, cards(c)]).toEqual([false, ['Starred: n2 s1', 'Important: n0 m1 m2']]);
    // Its row drawn anew meanwhile, as it was: that search knew of it all the same.
    c.news(INBOX, [plain('n4'), plain('n0')]);
    search([plain('n0'), starred('n2'), ...FOUND], true, () => c.news(INBOX, [plain('n4'), plain('n0')]));
    expect(c.homeUnsure).toBe(false);
    // Not found by one that shows a part alone, it is not asked about again and again.
    c.news(INBOX, [plain('n3'), plain('n0')]);
    search(FOUND, false);
    expect(c.homeUnsure).toBe(false);
  });

  it('puts mail in the first of its sections that takes important mail, and in "Other" what none of them can tell', () => {
    const both = core({ home: [section('New', 'is:important is:unread in:inbox'), section('Important', 'is:important in:inbox'), section('Starred', 'is:starred')] });
    both.search(FOUND);
    // (s1 may be important or not: the first section that says yes has it.)
    expect(cards(both.c)).toEqual(['New: m1', 'Important: m2', 'Starred: s1']);
    const boss = core({ home: [section('Boss', 'from:boss'), section('Important', 'is:important in:inbox')] });
    boss.search([ROWS[1]!, out(plain('o1'))]);
    expect(cards(boss.c)).toEqual(['Other: m1 o1']);
    // On Home for certain, and nobody can tell for which of the two.
    const either = core({ home: [section('Yes', 'is:important in:inbox'), section('No', '-is:important in:inbox')] });
    either.search(ROWS);
    expect(cards(either.c)).toEqual(['Other: x1 m1 s1 m2 x2']);
    either.does('x1', ARCHIVE);
    expect(cards(either.c)).toEqual(['Other: m1 s1 m2 x2']);
  });

  it('what was learned holds when the sections are set anew, and the new ones are asked for', () => {
    const { c, search, set } = core();
    search(FOUND);
    set({ home: [section('Unread', 'is:important is:unread in:inbox')] });
    expect(cards(c)).toEqual(['Unread: m1']);
    expect(c.homeSearch()).toBe(searchOf('is:important is:unread in:inbox'));
  });

  it('on its way through the runner and the model of Gmail comes to what Gmail has', () => {
    const w = started([mail('x1'), mail('m1', [], { important: true }), mail('s1', [], { starred: true }), mail('o1', [], { important: true, inbox: false })], { unmarked: true });
    expect(w.core.facts('m1')!.important).toBeNull();
    w.runner.search();
    w.sched.drain();
    expect(cards(w.core)).toEqual(['Starred: s1', 'Important: m1']);
  });
});
