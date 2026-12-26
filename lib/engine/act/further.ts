/**
 * Whether a conversation that is back in the inbox has its row on a further
 * page of Gmail's list than the first. Nobody has to wait for that row then
 * (byId.ts).
 *
 * The first page tells: Gmail's list goes from the newest last message to the
 * oldest, and the number of a message counts up with the time it came
 * (lib/core/clearing.ts). So what is older than the last row of a page that
 * is not the end of the list stands behind it. Mail that comes back from
 * Snooze stands above newer mail; taken for further than it is, it is changed
 * by its id, which takes no more than its row would.
 */
import { pagerOf } from '../dom';

const LAST = 'data-legacy-last-message-id';
/** Two of them compare as text. */
const even = (hex: string): string => hex.padStart(20, '0');

/** `view`: the first page of the inbox. `last`: the number of the conversation's last message. */
export function isFurther(view: HTMLElement, last: string | null): boolean {
  const pager = pagerOf(view);
  // (Where Gmail does not say how many there are in all, there may be no further page.)
  if (!pager || pager.total === null || pager.to >= pager.total) return false;
  const lowest = [...view.querySelectorAll(`[${LAST}]`)].at(-1)?.getAttribute(LAST);
  return !!last && !!lowest && even(last) < even(lowest);
}
