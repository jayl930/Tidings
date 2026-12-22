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
type Asked = { at: number; ids: string[]; list: string[] };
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

/** See whether an offer came. */
function look() {
  open = open.filter((a) => Date.now() - a.at < UNDO_OFFER_MS);
  const l = document.getElementById('link_undo');
  if (l && l !== link && l.offsetParent !== null) {
    link = l;
    offeredAt = Date.now();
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
/** Call right before Gmail is asked for something it will offer Undo for. */
export function noteUndoAsked() {
  expect((asked = { at: Date.now(), ids: [], list: [] }));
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
  if (!asked || asked.ids.length || Date.now() - asked.at > 100) return;
  asked.ids = rows.map(idOf).filter(Boolean);
  asked.list = visibleRows().map(idOf).filter(Boolean);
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
/** Gmail offers an Undo on screen, or is about to. */
export const undoOffered = () => {
  const l = document.getElementById('link_undo');
  return (!!l && l.offsetParent !== null) || !!undoOnItsWay();
};
