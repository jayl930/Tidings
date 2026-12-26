/**
 * How our screen stood when it was last on show, kept for the first frame of
 * the next tab (boot.ts). The browser's own storage answers a moment after
 * it is asked, and Gmail's page is there before that: so this is kept in the
 * storage of Gmail's site, which answers at once.
 *
 * - The panel's width (its rail where the user folded it by hand) and its
 *   colour stand under the name and in the words of the structure in use
 *   (lib/gmail-dom/bootSlot.ts): a tab of either structure starts by what the
 *   other noted last. Neither a width that is just being dragged nor the rail
 *   an email folds the panel to is noted.
 * - What that structure has no word for stands beside it: how our list shares
 *   the width with an empty pane, and with an email, how many bundles the
 *   panel listed, whether Home had cards, how much room the label chips of an
 *   email took. Numbers, no names: the names of the user's labels are not
 *   for the storage of a site.
 *
 * It is a note, no more: what the user set is in the browser's storage
 * (stored.ts), and holds as soon as that has answered.
 */
import { fields } from './item';

export const SLOT_NOTE = 'gb-slot';
export const FIRST_NOTE = 'tidings-first';

/** The width of the rail in those words, px. */
const RAIL = 64;
/** The space Gmail leaves under its card, px (measured live). */
const UNDER = '16px';
/** The panel's colour, made from that of Gmail's card. */
const tinted = (card: string): string => `color-mix(in srgb, ${card} 96%, #6f8fbf)`;

export interface FirstLook {
  /** The panel's width, px. Null: folded to its rail by hand. */
  width: number | null;
  /** The colour of the card Gmail's lists stand on. */
  card: string;
  /** How our list shares the width with the empty pane beside it. Null: it has all of it. */
  shares: { list: number; pane: number } | null;
  /** How it shares the width with an email, and whether the panel is folded to its rail then. Null: an email has the place of our list. */
  mail: { list: number; pane: number; rail: boolean } | null;
  /** How many bundles the panel listed: pinned ones, and others. */
  bundles: readonly [pinned: number, others: number];
  /** Home had a card for each of its sections. */
  cards: boolean;
  /** How much room the label chips of an email had beside our list, px (lib/engine/reader.ts, `foot`). None: nobody knows yet. */
  foot?: number | null;
}

export interface FirstLooks {
  read(): FirstLook | null;
  keep(look: FirstLook): void;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const count = (v: unknown): number => (typeof v === 'number' && v >= 0 && v <= 200 ? Math.round(v) : 0);
const share = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

const shared = (list: unknown, pane: unknown): { list: number; pane: number } | null => (share(list) && share(pane) ? { list: share(list), pane: share(pane) } : null);

/** `store`: handed over as a call, because reaching for a blocked one throws. */
export function firstLooks(store: () => Store | null | undefined): FirstLooks {
  /** What was last written here. */
  let kept = '';
  return {
    read() {
      try {
        const at = store();
        const { w, bg } = fields(JSON.parse(at?.getItem(SLOT_NOTE) ?? 'null'));
        const card = typeof bg === 'string' ? /^color-mix\(in srgb, (.+) 96%, #6f8fbf\)$/.exec(bg)?.[1] : undefined;
        if (typeof w !== 'number' || !(w >= RAIL && w <= 1000) || !card) return null;
        const { list, pane, mail, pinned, others, cards, foot } = fields(JSON.parse(at?.getItem(FIRST_NOTE) ?? 'null'));
        const by = fields(mail);
        const beside = shared(by.list, by.pane);
        return {
          width: w === RAIL ? null : w,
          card,
          shares: shared(list, pane),
          mail: beside && { ...beside, rail: by.rail === true },
          bundles: [count(pinned), count(others)],
          cards: cards !== false,
          ...(typeof foot === 'number' && foot > 0 && foot <= 200 ? { foot } : {}),
        };
      } catch {
        // Blocked, or no such thing: the tab starts with nothing of ours until it is known.
        return null;
      }
    },
    keep({ width, card, shares, mail, bundles: [pinned, others], cards, foot }) {
      const slot = JSON.stringify({ w: width ?? RAIL, bg: tinted(card), mb: UNDER });
      const first = JSON.stringify({ ...shares, mail, pinned, others, cards, foot });
      if (slot + first === kept) return;
      kept = slot + first;
      try {
        const at = store();
        at?.setItem(SLOT_NOTE, slot);
        at?.setItem(FIRST_NOTE, first);
      } catch {
        // Blocked, or full.
      }
    },
  };
}
