/**
 * How much unread mail the tab's title names is a sign that something
 * happened to the inbox (app.ts). The title is not always the inbox's:
 * Gmail writes one for every view it shows, also for those it shows behind
 * our list, where the user sees none of it. The page here writes them as
 * Gmail does. What the tab shows then is what the user sees: our list, and
 * so the inbox's title (lib/engine/title.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, type Facts } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { FRESHEN_EVERY_MS, FRESHEN_GAP_MS } from './app';

const m = (n: number, more: Partial<Facts> = {}): Facts => mail('thread-f:' + n, [], { unread: false, ...more });

let world: AppWorld | null = null;
afterEach(() => {
  world?.dispose();
  world = null;
});

/** The app at rest, on a page whose title goes with the view Gmail shows. `titles`: every title there was since then. */
function start(mails: readonly Facts[], o: AppWorldOptions = {}) {
  const w = (world = appWorld(mails, { ...o, quirks: { bySelf: 0 } }));
  w.gmail.titles = true;
  w.sched.advance(10_000);
  // (The first title there is counts as news: the inbox is brought up to date for it once.)
  w.sched.advance(FRESHEN_GAP_MS * 2);
  const titles: string[] = [];
  const retitle = w.gmail.retitle.bind(w.gmail);
  w.gmail.retitle = (text) => (titles.push(text.split(' - ')[0]!), retitle(text));
  const before = w.gmail.presses;
  return {
    w,
    titles,
    /** How often Gmail's list was brought up to date since then. */
    freshened: (): number => w.gmail.presses - before,
    key(k: string) {
      const { doc } = w.gmail;
      doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)('keydown', { key: k, bubbles: true, cancelable: true }) as unknown as Event);
      w.sched.advance(3000);
    },
  };
}

/** A few seconds short of the next time the inbox is brought up to date without any sign. */
const A_WHILE = FRESHEN_EVERY_MS / 2;

describe("the tab's title while Gmail shows something else than its inbox", () => {
  it('is no news of the inbox with a search behind Home, neither on the way there nor on the way back', () => {
    const s = start([m(9, { inbox: false, starred: true }), m(3, { unread: true }), m(2, { unread: true }), m(1)], { home: true });
    s.w.wake();
    s.w.sched.advance(5000);
    // (From the search Gmail stands on behind Home, by its inbox, to the search that says what is on Home, and back there: lib/engine/ahead.ts.)
    expect([s.titles, s.freshened()]).toEqual([['Inbox (2)', 'Search results (7)', 'Inbox (2)', 'Search results (7)'], 1]);
    // (It asked for the next search itself, and that for the one after it, for as long as Home was on screen.)
    s.w.sched.advance(A_WHILE);
    expect([s.titles.length, s.freshened()]).toEqual([4, 1]);
  });

  it('nor with an email up, whatever its subject says', () => {
    const s = start([m(3, { unread: true, subject: 'Plan (7)' }), m(2, { subject: 'Inbox zero (5)' }), m(1)]);
    s.key('Enter');
    s.key('j');
    expect(s.titles).toEqual(['Plan (7)', 'Inbox zero (5)']);
    s.w.sched.advance(FRESHEN_GAP_MS);
    expect(s.freshened()).toBe(0);
  });

  it('nor back at its inbox, when that has the number it had', () => {
    const s = start([m(3), m(2, { unread: true }), m(1)]);
    // (Asked of the engine itself: Gmail's Back button is a press too.)
    const { engine } = s.w.app;
    const freshen = engine.freshen.bind(engine);
    let news = 0;
    engine.freshen = () => (news++, freshen());
    s.key('Enter');
    s.key('Escape');
    s.w.sched.advance(FRESHEN_GAP_MS);
    expect([s.titles, news]).toEqual([['Subject thread-f:3', 'Inbox (1)'], 0]);
  });

  it('and is again once its inbox is back with another number', () => {
    const s = start([m(3, { unread: true }), m(2), m(1)]);
    s.key('j');
    s.key('Enter');
    s.w.gmail.arrive(m(4, { unread: true }));
    s.w.sched.advance(FRESHEN_GAP_MS);
    expect(s.freshened()).toBe(0);
    s.key('Escape');
    expect([s.titles.pop(), s.w.app.core.rows().map((id) => id.slice(9))]).toEqual(['Inbox (2)', ['4', '3', '2', '1']]);
    expect(s.freshened()).toBeGreaterThan(0);
  });
});

describe('what the tab shows while Gmail is somewhere behind our list', () => {
  /** What the tab was called at each moment of the next `ms`, each name once in a row, and what Gmail had on show then. */
  function watched(w: AppWorld, ms: number): { names: string[]; behind: string[] } {
    const names: string[] = [];
    const behind: string[] = [];
    const put = (list: string[], x: string): void => void (list[list.length - 1] !== x && list.push(x));
    for (let t = 0; t < ms; t += 5) {
      w.sched.advance(5);
      put(names, w.gmail.doc.title.replace(' - someone@example.com - Gmail', ''));
      put(behind, w.gmail.address.split('/')[0]!);
    }
    return { names, behind };
  }

  it("is the inbox's name all along, with a search for Home and with a mail looked up by its id", () => {
    const s = start([m(9, { inbox: false, starred: true }), m(3, { unread: true }), m(2, { unread: true }), m(1)], { home: true });
    s.w.wake();
    const search = watched(s.w, 6000);
    expect([search.behind, search.names]).toEqual([['search', 'inbox', 'search', 'inbox', 'search'], ['Inbox (2)']]);
    s.w.app.core.show(INBOX);
    s.w.app.core.actOn(['thread-f:1'], { type: 'archive' });
    s.w.sched.advance(60_000);
    s.w.app.core.undo();
    const lookup = watched(s.w, 6000);
    expect([lookup.behind, lookup.names]).toEqual([['all', 'inbox'], ['Inbox (2)']]);
    expect(s.titles).toContain(m(1).subject);
  });

  it("has the number Gmail's menu shows at that moment", () => {
    const s = start([m(9, { inbox: false, starred: true }), m(3, { unread: true }), m(1)], { home: true });
    s.w.gmail.menuSays('1,204');
    s.w.wake();
    // (At its inbox Gmail's own title is left as it is.)
    expect(watched(s.w, 6000).names).toEqual(['Inbox (1)', 'Inbox (1,204)', 'Inbox (1)', 'Inbox (1,204)']);
  });

  it('is the name of the email that was looked up there once the user reads it', () => {
    const s = start([m(3, { unread: true, labels: ['Work'] }), m(2), m(1)], { page: 2 });
    // (On Gmail's second page: found by its id.)
    s.w.app.core.actOn(['thread-f:1'], { type: 'label', label: 'Work', on: true });
    while (!s.titles.includes(m(1).subject)) s.w.sched.advance(5);
    s.w.sched.advance(5);
    expect(s.w.gmail.doc.title).toBe('Inbox (1) - someone@example.com - Gmail');
    s.w.app.core.open('thread-f:1');
    s.w.sched.advance(5000);
    expect([s.w.app.engine.showing(), s.w.gmail.doc.title]).toEqual(['thread-f:1', m(1).subject + ' - someone@example.com - Gmail']);
    expect(s.titles.at(-1)).toBe(m(1).subject);
  });

  it("is Gmail's own again where the user takes it somewhere else meanwhile", () => {
    const s = start([m(9, { inbox: false, starred: true }), m(3, { unread: true }), m(1)], { home: true });
    s.w.wake();
    while (s.w.gmail.address === 'inbox') s.w.sched.advance(5);
    s.w.gmail.visit('sent');
    s.w.sched.advance(5000);
    expect([s.w.gmail.address, s.w.gmail.doc.title]).toEqual(['sent', 'sent - someone@example.com - Gmail']);
  });

  it('is left alone with nothing of ours behind the list: an email, another view, back', () => {
    const s = start([m(3, { unread: true, subject: 'Plan (7)' }), m(2), m(1)]);
    s.key('Enter');
    expect(s.w.gmail.doc.title).toBe('Plan (7) - someone@example.com - Gmail');
    s.w.gmail.visit('sent');
    s.w.sched.advance(2000);
    expect(s.w.gmail.doc.title).toBe('sent - someone@example.com - Gmail');
    s.w.gmail.visit('inbox');
    s.w.sched.advance(2000);
    expect(s.w.gmail.doc.title).toBe('Inbox - someone@example.com - Gmail');
  });
});
