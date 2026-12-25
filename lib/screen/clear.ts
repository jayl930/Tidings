/**
 * The motion of a whole bundle: its rows leave one after the other from the
 * top, and then the rows of the next bundle come in. It is the motion of
 * the structure in use, copied with its numbers (lib/keys/bundleArchive.ts;
 * recorded there on 2026-12-25). How one row leaves a list that stays on
 * screen, or comes back to it, is in motion.ts, and so is what a motion is
 * made of.
 *
 * - It shows where the screen went by itself (lib/core/trail.ts): a change
 *   emptied the bundle on screen. A bundle the user picks just shows.
 * - Nothing waits for it. The core, the panel, the header and our list are
 *   on the next bundle at once; only what our list shows comes later. So
 *   the same key again in the middle of it is about the next bundle, ends
 *   the motion there and begins the next.
 * - The last row of a bundle leaves as any row does. The next bundle's rows
 *   come in after it just the same.
 * - z brings a bundle back that was cleared as a whole: its rows come in at
 *   once, the same way. (A row that was a bundle's last comes back as any
 *   row does.)
 * - Until the next bundle's rows have come in the user has not seen them:
 *   for that long no key changes any of them (`unseen`; keyTable.ts asks).
 *   e e e at the end of a bundle would archive mail nobody has looked at.
 *   For a user who asked for no motion that is as long as it takes at the
 *   least with it: a second press comes as fast there.
 */
import type { Passage } from '../core/trail';
import type { ThreadId, ViewKey } from '../core/types';
import { ASIDE, LEAVE_ASIDE, LEAVE_FADE, MOST, NO_FRAME_MS, type Act, type Clock, type Leaver, type Mover } from './motion';

/** Each row that leaves sets off this much after the one above it, ms, and each one that comes in. */
export const OUT_APART = 28;
export const IN_APART = 22;
/** So many rows go one after the other. Those below leave with the last of them, and come in with the first. */
export const FILE = 12;
/** A row that comes in rises this far, px. */
export const RISE = 8;
export const COME_IN = { ms: 260, curve: 'cubic-bezier(.2,0,0,1)' };

/** What our list had and has now. */
export interface Going {
  /** The rows that leave, top to bottom. None: the bundle on screen is back. */
  out: readonly ThreadId[];
  /** The rows of the bundle that is on screen now. None: the screen stays on what was emptied. */
  into: readonly ThreadId[];
  /** All of a bundle goes: its rows leave one after the other. */
  whole: boolean;
  /** How high a row is, and the part of our list in sight, px. */
  high: number;
  sight: number;
  /** How far our list was scrolled before, and how far it is now. */
  was: number;
  scroll: number;
}

/** The rows of a list in sight, at least in part, each with how far down there it stands, px. (A plain list: the screen never goes to Home or away from it by itself, and only Home has its rows in cards.) */
export function inSight(ids: readonly ThreadId[], at: { high: number; sight: number; scroll: number }): [ThreadId, number][] {
  return ids.map((id, i): [ThreadId, number] => [id, i * at.high - at.scroll]).filter(([, y]) => y > -at.high && y < at.sight);
}

const act = (what: Act['what'], from: number, to: number, how: { ms: number; curve: string }, delay: number): Act => ({ what, from, to, ms: how.ms, curve: how.curve, delay, at: null });

/** How the rows go and come. `after`: the first of the next bundle's rows sets off so long after the first one that leaves, ms. */
export function reckon(c: Going): { leaving: Map<ThreadId, Leaver>; rows: Map<ThreadId, Mover>; after: number } {
  const step = c.whole ? OUT_APART : 0;
  const leaving = new Map<ThreadId, Leaver>();
  const out = inSight(c.out, { ...c, scroll: c.was });
  out.forEach(([id, y], i) => {
    const delay = Math.min(i, FILE - 1) * step;
    leaving.set(id, { top: y + c.scroll, acts: [act('seen', 1, 0, LEAVE_FADE, delay), act('aside', 0, ASIDE, LEAVE_ASIDE, delay)] });
  });
  const after = out.length ? LEAVE_ASIDE.ms + (Math.min(out.length, FILE) - 1) * step : 0;
  const rows = new Map<ThreadId, Mover>();
  inSight(c.into, c).forEach(([id], i) => {
    const delay = after + (i < FILE ? i : 0) * IN_APART;
    rows.set(id, { acts: [act('seen', 0, 1, COME_IN, delay), act('down', RISE, 0, COME_IN, delay)] });
  });
  return { leaving, rows, after };
}

export class Turns {
  /** The rows of the bundle the screen went on to by itself have not come in yet: the user has not seen them. */
  unseen = false;
  /** The last time the screen went by itself, as far as our list was drawn for it. */
  private last: Passage | null;
  private waits: (() => void)[] = [];

  constructor(
    private core: { readonly passage: Passage | null },
    private clock: Clock,
  ) {
    this.last = core.passage;
  }

  /**
   * Our list is about to be drawn, with the bundle `to` where it had `from`.
   * What there is to show of it, if the screen went that way by itself.
   * Null: it is any other change of our list.
   */
  news(from: ViewKey | null, to: ViewKey): Passage | null {
    const p = this.core.passage;
    const fresh = p !== this.last ? p : null;
    this.last = p;
    if (fresh && !fresh.back && fresh.to === to && fresh.from !== to) this.hide(0);
    // (Whatever else brings another bundle on screen is the user's own doing: they look at it already.)
    else if (fresh || from !== to) this.shows();
    if (!fresh || fresh.from !== from || fresh.to !== to) return null;
    // (The last row of a bundle the screen stays on: a row like any other.)
    return from === to && !fresh.whole && !fresh.back ? null : fresh;
  }

  /** The rows that leave a list which had these. More than a few at once that were no whole bundle: none, the next bundle just shows. */
  out(ids: readonly ThreadId[], turn: Passage): readonly ThreadId[] {
    return turn.back || (!turn.whole && ids.length > MOST) ? [] : ids;
  }

  /** The next bundle's rows come in, the first one `after` ms from the first frame painted: until they have, nobody has seen them. */
  hide(after: number): void {
    this.shows();
    this.unseen = true;
    const begin = (): void => {
      for (const off of this.waits.splice(0)) off();
      this.waits = [this.clock.after(Math.max(after, LEAVE_ASIDE.ms) + COME_IN.ms, () => this.shows())];
    };
    this.waits = [this.clock.frame(begin), this.clock.after(NO_FRAME_MS, begin)];
  }

  /** The user sees what is on screen. */
  shows(): void {
    for (const off of this.waits.splice(0)) off();
    this.unseen = false;
  }
}
