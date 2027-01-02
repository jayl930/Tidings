/**
 * A tab opened on an email of an inbox that Gmail splits into tabs or into
 * sections (lib/engine/parted.ts), as the user sees it: the email comes up as
 * the one being read, in the split layout beside our list, as with a plain
 * inbox (start.test.ts). While it is up nothing is read of the inbox. So our
 * list has what Gmail's own list shows, and the rest once the email is left.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, type Facts, type ThreadId } from '../core/types';
import { PANEL, STAGE } from '../engine/column';
import { gmailLongId } from '../fakepage/page';
import type { Parts } from '../fakepage/parts';
import { SECOND_MS, switchWorld } from '../fakepage/switchWorld';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? 'none').replace('thread-f:', '');
const at = (n: number): string => 'inbox/' + gmailLongId(t(n));
/** Twelve in the inbox, newest first. 11, 8 and 5 are Social, 10 and 4 Promotions; 11, 8, 5 and 2 are important, every other one is unread. */
const MAILS: Facts[] = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n, i) => mail(t(n), n % 4 === 0 ? ['Work'] : [], { important: i % 3 === 1, unread: i % 2 === 0 }));
const CATEGORIES: Record<ThreadId, string> = { [t(11)]: 'Social', [t(8)]: 'Social', [t(5)]: 'Social', [t(10)]: 'Promotions', [t(4)]: 'Promotions' };
const ALL = '12 11 10 9 8 7 6 5 4 3 2 1';

const doc = (w: Pick<AppWorld, 'gmail'>): Document => w.gmail.doc;
const word = (w: Pick<AppWorld, 'gmail'>, of: string): string | null => doc(w).documentElement.getAttribute(of);
/** What the user has in front of them: our list, what of Gmail's stands there, or both. */
function sight(w: Pick<AppWorld, 'gmail'>): string {
  const { gmail } = w;
  const its = gmail.onShow === 'reader' ? `email ${num(gmail.opened)}` : gmail.onShow === null ? 'nothing' : gmail.onShow === 'other' ? 'another view' : "Gmail's list";
  const s = word(w, STAGE);
  if (s === 'boot') return 'nothing';
  if (s === 'list' || s === 'list-split') return 'our list';
  return s === 'read-split' ? `our list and ${its}` : its;
}
function tab(divided: Parts, n: number, o: AppWorldOptions = {}, mails = MAILS): { w: AppWorld; seen: string[] } {
  const w = appWorld(mails, { divided, categories: divided === 'tabs' ? CATEGORIES : {}, page: 4, ...o, at: at(n), quirks: { bySelf: 0, ...o.quirks } });
  const seen: string[] = [];
  let last = '';
  w.sched.onMoment = () => {
    const now = sight(w);
    if (now !== last) seen.push((last = now));
  };
  return { w, seen };
}
const since = (seen: string[]): string[] => seen.splice(0);
function key(w: Pick<AppWorld, 'gmail'>, k: string): void {
  const win = doc(w).defaultView!;
  for (const type of ['keydown', 'keypress', 'keyup']) doc(w).body.dispatchEvent(new win.KeyboardEvent(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
const view = (w: AppWorld): string => {
  const { open, guest, cursor } = w.app.core.view;
  return `reads ${num(open)}, guest ${num(guest)}, cursor ${num(cursor)}`;
};
const rows = (w: Pick<AppWorld, 'gmail'>): string => [...doc(w).querySelectorAll<HTMLElement>(`#tidings-list [${ROW}]`)].map((r) => num(r.getAttribute(ROW))).join(' ');

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe.each([
  ['alone on show', false],
  ['in the split layout', true],
])('a tab opened on an email of an inbox that Gmail splits, %s', (_, split) => {
  const reading = (n: number): string => (split ? `our list and email ${n}` : `email ${n}`);

  // What Gmail's list has: with tabs Primary's first four, with sections the first four of each. (The first email of
  // each is on Gmail's list, the last one is not: its own head says that it is in the inbox.)
  it.each<[Parts, string, number[]]>([
    ['tabs', '12 9 7 6', [9, 11, 1]],
    ['important', '12 11 10 9 8 7 5 2', [8, 10, 3]],
    ['unread', '12 11 10 9 8 7 6 5', [11, 5, 2]],
  ])('%s: it is the one being read, beside a list of what is known, and all of the inbox is there once it is left', (divided, shown, emails) => {
    for (const n of emails) {
      const { w, seen } = tab(divided, n, { split });
      w.sched.advance(60_000);
      // (Its head says so a while after it is up, and nothing was noted in this browser: until then it has all the width.)
      const late = split && !shown.split(' ').includes(`${n}`);
      expect([since(seen), view(w), rows(w)], `email ${n}`).toEqual([['nothing', ...(late ? [`email ${n}`] : []), reading(n)], `reads ${n}, guest none, cursor ${n}`, shown]);
      expect([word(w, PANEL), w.gmail.address, w.gmail.did, w.app.engine.broken], `email ${n}`).toEqual([split ? 'rail' : 'wide', at(n), [], false]);
      key(w, 'Escape');
      expect(sight(w), `email ${n}`).toBe('our list');
      w.sched.advance(50_000);
      expect([since(seen), rows(w), w.gmail.address, w.app.runner.idle()], `email ${n}`).toEqual([['our list'], ALL, 'inbox', true]);
      w.dispose();
    }
  });

  it('in sections: j and k go on from it in the order of the inbox, also from one no row was seen of', () => {
    for (const [n, k, to] of [[8, 'j', 7], [8, 'k', 9], [10, 'j', 9], [3, 'j', 2], [3, 'k', 4]] as const) {
      const { w } = tab('important', n, { split });
      w.sched.advance(10_000);
      key(w, k);
      w.sched.advance(30_000);
      expect([view(w), sight(w)], `${k} from ${n}`).toEqual([`reads ${to}, guest none, cursor ${to}`, reading(to)]);
      w.dispose();
    }
  });

  it('in sections: a conversation with a new reply is on top, whatever its first mail', () => {
    const { w } = tab('important', 8, { split });
    w.gmail.bump(t(3));
    w.sched.advance(10_000);
    expect(rows(w)).toBe('3 12 11 10 9 8 5 2');
    w.dispose();
  });

  it('in sections: e archives it, and z has it back', () => {
    const { w } = tab('unread', 8, { split });
    w.sched.advance(10_000);
    key(w, 'e');
    w.sched.advance(10_000);
    expect([w.gmail.box.get(t(8))!.inbox, view(w).split(',')[0]]).toEqual([false, split ? 'reads 7' : 'reads none']);
    key(w, 'z');
    w.sched.advance(30_000);
    expect([w.gmail.box.get(t(8))!.inbox, w.app.core.rows(INBOX).map(num).join(' '), w.app.core.failures()]).toEqual([true, expect.stringMatching(/ 9 8 7 /), []]);
    w.dispose();
  });

  it('with nothing in Primary the email is there as soon as elsewhere: a view of Gmail\'s own, until it is left', () => {
    const { w, seen } = tab('tabs', 8, { split }, MAILS.filter((f) => CATEGORIES[f.id]));
    w.sched.advance(4_000);
    expect([since(seen), view(w), word(w, PANEL)]).toEqual([['nothing', 'email 8'], 'reads none, guest 8, cursor none', 'wide']);
    w.sched.advance(60_000);
    key(w, 'Escape');
    w.sched.advance(60_000);
    expect([since(seen).at(-1), rows(w)]).toEqual(['our list', '11 10 8 5 4']);
    w.dispose();
  });
});

describe("a tab starts on Home, and the user clicks Gmail's Inbox while the inbox is still to be read", () => {
  /** What is in sight from the click on, with the click so long after our second script has run, until nothing happens any more. */
  function clicked(ms: number, mails: readonly Facts[], divided?: Parts): { seen: string[]; rows: string } {
    const first = (g: AppWorld['gmail']): void => {
      if (divided) g.divided = divided;
      if (divided === 'tabs') for (const [id, name] of Object.entries(CATEGORIES)) g.category.set(id, name);
    };
    const w = switchWorld([...mails], { page: 50, firstList: 1_300, first });
    w.sched.advance(SECOND_MS + ms);
    const seen: string[] = [];
    w.sched.onMoment = () => {
      const now = sight(w);
      if (now !== seen.at(-1)) seen.push(now);
    };
    // (Our screen hears the click, and the link sends Gmail there.)
    doc(w).querySelector('.aeN a[href$="#inbox"]')!.dispatchEvent(new (doc(w).defaultView!.MouseEvent)('click', { bubbles: true, cancelable: true, detail: 1 }) as unknown as Event);
    w.gmail.visit('inbox');
    w.sched.advance(30_000);
    const is = { seen, rows: rows(w) };
    w.dispose();
    return is;
  }
  /** Mail of the other tabs only, and nothing of it for Home: that is empty, until the inbox is read. */
  const NONE_ON_HOME = MAILS.filter((f) => CATEGORIES[f.id]).map((f) => ({ ...f, important: false }));
  const TIMES = Array.from({ length: 70 }, (_, i) => 100 + i * 100);

  it("with nothing in Primary, Gmail's own empty list never comes in sight: the other tabs have mail", () => {
    for (const ms of TIMES) {
      const { seen, rows } = clicked(ms, NONE_ON_HOME, 'tabs');
      expect([seen.includes("Gmail's list"), rows], `after ${ms} ms: ${seen.join(', ')}`).toEqual([false, '11 10 8 5 4']);
    }
  });

  it.each<[string, Parts | undefined]>([
    ['one list', undefined],
    ['tabs', 'tabs'],
  ])("with nothing in the inbox at all, %s: Gmail's own empty list is what they come to", (_name, divided) => {
    for (const ms of TIMES) expect(clicked(ms, [], divided).seen.at(-1), `after ${ms} ms`).toBe("Gmail's list");
  });
});
