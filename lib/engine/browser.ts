/**
 * The engine's world in Gmail's tab: the page, its address, the browser's
 * timers, and its word when something changed (env.ts says what each is
 * for). The one file of the engine that names the browser.
 *
 * Tried in Chromium, in a world apart from the page's as a content script
 * has it (2026-12-23, e2e/engine-env.mjs keeps trying it):
 * - Assigning location.hash adds a step to the tab's history, and
 *   location.replace('#…') writes over the step it is on. Both are done
 *   when the call returns, and Gmail goes where they say (live, same day).
 *   Assigning the address the tab is on already does nothing.
 * - Each step has a key (navigation.currentEntry.key) that stays the same
 *   when the step is written over, and is the same again when the browser's
 *   Back or Forward comes to the step: by it a step of our own is known
 *   again. The state object of a step (history.state) is not used for
 *   that: once it is written from here, the page's own code can be handed
 *   a stale one.
 * - A change of address tells itself by popstate and by hashchange, a step
 *   to the same address elsewhere in the history by popstate alone.
 * - Who had the tab go somewhere is told before popstate is (2026-12-26): a
 *   change of address has an event of its own before it (navigate) that says
 *   whether the user did it by the browser's own means (`userInitiated`: an
 *   address typed in, Back, Forward, a link), and one as it is made
 *   (currententrychange) that says whether it is a step back or forward. What
 *   the page's own code does as the user clicks something counts as the page's.
 * - The steps of this page's own site are listed with their addresses
 *   (navigation.entries()), and history.go(-2) goes back past a step
 *   without its address ever being the tab's.
 *
 * Gmail keeps the drafts being written in its address ('?compose=…' after
 * whatever view it is on) and takes that part along wherever it goes
 * itself. It is taken along from here too, so that sending Gmail somewhere
 * never closes a draft, and a step of the history without it is not gone
 * back to.
 */
import type { Env } from './env';

/** One step of the tab's history, as the browser lists it. */
interface Step {
  key: string;
  index: number;
  url: string | null;
  /** The page need not be loaded anew to get there. */
  sameDocument: boolean;
}

/** The tab's window, with a history whose steps have keys. */
type Tab = Window & typeof globalThis & { navigation?: Partial<EventTarget> & { currentEntry?: Step | null; entries?: () => Step[] } };

/** The part of an address, as written after the '#', that goes along when Gmail is sent elsewhere: its open drafts. */
export function carried(written: string): string {
  const at = written.indexOf('?');
  if (at < 0) return '';
  const drafts = written
    .slice(at + 1)
    .split('&')
    .filter((part) => part.startsWith('compose='));
  return drafts.length ? '?' + drafts.join('&') : '';
}

export function browserEnv(win: Tab): Env {
  const written = (): string => win.location.hash.replace(/^#/, '');
  const view = (address: string): string => address.replace(/\?.*$/, '');
  /** The steps of the tab's history that `go` added and the user did not ask for, by their keys, the last one last. */
  const ours = new Set<string>();
  const key = (): string | null => win.navigation?.currentEntry?.key || null;
  const steps = (): Step[] => win.navigation?.entries?.() ?? [];
  const index = (): number => win.navigation?.currentEntry?.index ?? -1;
  /** Who had the tab go to the address it is at (Env.by), whether `go` is at it now, and whether the user is behind the next one. */
  let by: ReturnType<Env['by']> = null;
  let going = false;
  let user = false;
  win.navigation?.addEventListener?.('navigate', (e) => void (user = !!(e as Event & { userInitiated?: boolean }).userInitiated));
  win.navigation?.addEventListener?.('currententrychange', (e) => {
    by = going ? 'us' : user || (e as Event & { navigationType?: string }).navigationType === 'traverse' ? 'user' : 'page';
    user = false;
  });
  /** How far it is to the inbox's list below a step of ours, which is the one the tab is on or one of the next two down. Null: that is not how it stands. */
  const past = (): number | null => {
    const all = steps();
    const at = index();
    for (let i = at; i > 0 && i >= at - 2; i--) {
      if (!ours.has(all[i]?.key ?? '')) continue;
      const below = all[i - 1];
      if (!below?.sameDocument || !below.url || !/^[^#]*(#(inbox)?(\?.*)?)?$/.test(below.url)) return null;
      // (A draft that was opened since would close: that step knows nothing of it.)
      return carried(below.url) === carried(written()) ? i - 1 - at : null;
    }
    return null;
  };

  return {
    doc: win.document,
    hash: written,
    go(hash, push, theirs) {
      const now = written();
      if (view(now) === hash) return;
      const to = hash + carried(now);
      going = true;
      try {
        if (!push) return win.location.replace('#' + to);
        win.location.hash = to;
      } finally {
        going = false;
      }
      const k = key();
      if (k !== null && !theirs) ours.add(k);
    },
    by: () => by,
    mine() {
      const k = key();
      return k !== null && ours.has(k);
    },
    rewind() {
      const by = past();
      if (by !== null) win.history.go(by);
      return by !== null;
    },
    atop: () => steps()[index() - 1]?.key === [...ours].at(-1) && past() !== null,
    after(ms, fn) {
      const timer = win.setTimeout(fn, ms);
      return () => win.clearTimeout(timer);
    },
    now: () => win.performance.now(),
    frame(fn) {
      const asked = win.requestAnimationFrame(fn);
      return () => win.cancelAnimationFrame(asked);
    },
    watch(node, fn) {
      // Told after the script that made the changes is done, once for all of them.
      const seen = new win.MutationObserver(() => fn());
      seen.observe(node, { childList: true, subtree: true, attributes: true, characterData: true });
      return () => seen.disconnect();
    },
    follow(node, fn) {
      let on = true;
      const seen = new win.MutationObserver((changes) => fn(changes));
      seen.observe(node, { childList: true, subtree: true, attributes: true, characterData: true });
      return {
        latest() {
          const early = seen.takeRecords();
          // (Taken, they are told by nobody any more.)
          if (early.length) win.queueMicrotask(() => on && fn([]));
          return early;
        },
        stop() {
          on = false;
          seen.disconnect();
        },
      };
    },
    attr(node, name, fn) {
      const seen = new win.MutationObserver((changes) => {
        for (const c of changes) fn(c.oldValue);
      });
      seen.observe(node, { attributes: true, attributeFilter: [name], attributeOldValue: true });
      return () => seen.disconnect();
    },
    sizes(els, fn) {
      const seen = new win.ResizeObserver(() => fn());
      for (const el of els) seen.observe(el);
      return () => seen.disconnect();
    },
    onHash(fn) {
      const heard = () => fn();
      win.addEventListener('hashchange', heard);
      win.addEventListener('popstate', heard);
      return () => {
        win.removeEventListener('hashchange', heard);
        win.removeEventListener('popstate', heard);
      };
    },
  };
}
