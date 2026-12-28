/**
 * The screen this tab was on, for the tab as it is loaded anew. In the
 * structure in use Gmail's own address is that of the bundle's search, and F5
 * on a bundle has it on show again. Here Gmail stands at its inbox behind our
 * list, and its address says nothing of the bundle: the user found Home.
 *
 * - The key of the screen is noted at every change, and the mail the cursor is
 *   on, or that is being read. And what the header says of the bundle, for the
 *   first frame, in which nothing else is known (boot.ts).
 * - How far down our list the cursor's row stood in sight is noted as the page
 *   goes, for the list to stand as it did.
 * - It is kept in the tab's own storage (as errand.ts does), and is gone with
 *   the tab: a label's name stands nowhere else for this.
 * - It is for the same tab loaded anew, or come back to. A tab the browser
 *   copied has the note too, and one in which Gmail is opened once more: that
 *   is a new one, and begins as any (`sameTab`).
 */
import type { BundleInfo } from '../core/panel';
import type { ThreadId, ViewKey } from '../core/types';
import { fields } from './item';

export const VIEW_NOTE = 'tidings-view';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const KINDS = ['home', 'inbox', 'label', 'nolabel'] as const;

/** What the header says of a bundle before anything is counted. */
export type NamedBundle = Pick<BundleInfo, 'kind' | 'name' | 'color'>;
export interface LastView {
  key: ViewKey;
  /** The mail the cursor was on. */
  cursor: ThreadId | null;
  bundle: NamedBundle;
  /** So far below the upper end of what is in sight of our list its row stood, px. Left out: nobody knows. */
  down?: number;
}
export interface ViewNote {
  read(): LastView | null;
  keep(view: LastView): void;
}

/** `store`: handed over as a call, because reaching for a blocked one throws. */
export function lastView(store: () => Store | null | undefined): ViewNote {
  let said = '';
  return {
    read() {
      try {
        const { key, cursor, kind, name, color, down } = fields(JSON.parse(store()?.getItem(VIEW_NOTE) ?? 'null'));
        const its = KINDS.find((k) => k === kind);
        if (typeof key !== 'string' || !key || !its || typeof name !== 'string') return null;
        return { key, cursor: typeof cursor === 'string' ? cursor : null, bundle: { kind: its, name, color: typeof color === 'string' ? color : '' }, ...(typeof down === 'number' && Number.isFinite(down) ? { down } : {}) };
      } catch {
        return null;
      }
    },
    keep({ key, cursor, down, bundle: { kind, name, color } }) {
      const now = JSON.stringify({ key, cursor, kind, name, color, down });
      if (now === said) return;
      said = now;
      try {
        store()?.setItem(VIEW_NOTE, now);
      } catch {
        // Blocked, or full: loaded anew the tab begins as a new one.
      }
    },
  };
}

/** The page begins. `how`: how the browser came to it, in its own word (PerformanceNavigationTiming.type). The note is for a page that was here before. */
export function sameTab(store: () => Store, how: string | undefined): void {
  if (how === 'reload' || how === 'back_forward') return;
  try {
    store().removeItem(VIEW_NOTE);
  } catch {
    // Storage is blocked in this tab: there is no note.
  }
}
