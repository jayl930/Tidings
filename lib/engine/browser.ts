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
 * - A step can be added at the address the tab is on (2026-12-27). By
 *   history.pushState nobody hears of it. By navigation.navigate the page is
 *   told by popstate, and Gmail may well draw anew what it has up for that. The
 *   state of the new step is null either way, as it is for one that is made by
 *   an address.
 * - The address of a step can be written over in the very event that tells
 *   that the tab has come to it (currententrychange): whoever listens for
 *   popstate or hashchange, Gmail among them, finds the new one.
 * - Written over there by location.replace, the step is told of twice: for the
 *   way to it, and for what was written, both times with the new address in
 *   place. Gmail builds an email anew that it is sent to once more (live round
 *   13): the next one was up, and 0.2 s later its text was gone for two frames
 *   (e2e/v2-motion-email.mjs, 2026-12-27). By history.replaceState it is told of
 *   once: nothing tells of that itself. (The event has the old address of the
 *   step as its `newURL` then, and the tab has the new one.) Where the way to
 *   the step changes no address, hashchange tells nothing of it, and it takes
 *   location.replace.
 * - A step back that is asked for here is made 1 to 2 ms later. An address
 *   written in between is lost with it, so it waits for that (`go`).
 *
 * Gmail keeps the messages being written in its address ('?compose=…' after
 * whatever view it is on), and writes that part itself. It is never written
 * from here: read by Gmail, 'compose=new' asks for a new message, and where the
 * view it is sent to has to be loaded, a second window came up beside the first
 * (live 2027-01-01, up to 15 s after the first; with one press of c). Sent
 * somewhere without it, Gmail keeps the window with every word in it, and has its
 * part in the address again after 1 to 2 s. For the same reason a step of the
 * history that names other messages than are open now is not gone back to.
 */
import type { Env, Wheel } from './env';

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

/** The part of an address, as written after the '#', by which Gmail names the messages that are being written. */
export function messagesIn(written: string): string {
  const at = written.indexOf('?');
  if (at < 0) return '';
  const drafts = written
    .slice(at + 1)
    .split('&')
    .filter((part) => part.startsWith('compose='));
  return drafts.length ? '?' + drafts.join('&') : '';
}

/** A step back or forward that was asked for here is made within some ms. After this it is not waited for any more. */
const WALK_MS = 1000;

export function browserEnv(win: Tab): Wheel {
  const written = (): string => win.location.hash.replace(/^#/, '');
  const view = (address: string): string => address.replace(/\?.*$/, '');
  /** The steps of the tab's history that `go` added and the user did not ask for, by their keys, the last one last. */
  const ours = new Set<string>();
  /** Those that hold a screen of ours (Env.held). */
  const held = new Set<string>();
  const steps = (): Step[] => win.navigation?.entries?.() ?? [];
  const index = (): number => win.navigation?.currentEntry?.index ?? -1;
  /** The step the tab is on. While a step back is on its way that Gmail is to be somewhere on: that one. */
  const key = (): string | null => (walking && next && !next.push ? steps()[walking.to]?.key : win.navigation?.currentEntry?.key) || null;
  const isInbox = (url: string | null | undefined): boolean => !!url && /^[^#]*(#(inbox)?(\?.*)?)?$/.test(url);
  /** Who had the tab go to the address it is at (Env.by), whether `go` is at it now, and whether the user is behind the next one. */
  let by: ReturnType<Env['by']> = null;
  let going = false;
  let user = false;
  /** A step back or forward that was asked for here is on its way: whether it is a way of the user's that goes on (`on`), which step it leads to, and the call that ends the wait. And what Gmail is sent to once it is made. */
  let walking: { theirs: boolean; to: number; stop(): void } | null = null;
  let next: { hash: string; push: boolean; theirs: boolean } | null = null;
  let walked: ((by: -1 | 1) => void) | null = null;
  let coming = false;
  let at = index();

  /** `hash` is written over the step the tab is on, or added as a new one. `told`: Gmail is about to be told of that step anyway. */
  const write = (to: string, push: boolean, theirs: boolean, told = false): void => {
    going = true;
    try {
      if (!push) return told ? win.history.replaceState(null, '', '#' + to) : win.location.replace('#' + to);
      win.location.hash = to;
    } finally {
      going = false;
    }
    const k = key();
    if (k !== null && !theirs) ours.add(k);
  };
  /** The step back is made (`told`: with another address, which Gmail is told in a moment), or does not come: Gmail goes where it was sent meanwhile. */
  const arrived = (told: boolean): void => {
    walking?.stop();
    walking = null;
    const due = next;
    next = null;
    if (due && view(written()) !== due.hash) write(due.hash, due.push, due.theirs, told);
  };
  const walk = (by: number, theirs: boolean): void => {
    walking?.stop();
    const timer = win.setTimeout(() => arrived(false), WALK_MS);
    walking = { theirs, to: index() + by, stop: () => win.clearTimeout(timer) };
    win.history.go(by);
  };
  win.navigation?.addEventListener?.('navigate', (e) => void (user = !!(e as Event & { userInitiated?: boolean }).userInitiated));
  win.navigation?.addEventListener?.('currententrychange', (e) => {
    const { navigationType: how, from: last } = e as Event & { navigationType?: string; from?: Step };
    const from = at;
    at = index();
    const ourWay = how === 'traverse' && !!walking && !walking.theirs;
    // (Gmail's own code can go back in the history, too, as it leaves an email: the user has pressed no Back then.)
    const theirs = user || !!walking?.theirs;
    const whose = going || ourWay ? 'us' : theirs ? 'user' : 'page';
    by = whose;
    user = false;
    if (how !== 'traverse') return;
    // (Whatever Gmail was at there behind our list, it is not to go there again.)
    // (Nobody here is told of that before it is known what the step shows: the browser tells of the step itself in a moment.)
    if (held.has(key() ?? '') && !isInbox(win.location.href)) {
      coming = true;
      write('inbox', false, true);
      coming = false;
    }
    by = whose;
    if (walking) arrived(!!last?.url && last.url !== win.location.href);
    if (theirs) walked?.(at < from ? -1 : 1);
  });
  /** Gmail has left an email of ours by itself, by a step of its own to its list (archived, say), and is on that still. */
  const leftOne = (): boolean => {
    const [k, below] = [key() ?? '', under()];
    return !walking && !held.has(k) && isInbox(win.location.href) && !!below?.sameDocument && ours.has(below.key);
  };
  /** How far it is to the inbox's list below a step of ours, which is the one the tab is on or one of the next two down, or to the screen of ours that is as near. Null: that is not how it stands. */
  const past = (): number | null => {
    const all = steps();
    const at = index();
    for (let i = at; i >= 0 && i >= at - 2; i--) {
      const k = all[i]?.key ?? '';
      // (Where Gmail left an email by a step of its own, there are two of ours on the list: past both.)
      if (ours.has(k) && ours.has(all[i - 1]?.key ?? '')) continue;
      const is = i < at && held.has(k) ? i : ours.has(k) ? i - 1 : null;
      if (is === null) continue;
      const below = all[is];
      if (!below?.sameDocument || !below.url || !(held.has(below.key) || isInbox(below.url))) return null;
      // (Gmail would open what that step names, and is not open any more.)
      return messagesIn(below.url) === messagesIn(written()) ? is - at : null;
    }
    return null;
  };
  /** The step just below. */
  const under = (): Step | undefined => steps()[index() - 1];
  /** One more step at the address the tab is on. */
  const more = (): void => {
    going = true;
    try {
      win.history.pushState(null, '', win.location.href);
    } finally {
      going = false;
    }
  };
  const mark = (on: Set<string>, off: Set<string>): void => {
    const k = key();
    if (k === null) return;
    on.add(k);
    off.delete(k);
  };

  return {
    doc: win.document,
    hash: () => next?.hash ?? written(),
    go(hash, push, theirs) {
      if (view(next?.hash ?? written()) === hash) return;
      // (The next email is on the step of the one Gmail has left, or the tab's history grew by two for each: Env.go.)
      if (!theirs && (push || ours.has(key() ?? '')) && leftOne()) walk(-1, false), (push = false);
      if (walking) next = { hash, push: !!push || !!next?.push, theirs: !!theirs };
      else write(hash, !!push, !!theirs);
    },
    by: () => by,
    mine: () => (next?.push ? !next.theirs : ours.has(key() ?? '')),
    held: () => !next?.push && held.has(key() ?? ''),
    spare: () => !walking && ours.has(key() ?? '') && isInbox(win.location.href) && held.has(steps()[index() + (past() ?? 0)]?.key ?? ''),
    parts() {
      more();
      mark(ours, held);
    },
    rewind() {
      // (On its way back already, and to be somewhere there: it is sent elsewhere from that.)
      const by = next ? null : past();
      if (by === null) return false;
      walk(by, false);
      return true;
    },
    takeBack(hash, step) {
      const all = steps();
      const was = (s?: Step): boolean => !!s && (s.key === step || ours.has(s.key) || held.has(s.key));
      let i = index();
      if (walking || was(all[i])) return false;
      while (i >= 0 && !was(all[i])) i--;
      if (!all[i]?.sameDocument) return false;
      walk(i - index(), false);
      next = { hash, push: false, theirs: false };
      return true;
    },
    atop() {
      const [below, k] = [under(), key() ?? ''];
      return !!below && (held.has(below.key) ? !isInbox(below.url) && !ours.has(k) && !held.has(k) : below.key === [...ours].at(-1)) && past() !== null;
    },
    steps: {
      at: key,
      below: () => under()?.key ?? null,
      list() {
        const all = steps();
        let i = index() - 1;
        while (ours.has(all[i]?.key ?? '')) i--;
        return all[i]?.key ?? null;
      },
      there: (step) => steps().some((s) => s.key === step),
      hold(added) {
        if (added) more();
        mark(held, ours);
      },
      spares: () => mark(ours, held),
      recall(keys) {
        const there = new Set(steps().map((s) => s.key));
        const left = keys.filter((k) => there.has(k));
        for (const k of left) held.add(k);
        return left;
      },
      on(by) {
        if (!steps()[index() + by]?.sameDocument) return false;
        walk(by, true);
        return true;
      },
      onWalk(fn) {
        walked = fn;
        return () => void (walked = null);
      },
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
    popups(els, fn) {
      const seen = new win.MutationObserver(() => fn());
      seen.observe(win.document.body, { childList: true });
      for (const el of els) seen.observe(el, { childList: true, subtree: true, attributes: true, characterData: true });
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
    hands: () => ({ touch: win.navigator.maxTouchPoints > 0, pressed: !!win.navigator.userActivation?.hasBeenActive }),
    onHash(fn) {
      const heard = () => coming || fn();
      win.addEventListener('hashchange', heard);
      win.addEventListener('popstate', heard);
      return () => {
        win.removeEventListener('hashchange', heard);
        win.removeEventListener('popstate', heard);
      };
    },
  };
}
