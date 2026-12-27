/**
 * The first moment of a tab that runs the new structure, before Gmail has
 * drawn anything.
 *
 * - Gmail's column is kept out of sight from the start, so that its own list
 *   never shows before ours stands in its place. Should nothing of ours ever
 *   get going, the column comes into sight by itself (lib/engine/column.ts).
 * - Our panel stands in its place from the frame in which Gmail's row is put
 *   on the page: put there later it pushed Gmail's column aside in front of
 *   the user (QA 2026-12-17, in the structure in use). It is as wide as it
 *   was, or folded to its rail, with Home and a row in grey for each bundle.
 *   Beside it stand our header and Home's cards in grey, or, in a tab opened
 *   on an email, Gmail's card with nothing in it (in the split layout our
 *   list's card and an empty pane, and the panel as an email has it there), or,
 *   in a tab loaded anew on a bundle, that one's header and no card of Home, or,
 *   on another view of Gmail's own, that view as Gmail draws it. All of it goes by how it stood
 *   last (firstLook.ts). Where nothing was noted yet there is none of it.
 *   The script that starts everything goes on with the same elements, also
 *   where it is there before Gmail's row is (handOver.ts). Should it not come
 *   they go by themselves, and Gmail is as it is without us.
 *   What is typed there meanwhile is not for Gmail's list behind it
 *   (lib/screen/earlyKeys.ts).
 * - Gmail's search box says from its first frame what Gmail settled on last
 *   time (lib/engine/searchHint.ts).
 * - Not with bundles switched off: such a tab is plain Gmail from its first
 *   frame. Nor in a tab opened on another app of Gmail's (Meet, Chat).
 * - The button that switches bundles off and on stands in Gmail's top bar in
 *   the first frame the bar is drawn in: put there later it pushed the bar's
 *   other buttons aside in front of the user (QA 2026-12-17, in the
 *   structure in use).
 *
 * How bundles stand is known from the notes at hand (atHand.ts). The script
 * that starts everything (onOff.ts) goes on with the same button, and puts
 * right what the notes had wrong.
 *
 * Kept apart from app.ts: the script that runs this is the first thing in
 * the tab and carries nothing it does not need.
 */
import { installStage, layFirst, mount, setStage, stageOf, unclaimed, unmount } from '../engine/column';
import { allOf, bundleOf, HOME } from '../core/types';
import { isHome, pageOf } from '../engine/dom';
import type { Env } from '../engine/env';
import { isOtherApp } from '../engine/otherApp';
import { sayHint } from '../engine/searchHint';
import { darkAlready } from '../engine/theme';
import { standInBar } from '../engine/topBar';
import { holdKeys } from '../screen/earlyKeys';
import { drawEarly } from '../widgets/early';
import { drawOnOff, makeOnOff } from '../widgets/onOff';
import type { Notes } from './atHand';
import type { FirstLook } from './firstLook';
import { handOver } from './handOver';
import { isBareInbox } from './homeSearch';

/** Gmail's top bar and its row are waited for this long, ms: after that they are the other script's to look for. */
export const BAR_MS = 20_000;
/** What nobody has taken over by then goes again, ms (as in the structure in use). */
export const ORPHAN_MS = 8_000;

/** What the first moment needs of the tab. */
export interface Door extends Pick<Env, 'doc' | 'hash' | 'after' | 'attr'> {
  /** `fn` runs whenever elements came or went anywhere in the page, before they are painted. Returns the call that stops it. */
  grows(fn: () => void): () => void;
}

/** Gmail's column is out of sight until ours stands in its place. */
export function bootStage(doc: Document): void {
  installStage(doc);
  setStage(doc, 'boot');
}

/** What stood on the page the last time stands there again, in Gmail's row. False: that is not there yet. */
function standAsLast(door: Door, look: FirstLook, notes: Notes): boolean {
  const { doc } = door;
  // (The other script was here first, and has found bundles to be off.)
  if (stageOf(doc) === null) return true;
  const places = mount(doc, true);
  if (!places) return false;
  const address = door.hash();
  const page = isBareInbox(address) || pageOf(address) !== null;
  /** The tab is opened on an email that our list will stand beside. */
  const mail = !page && isHome(address, false) ? look.mail : null;
  const last = notes.view.read();
  /** What our list was of when this very tab was loaded anew. Null: Home, or a new tab. */
  const list = last && last.key !== HOME && (isBareInbox(address) || mail) ? last : null;
  const on = isBareInbox(address) && !list ? 'home' : page || mail || list ? 'inbox' : null;
  const first = mail ? 'list-split' : on ? (look.shares ? 'list-split' : 'list') : isHome(address, false) ? 'email' : 'native';
  // (The user gave Gmail a dark theme since that was noted, and it shows already.)
  const night = darkAlready(doc);
  const dark = night !== null || notes.dark.read() === true;
  const home = notes.home.read();
  const sum = (of: 'total' | 'unread'): number => home?.reduce((n, c) => n + c[of], 0) ?? 0;
  const now = night ? { ...look, card: night } : look;
  const laid = mail ? { ...now, width: mail.rail ? null : now.width, shares: mail } : now;
  // (Before anything is drawn: whatever goes wrong there does not stay.)
  door.after(ORPHAN_MS, () => unclaimed(doc) && unmount(doc));
  layFirst(doc, laid, first, dark);
  drawEarly(places, {
    on,
    bundle: list && { is: { ...list.bundle, key: bundleOf(list.key) }, all: !mail && allOf(list.key) !== null },
    rail: laid.width === null,
    dark,
    home: { total: sum('total'), unread: sum('unread') },
    // (Beside a view of Gmail's own as well: the bundles are listed by the note of the last time a moment later.)
    grey: look.bundles,
    cards: on === 'home' && look.cards && home ? home.map((c) => ({ name: c.name, rows: c.total })) : null,
    narrow: first === 'list-split',
  });
  if (!handOver(doc) && on) holdKeys(doc);
  return true;
}

/** All that the first script does in a tab that runs the new structure. */
export function bootTab(door: Door, notes: Notes): void {
  const { doc } = door;
  const off = notes.off.read() === true;
  const ours = !off && !isOtherApp(door.hash());
  if (ours) bootStage(doc);
  const button = makeOnOff(doc);
  drawOnOff(button, !off, notes.dark.read() === true);
  const look = ours ? notes.look.read() : null;
  /** What waits for its place on Gmail's page. Each says whether it is there now. */
  let due = [() => standInBar(doc, button), ...(ours ? [() => sayHint(door, notes.hint)] : []), ...(look ? [() => standAsLast(door, look, notes)] : [])];
  const place = (): void => {
    due = due.filter((stands) => !stands());
    if (!due.length) stop();
  };
  const stop = door.grows(place);
  door.after(BAR_MS, stop);
  place();
}

/** That, in the tab's own window. */
export function browserDoor(win: Window & typeof globalThis): Door {
  return {
    doc: win.document,
    hash: () => win.location.hash.replace(/^#/, ''),
    after(ms, fn) {
      const timer = win.setTimeout(fn, ms);
      return () => win.clearTimeout(timer);
    },
    grows(fn) {
      // Told before the next frame is painted.
      const seen = new win.MutationObserver(() => fn());
      seen.observe(win.document.documentElement, { childList: true, subtree: true });
      return () => seen.disconnect();
    },
    attr(node, name, fn) {
      const seen = new win.MutationObserver((changes) => changes.forEach((c) => fn(c.oldValue)));
      seen.observe(node, { attributes: true, attributeFilter: [name], attributeOldValue: true });
      return () => seen.disconnect();
    },
  };
}
