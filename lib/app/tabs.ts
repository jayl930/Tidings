/**
 * The tabs of this browser that have the same site open: people keep two or
 * more tabs of Gmail. What one of them has written down for the next one
 * (owedNotes.ts) is nobody else's as long as it is there itself. So each
 * tab has a name, and any other can ask to be told once the tab of a name is
 * gone.
 *
 * How that is known: a tab holds one of the browser's locks (navigator.locks)
 * under its name for as long as its page lives. The browser lets go of it
 * when the tab is closed or loaded anew, and also when it crashed. Whoever
 * gets the lock then knows that the tab is gone, and is the only one who
 * does for as long as they hold it.
 *
 * A tab that is there already waits a while longer (GRACE_MS). A tab that is
 * loaded anew is gone for a second or two as well, and comes back for what is
 * its own: with its note taken by another tab, its list would show for a
 * moment what the user has archived, and the email they go on reading would
 * be taken off the screen. A tab that begins does not wait: what it finds
 * without its tab then is the note of the page before it, or of a tab that
 * was closed.
 *
 * Without locks (a very old browser): each tab writes down now and then that
 * it is there, and takes that back as its page goes. One that has not written
 * it for DEAD_MS is gone. (So long, for the browser lets a timer in a tab
 * that is out of sight run once a minute at the most.)
 *
 * The page may be kept by the browser, and come back with the browser's Back.
 * Not one that holds a lock: the browser takes such a page for gone, as it is
 * (the reason "lock" in the list of what keeps a page out of that cache). So
 * nothing comes back that others have taken for gone. Without locks a page
 * that is kept so does not say that it goes, and says that it is there as
 * soon as it is back. Only where that took longer than DEAD_MS may its note
 * be done by two: both do the same, and the second finds it done.
 */
export interface Tabs {
  /** What this page is called. No other is, and none was. */
  readonly name: string;
  /**
   * `fn` runs once the page of that name is there no more, and for one tab at
   * a time: until it is over no other tab is told. At once where it is gone
   * by now, unless it is known to have been there a moment ago (`soon` false).
   * `late`: that it was waited for. The call it returns takes the question back.
   */
  gone(name: string, fn: (late: boolean) => void, soon?: boolean): () => void;
  /** `fn` runs whenever another tab has changed something in the site's storage, with its key. Returns the call that stops it. */
  wrote(fn: (key: string) => void): () => void;
  /** This page counts as gone from here on. */
  stop(): void;
}

/** So long a tab that went has to come back for what is its own before another takes it, ms. */
export const GRACE_MS = 10_000;
/** Without locks: how often a tab says that it is there, ms, and after how long without a word it is not. */
export const BEAT_MS = 20_000;
export const DEAD_MS = 180_000;
/** The name of a tab's lock, or of its word that it is there, begins with this. */
export const TAB_KEY = 'tidings-tab:';

/** What of the tab's window is needed here. */
export type TabWindow = Pick<Window & typeof globalThis, 'navigator' | 'localStorage' | 'setTimeout' | 'clearTimeout' | 'addEventListener' | 'removeEventListener' | 'Date' | 'Math' | 'AbortController' | 'console'>;

/** This page is one of them from here on. */
export function joinTabs(win: TabWindow): Tabs {
  const name = win.Date.now().toString(36) + '-' + win.Math.random().toString(36).slice(2);
  const locks = win.navigator.locks as LockManager | undefined;
  const door = locks ? withLocks(win, locks, name) : withWords(win, name);
  return {
    name,
    ...door,
    wrote(fn) {
      const heard = (e: StorageEvent): void => void (e.key !== null && fn(e.key));
      win.addEventListener('storage', heard);
      return () => win.removeEventListener('storage', heard);
    },
  };
}

type Door = Pick<Tabs, 'gone' | 'stop'>;

function withLocks(win: TabWindow, locks: LockManager, name: string): Door {
  let free = (): void => {};
  const held = new Promise<void>((done) => (free = done));
  /** Whatever is wrong with a request does not reach the page. (Taken back is nothing wrong.) */
  const ask = (of: string, options: LockOptions, fn: (lock: Lock | null) => unknown): void => {
    const failed = (e: unknown): void => void ((e as Error | null)?.name !== 'AbortError' && win.console.error('[tidings] the lock of a tab:', e));
    locks.request(TAB_KEY + of, options, fn).catch(failed);
  };
  ask(name, {}, () => held);
  return {
    gone(of, fn, soon = true) {
      let on = true;
      let timer: number | undefined;
      const over = new win.AbortController();
      const look = (late: boolean): void =>
        ask(of, { ifAvailable: true }, (lock) => {
          if (!on) return;
          if (!lock) return wait();
          on = false;
          fn(late);
        });
      // (The lock is given back at once: should its tab be loaded anew, that one is to find it free.)
      const wait = (): void => ask(of, { signal: over.signal }, () => void (on && (timer = win.setTimeout(() => look(true), GRACE_MS))));
      if (soon) look(false);
      else wait();
      return () => {
        on = false;
        over.abort();
        win.clearTimeout(timer);
      };
    },
    stop: free,
  };
}

function withWords(win: TabWindow, name: string): Door {
  const store = <T>(fn: (kept: Storage) => T): T | null => {
    try {
      return fn(win.localStorage);
    } catch {
      return null; // Storage is blocked in this tab: nothing is written down by any.
    }
  };
  let timer: number | undefined;
  const beat = (): void => {
    win.clearTimeout(timer);
    store((s) => s.setItem(TAB_KEY + name, String(win.Date.now())));
    timer = win.setTimeout(beat, BEAT_MS);
  };
  const quiet = (): void => {
    win.clearTimeout(timer);
    store((s) => s.removeItem(TAB_KEY + name));
  };
  const goes = (e: PageTransitionEvent): void => void (e.persisted || quiet());
  const comes = (e: PageTransitionEvent): void => void (e.persisted && beat());
  win.addEventListener('pagehide', goes);
  win.addEventListener('pageshow', comes);
  beat();
  return {
    gone(of, fn, soon = true) {
      let next: number | undefined;
      const there = (): boolean => win.Date.now() - Number(store((s) => s.getItem(TAB_KEY + of)) ?? -DEAD_MS) < DEAD_MS;
      const go = (late: boolean): void => {
        store((s) => s.removeItem(TAB_KEY + of));
        fn(late);
      };
      const look = (late: boolean, ms: number): void => void (next = win.setTimeout(() => (there() ? wait() : go(late)), ms));
      const wait = (): void => void (next = win.setTimeout(() => (there() ? wait() : look(true, GRACE_MS)), BEAT_MS));
      // (In a moment, as with the locks: whoever asks is not told before their call is over.)
      if (soon) look(false, 0);
      else wait();
      return () => win.clearTimeout(next);
    },
    stop() {
      win.removeEventListener('pagehide', goes);
      win.removeEventListener('pageshow', comes);
      quiet();
    },
  };
}
