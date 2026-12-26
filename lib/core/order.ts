/**
 * The order of the mail, newest first, as far as Gmail's lists have shown it.
 *
 * A bundle's search is a part of the inbox in the inbox's own order, so
 * every list we read says something about the one order. Conversations that
 * left (archived, deleted) keep their place in it: one that comes back on
 * undo shows where it was.
 */
import type { ThreadId } from './types';

/**
 * Those of `list` that did not move: `at` says where each stood. Mail moves by
 * a new reply, and that takes it up, never down. So one that is above another
 * now and stood below it before has moved, and the other has not. (As many as
 * possible that kept their order among each other is not the same: two that
 * went up one after the other would outnumber the one row that stayed.)
 */
export function stayed(list: readonly ThreadId[], at: ReadonlyMap<ThreadId, number>): Set<ThreadId> {
  const out = new Set<ThreadId>();
  let highest = Infinity;
  for (const id of list.slice().reverse()) {
    const place = at.get(id);
    if (place === undefined || place > highest) continue;
    highest = place;
    out.add(id);
  }
  return out;
}

/**
 * `known` with what a list just showed (`seen`, in Gmail's order) fitted in:
 * - conversations that did not move stay where they are, and so does all that
 *   is not in `seen`;
 * - one that moved, like one that is new, goes just before the next one after
 *   it in `seen` that did not, or right after the last one before it when
 *   nothing follows.
 *
 * So only the mail that moved moves. (Were the places of all of them filled
 * anew in the order just seen, a reply to mail of a later page would push the
 * last row of the first page down to where that mail was, until the next page
 * is read: rows nobody touched, out of their order.)
 *
 * `paged`: it stood on a page of the inbox that was read, and has left it since.
 * What follows the last one that is known comes from a page further down, so it
 * goes below those too. (Else the last row of the first page, archived before
 * the second was read and brought back later, came back at the very end.)
 */
export function mergeOrder(known: readonly ThreadId[], seen: readonly ThreadId[], paged: (id: ThreadId) => boolean = () => false): ThreadId[] {
  const list = [...new Set(seen)];
  const at = new Map(known.map((id, i) => [id, i]));
  const stays = stayed(list, at);

  // Those that moved and those that are new, each run kept together before the one that follows it.
  const before = new Map<ThreadId, ThreadId[]>();
  let run: ThreadId[] = [];
  let last: ThreadId | undefined;
  for (const id of list) {
    if (!stays.has(id)) {
      run.push(id);
      continue;
    }
    before.set(id, run);
    run = [];
    last = id;
  }
  const inList = new Set(list);
  const merged: ThreadId[] = [];
  const under = last === undefined ? -1 : Math.max(at.get(last)!, known.findLastIndex((id) => !inList.has(id) && paged(id)));
  known.forEach((id, i) => {
    if (!inList.has(id) || stays.has(id)) merged.push(...(before.get(id) ?? []), id);
    if (i === under) merged.push(...run);
  });
  if (last === undefined) merged.push(...run);
  return merged;
}

/**
 * `known` with what a search just found (`seen`, in Gmail's order) fitted
 * in. A search shows a part of the inbox and mail from outside it, so it
 * moves nothing whose place the inbox gives (`fixed`): that would put the
 * mail of the inbox in the order of the search. Any other conversation
 * stays where it stands when that agrees with its neighbours in the search
 * (mail that was archived has its old place, and is back there on undo).
 * Else, and when it is new, it goes just before the next one after it that
 * is fixed, or right after the one before it when none follows. Mail of the
 * inbox that is new goes below all that is known of the inbox then: that is
 * its first pages, and what they do not have is older. (A tab asks for Home
 * before it has read the inbox: rows of a later page stood in between those of
 * the first one until it had.) And below what is `paged`, as in mergeOrder.
 */
export function fitOrder(known: readonly ThreadId[], seen: readonly ThreadId[], fixed: (id: ThreadId) => boolean, paged: (id: ThreadId) => boolean = fixed): ThreadId[] {
  const out = known.slice();
  const list = [...new Set(seen)];
  const stands = new Set(known);
  const holds = (id: ThreadId): boolean => stands.has(id) && fixed(id);
  let after = -1;
  list.forEach((id, i) => {
    const at = out.indexOf(id);
    if (holds(id)) {
      after = at;
      return;
    }
    const next = list.slice(i + 1).find(holds);
    const end = next === undefined ? out.length : out.indexOf(next);
    if (at > after && at < end) {
      after = at;
      return;
    }
    if (at >= 0) out.splice(at, 1);
    // (Taken out above it, one place less.)
    const shift = (place: number): number => (at >= 0 && at < place ? place - 1 : place);
    const under = next === undefined && !stands.has(id) && fixed(id) ? out.findLastIndex((x) => x !== id && (fixed(x) || paged(x))) : after;
    const to = next === undefined && after >= 0 ? shift(Math.max(after, under)) + 1 : shift(end);
    out.splice(to, 0, id);
    after = to;
  });
  return out;
}
