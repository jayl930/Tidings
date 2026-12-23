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
