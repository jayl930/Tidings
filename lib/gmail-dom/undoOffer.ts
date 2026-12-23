import type { Bundle } from '../bundles/group';
import { visibleRows } from './selectors';

/*
 * Gmail offers Undo well after it was asked for something: 0.8-1.8s after an
 * e, 0.25s after a label. A z before that found no Undo, or the one of the
 * thing before, and was lost: the email stayed archived (live 2026-12-22,
 * Q190). z waits for the offer (controller).
 *
 * Each offer is a new element. Two quick e's have two offers to come, and a z
 * right after them is about the second: so the offers are counted.
 */
type Asked = { at: number; ids: string[]; list: string[]; hash?: string; link?: Element };
/** What Gmail was asked for and has not offered Undo for yet, oldest first. */
let open: Asked[] = [];
let asked: Asked | null = null;
/** When Gmail was last asked for something the user did. */
export const undoAskedAt = () => asked?.at ?? 0;
let link: Element | null = null;
let offeredAt = 0;
let watching: MutationObserver | null = null;
/** The longest Gmail may take to offer it. */
export const UNDO_OFFER_MS = 4000;
/** One offer for two things done (Gmail may show only the last): nothing more after it for this long. */
const LAST_OFFER_MS = 1300;

const idOf = (r: Element) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') ?? '';

/** Conversations Gmail offered to undo something for: it did it. */
const offered = new Set<string>();
export const undoOfferedFor = (id: string | null) => !!id && offered.has(id);

/** See whether an offer came. */
function look() {
  open = open.filter((a) => Date.now() - a.at < UNDO_OFFER_MS);
  const l = document.getElementById('link_undo');
  if (l && l !== link && l.offsetParent !== null) {
    link = l;
    offeredAt = Date.now();
    // (The first to come is a label's or our own: this one is that, not the archive's asked after it. The row Gmail had kept never came back, Q330.)
    if (open[0]?.ids.length) for (const a of open) for (const id of a.ids) offered.add(id);
    // (More asks open than offers: this one may be the first's or, one offer for all, the last's.)
    if (open.length === 1) open[0]!.link = l;
    open.shift();
  }
  if (open.length) return;
  watching?.disconnect();
  watching = null;
}

function expect(a: Asked) {
  look();
  if (!open.length) link = document.getElementById('link_undo');
  open.push(a);
  if (watching) return;
  watching = new MutationObserver(look);
  watching.observe(document.body, { childList: true, subtree: true });
}
/*
 * Rows of the asks before the last one. Gmail has one Undo, for the last: with
 * two quick e's then z, the first email came back in our list too, was looked
 * for, and stood in the bundle for a second before it went again (live
 * 2026-12-22, Q202).
 */
const before = new Map<string, number>();
const BEFORE_MS = 10000;
/** It left for something done before the last thing (and after `since`): an Undo now is not about it. */
export const leftBefore = (id: string, since = 0) => Date.now() - (before.get(id) ?? -Infinity) < BEFORE_MS && before.get(id)! >= since;
/** The last thing asked was about other emails than this one: so is the offer that comes. */
export const askedForOthers = (id: string) => !!asked?.ids.length && Date.now() - asked.at < BEFORE_MS && !asked.ids.includes(id);
/** The last thing asked was undone. */
export function noteUndone() {
  for (const id of asked?.ids ?? []) offered.delete(id);
  if (asked) asked.ids = [];
}
/** The rows that left last with nothing asked yet: a label taken off, the row goes first. */
let left: { at: number; ids: string[]; list: string[]; hash: string } | null = null;
/** Call right before Gmail is asked for something it will offer Undo for. `ids`: a label's, their rows gone already. */
export function noteUndoAsked(ids?: string[]) {
  for (const id of asked?.ids ?? []) before.set(id, asked!.at);
  const its = ids?.length && left && Date.now() - left.at < 5000 && ids.length === left.ids.length && ids.every((id) => left!.ids.includes(id)) ? left : null;
  left = null;
  for (const id of its?.ids ?? []) before.delete(id);
  expect((asked = { at: Date.now(), ids: its?.ids ?? [], list: its?.list ?? [], hash: its?.hash }));
}
/**
 * Our own mark as read has an offer too. An e right after it took that one for
 * its own: z undid the read, and the email stayed archived (2026-12-22, Q193).
 */
export function noteOwnUndo() {
  expect({ at: Date.now(), ids: [], list: [] });
}
/** The rows leaving for what was just asked, still in their places. */
export function noteUndoRows(rows: Element[]) {
  const ids = rows.map(idOf).filter(Boolean);
  for (const id of ids) offered.delete(id); // an offer from before says nothing about this one
  const now = { ids, list: visibleRows().map(idOf).filter(Boolean), hash: location.hash };
  if (!asked || asked.ids.length || Date.now() - asked.at > 100) return void (left = { at: Date.now(), ...now });
  for (const id of ids) before.delete(id);
  Object.assign(asked, now);
}
/** The offer for the last thing asked is still to come: a check for whether it has come. Null when there is none to wait for. */
export function undoOnItsWay(): (() => boolean) | null {
  const a = asked;
  if (!a) return null;
  const come = () => {
    look();
    return !open.includes(a) ? offeredAt >= a.at : offeredAt > a.at && Date.now() - offeredAt > LAST_OFFER_MS;
  };
  return Date.now() - a.at < UNDO_OFFER_MS && !come() ? come : null;
}
/** The conversations that Undo will bring back, and the list as it was with them; null when no row left for it. */
export const undoRows = () => (asked?.ids.length ? { ids: asked.ids, list: asked.list } : null);
/** The bundle being cleared right now, and its emails (bundleArchive). */
export const clearingNow: { of: { bundle: Bundle; index: number; ids: string[] } | null } = { of: null };
/** The last thing asked, so the last Undo offered, is about this conversation. */
export const undoIsAbout = (id: string) => !!asked?.ids.includes(id);
/** The Undo on screen is for the rows that left last, from the list on screen. */
export const undoIsForLast = () => {
  look();
  const l = document.getElementById('link_undo');
  return !!l && l.offsetParent !== null && asked?.link === l && !!asked.ids.length && asked.hash === location.hash;
};
/** Gmail offers an Undo on screen, or is about to. */
export const undoOffered = () => {
  const l = document.getElementById('link_undo');
  return (!!l && l.offsetParent !== null) || !!undoOnItsWay();
};
