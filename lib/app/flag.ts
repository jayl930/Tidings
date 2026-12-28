/**
 * Two words a tab can be told in its own storage, to measure on real Gmail.
 * They last as long as the tab does, through reloads, and nobody else has them.
 */
/** 'none': this tab is Gmail as it is without us. (Any other word is nothing.) */
export const PLAIN_KEY = 'tidings-v2';
/**
 * '0': Gmail stays at its inbox instead of standing on the list the user looks
 * at (lib/engine/ahead.ts), to hold the two against each other in two tabs.
 * Read as the app starts.
 */
export const AHEAD_KEY = 'tidings-ahead';

type Store = Pick<Storage, 'getItem'>;

const read = (store: () => Store | null | undefined, key: string): string | null => {
  try {
    return store()?.getItem(key) ?? null;
  } catch {
    // Storage is blocked in this tab.
    return null;
  }
};

/** This tab is to be Gmail without us. `session`: the tab's own storage, handed over as a call, because reaching for a blocked one throws. */
export const plainTab = (session: () => Store | null | undefined): boolean => read(session, PLAIN_KEY) === 'none';

/** Gmail may stand on the list the user looks at, in the tab this storage is of. */
export const standsAhead = (session: () => Store | null | undefined): boolean => read(session, AHEAD_KEY) !== '0';
