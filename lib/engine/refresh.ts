/**
 * One press of Gmail's own Refresh, and the word when the list is up to
 * date.
 *
 * What it goes by (looked up on real Gmail, 2026-12-23):
 * - Only the first page of the inbox is kept by Gmail, and it is not kept
 *   up to date: while an email or another page is on show it does not
 *   change at all, and a change made elsewhere did not reach it in half a
 *   minute. Gmail's own Refresh button brings it up to date in under a
 *   second, and its "Loading…" notice going away says when. So rows count
 *   as fresh only right after Refresh, or on a page just loaded.
 */
import { loadingNotice, refreshButton, showsLoading } from './dom';
import type { Env } from './env';
import { press } from './press';

/** How long Refresh gets from the press until Gmail's "Loading…" is gone again (0.6-0.9s). */
export const REFRESH_MS = 6_000;

/** A press of Gmail's Refresh on its way. */
export interface Fresh {
  /** When it was pressed: what Gmail was told after that these rows do not show. */
  at: number;
  done: boolean;
  /** Gmail did not come back in time: the rows are as they were. */
  late: boolean;
  /**
   * The list was not on show all the while (whoever pressed says so, at the look that finds it so): Gmail draws nothing
   * new in it then, and "Loading…" goes away all the same. The rows may be as old as before. (Seed 3442 of random use.)
   */
  left: boolean;
  stop(): void;
}

/**
 * Press Gmail's Refresh over the list, and know when the list is up to
 * date: when Gmail's "Loading…" notice has gone away again after the
 * press. `over` runs then, or once its time is up. None when Refresh is
 * not there to be pressed, or the notice is not there to go by.
 */
export function refresh(env: Env, view: HTMLElement, over: () => void): Fresh | null {
  const button = refreshButton(view);
  const notice = loadingNotice(env.doc);
  if (!button || !notice) return null;
  const stops: (() => void)[] = [];
  const fresh: Fresh = {
    at: env.now(),
    done: false,
    late: false,
    left: false,
    stop: () => {
      for (const s of stops.splice(0)) s();
    },
  };
  const end = (late: boolean) => {
    if (fresh.done) return;
    fresh.stop();
    fresh.done = true;
    fresh.late = late;
    over();
  };
  // Gmail is loading something as it is: a press now would be ignored. Ours goes once that is over.
  let pressed = !showsLoading(notice.getAttribute('class'));
  stops.push(
    env.attr(notice, 'class', (was) => {
      // Only the notice going away counts: that it comes says nothing.
      if (!showsLoading(was)) return;
      if (pressed) return end(false);
      pressed = true;
      fresh.at = env.now();
      press(button);
    }),
    env.after(REFRESH_MS, () => end(true)),
  );
  if (pressed) press(button);
  return fresh;
}
