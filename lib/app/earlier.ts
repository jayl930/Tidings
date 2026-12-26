/**
 * "Use the earlier version" on the options page: the user's own way back
 * from the new structure, without a developer's tools. It is one for this
 * browser, as the switch of bundles is.
 *
 * It is kept in the browser's storage, where the options page can reach it.
 * That storage answers a moment after it is asked, and a tab has to know
 * what it runs before Gmail draws anything (flag.ts). So every tab keeps a
 * note of it in the storage of Gmail's own site: '0', use the earlier one.
 *
 * - An open tab goes on with what it runs. It takes the note, and is the
 *   other structure when it is loaded again: loading it for the user could
 *   cost them what they are writing.
 * - Changed while no tab of Gmail's was open, the note is not right in the
 *   next one. It is put right as soon as the browser has answered, some
 *   hundredths of a second after the tab began, and the tab is begun again
 *   at once: Gmail has not drawn anything by then. Only a tab as young as
 *   that is, and only where the note was kept: never twice.
 * - A word that somebody put there by hand stays, as long as the option was
 *   never touched.
 */
import { tabMode, V2_KEY, WITHOUT_WORD, type TabMode } from './flag';

/** The name it is kept under in the browser's local storage: true, use the earlier version. */
export const EARLIER = 'earlierVersion';
/** A tab is begun again only while it is younger than this, ms. */
export const YOUNG_MS = 2_000;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** What this needs of the tab, and of the browser's storage. */
export interface Begun {
  session: () => Store;
  local: () => Store;
  /** How long ago the tab began, ms. */
  age(): number;
  /** The tab is loaded again. */
  again(): void;
  /** `fn` gets what is kept of the option, once. Undefined: nothing is, or it could not be read. */
  kept(fn: (word: unknown) => void): void;
  /** `fn` gets whatever it is changed to later. */
  changes(fn: (word: unknown) => void): void;
}

/** The note says what the option says. (`word`: what was kept. Neither yes nor no: the option was never touched.) */
function note(store: () => Store, word: unknown): void {
  try {
    if (word === true) store().setItem(V2_KEY, '0');
    else if (word === false && store().getItem(V2_KEY) === '0') store().removeItem(V2_KEY);
  } catch {
    // Storage is blocked in this tab: it runs what everybody does.
  }
}

/** What a tab does about the option, from its first moment on. `runs`: what it runs already. */
export function goByEarlier(tab: Begun, runs: TabMode, without: 'old' | 'new' = WITHOUT_WORD): void {
  tab.changes((word) => note(tab.local, word));
  tab.kept((word) => {
    note(tab.local, word);
    if (tab.age() < YOUNG_MS && tabMode(tab.session, tab.local, without) !== runs) tab.again();
  });
}
