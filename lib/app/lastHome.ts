/**
 * Home as it was when it was last known what is on it: the names of its
 * cards and how much was in each. Kept for the next tab that starts: it
 * takes Gmail a few seconds to say what is on Home, and until then its
 * cards are drawn by this (lib/widgets/skeleton.ts), and the panel says
 * this count.
 *
 * It is kept in the site's own storage in this browser, and under the name
 * the structure in use has for it (lib/gmail-dom/skeleton.ts): either has it
 * from the other. (How much is unread only this one writes down.)
 */
import type { HomeCard } from '../core/onHome';
import type { LastHome } from '../screen/around';
import { fields } from './item';

export const SHAPE_KEY = 'gb-home-shape';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** `store`: handed over as a call, because reaching for a blocked one throws. */
export function lastHome(store: () => Store | null | undefined): LastHome {
  /** What was last written here. */
  let kept = '';
  return {
    read() {
      try {
        const all: unknown = JSON.parse(store()?.getItem(SHAPE_KEY) ?? 'null');
        if (!Array.isArray(all) || !all.length) return null;
        const cards = all.map(fields).map(({ n, c, u }) => (typeof n === 'string' && typeof c === 'number' ? { name: n, total: c, unread: typeof u === 'number' ? u : 0 } : null));
        return cards.includes(null) ? null : (cards as HomeCard[]);
      } catch {
        return null;
      }
    },
    keep(cards) {
      const now = JSON.stringify(cards.map(({ name, total, unread }) => ({ n: name, c: total, u: unread })));
      // (Nothing on Home: the cards it had say more than none.)
      if (now === kept || !cards.length) return;
      kept = now;
      try {
        store()?.setItem(SHAPE_KEY, now);
      } catch {
        // The storage is full or blocked: the next tab goes by the names of the sections.
      }
    },
  };
}
