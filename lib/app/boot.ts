/**
 * The first moment of a tab that runs the new structure, before Gmail has
 * drawn anything.
 *
 * - Gmail's column is kept out of sight from the start, so that its own list
 *   never shows before ours stands in its place. Should nothing of ours ever
 *   get going, the column comes into sight by itself (lib/engine/column.ts).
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
import { installStage, setStage } from '../engine/column';
import type { Env } from '../engine/env';
import { isOtherApp } from '../engine/otherApp';
import { standInBar } from '../engine/topBar';
import { drawOnOff, makeOnOff } from '../widgets/onOff';
import type { Notes } from './atHand';

/** Gmail's top bar is waited for this long, ms: after that it is the other script's to look for. */
export const BAR_MS = 20_000;

/** What the first moment needs of the tab. */
export interface Door extends Pick<Env, 'doc' | 'hash' | 'after'> {
  /** `fn` runs whenever elements came or went anywhere in the page, before they are painted. Returns the call that stops it. */
  grows(fn: () => void): () => void;
}

/** Gmail's column is out of sight until ours stands in its place. */
export function bootStage(doc: Document): void {
  installStage(doc);
  setStage(doc, 'boot');
}

/** All that the first script does in a tab that runs the new structure. */
export function bootTab(door: Door, notes: Notes): void {
  const { doc } = door;
  const off = notes.off.read() === true;
  if (!off && !isOtherApp(door.hash())) bootStage(doc);
  const button = makeOnOff(doc);
  drawOnOff(button, !off, notes.dark.read() === true);
  let done = false;
  const place = (): void => {
    if (done || !standInBar(doc, button)) return;
    done = true;
    stop();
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
  };
}
