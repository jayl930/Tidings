/**
 * A change to many conversations at once, most of them on further pages of
 * the inbox ("archive all of this bundle"): which search of Gmail's has
 * them together in one list, so that they can be ticked there and Gmail is
 * told once (lib/engine/act/gather.ts). Without it Gmail is told of the
 * rows on its first page, and of every other conversation by itself, a
 * second for each.
 *
 * The search only brings the rows together. What is changed goes by the
 * ids of the command as ever: a row that is not among them is not ticked,
 * whatever the search finds. So the search may find more than the command
 * is about. But not much more, or they would be on its further pages.
 *
 * - One label that all of them have, and the fewest others.
 * - Else the labels under one top-level label, where each of them has one
 *   of those: a bundle can be made of them (`nested`, bundles.ts).
 * - Nothing else. "No label", mail picked on Home, mail that shares no
 *   label: those go the way they went before.
 *
 * What Gmail does itself to ticked rows, with a menu of its own (Snooze, Move
 * to: lib/engine/act/far.ts), has no other way: all of them are together in one
 * list, or there is no menu. So for that one more search is asked, and further
 * pages of a search count too (`togetherOn`):
 * - Mail with no label at all is found by "has:nouserlabels". Mail under "No
 *   label" that has a label our panel leaves out is not, and neither is a mix.
 * - Which page of the search has them goes by where they stand in the inbox. A
 *   few rows off is normal, so the page beside it is named as well. The engine
 *   ticks nothing where one of them is missing: a wrong page costs time, and
 *   no mail.
 *
 * The same the other way round: z for many that were archived, where Gmail's
 * own Undo is not for them (any more). They are looked for by their label
 * alone, and moved back in one go. (Not by "-in:inbox": Gmail holds back for
 * up to 20s what it was told, and its search may not know yet that they left.)
 * How much archived mail has that label nobody here knows, so it is not asked:
 * the newest comes first, and the engine goes through some pages of it.
 *
 * And z for many that were deleted, the same way: a search passes over Trash
 * unless it is told to look anywhere ("in:anywhere"). That such a list has the
 * button for it (Move to Inbox) was not looked up. Where it has not, they go
 * back one by one as before, and the try has cost three seconds. (One by one,
 * 50 of them took nearly three minutes.)
 *
 * What it goes by was looked up on real Gmail (live 2026-12-25, round 18):
 * the rows of such a search are all there when its list comes, its ticks and
 * its Archive work with Gmail's column out of sight, and the notice and its
 * Undo outlast the way back to the inbox. Where one of them is not so one day
 * nothing is lost: the change then goes the old way, or z does, some seconds
 * later.
 */
import { queryFor } from './allMail';
import { CATEGORIES } from './ops';
import { INBOX, searchOf, type Command, type Facts, type ListKey, type Op, type ThreadId } from './types';

/** The one switch: whether many conversations are changed by way of a search. (The tests of the old way turn it off for themselves: `Runner.gathers`.) */
export const GATHERS = true;
/** So many of them have to be off Gmail's first page: for fewer, one by one is as fast. */
export const FROM = 3;
/** The search may find so many others in the inbox. (Gmail has 25 rows on a page at the least, and 50 where nobody set it.) */
export const OTHERS = 20;
/** And ask for so many labels at the most. */
const LABELS = 12;

/** The mail of the inbox with no label at all. (Its number is what "No label" goes by: lib/core/allMail.ts and lib/app/unmarked.test.ts.) */
const NO_LABEL = searchOf('in:inbox has:nouserlabels');

/** What is known of the mail: every conversation, and how Gmail has it. */
interface Known {
  all(): readonly ThreadId[];
  believed(id: ThreadId): Facts | undefined;
}

/** Where the mail stands, as far as that is known here, for what Gmail does to its rows with its own buttons and menus (lib/engine/act/far.ts). */
export interface Whereabouts {
  /** The whole inbox, in Gmail's order. */
  order(): readonly ThreadId[];
  /** A search that finds these conversations of the inbox by their label, and few others. Null: there is none. */
  among(ids: readonly ThreadId[]): ListKey | null;
  /** The search that has them together on one page of `size` rows, as far as we know. Null: there is none. */
  together(ids: readonly ThreadId[], size: number): Together | null;
  /** The user has brought one of these back into the inbox, and Gmail was not told of that yet: no list of its has that one. */
  owed(ids: readonly ThreadId[]): boolean;
}
/** A search, and its pages that may have them, the likeliest first. */
export interface Together {
  list: ListKey;
  pages: number[];
}
export const whereabouts = (mail: Known & { list(key: ListKey): readonly ThreadId[] }, commands: { open(): readonly Command[] }): Whereabouts => ({
  owed: (ids) => commands.open().some((c) => isBack(c.op) && (c.state === 'queued' || c.state === 'running') && c.ids.some((id) => ids.includes(id))),
  order: () => mail.list(INBOX), among: (ids) => searchFor(ids, mail), together: (ids, size) => togetherOn(ids, mail.list(INBOX), mail, size),
});

/** The change is back into the inbox. */
const isBack = (op: Op): boolean => op.type === 'inbox';
const fromTrash = (op: Op): boolean => op.type === 'inbox' && op.from === 'trash';
/** The change can be made to ticked rows of the list of a search: it takes them out of the inbox, or back into it. */
export const canGather = (op: Op): boolean => op.type === 'archive' || op.type === 'trash' || isBack(op);

const labelsOf = (mail: Known, id: ThreadId): string[] => (mail.believed(id)?.labels ?? []).filter((l) => !CATEGORIES.has(l));

/** The labels to look for, each a way of its own to have all of these conversations: one they share, or else those under one top-level label. */
function waysTo(labels: readonly (readonly string[])[]): string[][] {
  const [first] = labels;
  if (!first?.length) return [];
  const top = (l: string): string => l.split('/')[0]!;
  const ones = first.filter((l) => labels.every((has) => has.includes(l))).map((l) => [l]);
  if (ones.length) return ones;
  const tops = [...new Set(first.map(top))].filter((t) => labels.every((has) => has.some((l) => top(l) === t)));
  return tops.map((t) => [...new Set(labels.flat())].filter((l) => top(l) === t).sort()).filter((g) => g.length <= LABELS);
}

/** Where a menu of Gmail's can be for all of these: a page of a search that has them all, by their place in the inbox (`inbox`: all of it, in Gmail's order). */
export function togetherOn(ids: readonly ThreadId[], inbox: readonly ThreadId[], mail: Known, size: number): Together | null {
  const labels = ids.map((id) => labelsOf(mail, id));
  const finds: [list: ListKey, has: (labels: readonly string[]) => boolean][] = labels.every((has) => !has.length)
    ? [[NO_LABEL, (has) => !has.length]]
    : waysTo(labels).map((some) => [searchOf(`in:inbox ${queryFor(some)}`), (has) => has.some((l) => some.includes(l))]);
  const [best] = finds
    .flatMap(([list, has]) => {
      const found = inbox.filter((id) => has(labelsOf(mail, id)));
      const at = new Set(ids.map((id) => Math.floor(found.indexOf(id) / size) + 1));
      const [page] = at;
      if (at.size !== 1 || !page) return [];
      return [{ list, n: found.length, pages: [page, page - 1, page + 1].filter((p) => p >= 1 && (p - 1) * size < found.length) }];
    })
    .sort((a, b) => a.pages[0]! - b.pages[0]! || a.n - b.n);
  return best ? { list: best.list, pages: best.pages } : null;
}

/** The search that has these conversations together, for this change. Null: there is none. */
export function searchFor(ids: readonly ThreadId[], mail: Known, op: Op = { type: 'archive' }): ListKey | null {
  const back = isBack(op);
  const ways = waysTo(ids.map((id) => labelsOf(mail, id)));
  if (!ways.length) return null;
  const there = mail.all().flatMap((id) => {
    const f = mail.believed(id);
    return f && (back ? !f.trash || fromTrash(op) : f.inbox) ? [f.labels] : [];
  });
  /** How many conversations a search for these labels finds, as far as is known. */
  const found = (some: readonly string[]): number => there.filter((has) => has.some((l) => some.includes(l))).length;
  const [best] = ways.map((some) => ({ some, n: found(some) })).sort((a, b) => a.n - b.n);
  if (!best) return null;
  if (back) return searchOf(`${fromTrash(op) ? 'in:anywhere ' : ''}${queryFor(best.some)}`);
  return best.n <= ids.length + OTHERS ? searchOf(`in:inbox ${queryFor(best.some)}`) : null;
}
