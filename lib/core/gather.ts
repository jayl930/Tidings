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
 * It is NOT IN USE yet (GATHERS). What it goes by was not seen on real Gmail:
 * - whether the rows of such a search are all there when its list comes;
 * - whether its ticks and its Archive work with Gmail's column out of sight;
 * - when the notice comes, and whether its Undo still works once Gmail is
 *   back on its inbox.
 * Where one of them is not so nothing is lost: the change then goes the old
 * way, or z does, some seconds later. That is what it would cost.
 */
import { queryFor } from './allMail';
import { CATEGORIES } from './ops';
import { searchOf, type Facts, type ListKey, type Op, type ThreadId } from './types';

/** The one switch: whether many conversations are changed by way of a search. The tests turn it on for themselves (`Runner.gathers`). */
export const GATHERS = false;
/** So many of them have to be off Gmail's first page: for fewer, one by one is as fast. */
export const FROM = 3;
/** The search may find so many others in the inbox. (Gmail has 25 rows on a page at the least, and 50 where nobody set it.) */
export const OTHERS = 20;
/** And ask for so many labels at the most. */
const LABELS = 12;

/** What is known of the mail: every conversation, and how Gmail has it. */
interface Known {
  all(): readonly ThreadId[];
  believed(id: ThreadId): Facts | undefined;
}

/** The change can be made to ticked rows of any list, and takes them out of the inbox. */
export const canGather = (op: Op): boolean => op.type === 'archive' || op.type === 'trash';

/** The search that has these conversations of the inbox together. Null: there is none. */
export function searchFor(ids: readonly ThreadId[], mail: Known): ListKey | null {
  const labels = ids.map((id) => (mail.believed(id)?.labels ?? []).filter((l) => !CATEGORIES.has(l)));
  const [first] = labels;
  if (!first?.length) return null;
  const inbox = mail.all().flatMap((id) => {
    const f = mail.believed(id);
    return f?.inbox ? [f.labels] : [];
  });
  /** How many conversations of the inbox a search for these labels finds. */
  const found = (some: readonly string[]): number => inbox.filter((has) => has.some((l) => some.includes(l))).length;
  const top = (l: string): string => l.split('/')[0]!;
  const ones = first.filter((l) => labels.every((has) => has.includes(l))).map((l) => [l]);
  const tops = [...new Set(first.map(top))].filter((t) => labels.every((has) => has.some((l) => top(l) === t)));
  const groups = tops.map((t) => [...new Set(labels.flat())].filter((l) => top(l) === t).sort()).filter((g) => g.length <= LABELS);
  const [best] = (ones.length ? ones : groups).map((some) => ({ some, n: found(some) })).sort((a, b) => a.n - b.n);
  return best && best.n <= ids.length + OTHERS ? searchOf(`in:inbox ${queryFor(best.some)}`) : null;
}
