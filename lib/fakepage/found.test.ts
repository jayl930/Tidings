/**
 * Rows ticked and archived in the list of a search, on the page made for
 * tests: as it was measured on real Gmail (live 2026-12-25, round 18), and
 * otherwise too, on purpose. The engine's scenes rest on this
 * (lib/engine/gather.test.ts).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { NO_QUIRKS, type Quirks } from './page';
import { TestPage } from './testPage';

const t = (n: number): string => 'thread-f:' + n;

/** An inbox of six, three of them Work's, and the search for these on show. */
function found(quirks: Partial<Quirks> = {}) {
  const sched = new Sched();
  const page = new TestPage(sched, rng(1), { ...NO_QUIRKS, bySelf: 0, ...quirks }, DEFAULT_GROUPING);
  for (const n of [6, 5, 4, 3, 2, 1]) {
    page.box.set(t(n), mail(t(n), [n % 2 ? 'News' : 'Work']));
    page.order.push(t(n));
  }
  page.start();
  sched.drain();
  page.visit('search/in%3Ainbox+label%3Awork');
  sched.drain();
  const main = () => page.doc.querySelector<HTMLElement>('div[role="main"]')!;
  /** The rows on show, not the copies out of sight. */
  const trs = () => [...main().querySelectorAll<HTMLElement>('tr.zA')].filter((tr) => !tr.closest('.fake-hidden'));
  const fire = (el: Element, ...types: string[]): void => {
    for (const type of types) el.dispatchEvent(new (el.ownerDocument.defaultView!.MouseEvent)(type, { bubbles: true }));
  };
  return {
    page,
    sched,
    /** The conversations on show, those ticked with a star. */
    rows: () => trs().map((tr) => tr.querySelector('[data-thread-id]')!.getAttribute('data-thread-id')!.replace(/\D/g, '') + (tr.classList.contains('x7') ? '*' : '')).join(' '),
    tick: (i: number) => fire(trs()[i]!.querySelector('.oZ-jc')!, 'click'),
    ticked: () => page.doc.querySelectorAll('tr.zA.x7').length,
    press: (act: number) => fire(main().querySelector(`[act="${act}"]`)!, 'mousedown', 'mouseup'),
    notice: () => page.doc.querySelector('.b8.UC.bAp') !== null,
    undo: () => fire(page.doc.querySelector('.b8.UC.bAp #link_undo')!, 'click'),
    inbox: () => page.order.filter((id) => page.box.get(id)!.inbox).map((id) => id.slice(9)).join(' '),
  };
}

describe('the list of a search on the page made for tests', () => {
  it('has rows that can be ticked, and its Archive takes just those out of the inbox', () => {
    const g = found();
    expect(g.rows()).toBe('6 4 2');
    g.tick(0);
    g.tick(2);
    expect(g.rows()).toBe('6* 4 2*');
    g.press(7);
    g.sched.drain();
    expect([g.rows(), g.inbox(), g.page.outOfSight]).toEqual(['4', '5 4 3 1', []]);
  });

  it('has all of its rows at once, 0.57-0.78s after its address was set', () => {
    for (let i = 0; i < 20; i++) {
      const g = found();
      g.page.visit('inbox');
      g.sched.drain();
      g.page.visit('search/in%3Ainbox+label%3Awork');
      const at = g.sched.now;
      while (g.rows() !== '6 4 2') {
        g.sched.advance(1);
        if (g.sched.now - at > 1000) throw new Error('it never came');
        if (g.page.doc.querySelector('.fake-hidden')) expect(g.rows()).toBe('6 4 2');
      }
      expect(g.sched.now - at).toBeGreaterThanOrEqual(569);
      expect(g.sched.now - at).toBeLessThanOrEqual(781);
    }
  });

  it('the notice is up 32-60ms after the press, the rows leave after 0.8s, and Undo works with Gmail back on its inbox', () => {
    const g = found();
    g.tick(0);
    g.tick(2);
    g.press(7);
    g.sched.advance(31);
    expect([g.notice(), g.inbox()]).toEqual([false, '5 4 3 1']);
    g.sched.advance(30);
    expect([g.notice(), g.rows()]).toEqual([true, '6* 4 2*']);
    g.sched.advance(600);
    expect(g.rows()).toBe('6* 4 2*');
    g.sched.advance(250);
    expect(g.rows()).toBe('4');
    const h = found();
    h.tick(0);
    h.tick(2);
    h.press(7);
    h.sched.advance(100);
    h.page.visit('inbox');
    h.sched.advance(2500);
    expect(h.notice()).toBe(true);
    h.undo();
    h.sched.drain();
    expect([h.inbox(), h.page.outOfSight]).toEqual(['6 5 4 3 2 1', []]);
  });

  it('two ticks make six ticked rows in the page, and an Archive button stands there that is not to be pressed', () => {
    const g = found();
    g.tick(0);
    g.tick(2);
    expect([g.rows(), g.ticked()]).toEqual(['6* 4 2*', 6]);
    const main = g.page.doc.querySelector('div[role="main"]')!;
    const [shown, hidden] = [...main.querySelectorAll<HTMLElement>('[act="7"]')];
    expect([!!shown!.closest('.fake-hidden'), !!hidden!.closest('.fake-hidden')]).toEqual([false, true]);
    hidden!.dispatchEvent(new (g.page.doc.defaultView!.MouseEvent)('mousedown', { bubbles: true }));
    g.sched.drain();
    expect([g.inbox(), g.page.outOfSight.length]).toEqual(['6 5 4 3 2 1', 1]);
  });

  it('has Move to Inbox beside Archive', () => {
    const g = found();
    for (const n of [6, 4]) g.page.box.set(t(n), { ...g.page.box.get(t(n))!, inbox: false });
    g.page.visit('search/-in%3Ainbox+label%3Awork');
    g.sched.drain();
    expect([g.rows(), g.inbox()]).toEqual(['6 4', '5 3 2 1']);
    g.tick(0);
    g.tick(1);
    g.press(8);
    g.sched.advance(100);
    expect([g.inbox(), g.notice()]).toEqual(['6 5 4 3 2 1', true]);
    g.undo();
    g.sched.drain();
    expect(g.inbox()).toBe('5 3 2 1');
  });

  it('or its rows stand there as before, until it is searched for again', () => {
    const g = found({ foundStays: 1 });
    g.tick(0);
    g.press(7);
    g.sched.drain();
    expect([g.rows().replace('*', ''), g.inbox()]).toEqual(['6 4 2', '5 4 3 2 1']);
    g.page.visit('inbox');
    g.sched.drain();
    g.page.visit('search/in%3Ainbox+label%3Awork');
    g.sched.drain();
    expect(g.rows()).toBe('4 2');
  });

  it('the notice stands with its Undo once Gmail is back on the inbox, or goes with the search', () => {
    for (const noteGoes of [0, 1]) {
      const g = found({ noteGoes });
      g.tick(1);
      g.press(7);
      for (let i = 0; i < 300 && !g.notice(); i++) g.sched.advance(10);
      expect(g.notice()).toBe(true);
      g.page.visit('inbox');
      g.sched.advance(200);
      expect(g.notice(), `noteGoes ${noteGoes}`).toBe(!noteGoes);
      if (noteGoes) continue;
      g.undo();
      g.sched.drain();
      expect(g.inbox()).toBe('6 5 4 3 2 1');
    }
  });

  it('or its boxes take no click, or not all of the mail is in it', () => {
    const deaf = found({ deafFound: 1 });
    deaf.tick(0);
    expect(deaf.rows()).toBe('6 4 2');
    expect(found({ missed: 1 }).rows()).toBe('');
  });
});
