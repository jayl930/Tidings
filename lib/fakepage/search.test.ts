/**
 * A search on the page made for tests: what its words find, how its list
 * comes and goes, and what Gmail's search box shows meanwhile. As seen on
 * real Gmail (page.ts says what, and when).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { Facts } from '../core/types';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { NO_QUIRKS, type Quirks } from './page';
import { finds, plainWords, searchPage, searchWords } from './search';
import { TestPage } from './testPage';

const t = (n: number): string => 'thread-f:' + n;
const hashOf = (words: string): string => 'search/' + encodeURIComponent(words).replace(/%20/g, '+');

function gmail(mails: readonly Facts[], o: { seed?: number; page?: number; quirks?: Partial<Quirks> } = {}) {
  const sched = new Sched();
  const page = new TestPage(sched, rng(o.seed ?? 1), { ...NO_QUIRKS, bySelf: 0, ...o.quirks }, DEFAULT_GROUPING, o.page);
  for (const f of mails) {
    page.box.set(f.id, f);
    page.order.push(f.id);
  }
  page.start();
  sched.drain();
  const main = () => page.doc.querySelector<HTMLElement>('div[role="main"]')!;
  return {
    page,
    sched,
    main,
    box: page.search.input,
    rows: () => [...main().querySelectorAll('tr.zA [data-thread-id]')].map((r) => r.getAttribute('data-thread-id')!.slice(1)),
    chips: () => [...main().querySelectorAll('tr.zA')].map((tr) => [...tr.querySelectorAll('div.yi > div.ar.as > div.at')].map((c) => c.getAttribute('title')).join('+')),
    count: () => main().querySelector('span.Dj')?.textContent ?? '',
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

const MAILS: Facts[] = [
  mail(t(9), ['Work'], { starred: true }),
  mail(t(8), ['Projects/To do'], { inbox: false, starred: true, star: 'red-bang', unread: false }),
  mail(t(7), [], { important: true, attachment: true }),
  mail(t(6), [], { inbox: false, important: true, unread: false }),
  mail(t(5), ['Work', 'Home'], { inbox: false, starred: true, important: true, unread: false }),
  mail(t(4), [], { senders: ['Ann Lee'], subject: 'Lunch plans' }),
  mail(t(3), [], { inbox: false, trash: true, starred: true }),
];

describe('what the words of a search find', () => {
  it('goes by what stands before the colon, by OR, brackets and minus', () => {
    const found = (q: string) => MAILS.filter(finds(q)).map((f) => f.id.replace('thread-f:', '')).join(' ');
    expect(found('is:starred')).toBe('9 8 5');
    expect(found('is:starred -in:inbox')).toBe('8 5');
    expect(found('in:inbox is:starred OR is:important')).toBe('9 7');
    expect(found('(is:starred) OR (is:important in:inbox)')).toBe('9 8 7 5');
    expect(found('is:starred -(label:work OR label:home)')).toBe('8');
    expect(found('{is:unread label:home} in:anywhere')).toBe('9 7 5 4 3');
    expect(found('label:projects-to-do')).toBe('8');
    expect(found('label:"Projects/To do" AND is:read')).toBe('8');
    expect(found('has:red-bang')).toBe('8');
    expect(found('has:yellow-star')).toBe('9 5');
    expect(found('has:attachment OR has:nouserlabels')).toBe('7 6 4');
    expect(found('from:ann')).toBe('4');
    expect(found('lunch')).toBe('4');
    expect(found('subject:"lunch plans" is:unread')).toBe('4');
    expect(found('size:5m')).toBe('');
  });

  it('is, for two terms put together in any way, what the two find by themselves', () => {
    /** What each of them finds of the mail that is not in Trash. */
    const alone: Record<string, string> = {
      'is:starred': '9 8 5', 'is:important': '7 6 5', 'is:unread': '9 7 4', 'is:read': '8 6 5', 'in:inbox': '9 7 4', 'label:work': '9 5', 'label:"Projects/To do"': '8', 'has:attachment': '7',
      'has:userlabels': '9 8 5', 'has:nouserlabels': '7 6 4', 'has:red-bang': '8', 'has:yellow-star': '9 5', '-is:starred': '7 6 4', '-in:inbox': '8 6 5', '-label:home': '9 8 7 6 4',
    };
    type In = (id: string) => boolean;
    const of = (term: string): In => (id) => alone[term]!.split(' ').includes(id);
    const [unread, important] = [of('is:unread'), of('is:important')];
    const mails = MAILS.filter((f) => !f.trash);
    const ids = mails.map((f) => f.id.replace('thread-f:', ''));
    let told = 0;
    for (const a of Object.keys(alone)) {
      for (const b of Object.keys(alone)) {
        const [inA, inB] = [of(a), of(b)];
        const ways: [string, In][] = [
          [`${a} ${b}`, (id) => inA(id) && inB(id)],
          [`${a} OR ${b}`, (id) => inA(id) || inB(id)],
          [`(${a}) OR (${b} is:unread)`, (id) => inA(id) || (inB(id) && unread(id))],
          [`{${a} ${b}} is:important`, (id) => (inA(id) || inB(id)) && important(id)],
          [`is:unread ${a} OR ${b}`, (id) => unread(id) && (inA(id) || inB(id))],
          [`${a} OR ${b} OR is:important`, (id) => inA(id) || inB(id) || important(id)],
        ];
        for (const [q, holds] of ways) {
          told++;
          expect(mails.filter(finds(q)).map((f) => f.id.replace('thread-f:', '')), q).toEqual(ids.filter(holds));
        }
      }
    }
    expect(told).toBe(1350);
  });

  it('is read from the address as Gmail writes it, and nothing is read from any other', () => {
    expect(searchWords(hashOf('(is:starred) OR (label:a+b/c)'))).toBe('(is:starred) OR (label:a+b/c)');
    expect(searchWords('search/is%3Astarred+in%3Ainbox')).toBe('is:starred in:inbox');
    expect([searchWords('search/in%3Ainbox/p2'), searchPage('search/in%3Ainbox/p2'), searchPage('search/in%3Ainbox')]).toEqual(['in:inbox', 2, 1]);
    for (const h of ['inbox', 'search', 'label/Work', 'search/is%3Astarred/FMfcgzGwJRvf']) expect(searchWords(h), h).toBeNull();
  });

  it('names the plain words, which Gmail marks in its rows', () => {
    expect(plainWords('lunch -tea is:starred subject:"two words" OR (x)')).toEqual(['lunch', 'two words', 'x']);
  });
});

describe('a search on the page made for tests', () => {
  it('comes 1.4-2.3s after its address is set and 1.2-1.4s from then on, a new list each time, and is thrown away once it is left', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = gmail(MAILS, { seed });
      const inbox = g.main();
      g.page.visit(hashOf('is:starred'));
      // Gmail keeps the inbox's list on show until then.
      const first = g.until(() => g.main() !== inbox);
      expect(first >= 1400 && first <= 2300, `${first}ms`).toBe(true);
      const list = g.main();
      expect(g.rows()).toEqual([t(9), t(8), t(5)]);
      expect(g.chips()).toEqual(['Inbox+Work', 'Projects/To do', 'Home+Work']);
      g.page.visit('inbox');
      expect(g.until(() => g.main() === inbox)).toBeLessThanOrEqual(200);
      expect(list.isConnected).toBe(true);
      g.sched.advance(500);
      expect(list.isConnected).toBe(false);
      g.page.visit(hashOf('is:starred'));
      const next = g.until(() => g.main() !== inbox);
      expect(next >= 1212 && next <= 1400, `${next}ms`).toBe(true);
      expect(g.main()).not.toBe(list);
    }
  });

  it('has only its first page of rows, and a count with them or a moment later: how many there are, or "many"', () => {
    const mails = Array.from({ length: 7 }, (_, i) => mail(t(20 - i), [], { starred: true, inbox: i % 2 === 0 }));
    const counts = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const g = gmail(mails, { seed, page: 3, quirks: { many: 0.5 } });
      const inbox = g.main();
      g.page.visit(hashOf('is:starred'));
      g.until(() => g.main() !== inbox);
      expect(g.rows()).toEqual([t(20), t(19), t(18)]);
      expect(g.until(() => g.count() !== '')).toBeLessThanOrEqual(60);
      counts.add(g.count());
    }
    expect([...counts].sort()).toEqual(['1–3 of 7', '1–3 of many']);
  });

  it('says so when it finds nothing', () => {
    const g = gmail(MAILS);
    g.page.visit(hashOf('is:starred from:nobody'));
    g.sched.advance(3000);
    expect([g.rows(), g.count(), g.main().querySelector('td.TC')?.textContent?.slice(0, 31)]).toEqual([[], '', 'No messages matched your search']);
  });

  it('marks the plain words in its rows', () => {
    const g = gmail(MAILS);
    g.page.visit(hashOf('lunch'));
    g.sched.advance(3000);
    expect([...g.main().querySelectorAll('tr.zA span.il')].map((e) => e.textContent)).toEqual(['Lunch']);
    expect(g.main().querySelector('.bog')?.textContent).toBe('Lunch plans');
  });

  it('is in the search box meanwhile, and the box is empty again on the inbox', () => {
    const g = gmail(MAILS);
    expect(g.box.value).toBe('');
    g.page.visit(hashOf('is:starred OR is:important'));
    g.sched.advance(60);
    expect(g.box.value).toBe('is:starred OR is:important');
    g.sched.advance(3000);
    g.page.visit('inbox');
    g.sched.advance(200);
    expect(g.box.value).toBe('');
    // What is typed there stays while Gmail goes from the list to an email and back.
    g.box.value = 'tea';
    g.page.visit('inbox/' + BigInt(4).toString(16).padStart(16, '0'));
    g.sched.advance(3000);
    g.page.visit('inbox');
    g.sched.advance(3000);
    expect(g.box.value).toBe('tea');
  });

  it('is made from the box: Gmail goes to it by a step of its own', () => {
    const g = gmail(MAILS);
    g.box.value = 'is:starred';
    // (It goes by the event that says that something was typed.)
    g.box.dispatchEvent(new (g.page.doc.defaultView!.Event)('input', { bubbles: true }));
    const steps = g.page.history.length;
    g.page.search.form.dispatchEvent(new (g.page.doc.defaultView!.Event)('submit', { bubbles: true, cancelable: true }));
    g.sched.advance(3000);
    expect([g.page.address, g.page.history.length - steps, g.rows()]).toEqual([hashOf('is:starred'), 1, [t(9), t(8), t(5)]]);
  });
});
