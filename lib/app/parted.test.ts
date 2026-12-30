/**
 * An inbox that Gmail splits into tabs or into sections, with everything
 * that runs in Gmail's tab on a page made for the test (lib/fakepage/
 * parts.ts): our list has all of it, whichever part a mail is in, and works
 * as it does with a plain inbox.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, type Facts, type ThreadId } from '../core/types';
import { stageOf } from '../engine/column';
import { QUIET_MS } from '../engine/quiet';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): string => 'thread-f:' + n;
let w: AppWorld;
afterEach(() => w.dispose());

/** Conversations 12 to 1, newest first: 11, 8 and 5 are Social, 10 and 4 Promotions, the rest in Primary. */
const CATEGORIES: Record<ThreadId, string> = { [t(11)]: 'Social', [t(8)]: 'Social', [t(5)]: 'Social', [t(10)]: 'Promotions', [t(4)]: 'Promotions' };
const MAILS = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n % 4 === 0 ? ['Work'] : []));
const ALL = '12 11 10 9 8 7 6 5 4 3 2 1';

const nums = (ids: readonly ThreadId[]): string => ids.map((id) => id.replace('thread-f:', '')).join(' ');
const inbox = (): string => nums(w.app.core.rows(INBOX));
/** What stands in our own list on the page. */
const drawn = (): string => nums([...w.gmail.doc.querySelectorAll('[data-tidings-row]')].map((el) => el.getAttribute('data-tidings-row')!));
/** What Gmail has in the inbox. */
const truth = (): string => nums(w.gmail.query(INBOX).map((f) => f.id));
/** Time passes until that is so. Says how long it took. */
const until = (so: () => boolean, ms = 30_000): number => {
  const from = w.sched.now;
  while (!so()) {
    if (w.sched.now - from > ms) throw new Error('that never came to be');
    w.sched.advance(10);
  }
  return w.sched.now - from;
};
const rests = (): void => w.sched.advance(8_000);

function start(o: AppWorldOptions = {}, mails: readonly Facts[] = MAILS): void {
  w = appWorld(mails, { divided: 'tabs', categories: CATEGORIES, ...o, quirks: { bySelf: 0, ...o.quirks } });
}
/** The same, with all of it read. */
function read(o: AppWorldOptions = {}, mails: readonly Facts[] = MAILS): void {
  start(o, mails);
  rests();
}

describe('an inbox with tabs', () => {
  it('shows Primary first and then the mail of the other tabs in between, and Gmail is back on its inbox', () => {
    start();
    const seen: string[] = [];
    until(() => (seen.at(-1) !== inbox() && seen.push(inbox()), inbox() === ALL));
    expect(seen).toEqual(['', '12 9 7 6 3 2 1', ALL]);
    rests();
    expect([inbox(), stageOf(w.gmail.doc), w.gmail.address]).toEqual([ALL, 'list', 'inbox']);
    // (Nothing was written into the tab's history that the browser's Back would lead to.)
    expect(w.gmail.history.map((s) => s.hash)).not.toContain('search/in%3Ainbox');
  });

  it('is read through all pages of the search, and what is gone from another tab is gone from our list', () => {
    read({ page: 5 });
    expect(inbox()).toBe(ALL);
    w.gmail.elsewhere(t(5), { type: 'archive' });
    w.wake();
    until(() => !inbox().split(' ').includes('5'));
    expect(inbox()).toBe(truth());
  });

  it('has new mail of another tab in our list once the tab is looked at again, and that of Primary once Gmail shows it', () => {
    read({ page: 5 });
    w.gmail.category.set(t(13), 'Updates');
    w.gmail.arrive(mail(t(13)));
    rests();
    expect(inbox()).toBe(ALL);
    w.wake();
    // One page of the search is all it takes, once the hands are off.
    expect(until(() => inbox() === `13 ${ALL}`)).toBeLessThan(QUIET_MS + 2_500);
    rests();
    w.gmail.arrive(mail(t(14)));
    w.gmail.catchUp();
    expect(until(() => inbox() === `14 13 ${ALL}`)).toBeLessThan(2_500);
    rests();
    // Mail in a conversation of another tab has that on top.
    w.gmail.bump(t(11));
    w.wake();
    until(() => inbox().startsWith('11 14 13 12 10'));
    rests();
    expect(inbox()).toBe(truth());
  });

  it('archives a mail of each tab, and z brings it back', () => {
    read();
    const { core } = w.app;
    for (const n of [9, 8, 4]) {
      core.actOn([t(n)], { type: 'archive' });
      expect(inbox().split(' ')).not.toContain(String(n));
      until(() => !w.gmail.box.get(t(n))!.inbox);
      rests();
      expect(inbox()).toBe(truth());
      core.undo();
      expect(inbox()).toBe(ALL);
      until(() => w.gmail.box.get(t(n))!.inbox);
      rests();
      expect([inbox(), truth()]).toEqual([ALL, ALL]);
    }
    expect(core.failures()).toEqual([]);
  });

  it('clears a bundle that has mail in several tabs, and nothing but that', () => {
    read();
    const { core } = w.app;
    core.show('label:Work');
    expect(nums(core.rows())).toBe('12 8 4');
    core.clear({ type: 'archive' });
    until(() => [12, 8, 4].every((n) => !w.gmail.box.get(t(n))!.inbox));
    rests();
    expect([inbox(), truth(), core.failures().length]).toEqual(['11 10 9 7 6 5 3 2 1', '11 10 9 7 6 5 3 2 1', 0]);
  });

  it('opens a mail of another tab under its own address, and closes it', () => {
    read({ split: true });
    const { core } = w.app;
    core.open(t(8));
    until(() => w.gmail.opened === t(8));
    rests();
    expect([core.view.open, w.gmail.address.startsWith('inbox/'), stageOf(w.gmail.doc)]).toEqual([t(8), true, 'read-split']);
    core.close();
    rests();
    expect([core.view.open, w.gmail.address, inbox()]).toEqual([null, 'inbox', ALL]);
  });

  it('is no empty inbox where only Primary is empty: Gmail’s own list never has its turn', () => {
    start({}, MAILS.filter((f) => CATEGORIES[f.id]));
    const modes = new Set<string | null>();
    for (let ms = 0; ms < 10_000; ms += 10) {
      w.sched.advance(10);
      modes.add(stageOf(w.gmail.doc));
    }
    expect([inbox(), [...modes].filter((m) => m !== null)]).toEqual(['11 10 8 5 4', ['boot', 'list']]);
    // The last one of Primary goes: the same.
    w.gmail.category.delete(t(8));
    w.gmail.catchUp();
    rests();
    w.app.core.actOn([t(8)], { type: 'archive' });
    for (let ms = 0; ms < 5_000; ms += 10) {
      w.sched.advance(10);
      expect(stageOf(w.gmail.doc)).toBe('list');
    }
    expect(inbox()).toBe('11 10 5 4');
  });

  it('is empty when there is nothing in any tab: then Gmail’s own list says so', () => {
    read({}, [mail(t(1), [], { inbox: false })]);
    expect([inbox(), stageOf(w.gmail.doc)]).toEqual(['', 'native']);
  });

  it('shows what Primary has where the search does not come, and takes nothing for gone', () => {
    read({ quirks: { stalls: 1 } });
    w.sched.advance(60_000);
    expect([inbox(), stageOf(w.gmail.doc)]).toEqual(['12 9 7 6 3 2 1', 'list']);
  });

  it('leaves the search alone while the user is in Gmail’s search box', () => {
    read();
    w.gmail.search.input.focus();
    const went: string[] = [];
    w.gmail.env.onHash(() => went.push(w.gmail.address));
    w.wake();
    w.sched.advance(3_000);
    expect(went).toEqual([]);
  });

  it('is on Home as a plain inbox is: starred mail of another tab stands there', () => {
    read({ home: true }, [...MAILS.slice(0, 1), mail(t(11), [], { starred: true }), ...MAILS.slice(2)]);
    expect(nums(w.app.core.rows())).toContain('11');
    expect(inbox()).toBe(ALL);
  });

  it('gives way to another tab of Gmail’s that the user goes to, and is back after it', () => {
    read();
    w.gmail.visit('category/social');
    rests();
    expect(stageOf(w.gmail.doc)).toBe('native');
    w.gmail.visit('inbox');
    rests();
    expect([stageOf(w.gmail.doc), inbox()]).toEqual(['list', ALL]);
  });
});

describe('an inbox with sections', () => {
  const some = MAILS.map((f, i) => ({ ...f, important: i % 3 === 1, unread: i % 2 === 0 }));

  it('is one list in our own order, whatever section a mail is in, and nothing jumps on the way there', () => {
    for (const divided of ['important', 'unread'] as const) {
      start({ divided, categories: {}, page: 4 }, some);
      const seen: string[] = [];
      until(() => (seen.at(-1) !== inbox() && seen.push(inbox()), inbox() === ALL));
      expect(seen, divided).toEqual(['', '12 11 10 9', '12 11 10 9 8 7 6 5', ALL]);
      rests();
      expect(inbox()).toBe(ALL);
      if (divided === 'important') w.dispose();
    }
  });

  it('keeps its order when a mail goes to another section', () => {
    read({ divided: 'unread', categories: {} }, some);
    w.app.core.actOn([t(8)], { type: 'read', on: true });
    until(() => !w.gmail.box.get(t(8))!.unread);
    w.wake();
    rests();
    expect([inbox(), w.app.core.facts(t(8))!.unread]).toEqual([ALL, false]);
    w.app.core.actOn([t(11), t(3)], { type: 'archive' });
    rests();
    expect([inbox(), truth()]).toEqual(['12 10 9 8 7 6 5 4 2 1', '12 10 9 8 7 6 5 4 2 1']);
  });
});
