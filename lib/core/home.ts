/**
 * Home's sections: which there are, and which of them a conversation is in.
 *
 * A section is a search of Gmail's, in the words a user would type
 * ('is:important in:inbox'). Most of those a row answers by itself: its
 * star, its marker, its labels, whether it is read and in the inbox. So the
 * core tells what is on Home from what it knows of the mail, and Gmail is
 * asked with one search for all sections, for what is not in the inbox any
 * more. A section with a word no row answers (from:, plain words) has no
 * test: what the search finds for it and no other section takes is "Other".
 *
 * Whether mail is important a row does not always say: Gmail has a setting
 * that leaves its markers out. So a test has three answers: yes, no, and
 * null, "this row cannot say". They go through "and", "or" and "not" as one
 * would expect: a no is enough for a no where all have to hold, whatever the
 * rest is. What the search finds and what it does not find then tells which
 * it was (onHome.ts).
 *
 * What the tests say of a mail is written down in home.test.ts, case by case.
 */
import { SEARCH, type Facts } from './types';

/** A section as the user set it: a name, and a search. */
export interface HomeSection {
  id: string;
  name: string;
  query: string;
}

export const DEFAULT_HOME: readonly HomeSection[] = [
  { id: 'starred', name: 'Starred', query: 'is:starred' },
  { id: 'important', name: 'Important', query: 'is:important in:inbox' },
];

/** Where everything goes that the search found and no section can say is its own. It stands last. */
export const OTHER = { id: '__other', name: 'Other' };

/** Yes, no, or null: the row cannot say. */
export type Test = (f: Facts) => boolean | null;

/** A section with its test. No test: a row cannot tell. */
export interface Section extends HomeSection {
  test: Test | null;
  /** Whether its search finds the conversation, as far as a row can say: that of a section with no test, too, where one of its words is a no by itself. */
  finds: Test;
}

/** A search, taken apart. */
type Tree = { all: Tree[] } | { any: Tree[] } | { not: Tree } | { term: string };

type Token = '(' | '{' | ')' | 'OR' | 'AND' | { not: boolean; term: string };

const BLANK = /\s/;
const END = /[\s(){}]/;

/** The words of a search. Null: it is not one we understand (a quote that is not closed, a minus before a bracket). */
function tokens(query: string): Token[] | null {
  const out: Token[] = [];
  let i = 0;
  while (i < query.length) {
    const c = query[i]!;
    if (BLANK.test(c)) i++;
    else if (c === '(' || c === '{') out.push(c), i++;
    else if (c === ')' || c === '}') out.push(')'), i++;
    else {
      const not = c === '-';
      if (not) i++;
      let term = '';
      while (i < query.length && !END.test(query[i]!)) {
        if (query[i] !== '"') {
          term += query[i++];
          continue;
        }
        const end = query.indexOf('"', i + 1);
        if (end < 0) return null;
        term += query.slice(i, end + 1);
        i = end + 1;
      }
      if (!term) return null;
      if (!not && (term === 'OR' || term === '|')) out.push('OR');
      else if (!not && term === 'AND') out.push('AND');
      else out.push({ not, term });
    }
  }
  return out;
}

/**
 * A search as Gmail reads it: words side by side all have to hold, OR
 * binds tighter than that, and in { } one of them is enough. Null: it is
 * not one we understand.
 */
function treeOf(query: string): Tree | null {
  const list = tokens(query);
  if (!list?.length) return null;
  let i = 0;
  let clear = true;
  const lost = (): Tree => {
    clear = false;
    return { any: [] };
  };
  const together = (one: boolean): Tree => {
    const parts: Tree[] = [];
    while (i < list.length && list[i] !== ')') {
      if (list[i] === 'AND') i++;
      else parts.push(either());
    }
    return one ? { any: parts } : { all: parts };
  };
  const either = (): Tree => {
    const parts = [single()];
    while (list[i] === 'OR') {
      i++;
      parts.push(single());
    }
    return parts.length === 1 ? parts[0]! : { any: parts };
  };
  const single = (): Tree => {
    const at = list[i++];
    if (at === '(' || at === '{') {
      const inside = together(at === '{');
      if (list[i] !== ')') return lost();
      i++;
      return inside;
    }
    if (typeof at !== 'object') return lost();
    return at.not ? { not: { term: at.term } } : { term: at.term };
  };
  const tree = together(false);
  return clear && i === list.length ? tree : null;
}

/** A label as Gmail's searches spell it: what is no letter or digit is a hyphen. (The quotes are named by their codes: lib/structure.test.ts takes one in a pattern for the start of a string.) */
export const spelled = (label: string): string =>
  label
    .toLowerCase()
    .replace(/[\s/&()\x22\x27{}[\]<>,;:!?#$%^*+=|\\~\x60@]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

/** What a word's row test is about. Null: a word no row answers. */
export const wordOf = (term: string): { op: string; value: string } | null => {
  const m = /^([a-z_]+):(.+)$/i.exec(term);
  return m && { op: m[1]!.toLowerCase(), value: m[2]!.replace(/^\x22(.*)\x22$/, '$1').toLowerCase() };
};

/** A search in which these labels have another name, both as `spelled` has them. All else in it stays as it was typed. */
export const relabelled = (query: string, names: ReadonlyMap<string, string>): string =>
  query.replace(/(?:\x22[^\x22]*\x22|[^\s(){}\x22])+/g, (word) => {
    const [, not, term] = /^(-?)(.*)$/s.exec(word)!;
    const w = wordOf(term!);
    const is = w?.op === 'label' && names.get(spelled(w.value));
    return is ? `${not}label:${is}` : word;
  });

/** The kinds of star Gmail's has: knows. */
const STAR = /-star$|-bang$|-guillemet$|-check$|-info$|-question$/;

/** One word of a search as a test. Null: a row cannot tell. */
function wordTest(term: string): Test | null {
  const w = wordOf(term);
  if (!w) return null;
  const { op, value } = w;
  switch (`${op}:${value}`) {
    case 'is:starred':
    case 'label:starred':
      return (f) => f.starred;
    case 'is:unstarred':
      return (f) => !f.starred;
    case 'is:important':
    case 'label:important':
      return (f) => f.important;
    case 'is:unread':
    case 'label:unread':
      return (f) => f.unread;
    case 'is:read':
      return (f) => !f.unread;
    case 'has:attachment':
      return (f) => f.attachment;
    case 'has:userlabels':
      return (f) => f.labels.length > 0;
    case 'has:nouserlabels':
      return (f) => f.labels.length === 0;
    case 'in:inbox':
    case 'label:inbox':
      return (f) => f.inbox;
    case 'in:anywhere':
    case 'in:all':
      return () => true;
  }
  // (A row that only says "Starred" has the plain yellow one.)
  if (op === 'has' && STAR.test(value)) return (f) => f.starred && (f.star ?? 'yellow-star') === value;
  if (op !== 'label') return null;
  const want = spelled(value);
  // (That label alone, not the ones below it.)
  return (f) => f.labels.some((l) => spelled(l) === want);
}

/** All of them hold. */
const all = (says: (boolean | null)[]): boolean | null => (says.includes(false) ? false : says.includes(null) ? null : true);
/** One of them does. */
const any = (says: (boolean | null)[]): boolean | null => (says.includes(true) ? true : says.includes(null) ? null : false);
const CANNOT_SAY: Test = () => null;

function testTree(tree: Tree, more?: (term: string) => Test | null): Test | null {
  if ('term' in tree) return wordTest(tree.term) ?? more?.(tree.term) ?? null;
  if ('not' in tree) {
    const test = testTree(tree.not, more);
    return (
      test &&
      ((f) => {
        const says = test(f);
        return says === null ? null : !says;
      })
    );
  }
  const parts = ('all' in tree ? tree.all : tree.any).map((t) => testTree(t, more));
  if (parts.includes(null)) return null;
  const tests = parts as Test[];
  const joined = 'all' in tree ? all : any;
  return (f) => joined(tests.map((t) => t(f)));
}

/**
 * A search as a test on what a row says. Null when any part of it needs
 * more than that. `more`: tests for the words a row does not answer, for
 * whoever knows more of the mail (the model of Gmail).
 */
export function testOf(query: string, more?: (term: string) => Test | null): Test | null {
  const tree = treeOf(query);
  return tree && testTree(tree, more);
}

/** Whether the search can find mail that is not in the inbox: false, it never does; true or null, it does or it may. */
function outside(tree: Tree): boolean | null {
  if ('term' in tree) {
    const w = wordOf(tree.term);
    const word = w ? `${w.op}:${w.value}` : '';
    return word === 'in:inbox' || word === 'label:inbox' ? false : word === 'in:anywhere' || word === 'in:all' ? true : null;
  }
  if ('not' in tree) {
    const it = outside(tree.not);
    return it === null ? null : !it;
  }
  const all = 'all' in tree;
  const parts = (all ? tree.all : tree.any).map(outside);
  // One that never does is enough where all have to hold, and one that always does where any may.
  if (parts.includes(!all)) return !all;
  return parts.includes(null) ? null : all;
}

/** What the search finds is all in the inbox: its words say so ('is:important in:inbox'). */
export function onlyInbox(query: string): boolean {
  const tree = treeOf(query);
  return !!tree && outside(tree) === false;
}

/** The search asks whether mail is important. */
function asksImportance(tree: Tree): boolean {
  if ('term' in tree) return wordOf(tree.term)?.value === 'important';
  return 'not' in tree ? asksImportance(tree.not) : ('all' in tree ? tree.all : tree.any).some(asksImportance);
}

/** The search Home is without any section of its own: its mail is all in "Other". */
const NONE: HomeSection = { ...OTHER, query: 'is:starred' };

/** The sections with their tests. One without a search is not there. */
export function planOf(home: readonly HomeSection[]): Section[] {
  const some = home.filter((s) => s.query.trim());
  return (some.length ? some : [NONE]).map((s) => ({ ...s, test: testOf(s.query), finds: testOf(s.query, () => CANNOT_SAY) ?? CANNOT_SAY }));
}

/** The first section a conversation is in, by its place among them. -1: none can say so. */
export const sectionOf = (plan: readonly Section[], f: Facts): number => plan.findIndex((s) => s.test?.(f));

/** No section takes it, and one of them cannot say: that one may be its own. */
export const mayBeIn = (plan: readonly Section[], f: Facts): boolean => sectionOf(plan, f) < 0 && plan.some((s) => !s.test || s.test(f) === null);

/**
 * Whether the conversation is important, by what the search for Home made of
 * it (`found`), where its row does not say: the one of the two answers with
 * which the search would have done that. Null: it would have either way (it
 * has a star, say), or nobody can tell.
 */
export function importanceBy(plan: readonly Section[], f: Facts, found: boolean): boolean | null {
  const could = [true, false].filter((important) => any(plan.map((s) => s.finds({ ...f, important }))) !== !found);
  return could.length === 1 ? could[0]! : null;
}

/** One search for all sections. */
export function homeQuery(home: readonly HomeSection[]): string {
  const all = home.map((s) => s.query.trim()).filter(Boolean);
  return all.length > 1 ? all.map((q) => `(${q})`).join(' OR ') : (all[0] ?? NONE.query);
}

/**
 * Gmail has to be asked what is on Home: a section may hold mail that is
 * not in the inbox, or a row cannot tell what is in it. Else the inbox
 * says it all. `unmarked`: its rows do not say whether mail is important.
 */
export const needsSearch = (plan: readonly Section[], unmarked: () => boolean): boolean => {
  const trees = plan.map((s) => s.test && treeOf(s.query));
  return trees.some((tree) => !tree || outside(tree) !== false) || (trees.some((tree) => asksImportance(tree!)) && unmarked());
};

/** A list of Gmail's that is a search. */
export const isSearch = (list: string): boolean => list.startsWith(SEARCH);
