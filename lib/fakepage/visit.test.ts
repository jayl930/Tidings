/**
 * A conversation opened by its id behind the inbox, on the page made for
 * tests: what it shows, what its buttons do, and how Gmail leaves it by
 * itself. As seen on real Gmail (page.ts says what, and when).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import { INBOX, labelView, type Facts } from '../core/types';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { gmailLongId, HOLD_MS, NO_QUIRKS, type Quirks } from './page';
import { TestPage } from './testPage';
import { pageStarted } from './world';

const t = (n: number): string => 'thread-f:' + n;
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

function gmail(mails: readonly Facts[], seed: number, quirks: Partial<Quirks> = {}) {
  const sched = new Sched();
  const page = new TestPage(sched, rng(seed), { ...NO_QUIRKS, bySelf: 0, ...quirks }, DEFAULT_GROUPING);
  for (const f of mails) {
    page.box.set(f.id, f);
    page.order.push(f.id);
  }
  page.start();
  sched.drain();
  const reader = (act: number): Element | null => page.doc.querySelector(`div.aeH div[gh="mtb"] [act="${act}"]`);
  return {
    page,
    sched,
    reader,
    press(act: number): void {
      const b = reader(act)!;
      for (const type of ['mousedown', 'mouseup']) b.dispatchEvent(new (b.ownerDocument.defaultView!.MouseEvent)(type, { bubbles: true }));
    },
    /** Gmail's Refresh, over its list. */
    refresh(): void {
      const b = page.doc.querySelector('div[role="main"] [act="20"]')!;
      for (const type of ['mousedown', 'mouseup']) b.dispatchEvent(new (b.ownerDocument.defaultView!.MouseEvent)(type, { bubbles: true }));
    },
    /** By the engine's own door, as a new step. */
    visit: (id: string) => page.env.go('all/' + gmailLongId(id), true),
    up: () => page.doc.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') ?? null,
    chips: () => [...page.doc.querySelectorAll('div[role="main"] .hN')].map((c) => c.getAttribute('data-name')),
    rows: () => [...page.doc.querySelectorAll('div[role="main"] tr.zA [data-thread-id]')].map((r) => r.getAttribute('data-thread-id')!.slice(1)),
    /** How long until `is`, in ms. */
    until(is: () => boolean): number {
      const from = sched.now;
      while (!is()) {
        if (sched.now - from > 30_000) throw new Error('it did not come');
        sched.advance(1);
      }
      return sched.now - from;
    },
  };
}

describe('a conversation opened by its id behind the inbox', () => {
  it('shows wherever it is, and its chips say where: in the inbox, archived, in Trash', () => {
    const mails = [mail(t(3), ['C/x']), mail(t(2), [], { inbox: false }), mail(t(1), [], { inbox: false, trash: true })];
    for (const [id, chips] of [[t(3), ['Inbox', 'C/x']], [t(2), []], [t(1), ['Trash']]] as const) {
      const g = gmail(mails, 1);
      g.visit(id);
      const took = g.until(() => g.up() !== null);
      expect(g.up()).toBe(id);
      expect(took >= 97 && took < 1070, `${took}ms`).toBe(true);
      expect(g.chips()).toEqual(chips);
      expect([g.page.opened, g.page.visited], 'it is not one to be read').toEqual([null, id]);
      expect(g.reader(8)?.getAttribute('title')).toBe('Move to Inbox');
    }
    // The reader an email of the inbox is read in has no such button.
    const g = gmail(mails, 1);
    g.page.visit('inbox/' + gmailLongId(t(3)));
    g.sched.advance(2000);
    expect([g.page.opened, g.page.visited, g.reader(8)]).toEqual([t(3), null, null]);
  });

  it('one that was asked for is one to be read: also where it is asked for once it is up, and where another that was up is left for a list first', () => {
    const g = gmail([mail(t(3)), mail(t(2), [], { inbox: false }), mail(t(1), [], { inbox: false })], 1);
    const is = () => [g.page.opened, g.page.visited, g.page.wanted];
    const come = (id: string): void => {
      g.visit(id);
      g.until(() => g.up() === id);
    };
    const leave = (): void => {
      g.page.env.go('inbox');
      g.until(() => g.up() === null);
    };
    come(t(2));
    g.page.stays(t(1));
    expect(is(), 'another was asked for').toEqual([null, t(2), null]);
    g.page.stays(t(2));
    expect(is()).toEqual([t(2), null, t(2)]);
    // It is marked read like any other that is read.
    g.sched.advance(4000);
    expect(g.page.box.get(t(2))!.unread).toBe(false);
    // The next one is asked for already, and Gmail goes to its list first.
    g.page.wanted = t(1);
    leave();
    come(t(1));
    expect(is()).toEqual([t(1), null, t(1)]);
    // Left itself, it is not waited for any more.
    leave();
    come(t(1));
    expect(is()).toEqual([null, t(1), null]);
  });

  it('and one that is asked for once more on its way out, before the list has come, is one to be read again', () => {
    const g = gmail([mail(t(2)), mail(t(1))], 1);
    g.page.wants(t(1));
    g.visit(t(1));
    g.until(() => g.page.opened === t(1));
    g.sched.advance(3000);
    // Gmail leaves it by itself. Its address is the list's, and the list has yet to come.
    g.page.env.go('inbox');
    g.sched.advance(1);
    expect(g.up()).toBe(t(1));
    g.page.wants(t(1));
    g.until(() => g.up() === null);
    g.visit(t(1));
    g.until(() => g.up() === t(1));
    expect([g.page.opened, g.page.visited, g.page.wanted]).toEqual([t(1), null, t(1)]);
    // Asked for while it is up and stays, it is not: left after that, nobody waits for it.
    g.page.wants(t(1));
    g.page.env.go('inbox');
    g.until(() => g.up() === null);
    g.visit(t(1));
    g.until(() => g.up() === t(1));
    expect([g.page.opened, g.page.visited, g.page.wanted]).toEqual([null, t(1), null]);
  });

  it('and one that was asked for, left for another by the address before it was there, is not one to be read when it comes up all the same', () => {
    const g = gmail([mail(t(2)), mail(t(1))], 1, { comesLate: 1 });
    const known: string[] = [];
    g.page.knownUnread = (id) => !!known.push(id);
    g.page.wants(t(1));
    g.page.env.go('inbox/' + gmailLongId(t(1)));
    g.sched.advance(20);
    g.page.visit('inbox/' + gmailLongId(t(2)));
    g.until(() => g.up() === t(1));
    expect([g.page.opened, g.page.visited, known, g.page.box.get(t(1))!.unread]).toEqual([null, t(1), [t(1)], false]);
  });

  it("nor is one that was left with the browser's Back before it was there", () => {
    const g = gmail([mail(t(2)), mail(t(1))], 1, { comesLate: 1 });
    g.page.wants(t(1));
    g.page.env.go('inbox/' + gmailLongId(t(1)), true);
    g.sched.advance(20);
    g.page.browserBack();
    g.until(() => g.up() === t(1));
    expect([g.page.opened, g.page.visited]).toEqual([null, t(1)]);
  });

  it('nor one that was left by an entry of our own menu before it was there', () => {
    const g = gmail([mail(t(2)), mail(t(1))], 1, { comesLate: 1 });
    const known: string[] = [];
    g.page.knownUnread = (id) => !!known.push(id);
    g.page.wants(t(1));
    g.page.env.go('inbox/' + gmailLongId(t(1)), true);
    g.sched.advance(20);
    g.page.env.go('sent', true, true);
    g.until(() => g.up() === t(1));
    expect([g.page.opened, g.page.visited, known]).toEqual([null, t(1), [t(1)]]);
  });

  it('nor one the user went to by its address, and left for a list of ours before it was there: its mail is unread in the end. One they stay with is read', () => {
    // (Random use, seed 3351.)
    for (const leaves of [true, false]) {
      const w = pageStarted([mail(t(3), ['Work']), mail(t(2)), mail(t(1))], { screen: true, quirks: { bySelf: 0, comesLate: 1 } });
      const { gmail: page, sched, core } = w;
      const until = (is: () => boolean): void => {
        for (let ms = 0; !is(); ms++) {
          if (ms > 5000) throw new Error('it did not come');
          sched.advance(1);
        }
      };
      const known: string[] = [];
      const { knownUnread } = page;
      page.knownUnread = (id) => (known.push(id), knownUnread(id));
      core.show(INBOX, 'list');
      core.open(t(3));
      sched.advance(4000);
      // (It is there before Gmail has its list on show again.)
      page.newAfter = [60, 60];
      page.visit('inbox/' + gmailLongId(t(2)));
      sched.advance(40);
      if (leaves) core.show(labelView('Work'), 'list');
      until(() => page.doc.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === t(2));
      expect([page.opened, page.visited, known]).toEqual(leaves ? [null, t(2), [t(2)]] : [t(2), null, []]);
      sched.advance(6000);
      if (leaves) sched.drain();
      expect([page.box.get(t(2))!.unread, core.facts(t(2))!.unread]).toEqual([leaves, leaves]);
      w.dispose();
    }
  });

  it('and Gmail leaves it by itself only once it was told something there', () => {
    for (const told of [false, true]) {
      let left = 0;
      for (const seed of SEEDS) {
        // (Long after the user did anything there: a hand of theirs keeps it from that.)
        const g = gmail([mail(t(2), [], { inbox: false, unread: false }), mail(t(1))], seed, { wanders: 1 });
        g.sched.advance(6000);
        g.visit(t(2));
        g.until(() => g.up() !== null);
        if (told) g.press(8);
        g.sched.advance(4000);
        if (g.page.address !== 'all/' + gmailLongId(t(2))) left++;
      }
      expect(left > 0, told ? 'told' : 'told nothing').toBe(told);
    }
  });

  it('nor does it leave the one that comes up after that, for what it was told in the one before', () => {
    let came = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const g = gmail([mail(t(3), [], { inbox: false, unread: false }), mail(t(2), [], { inbox: false, unread: false }), mail(t(1))], seed, { wanders: 1 });
      g.sched.advance(6000);
      g.visit(t(2));
      g.until(() => g.up() !== null);
      g.press(8);
      g.sched.advance(HOLD_MS);
      g.page.env.go('inbox');
      g.sched.advance(200);
      // (On the way there, and before that one is up, Gmail may well go off.)
      if (g.page.onShow !== 'home') continue;
      g.visit(t(3));
      const there = (): boolean => g.page.address === 'all/' + gmailLongId(t(3));
      g.until(() => g.up() === t(3) || !there());
      if (!there()) continue;
      came++;
      g.sched.advance(4000);
      expect(there(), `seed ${seed}`).toBe(true);
    }
    expect(came).toBeGreaterThan(5);
  });

  it('Move to Inbox: the notice comes at once, Gmail leaves for all mail by itself, and back at the inbox the row is at its old place, where it had one in this tab. Else it comes with the next Refresh', () => {
    const steps = new Set<number>();
    for (const seed of SEEDS) for (const had of [true, false]) {
      const g = gmail([mail(t(3), [], { unread: false }), mail(t(2), [], { inbox: false, unread: false }), mail(t(1), [], { unread: false })], seed);
      g.page.newRows = had;
      g.visit(t(2));
      g.until(() => g.up() !== null);
      g.press(8);
      expect(g.page.box.get(t(2))!.inbox).toBe(true);
      const notice = g.until(() => g.page.doc.getElementById('link_undo') !== null);
      expect(notice >= 28 && notice < 64, `seed ${seed}: ${notice}ms`).toBe(true);
      expect(g.page.doc.querySelector('.bAq')!.textContent).toBe('Conversation moved to Inbox.');
      expect(g.chips(), 'the chip does not follow').toEqual([]);
      // (Its list of all mail was never on show in this tab: that takes it a while.)
      const left = notice + g.until(() => g.page.address === 'all');
      expect(left >= 2300 && left < 2500, `seed ${seed}: ${left}ms`).toBe(true);
      steps.add(g.page.history.length);
      if (!g.page.env.rewind()) g.page.env.go('inbox');
      g.sched.drain();
      expect(g.rows(), `seed ${seed}`).toEqual(had ? [t(3), t(2), t(1)] : [t(3), t(1)]);
      // (It is counted all the same.)
      expect(g.page.doc.querySelector('div[role="main"] span.Dj')!.textContent).toBe(had ? '1–3 of 3' : '1–2 of 3');
      if (had) continue;
      g.refresh();
      g.sched.drain();
      expect(g.rows(), `seed ${seed}, after Refresh`).toEqual([t(3), t(2), t(1)]);
    }
    expect([...steps].sort(), 'Gmail writes over the step it is on, or adds one').toEqual([2, 3]);
  });

  /** One that was archived is up under '#all', with Gmail's list of all mail seen before in this tab, or not. */
  const upThere = (seed: number, seen = true) => {
    const g = gmail([mail(t(2), [], { inbox: false }), mail(t(1))], seed);
    if (seen) {
      g.page.visit('all');
      g.sched.drain();
    }
    g.visit(t(2));
    g.until(() => g.up() !== null);
    return g;
  };

  it('once its list of all mail was on show, Gmail leaves for it a tenth of a second after the press, however long the email was up', () => {
    for (const seed of SEEDS) {
      const g = upThere(seed);
      g.sched.advance(seed * 200);
      g.press(8);
      const left = g.until(() => g.page.address === 'all');
      expect(left >= 107 && left < 133, `seed ${seed}: ${left}ms`).toBe(true);
    }
  });

  it('told to go to the same email in the inbox instead: in the step of the press that is mostly lost, 50ms later it holds, and so it does once Gmail has left', () => {
    const at = 'inbox/' + gmailLongId(t(2));
    const ends = (seed: number, wait: number | null, seen: boolean): string => {
      const g = upThere(seed, seen);
      g.press(8);
      if (wait === null) g.until(() => g.page.address === 'all');
      else g.sched.advance(wait);
      g.page.env.go(at);
      g.sched.advance(6000);
      if (g.page.address === at) expect([g.page.opened, g.page.onShow], `seed ${seed}`).toEqual([t(2), 'reader']);
      return g.page.address;
    };
    for (const seen of [true, false]) {
      const soon = SEEDS.map((seed) => ends(seed, 0, seen)).filter((a) => a === 'all').length;
      expect(soon).toBeGreaterThan(8);
      expect(soon).toBeLessThan(20);
      for (const wait of [HOLD_MS, null]) expect(new Set(SEEDS.map((seed) => ends(seed, wait, seen))), `${wait}`).toEqual(new Set([at]));
    }
  });

  it('mail that was unread is read from then on, also where it is left in that very step, and its row says so a moment after the list is back', () => {
    for (const seed of SEEDS) {
      const g = gmail([mail(t(2)), mail(t(1))], seed);
      g.visit(t(1));
      g.until(() => g.up() !== null);
      if (seed % 2) g.sched.advance(seed * 3);
      g.page.env.go('inbox');
      g.until(() => g.page.onShow === 'home');
      const unread = (): boolean => g.page.rowEl(t(1))!.classList.contains('zE');
      expect([g.page.box.get(t(1))!.unread, unread()], `seed ${seed}`).toEqual([false, true]);
      const took = g.until(() => !unread());
      expect(took >= 52 && took < 66, `seed ${seed}: ${took}ms`).toBe(true);
    }
  });

  it('the same where Gmail went on from there to a search, and only then to its list', () => {
    const g = gmail([mail(t(2)), mail(t(1), [], { unread: true })], 1);
    const row = () => [...g.page.doc.querySelectorAll('div[role="main"] tr.zA')].find((tr) => tr.querySelector('[data-thread-id]')!.getAttribute('data-thread-id') === '#' + t(1))!;
    g.visit(t(1));
    g.until(() => g.up() !== null);
    g.page.env.go('search/in%3Ainbox');
    g.until(() => g.page.onShow === 'other');
    g.page.env.go('inbox');
    g.until(() => g.page.onShow === 'home');
    expect(row().className).toContain('zE');
    expect(g.until(() => row().className.includes('yO'))).toBeLessThan(70);
  });

  it('Mark as unread does nothing for mail that was unread, in the moment it comes up: Gmail stays, and it ends up read. 41ms later it works, and for mail that was read at once', () => {
    let early = 0;
    for (const seed of SEEDS) {
      for (const [was, wait] of [[true, 0], [true, seed + 20], [true, 41], [false, 0]] as const) {
        const g = gmail([mail(t(2)), mail(t(1), [], { inbox: false, unread: was })], seed);
        g.visit(t(1));
        g.until(() => g.up() !== null);
        g.sched.advance(wait);
        g.press(2);
        const takes = !was || wait === 41;
        const at = `seed ${seed}, ${was}, ${wait}ms`;
        g.sched.advance(70);
        expect(g.page.address, at).not.toBe('all');
        g.sched.advance(20);
        const left = g.page.address === 'all';
        if (wait === seed + 20) early += Number(left);
        else expect(left, at).toBe(takes);
        g.sched.drain();
        expect([g.page.box.get(t(1))!.unread, g.page.onShow === 'reader'], at).toEqual([left, !left]);
      }
    }
    expect(early > 0 && early < SEEDS.length, `${early} in between`).toBe(true);
  });

  it('taken back while an email is up, a conversation may be missing from the kept list until that is loaded again, or for ten seconds more', () => {
    let missing = 0;
    for (const seed of SEEDS) {
      const g = gmail([mail(t(3)), mail(t(2)), mail(t(1))], seed, { keptOut: 0.5 });
      g.page.visit('inbox/' + gmailLongId(t(2)));
      g.until(() => g.up() !== null);
      g.press(7);
      g.until(() => g.page.onShow === 'home' && !g.rows().includes(t(2)) && g.page.doc.getElementById('link_undo') !== null);
      g.page.visit('inbox/' + gmailLongId(t(1)));
      g.until(() => g.up() !== null);
      g.page.doc.getElementById('link_undo')!.dispatchEvent(new (g.page.doc.defaultView!.MouseEvent)('click', { bubbles: true }) as unknown as Event);
      expect(g.page.box.get(t(2))!.inbox).toBe(true);
      g.page.visit('inbox');
      g.sched.advance(2000);
      if (!g.rows().includes(t(2))) {
        missing++;
        expect(g.page.doc.querySelector('div[role="main"] span.Dj')!.textContent, 'and the count is behind with it').toBe('1–2 of 2');
      }
      g.sched.drain();
      expect(g.rows(), `seed ${seed}`).toEqual([t(3), t(2), t(1)]);
    }
    expect(missing).toBeGreaterThan(3);
    expect(missing).toBeLessThan(17);
  });
});

describe("the tab's history", () => {
  it('goes back past the step the engine added, and past one Gmail added on top of it, but nowhere else', () => {
    const g = gmail([mail(t(1))], 1);
    const { tab } = g.page;
    const at = () => [tab.step, tab.address()];
    expect(tab.rewind(), 'nothing was added').toBe(false);
    tab.go('all/x', true, true);
    tab.go('all', true, false);
    expect(tab.rewind()).toBe(true);
    expect(at()).toEqual([0, 'inbox']);
    tab.go('all/x', true, true);
    expect(tab.rewind()).toBe(true);
    expect(at()).toEqual([0, 'inbox']);
    // (It was sent back over that one, and added another.)
    tab.go('all/x', true, true);
    tab.go('all', true, false);
    tab.go('all/x', false, true);
    tab.go('all', true, false);
    expect(tab.rewind()).toBe(true);
    expect(at()).toEqual([0, 'inbox']);
    // Ours is further down than that, or the step below it is somewhere else.
    tab.go('all/x', true, true);
    for (let n = 0; n < 3; n++) tab.go('all', true, false);
    expect(tab.rewind()).toBe(false);
    for (let n = 0; n < 4; n++) tab.back();
    tab.go('sent', true, false);
    tab.go('all/x', true, true);
    expect(tab.rewind()).toBe(false);
    tab.go('all', true, false);
    tab.go('sent', true, false);
    expect(tab.rewind()).toBe(false);
    expect(at()).toEqual([4, 'sent']);
  });

  it('says where someone else\'s step lies on the last one the engine added, and nowhere else', () => {
    const { tab } = gmail([mail(t(1))], 1).page;
    expect(tab.atop(), 'nothing was added').toBe(false);
    tab.go('search/x', true, true);
    expect(tab.atop(), 'on the step itself').toBe(false);
    tab.go('inbox', true, false);
    expect(tab.atop()).toBe(true);
    // (What comes next is in place of the search, and with a list of the user's between them it is on top of it: that one is not the last then.)
    tab.go('search/z', true, true);
    expect([tab.step, tab.atop()]).toEqual([1, false]);
    tab.go('sent', true, false);
    tab.go('search/y', true, true);
    tab.back();
    tab.go('inbox', false, false);
    expect([tab.step, tab.atop()]).toEqual([2, false]);
    tab.forward();
    tab.go('inbox', true, false);
    expect([tab.atop(), tab.rewind(), tab.step, tab.atop()]).toEqual([true, true, 2, false]);
    tab.go('sent', true, false);
    expect(tab.atop()).toBe(false);
  });
});
