/**
 * An inbox that Gmail splits, on the page made for tests: what stands in
 * its own list, under its tabs and in the search in:inbox. parts.ts says
 * what of it is known of real Gmail and what is made up.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { Facts, ThreadId } from '../core/types';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { NO_QUIRKS } from './page';
import type { Parts } from './parts';
import { TestPage } from './testPage';

const t = (n: number): string => 'thread-f:' + n;
let page: TestPage;
let sched: Sched;
afterEach(() => page.dispose());

function start(mails: readonly Facts[], divided: Parts, o: { size?: number; categories?: Record<ThreadId, string> } = {}): void {
  sched = new Sched();
  page = new TestPage(sched, rng(1), { ...NO_QUIRKS, bySelf: 0 }, DEFAULT_GROUPING, o.size);
  page.divided = divided;
  page.titles = true;
  for (const [id, name] of Object.entries(o.categories ?? {})) page.category.set(id, name);
  for (const f of mails) {
    page.box.set(f.id, f);
    page.order.push(f.id);
  }
  page.start();
  sched.drain();
}
const main = (): HTMLElement => page.doc.querySelector<HTMLElement>('div[role="main"]')!;
const ids = (el: ParentNode = main()): number[] => [...el.querySelectorAll('tr.zA [data-thread-id]')].map((r) => Number(r.getAttribute('data-thread-id')!.split(':')[1]));
const counts = (): string[] => [...main().querySelectorAll('span.Dj')].map((x) => x.textContent!).filter(Boolean);
function at(hash: string): void {
  page.env.go(hash);
  sched.drain();
}

const CATEGORIES = { [t(8)]: 'Social', [t(6)]: 'Promotions', [t(5)]: 'Social', [t(1)]: 'Social' };
const MAILS = [9, 8, 7, 6, 5, 4, 3].map((n) => mail(t(n))).concat(mail(t(1), [], { inbox: false }));

describe('an inbox with tabs', () => {
  it('has the mail of no category in its own list, and that of a category under its tab', () => {
    start(MAILS, 'tabs', { size: 3, categories: CATEGORIES });
    expect([ids(), counts()]).toEqual([[9, 7, 4], ['1–3 of 4']]);
    expect(main().querySelector('[role="tablist"]')).not.toBeNull();
    at('inbox/p2');
    expect([ids(), counts()]).toEqual([[3], ['4–4 of 4']]);
    at('category/social');
    // (Mail that was archived has its category still.)
    expect(ids()).toEqual([8, 5, 1]);
    expect(main().querySelector('[role="tablist"]')).not.toBeNull();
  });

  it('has all of it in the search in:inbox, page by page', () => {
    start(MAILS, 'tabs', { size: 3, categories: CATEGORIES });
    at('search/in%3Ainbox');
    expect([ids(), counts()]).toEqual([[9, 8, 7], ['1–3 of 7']]);
    expect(main().querySelector('[role="tablist"]')).toBeNull();
    at('search/in%3Ainbox/p3');
    expect([ids(), counts()]).toEqual([[3], ['7–7 of 7']]);
    at('search/in%3Ainbox/p4');
    expect([ids(), counts()]).toEqual([[], []]);
    expect(main().querySelector('td.TC')).not.toBeNull();
  });

  it('gets new mail in the list of its tab alone, and counts Primary alone', () => {
    start(MAILS, 'tabs', { categories: CATEGORIES });
    expect(page.doc.title).toContain('(4)');
    page.category.set(t(10), 'Updates');
    page.arrive(mail(t(10)));
    page.arrive(mail(t(11)));
    page.catchUp();
    sched.drain();
    expect(ids()).toEqual([11, 9, 7, 4, 3]);
    at('search/in%3Ainbox');
    expect(ids()).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3]);
  });
});

describe('an inbox with sections', () => {
  const SECTIONED = [9, 8, 7, 6, 5, 4].map((n) => mail(t(n), [], { important: n === 8 || n === 4, unread: n > 6 }));

  it('has a list with a count of its own for each of them, and a conversation in one alone', () => {
    start(SECTIONED, 'important', { size: 3 });
    const lists = [...main().querySelectorAll('.ae4')];
    expect(lists.map((el) => ids(el))).toEqual([
      [8, 4],
      [9, 7, 6],
    ]);
    expect(counts()).toEqual(['1–2 of 2', '1–3 of 4']);
  });

  it('puts a row in the other list when its conversation goes there', () => {
    start(SECTIONED, 'unread');
    const lists = (): number[][] => [...main().querySelectorAll('.ae4')].map((el) => ids(el));
    expect(lists()).toEqual([
      [9, 8, 7],
      [6, 5, 4],
    ]);
    page.elsewhere(t(8), { type: 'read', on: true });
    page.catchUp();
    sched.drain();
    expect(lists()).toEqual([
      [9, 7],
      [8, 6, 5, 4],
    ]);
  });
});
