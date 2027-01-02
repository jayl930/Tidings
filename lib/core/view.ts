/**
 * Where the user is: the bundle on screen, the row the cursor is on, the
 * ticked rows, the email being read, and whether the keys are with the
 * panel's bundles or with the list's rows. All by conversation id, and all
 * about our own screen: Gmail's cursor and Gmail's ticks are never asked.
 */
import type { ThreadId, ViewKey } from './types';

/** Where the keys act: on the panel's bundles, or on the rows of the list. */
export type Zone = 'panel' | 'list';

export interface View {
  key: ViewKey;
  /** The row the keys act on. On a row whenever the list has one. */
  cursor: ThreadId | null;
  /** Ticked rows. None is left when an email is opened from the list; going on to the next email keeps them. */
  picked: ThreadId[];
  /** The email being read. The cursor is on its row. */
  open: ThreadId | null;
  /**
   * An email the user opened by one of Gmail's own ways, while it is not
   * known to be in the inbox: Gmail's reader is on show with it as a view of
   * Gmail's own. Never together with `open`: known to be in the inbox, it
   * is the email being read like any other.
   */
  guest: ThreadId | null;
  /** With the keys in the panel no email is being read: there they change the bundle on screen. */
  zone: Zone;
}

/** What follows a change that takes the email being read out of the list: the next email, or the list (see Core.act). */
export type Then = 'next' | 'list';

/** What a key pressed now acts on: the ticked rows, else the email being read, else the cursor's row. */
export function targetsOf(v: View, rows: readonly ThreadId[]): ThreadId[] {
  const picked = rows.filter((id) => v.picked.includes(id));
  if (picked.length) return picked;
  const one = v.open ?? v.cursor;
  return one !== null && rows.includes(one) ? [one] : [];
}

/**
 * After anything changed the list from `before` to `after`: a row that left
 * takes its tick with it, and the cursor goes to the row that was below it
 * (the nearest above when none is left below). An email being read gives
 * way to that next one, or closes when the list is empty. `here`: the rows
 * of `after`.
 */
export function settle(v: View, before: readonly ThreadId[], after: readonly ThreadId[], here: ReadonlySet<ThreadId> = new Set(after)): void {
  if (v.picked.some((id) => !here.has(id))) v.picked = v.picked.filter((id) => here.has(id));
  if (v.cursor !== null && !here.has(v.cursor)) {
    const i = before.indexOf(v.cursor);
    const next = i < 0 ? undefined : (before.slice(i + 1).find((id) => here.has(id)) ?? before.slice(0, i).reverse().find((id) => here.has(id)));
    if (v.open === v.cursor) v.open = next ?? null;
    v.cursor = next ?? null;
  }
  if (v.open !== null && !here.has(v.open)) v.open = null;
  if (v.cursor === null && after.length) v.cursor = after[0]!;
}
