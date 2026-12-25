/**
 * Home as it was when it was last known what is on it: the names of its
 * cards and how much was in each. Kept for the next tab that starts: it
 * takes Gmail a few seconds to say what is on Home, and until then its
 * cards are drawn by this (lib/widgets/skeleton.ts), and the panel says
 * this count.
 *
 * It is kept in the site's own storage in this browser, and under the name
 * the structure in use has for it (lib/gmail-dom/skeleton.ts): either has it
 * from the other. (How much is unread only this one writes down.) That one
 * counts the rows on its Home as they stand, those too that only stay there
 * with their star taken off, and writes nothing when Home is empty or is one
 * list: after it the number can be too high until Gmail has said what it is.
 *
 * What another tab wrote is put right as soon as this one has something to
 * say again, whether or not anything has changed here. That nothing is on
 * Home is written down as well: the number of before would stand in the
 * panel of the next tab. (The structure in use takes that for no note.)
 */
import type { HomeCard } from '../core/onHome';
import type { LastHome } from '../screen/around';
import { fields } from './item';

export const SHAPE_KEY = 'gb-home-shape';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** `store`: handed over as a call, because reaching for a blocked one throws. */
export function lastHome(store: () => Store | null | undefined): LastHome {
  return {
    read() {
      try {
        const all: unknown = JSON.parse(store()?.getItem(SHAPE_KEY) ?? 'null');
        if (!Array.isArray(all)) return null;
        const cards = all.map(fields).map(({ n, c, u }) => (typeof n === 'string' && typeof c === 'number' ? { name: n, total: c, unread: typeof u === 'number' ? u : 0 } : null));
        return cards.includes(null) ? null : (cards as HomeCard[]);
      } catch {
        return null;
      }
    },
    keep(cards) {
      const now = JSON.stringify(cards.map(({ name, total, unread }) => ({ n: name, c: total, u: unread })));
      try {
        const at = store();
        if (at && at.getItem(SHAPE_KEY) !== now) at.setItem(SHAPE_KEY, now);
      } catch {
        // The storage is full or blocked: the next tab goes by the names of the sections.
      }
    },
  };
}
