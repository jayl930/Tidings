/**
 * Home's sections: what the tests of their searches say, for any search and
 * any row, and that Gmail is only asked where a row cannot say it all.
 *
 * Two readers of a search, written apart from each other, once stood side by
 * side here and said the same of every case below. One of them is gone. What
 * it said is written down: as a table to read, and for the thousands of cases
 * made at random as a digest of the answers. A digest that is another one
 * means that some search finds something else than it did: the table and the
 * tests around it say which rule. (Or `queries`, `rows`, `rng` or `mail` make
 * other cases. Then take the new digests from code that still gives the old
 * ones for the old cases.)
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { rng } from '../sim/sched';
import { mail } from '../sim/world';
import { DEFAULT_HOME, homeQuery, importanceBy, needsSearch, onlyInbox, OTHER, planOf, relabelled, sectionOf, spelled, testOf, type HomeSection } from './home';
import type { Facts } from './types';

const section = (query: string, id = query): HomeSection => ({ id, name: id, query });

/** Words a row answers, words it does not, and what is no word at all. */
const WORDS = [
  'is:starred', 'is:unstarred', 'is:important', 'is:unread', 'IS:Read', 'has:attachment', 'has:userlabels', 'has:nouserlabels', 'has:yellow-star', 'has:red-bang', 'has:"blue-star"', 'in:inbox', 'in:anywhere', 'in:all',
  'label:inbox', 'label:starred', 'label:important', 'label:unread', 'label:to-reply', 'label:"To reply"', 'label:projects-to-reply', 'label:"Projects/To reply"', "label:it's-me", 'label:"It\'s (me)"', 'label:a@b', 'label:a--b',
];
const LOST = ['from:someone@example.com', 'invoice', '"two words"', 'older_than:3d', 'in:trash', 'is:muted', 'has:nothing', 'label:', ':x', '"open', '-', '-(', ')', '(', 'OR', '}'];
const LABELS = ['To reply', 'Projects/To reply', "It's (me)", 'a@b', 'A', 'inbox', 'read'];
const STARS = [null, undefined, 'yellow-star', 'red-bang', 'blue-star'];

/** Queries made at random from those, most of them ones Gmail understands. */
function queries(seed: number, many: number): string[] {
  const rand = rng(seed);
  const one = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
  const make = (deep: number): string => {
    const k = rand();
    if (!deep || k < 0.5) return (rand() < 0.2 ? '-' : '') + one(rand() < 0.97 ? WORDS : LOST);
    const parts = Array.from({ length: 1 + Math.floor(rand() * 3) }, () => make(deep - 1));
    if (k < 0.62) return `(${parts.join(' ')})`;
    if (k < 0.72) return `{${parts.join(' ')}}`;
    if (k < 0.86) return parts.join(rand() < 0.8 ? ' OR ' : ' | ');
    return parts.join(rand() < 0.8 ? ' ' : ' AND ');
  };
  return Array.from({ length: many }, () => make(3));
}

const rows = (seed: number, many: number): Facts[] => {
  const rand = rng(seed);
  const some = (p: number) => rand() < p;
  return Array.from({ length: many }, (_, i) =>
    mail('t' + i, LABELS.filter(() => some(0.2)), { inbox: some(0.6), unread: some(0.5), starred: some(0.5), important: some(0.4), attachment: some(0.3), star: STARS[Math.floor(rand() * STARS.length)] }),
  );
};

/** A digest for each `many` lines, so that it can be told about where they differ. */
const digests = (lines: readonly string[], many: number): string[] =>
  Array.from({ length: Math.ceil(lines.length / many) }, (_, i) =>
    createHash('sha256')
      .update(lines.slice(i * many, (i + 1) * many).join('\n'))
      .digest('hex')
      .slice(0, 12),
  );

/** Six mails, each with something the others have not. */
const TELLING: Record<string, Facts> = {
  a: mail('a', [], { starred: true, star: 'yellow-star' }),
  b: mail('b', ['Projects/To reply'], { inbox: false, unread: false, starred: true, star: 'red-bang' }),
  c: mail('c', [], { unread: false, important: true, attachment: true }),
  d: mail('d', ['To reply', 'inbox'], { inbox: false, important: true }),
  e: mail('e', ["It's (me)"], { unread: false, starred: true }),
  f: mail('f', ['a@b'], { inbox: false, starred: true, star: 'blue-star' }),
};
/** Which of them a search finds. */
const FOUND: Record<string, string> = {
  'is:starred': 'abef', 'is:unstarred': 'cd', 'is:important': 'cd', 'is:unread': 'adf', 'IS:Read': 'bce', 'has:attachment': 'c', 'has:userlabels': 'bdef',
  'has:nouserlabels': 'ac', 'has:yellow-star': 'ae', 'has:red-bang': 'b', 'has:"blue-star"': 'f', 'in:inbox': 'ace', 'in:anywhere': 'abcdef', 'in:all': 'abcdef',
  'label:inbox': 'ace', 'label:starred': 'abef', 'label:important': 'cd', 'label:unread': 'adf', 'label:to-reply': 'd', 'label:"To reply"': 'd',
  'label:projects-to-reply': 'b', 'label:"Projects/To reply"': 'b', "label:it's-me": 'e', 'label:"It\'s (me)"': 'e', 'label:a@b': 'f', 'label:a--b': 'f', '()': 'abcdef',
  '{}': '', 'is:starred is:unread': 'af', 'is:starred OR is:important': 'abcdef', 'is:starred | is:important': 'abcdef', 'is:starred AND is:unread': 'af',
  'is:unread is:starred OR is:important': 'adf', 'is:starred OR is:important is:unread': 'adf', '(is:unread is:starred) OR is:important': 'acdf',
  'is:starred -in:inbox': 'bf', '-is:starred -is:important': '', '-is:starred OR is:unread': 'acdf', '{is:important label:a@b}': 'cdf',
  '{is:important label:a@b} in:inbox': 'c', 'is:unread {is:starred (is:important -in:inbox)}': 'adf', '{is:starred is:important OR in:inbox}': 'abcdef',
  '(is:starred) OR (is:important in:inbox)': 'abcef', '-label:to-reply': 'abcef', '-label:"It\'s (me)" is:starred': 'abf', 'has:userlabels is:unread': 'df',
};

describe("the tests of a section's search", () => {
  it('find these mails, search by search', () => {
    const found = (q: string): string => {
      const test = testOf(q);
      return test ? Object.keys(TELLING).filter((name) => test(TELLING[name]!)).join('') : '?';
    };
    expect(Object.fromEntries(Object.keys(FOUND).map((q) => [q, found(q)]))).toEqual(FOUND);
    // (No word is left out.)
    expect(WORDS.filter((w) => !(w in FOUND))).toEqual([]);
    for (const q of [...LOST, '', '   ', 'is:starred )', '(is:starred', 'is:starred OR', 'OR is:starred']) expect(found(q), q).toBe('?');
  });

  it('are what they were, for any search and any row', () => {
    const all = rows(5, 60);
    const said = queries(3, 4000).map((q) => {
      const test = testOf(q);
      return `${q}: ${test ? all.map((f) => (test(f) ? 1 : 0)).join('') : 'a row cannot tell'}`;
    });
    // (Most of them say something.)
    expect(said.filter((line) => !line.endsWith('tell')).length).toBeGreaterThan(2500);
    expect(digests(said, 500)).toEqual(['077e9750b800', '7d68d5ad9915', 'ca535a1223b9', 'bc4fe84d88b4', '136cb99c7793', '3e7bd1f6fff3', '3b40d3fdb63e', '3cdacf835f51']);
  });

  it('a word no row answers can be answered by whoever knows more of the mail', () => {
    const boss = (term: string) => (term === 'from:boss' ? (f: Facts) => f.senders.includes('boss') : null);
    expect(testOf('from:boss is:unread')).toBeNull();
    const test = testOf('from:boss is:unread', boss)!;
    expect([test(mail('1', [], { senders: ['boss'] })), test(mail('2')), test(mail('3', [], { senders: ['boss'], unread: false }))]).toEqual([true, false, false]);
    expect(testOf('from:other', boss)).toBeNull();
  });

  it('say "cannot say" of what a row leaves out, and a clear answer where the rest of it decides', () => {
    const said = (q: string, more: Partial<Facts> = {}) => testOf(q)!(mail('1', [], { important: null, ...more }));
    expect(['is:important', '-is:important', 'label:important'].map((q) => said(q))).toEqual([null, null, null]);
    // One that does not hold is enough where all have to, one that does where any may.
    expect([said('is:important in:inbox'), said('is:important in:inbox', { inbox: false }), said('is:important is:starred')]).toEqual([null, false, false]);
    expect([said('is:important OR is:starred'), said('is:important OR is:starred', { starred: true }), said('{is:important is:starred} is:read')]).toEqual([null, true, false]);
    expect([said('is:unread -is:important'), said('-is:important -in:inbox')]).toEqual([null, false]);
    // For any search: with either answer filled in, a clear one stays what it was.
    const all = rows(31, 25);
    let clear = 0;
    for (const q of queries(37, 1500)) {
      const test = testOf(q);
      if (!test || !/important/.test(q)) continue;
      for (const f of all) {
        const says = test({ ...f, important: null });
        if (says === null) continue;
        clear++;
        for (const important of [true, false]) if (test({ ...f, important }) !== says) throw new Error(`"${q}" is ${says} for ${JSON.stringify(f)}, whatever Gmail holds of it`);
      }
    }
    expect(clear).toBeGreaterThan(1000);
  });
});

it('a label that is renamed is another word in a search, and nothing else in it is', () => {
  const names = new Map([['Projects/To reply', 'Work/Reply'], ['Finance', 'Money (2027)']].map(([was, is]) => [spelled(was!), spelled(is!)]));
  for (const [was, is] of [
    ['label:projects-to-reply', 'label:work-reply'],
    ['Label:"Projects/To reply"  is:unread', 'label:work-reply  is:unread'],
    ['-label:finance OR (label:Finance has:attachment)', '-label:money-2027 OR (label:money-2027 has:attachment)'],
    ['{label:finance label:travel}', '{label:money-2027 label:travel}'],
    ['label:finance-old finance "label:finance" in:finance', 'label:finance-old finance "label:finance" in:finance'],
  ]) expect(relabelled(was!, names)).toBe(is);
});

describe('the sections', () => {
  it('put a conversation in the first one that finds it, and one search finds all of them', () => {
    const put = (...qs: string[]): string[] => {
      const plan = planOf(qs.map((q) => section(q)));
      return [...plan.map((_, n) => n), -1].map((n) => Object.keys(TELLING).filter((name) => sectionOf(plan, TELLING[name]!) === n).join(''));
    };
    expect(put('is:starred', 'is:important in:inbox')).toEqual(['abef', 'c', 'd']);
    expect(put('is:important in:inbox', 'is:starred')).toEqual(['c', 'abef', 'd']);
    // One without a search is not there, and one no row can tell of takes nothing.
    expect(put('label:to-reply', ' ', 'from:someone@example.com', 'is:unread')).toEqual(['d', '', 'af', 'bce']);
    expect(homeQuery(['is:starred', ' ', ' is:unread in:inbox '].map((q) => section(q)))).toBe('(is:starred) OR (is:unread in:inbox)');
    expect(homeQuery([section(' is:unread ')])).toBe('is:unread');
    expect(OTHER.id).toBe('__other');
    expect(DEFAULT_HOME).toEqual([
      { id: 'starred', name: 'Starred', query: 'is:starred' },
      { id: 'important', name: 'Important', query: 'is:important in:inbox' },
    ]);
    expect(homeQuery(DEFAULT_HOME)).toBe('(is:starred) OR (is:important in:inbox)');
  });

  it('put it where they did, for any sections', () => {
    const all = rows(9, 40);
    const made = queries(21, 900);
    const said: string[] = [];
    for (let i = 0; i + 3 <= made.length; i += 3) {
      const home = [...made.slice(i, i + 3), i % 2 ? ' ' : ''].map((q, n) => ({ id: 's' + n, name: 'S' + n, query: q }));
      const plan = planOf(home);
      expect(plan.map((s) => [s.id, s.name, s.query])).toEqual(home.slice(0, 3).map((s) => [s.id, s.name, s.query]));
      said.push(`${homeQuery(home)}: ${all.map((f) => sectionOf(plan, f)).join(' ')}`);
    }
    expect(digests(said, 100)).toEqual(['197e1753b1b2', 'd482b29141e1', '4efa96828357']);
  });

  it('are "Other" with everything that has a star when there are none', () => {
    for (const none of [[], [section('  ')]]) {
      expect(homeQuery(none)).toBe('is:starred');
      expect(planOf(none).map((s) => [s.id, s.name])).toEqual([[OTHER.id, 'Other']]);
      expect([true, false].map((starred) => sectionOf(planOf(none), mail('1', [], { starred })))).toEqual([0, -1]);
    }
  });

  it('find mail of the inbox alone only where their words say so', () => {
    expect(['is:important in:inbox', 'in:inbox from:boss', '(is:unread in:inbox) OR (is:starred in:inbox)', '{is:starred is:unread} label:inbox'].map(onlyInbox)).toEqual([true, true, true, true]);
    expect(['is:starred', homeQuery(DEFAULT_HOME), '-in:inbox', 'in:inbox OR is:starred', '', 'in:inbox )'].map(onlyInbox)).toEqual([false, false, false, false, false, false]);
  });

  it('are asked of Gmail when one of them may hold mail that is not in the inbox, or a row cannot tell', () => {
    const needs = (...qs: string[]) => needsSearch(planOf(qs.map((q) => section(q))), () => false);
    expect(needs('is:important in:inbox', 'label:inbox is:unread')).toBe(false);
    expect(needs('is:important in:inbox', 'is:starred')).toBe(true);
    expect(needs('{is:starred is:important} in:inbox')).toBe(false);
    expect(needs('in:inbox OR is:starred')).toBe(true);
    expect(needs('-in:inbox')).toBe(true);
    expect(needs('-(in:inbox)')).toBe(true);
    expect(needs('in:inbox -in:anywhere')).toBe(false);
    expect(needs('from:boss in:inbox')).toBe(true);
    // Whatever a row can tell: no mail from outside the inbox is in a section nobody asks Gmail for.
    const out = rows(13, 80).map((f) => ({ ...f, inbox: false }));
    let not = 0;
    for (const q of queries(17, 3000)) {
      if (needs(q)) continue;
      not++;
      const test = testOf(q)!;
      expect(out.filter(test), q).toEqual([]);
    }
    expect(not).toBeGreaterThan(50);
  });

  it('are asked of Gmail too where they are about importance and no row says that', () => {
    const needs = (...qs: string[]) => needsSearch(planOf(qs.map((q) => section(q))), () => true);
    expect(needs('is:important in:inbox')).toBe(true);
    expect(needs('is:unread in:inbox', '-label:important in:inbox')).toBe(true);
    expect(needs('in:inbox (is:unread OR -is:important)')).toBe(true);
    expect(needs('is:unread in:inbox', 'is:starred in:inbox')).toBe(false);
  });

  it('say with the search whether mail is important: only that it is, or only that it is not, goes with what the search made of it', () => {
    const by = (found: boolean, qs: string[], more: Partial<Facts> = {}) => importanceBy(planOf(qs.map((q) => section(q))), mail('1', [], { important: null, ...more }), found);
    const start = DEFAULT_HOME.map((s) => s.query);
    expect([by(true, start), by(false, start)]).toEqual([true, false]);
    // Found for its star, or not in the inbox: that says nothing.
    expect([by(true, start, { starred: true }), by(false, start, { inbox: false })]).toEqual([null, null]);
    // Two sections about it: it is important all the same.
    expect(by(true, ['is:important is:unread', 'is:important in:inbox'])).toBe(true);
    expect([by(true, ['-is:important in:inbox']), by(false, ['-is:important in:inbox'])]).toEqual([false, true]);
    // It may have been the word no row answers. Not found, that does not matter.
    expect([by(true, ['from:boss', ...start]), by(false, ['from:boss', ...start])]).toEqual([null, false]);
    expect(by(true, ['from:boss is:read', ...start]), 'and it is unread: not the boss').toBe(true);
    // One that does not go together with what the row says at all.
    expect(by(true, ['is:starred'])).toBeNull();
  });
});
