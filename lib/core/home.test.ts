/**
 * Home's sections: the tests of their searches are those of the structure
 * in use, for any search and any row, and Gmail is only asked where a row
 * cannot say it all.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, homeQuery as homeQueryInUse } from '../bundles/group';
import { OTHER_ID, planSections, queryPred, sectionOf as sectionInUse } from '../home/query';
import { rng } from '../sim/sched';
import { mail } from '../sim/world';
import { DEFAULT_HOME, homeQuery, needsSearch, OTHER, planOf, sectionOf, testOf, type HomeSection } from './home';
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

describe("the tests of a section's search", () => {
  it('are those of the structure in use, for any search and any row', () => {
    const all = rows(5, 60);
    let told = 0;
    for (const q of [...queries(3, 4000), ...WORDS, ...LOST, '', '   ', '()', '{}', 'is:starred )', '(is:starred', 'is:starred OR', 'OR is:starred', '{is:starred} is:unread']) {
      const old = queryPred(q);
      const ours = testOf(q);
      expect(ours === null, `"${q}" can be told by a row or not`).toBe(old === null);
      if (!old || !ours) continue;
      told++;
      for (const f of all) if (ours(f) !== old(f)) throw new Error(`"${q}" is ${ours(f)} for ${JSON.stringify(f)}, and ${old(f)} in use`);
    }
    // (Most of them say something.)
    expect(told).toBeGreaterThan(2500);
  });

  it('a word no row answers can be answered by whoever knows more of the mail', () => {
    const boss = (term: string) => (term === 'from:boss' ? (f: Facts) => f.senders.includes('boss') : null);
    expect(testOf('from:boss is:unread')).toBeNull();
    const test = testOf('from:boss is:unread', boss)!;
    expect([test(mail('1', [], { senders: ['boss'] })), test(mail('2')), test(mail('3', [], { senders: ['boss'], unread: false }))]).toEqual([true, false, false]);
    expect(testOf('from:other', boss)).toBeNull();
  });
});

describe('the sections', () => {
  it('put a conversation where the structure in use does, for any sections, and one search finds all of them', () => {
    const all = rows(9, 40);
    const made = queries(21, 900);
    for (let i = 0; i + 3 <= made.length; i += 3) {
      const home = [...made.slice(i, i + 3), i % 2 ? ' ' : ''].map((q, n) => ({ id: 's' + n, name: 'S' + n, query: q }));
      const [plan, old] = [planOf(home), planSections(home)];
      expect(plan.map((s) => [s.id, s.name, s.query])).toEqual(old.map((s) => [s.id, s.name, s.query]));
      for (const f of all) expect(sectionOf(plan, f), JSON.stringify(home)).toBe(sectionInUse(old, f));
      expect(homeQuery(home)).toBe(homeQueryInUse(home));
    }
    expect(OTHER.id).toBe(OTHER_ID);
    expect(DEFAULT_HOME).toEqual(DEFAULT_SETTINGS.home);
    expect(homeQuery(DEFAULT_HOME)).toBe('(is:starred) OR (is:important in:inbox)');
  });

  it('are "Other" with everything that has a star when there are none', () => {
    for (const none of [[], [section('  ')]]) {
      expect(homeQuery(none)).toBe('is:starred');
      expect(homeQuery(none)).toBe(homeQueryInUse(none));
      expect(planOf(none).map((s) => [s.id, s.name])).toEqual([[OTHER.id, 'Other']]);
      expect([true, false].map((starred) => sectionOf(planOf(none), mail('1', [], { starred })))).toEqual([0, -1]);
    }
  });

  it('are asked of Gmail when one of them may hold mail that is not in the inbox, or a row cannot tell', () => {
    const needs = (...qs: string[]) => needsSearch(planOf(qs.map((q) => section(q))));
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
});
