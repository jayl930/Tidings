/**
 * Two things about a tab that have to be known before anything can be
 * asked: whether bundles are switched off, and whether Gmail was in a dark
 * theme. The browser's storage answers a moment after it is asked, and a
 * tab loaded with bundles off is plain Gmail from its first frame. So a
 * note of both is kept in the storage of Gmail's own site, which answers at
 * once.
 *
 * The words are those of the structure in use (lib/gmail-dom/searchHint,
 * OFF_KEY; entrypoints/gmail.content, "gb-dark"): a tab of either structure
 * goes by what the other noted last.
 *
 * They are notes, no more. Whether bundles are on is said by the item in the
 * browser's storage (onOff.ts), and Gmail's page itself says how dark it is.
 */
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const OFF_NOTE = 'gb-off';
export const DARK_NOTE = 'gb-dark';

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
}

/** `store`: the site's storage, handed over as a call, because reaching for a blocked one throws. */
export function notesIn(store: () => Store | null | undefined): Notes {
  const note = (key: string): Note => ({
    read() {
      try {
        const is = store()?.getItem(key);
        return is === '1' ? true : is === '0' ? false : null;
      } catch {
        // Storage is blocked in this tab.
        return null;
      }
    },
    write(yes) {
      try {
        store()?.setItem(key, yes ? '1' : '0');
      } catch {
        // Blocked, or full: the next tab goes by the browser's storage a moment later.
      }
    },
  });
  return { off: note(OFF_NOTE), dark: note(DARK_NOTE) };
}
