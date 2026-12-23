/** Gmail navigation by URL hash. Each /mail/u/N tab is its own account. */

import { listHash } from './hash';

export function accountIndex(loc: Location = location): number {
  const m = loc.pathname.match(/\/mail\/u\/(\d+)/);
  return m ? Number(m[1]) : 0;
}

/** Label name as Gmail's search operator spells it: lowercase, separators as hyphens. */
export function hyphenLabel(name: string): string {
  return name
    .toLowerCase()
    .replace(/[\s/&()"'{}[\]<>,;:!?#$%^*+=|\\~`@]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export type LabelForm = 'quoted' | 'hyphen';

export function labelTerm(name: string, form: LabelForm = 'hyphen'): string {
  return form === 'quoted' ? `label:"${name.replace(/"/g, '')}"` : `label:${hyphenLabel(name)}`;
}

/** Hash for a Gmail search, encoded the way Gmail writes it (spaces as +). */
export function searchHash(query: string): string {
  return '#search/' + encodeURIComponent(query).replace(/%20/g, '+');
}

/**
 * Hyphen form is how Gmail itself writes label searches; the quoted form
 * returned nothing for nested labels with spaces on real Gmail (2026-12-06).
 */
export function bundleQuery(label: string, form: LabelForm = 'hyphen', subjects: string[] = []): string {
  const term = labelTerm(label, form);
  if (!subjects.length) return `in:inbox ${term}`;
  return `in:inbox (${[term, ...subjects.map(subjectTerm)].join(' OR ')})`;
}

/** subject:"…" for a conversation subject; quotes inside are dropped. */
export function subjectTerm(subject: string): string {
  return `subject:"${subject.replace(/"/g, ' ').replace(/\s+/g, ' ').trim()}"`;
}

/** Inbox mail with no user label. Gmail has has:nouserlabels. */
export const NO_LABEL_QUERY = 'in:inbox has:nouserlabels';

let beforeGo: ((hash: string, user: boolean) => void) | null = null;
/** Lets the watcher note what is on screen before we navigate away from it. */
export function setBeforeGo(fn: ((hash: string, user: boolean) => void) | null) {
  beforeGo = fn;
}

/*
 * Gmail's "Some messages in Trash or Spam match your search. View messages"
 * (td.TC span.ahf, verified 2026-12-08) reruns the search WITH Trash and
 * Spam but leaves the URL hash as it was. Gmail then keeps showing the
 * widened results for that hash until the page reloads: going to it again,
 * Gmail's own Refresh, or leaving and coming back all show Trash and Spam.
 * So remember each widened hash, and reach that search by another spelling
 * (trailing '+', a space), which Gmail runs as a new, normal search.
 */
const widened = new Set<string>();

/** The list at this hash is Gmail's Trash-and-Spam rerun of its search. */
export function listWidened(h: string = location.hash): boolean {
  return widened.has(h);
}

export function noteWidened(h: string = location.hash): void {
  widened.add(h);
}

/** The first spelling of this search that Gmail has not widened. */
export function cleanHash(hash: string): string {
  if (!widened.size || !hash.startsWith('#search/')) return hash;
  const base = hash.replace(/\++$/, '');
  for (let n = 0; n < 8; n++) {
    const h = base + '+'.repeat(n);
    if (!widened.has(h)) return h;
  }
  return hash;
}

/*
 * Refresh (lib/keys/inboxScan) reads the inbox pages under a frozen copy of
 * the list. A bundle the user picks meanwhile, or passes over with the arrow
 * keys, wins: the read stops where it is and the user's view shows (QA
 * 2026-12-14, D46 D19: the click was overridden and the old copy stayed).
 */
let userNav: ((hash: string) => void) | null = null;
let ownNav = false;
export function onUserNav(fn: ((hash: string) => void) | null): void {
  userNav = fn;
}
/** A navigation of the page read itself, which is not the user's. */
export function goOwn(hash: string): void {
  ownNav = true;
  try {
    go(hash);
  } finally {
    ownNav = false;
  }
}

export function go(hash: string): void {
  hash = cleanHash(hash);
  if (!ownNav) userNav?.(hash);
  asked = hash;
  endPreview();
  // Any other navigation wins over a click still waiting its turn.
  if (pending && pending.hash !== hash) dropPending();
  if (location.hash === hash) return;
  beforeGo?.(hash, !ownNav);
  lastGo = hash;
  location.hash = hash;
}

/*
 * The address we last sent Gmail to. Its hashchange comes a moment later
 * (~60ms live): by then the user may already have passed on to another
 * bundle with the arrow keys, and that bundle's preview must stay. Taken as
 * Gmail going somewhere by itself, it ended the preview: the header and rows
 * of the bundle left behind came back under the new highlight for ~200ms
 * (live 2026-12-17, ↓ then ↑ in the panel).
 */
let lastGo = '';
/** The address we last asked for, whatever Gmail did since. */
let asked = '';
/** Something of ours has asked for another list since (a '+' at the end is the same search again). */
export const askedElsewhere = (hash: string) => asked.replace(/\++$/, '') !== hash.replace(/\++$/, '');
/** This hashchange is the one our last go() caused (once). */
export function ownHashChange(h: string = location.hash): boolean {
  if (!lastGo || h !== lastGo) return false;
  lastGo = '';
  return true;
}

/*
 * Clicks in a row (QA 2026-12-13). Gmail runs every search it is sent, one
 * after the other: five quick clicks made the last bundle's mail come ~3s
 * later instead of ~0.5s. So while Gmail is still loading a list, a bundle
 * click doesn't send Gmail anywhere yet: the bundle shows at once (its
 * snapshot, its header, its place in the panel), and Gmail is sent there when
 * the list it is loading is in. Later clicks replace the waiting one.
 */
export interface NavHooks {
  /** Gmail is still loading the list it was last sent to. */
  loading: () => boolean;
  /** Show `key` (whose list is at `hash`) while Gmail is busy; false if it can't be shown. */
  hold: (key: string, hash: string) => boolean;
  /** Stop showing the held bundle; `going`: Gmail is sent to it now, its copy stays up for that. */
  release: (going?: boolean) => void;
}
let hooks: NavHooks | null = null;
type Waiting = { hash: string; key: string; via?: Waiting };
let pending: Waiting | null = null;
/*
 * e on a waiting bundle's copy: Gmail takes the email out once it has that
 * bundle's list. Another bundle clicked before that, and Gmail never went
 * there: the email the user saw go was back the next time (QA 2026-12-22,
 * Q223). Gmail goes there first (`via`), under the copy of the one clicked.
 */
let owes: ((key: string | null) => boolean) | null = null;
/** `fn(null)` is asked about the bundle Gmail is at itself. */
export function setOwes(fn: ((key: string | null) => boolean) | null) {
  owes = fn;
}
/** Something done on a copy is still to go to the list Gmail is at. */
export const owesHere = () => !!owes?.(null);

export function setNavHooks(h: NavHooks | null) {
  if (!h) dropPending();
  hooks = h;
}

function dropPending(going = false) {
  if (!pending) return;
  pending = null;
  hooks?.release(going);
}

/** A bundle the user picked that Gmail hasn't been sent to yet. */
export const pendingKey = () => pending?.key ?? null;

/*
 * After an Undo the bundle's list is searched again under the same address
 * with a '+' at its end (researchOnce). That is the bundle already on screen:
 * clicking it, or coming back to it in the panel, had Gmail search once more,
 * and a click on an email waited for that list (2026-12-22, Q183).
 */
const spelledHere = (hash: string) => (location.hash === hash + '+' ? location.hash : hash);

/** Go to a bundle the user picked: now, or as soon as Gmail has the list it is loading. */
export function goBundle(hash: string, key: string): void {
  hash = spelledHere(cleanHash(hash));
  picked = { key, hash };
  userNav?.(hash);
  // Back on the list under a label fill: its copy stays up until the fill is done.
  if (paused && previewing && previewHash === hash && location.hash === hash) return;
  endPreview(location.hash !== hash);
  if (pending?.hash === hash) return;
  const waited = pending?.via ?? pending;
  const via = waited && waited.key !== key && owes?.(waited.key) ? { hash: waited.hash, key: waited.key } : undefined;
  // The same with Gmail at that bundle already (z, e on the copy, another bundle at once): the e was lost (QA 2026-12-22, Q265).
  if (hooks && (via || (location.hash !== hash && (paused || hooks.loading() || owes?.(null))))) {
    dropPending();
    // Only when the bundle can be shown meanwhile: never a header over another bundle's rows.
    // (Something owed goes first all the same: with no copy of the bundle, two e's on the one before were lost, Q309.)
    if (hooks.hold(key, hash) || via || owes?.(null)) {
      pending = { hash, key, via };
      return;
    }
  }
  go(hash);
}

/*
 * Arrow keys in the panel (QA 2026-12-14). Gmail is sent to a bundle only
 * once the user stops on it (200ms), or every step would run a search. The
 * highlight moved at once, but the rows and header came with Gmail's list,
 * ~225ms later: each step was two ticks. Now each step shows its bundle at
 * once (its snapshot, its header), and Gmail follows when the user stops.
 */
/** The bundle the user went to last. */
let picked: { key: string; hash: string } | null = null;
export const pickedHere = () => (picked && picked.hash === location.hash ? picked.key : null);
let previewing = false;
let previewHash = '';
/** Show a bundle the user is passing over, without sending Gmail there. */
export function previewBundle(hash: string, key: string): void {
  hash = spelledHere(cleanHash(hash));
  if (!hooks) return;
  userNav?.(hash);
  dropPending();
  endPreview();
  // Its own list is on screen, unless a label fill has rows ticked under a copy.
  if (location.hash === hash && !paused) return;
  previewHash = hash;
  previewing = hooks.hold(key, hash);
}
/** Stop showing a passed-over bundle (Gmail went somewhere, or the user picked one). */
export function endPreview(going = false): void {
  if (!previewing) return;
  previewing = false;
  hooks?.release(going);
}

/*
 * A label fill (lib/keys/relabel) has Gmail's label menu open on ticked
 * rows for a moment, under a copy of the list. A bundle picked meanwhile
 * shows at once and waits its turn, as it does while Gmail loads: Gmail
 * goes there once the fill is done, never halfway through taking a label
 * off and putting it back.
 */
let paused = false;
export function pauseNav(on: boolean): void {
  paused = on;
  // Passed back over the bundle Gmail is on: its list takes over again.
  if (!on && previewing && previewHash === location.hash) endPreview();
}

/**
 * The bundle Gmail is on is searched again because its search changed
 * (includeMissed). Not in the way of a bundle clicked meanwhile: that click
 * was dropped, and what it still owed (`via`) with it.
 */
export function goAgain(key: string, hash: string): void {
  if (pending?.key === key) pending.hash = cleanHash(hash);
  else if (!pending) {
    again = { key, hash: cleanHash(hash), from: listHash() };
    go(hash);
  }
}
let again: { key: string; hash: string; from: string } | null = null;
/** The list on screen is this bundle's, searched again under another address (its mail added by subject is gone, so the bundle can be too). */
export const searchedAgain = (key: string) => again?.key === key && location.hash === again.hash;
/** The list at `was` (listHash) is still the one on screen, searched again or not. */
export const stillOnList = (was: string) => listHash() === was || (again?.from === was && location.hash === again.hash);

/**
 * An Undo brought emails back to the bundle Gmail is on, whose list must be
 * searched again for them, and what left its copy after that is still to go:
 * first there, then on to the bundle clicked meanwhile (Q265).
 */
export function goFirst(key: string, hash: string): boolean {
  if (!pending || pending.key === key || !owes?.(null)) return false;
  const on = pending;
  pending = null;
  go(hash);
  pending = on;
  return true;
}

/** The user went somewhere else themselves: a bundle waiting its turn no longer goes. */
export function cancelPending(): void {
  dropPending();
}

/** Gmail has the list it was loading: send it to the waiting bundle, if any. */
export function flushPending() {
  if (!pending || paused) return;
  const { hash, key, via } = pending;
  if (via) {
    const on = { hash, key };
    // Not dropped by go: the bundle on screen stays the one clicked.
    pending = null;
    go(via.hash);
    pending = on;
    return;
  }
  dropPending(true);
  go(hash);
}
