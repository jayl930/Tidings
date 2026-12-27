/**
 * What has to be known of a tab before anything can be asked: whether
 * bundles are switched off, whether Gmail was in a dark theme, what its
 * search box said, how our screen stood last (firstLook.ts, lastHome.ts), and
 * which one this very tab was on (lastView.ts, in the tab's own storage). The browser's storage
 * answers a moment after it is asked, and a tab loaded with bundles off is
 * plain Gmail from its first frame. So a note of all that is kept in the
 * storage of Gmail's own site, which answers at once.
 *
 * The words are those of the structure in use (lib/gmail-dom/searchHint,
 * OFF_KEY and TEXT_KEY; entrypoints/gmail.content, "gb-dark"): a tab of either structure
 * goes by what the other noted last.
 *
 * They are notes, no more. Whether bundles are on is said by the item in the
 * browser's storage (onOff.ts), and Gmail's page itself says how dark it is.
 */
import type { HintNote } from '../engine/searchHint';
import type { LastHome } from '../screen/around';
import { firstLooks, type FirstLooks } from './firstLook';
import { lastHome } from './lastHome';
import { lastView, type ViewNote } from './lastView';
import { stepNotes, type StepNotes } from './steps';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
type TabStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const OFF_NOTE = 'gb-off';
export const DARK_NOTE = 'gb-dark';
export const HINT_KEY = 'gb-q-hint';

/** One note: yes, no, or null where there is none. */
export interface Note {
  read(): boolean | null;
  write(yes: boolean): void;
}

export interface Notes {
  /** Bundles are switched off. */
  off: Note;
  /** Gmail is in a dark theme. */
  dark: Note;
  /** What Gmail says in its empty search box. */
  hint: HintNote;
  /** How our screen stood. */
  look: FirstLooks;
  /** What was on Home. */
  home: LastHome;
  /** The screen this tab was on before it was loaded anew. */
  view: ViewNote;
  /** The screens this tab was on, by the steps of its history. */
  steps: StepNotes;
}

/** `store`: the site's storage, handed over as a call, because reaching for a blocked one throws. `tab`: the tab's own, the same way. */
export function notesIn(store: () => Store | null | undefined, tab: () => TabStore | null | undefined = () => null): Notes {
  const read = (key: string): string | null => {
    try {
      return store()?.getItem(key) ?? null;
    } catch {
      // Storage is blocked in this tab.
      return null;
    }
  };
  const write = (key: string, words: string): void => {
    try {
      store()?.setItem(key, words);
    } catch {
      // Blocked, or full: the next tab goes by the browser's storage a moment later.
    }
  };
  const note = (key: string): Note => ({
    read() {
      const is = read(key);
      return is === '1' ? true : is === '0' ? false : null;
    },
    write: (yes) => write(key, yes ? '1' : '0'),
  });
  return { off: note(OFF_NOTE), dark: note(DARK_NOTE), hint: { read: () => read(HINT_KEY), keep: (text) => write(HINT_KEY, text) }, look: firstLooks(store), home: lastHome(store), view: lastView(tab), steps: stepNotes(tab) };
}
