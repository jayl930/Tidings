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
 * `known` with what a list just showed (`seen`, in Gmail's order) fitted in:
 * - conversations in both take the places those conversations had, in the
 *   order just seen (a conversation with a new reply moves up);
 * - a new one goes just before the next one after it in `seen`, or right
 *   after the last one before it when nothing follows;
 * - the rest stay where they are.
 */
export function mergeOrder(known: readonly ThreadId[], seen: readonly ThreadId[]): ThreadId[] {
  const list = [...new Set(seen)];
  const inList = new Set(list);
  const inKnown = new Set(known);
  const old = list.filter((id) => inKnown.has(id));

  // The places of the conversations both have, refilled in the order just seen.
  const out = known.slice();
  let k = 0;
  for (let i = 0; i < out.length; i++) if (inList.has(out[i]!)) out[i] = old[k++]!;

  // New ones, each run kept together before the known one that follows it.
  const before = new Map<ThreadId, ThreadId[]>();
  let run: ThreadId[] = [];
  for (const id of list) {
    if (!inKnown.has(id)) run.push(id);
    else if (run.length) {
      before.set(id, run);
      run = [];
    }
  }
  if (!before.size && !run.length) return out;

  const last = old[old.length - 1];
  const merged: ThreadId[] = [];
  for (const id of out) {
    const news = before.get(id);
    if (news) merged.push(...news);
    merged.push(id);
    if (id === last) merged.push(...run);
  }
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
 * is fixed, or right after the one before it when none follows.
 */
export function fitOrder(known: readonly ThreadId[], seen: readonly ThreadId[], fixed: (id: ThreadId) => boolean): ThreadId[] {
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
    const to = next === undefined && after >= 0 ? shift(after) + 1 : shift(end);
    out.splice(to, 0, id);
    after = to;
  });
  return out;
}
