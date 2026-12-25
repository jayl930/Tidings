/**
 * The keys in the very first moment of a tab: our card stands on Gmail's
 * page already, and the script that has the keys (keys.ts) is not there yet.
 * Gmail's own list may be, behind our card, with its cursor on a row: a key
 * that got to it would archive or open mail nobody has seen. (In the
 * structure in use they do get there.)
 *
 * So the first script (lib/app/boot.ts) keeps from Gmail what our list would
 * keep from it, and writes it down. The script that has the keys asks for
 * them as it starts, and from then on none is kept here. What becomes of
 * each is for the table to say (keyTable.ts, 'starting').
 *
 * The two scripts are made apart and share nothing but the tab's window (in
 * a world of the extension's own: neither Gmail nor its page can see it).
 */
import { firstOf, stageOf } from '../engine/column';
import { typing } from '../engine/popups';
import { GoTo } from './goTo';
import { forList, keyOf } from './key';

export interface EarlyKey {
  key: string;
  shift: boolean;
}

type Tab = Window & { tidingsKeys?: () => EarlyKey[] };
const tab = (doc: Document): Tab | null => doc.defaultView;

/** Our list is about to be there: its card stands on the page, with nothing in it but grey shapes. */
export const soon = (doc: Document): boolean => stageOf(doc) === 'boot' && !!firstOf(doc)?.startsWith('list');

/** From now on, for as long as only our card is there, the keys our list would take are kept from Gmail and written down. */
export function holdKeys(doc: Document): void {
  const win = tab(doc);
  if (!win) return;
  const keys: EarlyKey[] = [];
  const held = new Set<string>();
  const goTo = new GoTo();
  const take = (e: KeyboardEvent): void => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const down = (e: KeyboardEvent): void => {
    const key = keyOf(e);
    const plain = !(e.ctrlKey || e.metaKey || e.altKey || e.isComposing || typing(doc, e));
    const after = goTo.next(key, e.shiftKey, plain, e.timeStamp);
    // (A place of Gmail's is Gmail's to go to. d deletes with us: it is not known yet whether the user has that turned off.)
    if (!plain || !soon(doc) || after === 'place' || after === 'inbox' || !(forList(key) || key === 'd')) return;
    held.add(e.code);
    take(e);
    // (What is held down was pressed once.)
    if (!after && !e.repeat) keys.push({ key, shift: e.shiftKey });
  };
  const rest = (e: KeyboardEvent): void => {
    if (!held.has(e.code)) return;
    if (e.type === 'keyup') held.delete(e.code);
    take(e);
  };
  win.addEventListener('keydown', down, true);
  for (const type of ['keypress', 'keyup'] as const) win.addEventListener(type, rest, true);
  win.tidingsKeys = () => {
    delete win.tidingsKeys;
    // (The going up of a key that is down right now is still taken here.)
    win.removeEventListener('keydown', down, true);
    return keys;
  };
}

/** The keys that were pressed until now, first to last. From here on they are the caller's to take. */
export const heldKeys = (doc: Document): EarlyKey[] => tab(doc)?.tidingsKeys?.() ?? [];
