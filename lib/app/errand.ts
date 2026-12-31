/**
 * A tab that is loaded again while Gmail is somewhere behind our list for us
 * (lib/engine/away.ts): at its search for Home, or at an email by its id. The
 * address is that of the errand then, and the browser loads the tab again
 * at it. The user pressed F5 with our list in front of them, and would get a
 * page of search results. The first seconds of a tab are the likely moment:
 * Home's search goes as soon as Gmail's list is there.
 *
 * So the address is noted as the page goes, in the tab's own storage, and
 * the script that runs before Gmail does has the tab begin at the inbox.
 * Gmail has not read its address by then. An address the user went to
 * themselves is never noted, and the note counts for one load.
 */
import { messagesIn } from '../engine/browser';
import { cleanHash } from '../engine/dom';

export const ERRAND_NOTE = 'tidings-errand';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The page goes. `at`: where Gmail is, or was last, for us alone. Null: it is where the user has it. */
export function noteErrand(store: () => Store, at: string | null): void {
  try {
    if (at === null) store().removeItem(ERRAND_NOTE);
    else store().setItem(ERRAND_NOTE, at);
  } catch {
    // Storage is blocked in this tab: it is loaded at the address it has.
  }
}

/** The tab begins. Loaded again in the middle of an errand, it begins at the inbox, with the drafts that were open. */
export function endErrand(store: () => Store, address: Pick<Location, 'hash' | 'replace'>): void {
  let at: string | null = null;
  try {
    at = store().getItem(ERRAND_NOTE);
    store().removeItem(ERRAND_NOTE);
  } catch {
    return;
  }
  const now = address.hash.replace(/^#/, '');
  if (at !== null && cleanHash(now) === at) address.replace('#inbox' + messagesIn(now));
}
