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
type Tab = Window & typeof globalThis & { navigation?: { currentEntry?: Step | null; entries?: () => Step[] } };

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
  /** The steps of the tab's history that `go` added and the user did not ask for, by their keys. */
  const ours = new Set<string>();
  const key = (): string | null => win.navigation?.currentEntry?.key || null;

  return {
    doc: win.document,
    hash: written,
    go(hash, push, theirs) {
      const now = written();
      if (view(now) === hash) return;
      const to = hash + carried(now);
      if (!push) return win.location.replace('#' + to);
      win.location.hash = to;
      const k = key();
      if (k !== null && !theirs) ours.add(k);
    },
    mine() {
      const k = key();
      return k !== null && ours.has(k);
    },
    rewind() {
      const steps = win.navigation?.entries?.() ?? [];
      const at = win.navigation?.currentEntry?.index ?? -1;
      for (let i = at; i > 0 && i >= at - 1; i--) {
        if (!ours.has(steps[i]?.key ?? '')) continue;
        const below = steps[i - 1];
        if (!below?.sameDocument || !below.url || !/^[^#]*(#(inbox)?(\?.*)?)?$/.test(below.url)) return false;
        // (A draft that was opened since would close: that step knows nothing of it.)
        if (carried(below.url) !== carried(written())) return false;
        win.history.go(i - 1 - at);
        return true;
      }
      return false;
    },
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
