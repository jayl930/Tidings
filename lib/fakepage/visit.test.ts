/**
 * A conversation opened by its id behind the inbox, on the page made for
 * tests: what it shows, what its buttons do, and how Gmail leaves it by
 * itself. As seen on real Gmail (page.ts says what, and when).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { Facts } from '../core/types';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { gmailLongId, NO_QUIRKS, type Quirks } from './page';
import { TestPage } from './testPage';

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

  it('Move to Inbox: the notice comes at once, Gmail leaves for all mail by itself, and back at the inbox the row is at its old place', () => {
    const steps = new Set<number>();
    for (const seed of SEEDS) {
      const g = gmail([mail(t(3), [], { unread: false }), mail(t(2), [], { inbox: false, unread: false }), mail(t(1), [], { unread: false })], seed);
      g.visit(t(2));
      g.until(() => g.up() !== null);
      g.press(8);
      expect(g.page.box.get(t(2))!.inbox).toBe(true);
      const notice = g.until(() => g.page.doc.getElementById('link_undo') !== null);
      expect(notice >= 28 && notice < 64, `seed ${seed}: ${notice}ms`).toBe(true);
      expect(g.page.doc.querySelector('.bAq')!.textContent).toBe('Conversation moved to Inbox.');
      expect(g.chips(), 'the chip does not follow').toEqual([]);
      const left = notice + g.until(() => g.page.address === 'all');
      expect(left >= 63 && left < 1820, `seed ${seed}: ${left}ms`).toBe(true);
      steps.add(g.page.history.length);
      if (!g.page.env.rewind()) g.page.env.go('inbox');
      g.sched.drain();
      expect(g.rows(), `seed ${seed}`).toEqual([t(3), t(2), t(1)]);
      expect(g.page.doc.querySelector('div[role="main"] span.Dj')!.textContent).toBe('1–3 of 3');
    }
    expect([...steps].sort(), 'Gmail writes over the step it is on, or adds one').toEqual([2, 3]);
  });

  it('told to come back before it left by itself, Gmail does not leave the same conversation opened from the inbox since', () => {
    for (const seed of SEEDS) {
      const g = gmail([mail(t(2), [], { inbox: false }), mail(t(1))], seed);
      g.visit(t(2));
      g.until(() => g.up() !== null);
      g.press(8);
      if (!g.page.env.rewind()) g.page.env.go('inbox');
      g.until(() => g.up() === null && g.rows().length > 0);
      g.page.visit('inbox/' + gmailLongId(t(2)));
      g.until(() => g.page.opened === t(2));
      g.sched.advance(3000);
      expect([g.page.address, g.page.opened, g.page.onShow], `seed ${seed}`).toEqual(['inbox/' + gmailLongId(t(2)), t(2), 'reader']);
    }
  });

  it('mail that was unread is read from then on, and Mark as unread makes it unread for good', () => {
    let read = 0;
    for (const seed of SEEDS) {
      const g = gmail([mail(t(2)), mail(t(1), [], { inbox: false })], seed);
      g.visit(t(1));
      g.until(() => g.up() !== null);
      g.sched.advance(50);
      if (!g.page.box.get(t(1))!.unread) read++;
      g.press(2);
      expect(g.page.box.get(t(1))!.unread).toBe(true);
      const left = g.until(() => g.page.address === 'all');
      expect(left >= 150 && left < 191, `seed ${seed}: ${left}ms`).toBe(true);
      g.sched.drain();
      expect(g.page.box.get(t(1))!.unread, `seed ${seed}`).toBe(true);
    }
    expect(read).toBeGreaterThan(10);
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
    // The step below is somewhere else, or ours is further down than that.
    tab.go('sent', true, false);
    tab.go('all/x', true, true);
    expect(tab.rewind()).toBe(false);
    tab.go('all', true, false);
    tab.go('sent', true, false);
    expect(tab.rewind()).toBe(false);
    expect(at()).toEqual([4, 'sent']);
  });
});
