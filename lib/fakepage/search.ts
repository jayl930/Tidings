/**
 * What a search of Gmail's finds in the mailbox made for tests: the words
 * of its search box, made into a test on a conversation. It knows as much
 * of Gmail's own way of searching as our searches use (TERMS), and plain
 * words. A term it does not know finds nothing.
 *
 * - Terms side by side all have to hold. OR between two of them binds
 *   tighter than that, { } is "or" for all that stands in it, and a minus
 *   turns a term or a bracket round.
 * - Mail in Trash is found by nobody who does not ask for it.
 */
import type { Facts } from '../core/types';

export type Finds = (f: Facts) => boolean;

/** A label as a search names it: "Projects/To do" is projects-to-do. */
const hyphened = (label: string): string => label.toLowerCase().replace(/[^\p{L}\p{N}_.]+/gu, '-').replace(/^-+|-+$/g, '');
const holds = (text: string, words: string): boolean => text.toLowerCase().includes(words.toLowerCase());
/** What day it is when a scene begins: its clock, and what a search takes for today. */
export const TODAY = 1_790_000_000_000;
const DAYS: Record<string, number> = { d: 1, m: 30, y: 365 };
/** The first message of a conversation came at the time its number says, as on real Gmail: a search goes by any message, whatever came after it. */
const firstAt = (f: Facts): number => Number(BigInt(/\d*$/.exec(f.id)![0] || 0) >> 20n);
const NEVER: Finds = () => false;

/** What stands before the colon, and what it asks for with these words behind it. */
const TERMS: Record<string, (words: string) => Finds> = {
  is: (w) => ({ starred: (f: Facts) => f.starred, unstarred: (f: Facts) => !f.starred, important: (f: Facts) => !!f.important, unread: (f: Facts) => f.unread, read: (f: Facts) => !f.unread })[w] ?? NEVER,
  // (What was sent is nowhere in this mailbox: a third of its mail stands for it.)
  in: (w) => ({ inbox: (f: Facts) => f.inbox, trash: (f: Facts) => !!f.trash, anywhere: () => true, all: () => true, sent: (f: Facts) => Number(/\d*$/.exec(f.id)![0]) % 3 === 0 })[w] ?? NEVER,
  has: (w) => ({ attachment: (f: Facts) => f.attachment, userlabels: (f: Facts) => f.labels.length > 0, nouserlabels: (f: Facts) => !f.labels.length })[w] ?? ((f) => f.starred && (f.star ?? 'yellow-star') === w),
  label: (w) => (w === 'inbox' || w === 'starred' || w === 'important' || w === 'unread' ? TERMS[w === 'inbox' ? 'in' : 'is']!(w) : (f) => f.labels.some((l) => hyphened(l) === hyphened(w))),
  from: (w) => (f) => f.senders.some((s) => holds(s, w)),
  older_than: (w) => (f) => firstAt(f) < TODAY - parseInt(w, 10) * (DAYS[w.slice(-1)] ?? NaN) * 86_400_000,
  // (In seconds, as Gmail takes them besides its dates.)
  after: (w) => (f) => firstAt(f) >= Number(w) * 1000,
  before: (w) => (f) => firstAt(f) < Number(w) * 1000,
  subject: (w) => (f) => holds(f.subject, w),
};

/** The words of a search cut into terms, brackets and OR. (A minus stays with what it stands before.) */
const cut = (words: string): string[] => words.match(/-?[({]|[)}]|-?(?:[^\s(){}"]|"[^"]*")+/g) ?? [];

/** The test one term makes. */
function termOf(term: string): Finds {
  const m = /^([a-z_]+):(.+)$/i.exec(term);
  const words = (m ? m[2]! : term).replace(/"/g, '');
  if (!m) return (f) => holds(f.subject, words) || f.senders.some((s) => holds(s, words));
  return TERMS[m[1]!.toLowerCase()]?.(words.toLowerCase()) ?? NEVER;
}

/** The test the words of a search make. */
export function finds(words: string): Finds {
  const parts = cut(words);
  let at = 0;
  const one = (): Finds => {
    const part = parts[at++] ?? '';
    const not = part.length > 1 && part.startsWith('-');
    const what = not ? part.slice(1) : part;
    const test = what === '(' || what === '{' ? group(what === '{') : termOf(what);
    return not ? (f) => !test(f) : test;
  };
  const group = (any: boolean): Finds => {
    const all: Finds[] = [];
    for (; at < parts.length && !/^[)}]$/.test(parts[at]!); ) {
      if (parts[at] === 'AND') {
        at++;
        continue;
      }
      const either = [one()];
      while (parts[at] === 'OR') {
        at++;
        either.push(one());
      }
      all.push((f) => either.some((t) => t(f)));
    }
    at++;
    return (f) => (any ? all.some((t) => t(f)) : all.every((t) => t(f)));
  };
  const test = group(false);
  const trash = /\bin:(trash|anywhere)\b/i.test(words);
  // (A search for a label among the sent mail goes by the message, and finds about half of the conversations that have both: live, 2026-12-31.)
  const half = /\blabel:/i.test(words) && /\bin:sent\b/i.test(words);
  return (f) => (trash || !f.trash) && test(f) && (!half || Number(/\d*$/.exec(f.id)![0]) % 2 === 0);
}

/** The plain words of a search, which Gmail marks in the rows it finds. */
export const plainWords = (words: string): string[] =>
  cut(words)
    .filter((p) => !/^-|^[(){}]$|^(OR|AND)$/.test(p) && !/^(?!subject:)[a-z_]+:/i.test(p))
    .map((p) => p.replace(/^subject:/i, '').replace(/"/g, ''))
    .filter(Boolean);

/** The words of the search an address names, as Gmail writes them there: '#search/is%3Astarred+in%3Ainbox', on a further page with '/p2' after them. None: it is another address, or an email opened from a search. */
export function searchWords(hash: string): string | null {
  const m = /^search\/([^/]*)(?:\/p\d+)?$/.exec(hash);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]!.replace(/\+/g, ' '));
  } catch {
    return null;
  }
}

/** The page (from 1) of what a search finds that its address names. */
export const searchPage = (hash: string): number => Number(/\/p(\d+)$/.exec(hash)?.[1] ?? 1);
