/**
 * Reading Gmail's page: where Gmail is, the rows of the list it has on
 * show, its count of the inbox, the email in its reader. Everything known
 * about Gmail's markup for reading is here, and nothing here changes the
 * page. Each fact was looked up on real Gmail (2026-12-23, five rounds):
 *
 * - Gmail's views are siblings in one container, and the one on show has
 *   role=main. A list's view is div.bGI: it holds the list's own toolbar,
 *   Gmail's count (span.Dj: three numbers in span.ts) and the table
 *   (table.F.zt > tbody > tr.zA). The first page of the inbox is kept when
 *   another view is on show; any other page's view is thrown away.
 * - A row carries both ids of its conversation on one span:
 *   data-thread-id ('#' and the id) and data-legacy-thread-id (the hex id
 *   Gmail's address takes).
 * - The reader (an email in full view) is a view that is not a list, with
 *   h2.hP carrying data-thread-perm-id and data-legacy-thread-id.
 *
 * And Gmail's own buttons, which the engine presses (lib/engine/press.ts):
 * finding them is reading too.
 */
import { CATEGORIES } from '../core/ops';
import type { Facts, ThreadId, Total } from '../core/types';
import { learnChip } from './chips';
import { KeptRows, type Row } from './keptRows';

export type { Row };

/** Gmail's count over a list: rows `from` to `to` are on the page, of `total` (null when Gmail does not say how many). */
export interface Pager {
  from: number;
  to: number;
  total: number | null;
}

export type Where =
  /** Gmail is not there yet, or is on its way from one view to the next. */
  | { at: 'none' }
  /** A page of the inbox (from 1) is on show. */
  | { at: 'list'; page: number; view: HTMLElement }
  /** An email is on show, in full view: one of the inbox, or one from elsewhere that was opened here. */
  | { at: 'reader'; id: ThreadId; view: HTMLElement }
  /** Something else of Gmail's: another list, a search, the settings. */
  | { at: 'away' }
  /** Somewhere this code sent it, behind our list, or on its way there or back (away.ts says which): nothing of it is the user's doing. */
  | { at: 'behind' };

/**
 * Gmail's address without the state it adds after a '?' (an attachment on
 * show, a draft). A tab opened with no address at all shows the inbox, and
 * Gmail leaves the address empty until someone goes somewhere (seen live,
 * 2026-12-24): no address is the inbox's.
 */
export const cleanHash = (hash: string): string => hash.replace(/^#/, '').replace(/\?.*$/, '') || 'inbox';

/** The address of a page of the inbox (from 1). */
export const pageHash = (page: number): string => (page <= 1 ? 'inbox' : `inbox/p${page}`);

/**
 * Gmail's address is one that our screen stands at: the inbox, an email of
 * it, or an email that is not in the inbox and was opened here, under
 * '#all/<id>'. `mine`: the step of the tab's history Gmail is on is one of
 * our own. At any other step that is an email the user reads in Gmail's own
 * list of all mail.
 */
export function isHome(hash: string, mine: boolean): boolean {
  const h = cleanHash(hash);
  return h === 'inbox' || h.startsWith('inbox/') || (mine && h.startsWith('all/'));
}

/** The page of the inbox (from 1) an address names. None when it names something else. */
export function pageOf(hash: string): number | null {
  const m = /^inbox(?:\/p(\d+))?$/.exec(cleanHash(hash));
  return m ? (m[1] ? Math.max(1, Number(m[1])) : 1) : null;
}

const ADDRESS = /[^\s()<>]+@[^\s()<>]+\.[a-z]{2,}/gi;

/**
 * The address of the account the page is signed in to: from Gmail's account
 * button ("Google Account: Name (address)", in other languages still with
 * the address), else from the tab's title ("Inbox (3) - address - Gmail";
 * with an email open the title starts with its subject, which can hold
 * other addresses, so the last one counts). None while neither says.
 */
export function accountOf(doc: Document): string | null {
  const button = doc.querySelector('a[aria-label^="Google Account"]') ?? doc.querySelector('header a[aria-label*="@"], a.gb_C[aria-label*="@"]');
  const found = (button?.getAttribute('aria-label') ?? '').match(ADDRESS) ?? doc.title.match(ADDRESS);
  return found?.length ? found[found.length - 1]!.toLowerCase() : null;
}

/** Which of the browser's signed-in accounts the page is on, as its address path says ("/mail/u/1/"): a name for the account while its address is not known. */
export function accountSlot(path: string): string {
  return 'u' + (/\/mail\/u\/(\d+)/.exec(path)?.[1] ?? '0');
}

/**
 * The id of our own list in Gmail's page (column.ts puts it there). What is
 * asked of the page at every key passes it over (`outside`), so nothing in it
 * may ever be a view, a window, a menu, a list of choices or a notice, Gmail's
 * or ours: ours stand right under body. (The rules of random use hold that:
 * lib/fakepage/screenRules.ts.)
 */
export const OUR_LIST = 'tidings-list';

interface Piece {
  el: Element;
  /** An element our list stands in: asked by itself, without what is in it. */
  alone: boolean;
}

/**
 * The page without our own list, piece by piece, in the page's order. Our list
 * holds a copy of a row for every conversation on screen and nothing of
 * Gmail's, and whatever was asked of the whole page went through all of it,
 * twelve times at every key: a fifth to a half of the page in real Gmail (live
 * 2026-12-30), nine tenths with 500 rows on screen (stand-in page).
 */
function* pieces(doc: Document): Generator<Piece> {
  const ours = doc.getElementById(OUR_LIST);
  if (!ours) {
    yield { el: doc.documentElement, alone: false };
    return;
  }
  const path: Element[] = [];
  for (let at: Element | null = ours; at; at = at.parentElement) path.unshift(at);
  // Down to our list: what it stands in, and what stands before it there.
  for (let i = 0; i + 1 < path.length; i++) {
    yield { el: path[i]!, alone: true };
    for (let el = path[i]!.firstElementChild; el && el !== path[i + 1]; el = el.nextElementSibling) yield { el, alone: false };
  }
  // And up again: what stands behind it.
  for (let i = path.length - 1; i > 0; i--) for (let el = path[i]!.nextElementSibling; el; el = el.nextElementSibling) yield { el, alone: false };
}

/** Everything on the page that is `what`, in the page's order, but for what is in our own list. For what is asked at every key and at every look. */
export function outside<E extends HTMLElement = HTMLElement>(doc: Document, what: string): E[] {
  const found: E[] = [];
  for (const { el, alone } of pieces(doc)) {
    if (el.matches(what)) found.push(el as E);
    if (!alone) found.push(...el.querySelectorAll<E>(what));
  }
  return found;
}

/** The first of them. */
export function firstOutside<E extends HTMLElement = HTMLElement>(doc: Document, what: string): E | null {
  for (const { el, alone } of pieces(doc)) {
    const found = el.matches(what) ? (el as E) : alone ? null : el.querySelector<E>(what);
    if (found) return found;
  }
  return null;
}

/** The view Gmail has on show. */
export const mainView = (doc: Document): HTMLElement | null => firstOutside(doc, 'div[role="main"]');

/** The view is a list of conversations. */
export const isList = (view: HTMLElement): boolean => view.classList.contains('bGI') || !!view.querySelector('table.F.zt');

/**
 * Where Gmail is, going by its address and the view it has on show
 * together. Gmail keeps the view it had on screen until the next one is
 * in, and a list does not say which list it is. So a list counts as the
 * one the address names only when it came on show under that address:
 * `first` is the address under which the view was first seen on show.
 * Until then Gmail is on its way. (`mine`: see isHome.)
 */
export function where(view: HTMLElement | null, hash: string, first: string | undefined, mine = false): Where {
  if (!isHome(hash, mine)) return { at: 'away' };
  if (!view) return { at: 'none' };
  const page = pageOf(hash);
  if (isList(view)) {
    if (page === null || first === undefined || pageOf(first) !== page) return { at: 'none' };
    return { at: 'list', page, view };
  }
  const head = view.querySelector('h2.hP[data-thread-perm-id]');
  const id = head?.getAttribute('data-thread-perm-id');
  if (page !== null || !id) return { at: 'none' };
  return { at: 'reader', id, view };
}

/** Gmail's own rows of a list, top to bottom. (An inbox in parts has a list for each, div.ae4: not of one that is not on show.) */
export const rowEls = (view: HTMLElement): HTMLElement[] => [...view.querySelectorAll<HTMLElement>('table.F.zt tr.zA')].filter((tr) => tr.closest<HTMLElement>('.ae4')?.style.display !== 'none');

/**
 * The part of the list of a search that has its rows on show. Gmail keeps
 * copies of the rows that are ticked there in the page, out of sight and
 * ticked (live 2026-12-25: two mails made six ticked rows). Where they stand
 * in the page was not written down. In the view itself they would be taken
 * for its rows: so the one table of it that is drawn is what counts. The
 * whole view, where that cannot be told.
 */
export function rowsOnShow(view: HTMLElement): HTMLElement {
  const tables = [...view.querySelectorAll<HTMLElement>('table.F.zt')];
  const drawn = tables.length > 1 ? tables.filter((t) => isDrawn(t, view)) : tables;
  return drawn.length === 1 ? drawn[0]! : view;
}

/** It takes room on the page, where the view it stands in does. (Gmail's column is out of sight as a whole behind our list, and that says nothing of what is in it.) */
const isDrawn = (el: HTMLElement, view: HTMLElement): boolean => inSight(el, view) && !(view.checkVisibility?.() && !el.checkVisibility());

/** A number as Gmail writes it: "1,234", "1 234". */
const number = (text: string | null | undefined): number | null => {
  const digits = (text ?? '').replace(/\D/g, '');
  return digits ? Number(digits) : null;
};

/** Gmail's count over the list. None when it shows none (an empty list). (With sections each has one, but for one with nothing in it: the first there is.) */
export function pagerOf(view: HTMLElement): Pager | null {
  // (By class alone, as in `emailIn`.)
  for (const count of view.getElementsByClassName('Dj')) {
    if (!count.matches('span')) continue;
    const [from, to, total] = [...count.querySelectorAll('.ts')].map((e) => number(e.textContent));
    if (from != null && to != null) return { from, to, total: total ?? null };
  }
  return null;
}

/** What Gmail writes in the place of the total over a list: a number, or a word where it does not count ("many"). */
export const totalSaid = (view: HTMLElement): string => view.querySelectorAll('span.Dj .ts')[2]?.textContent?.trim() ?? '';

/** How many conversations Gmail says there are, over a page of a list. Null: it says nothing of that (yet: its count comes a moment after the rows). */
export function countOver(view: HTMLElement): Total | null {
  const p = pagerOf(view);
  if (!p) return null;
  if (p.total !== null) return { of: p.total };
  const says = totalSaid(view);
  return says ? { says } : null;
}

/** Gmail's Refresh button over the list, when it is there to be pressed (it is not while rows are ticked). */
export function refreshButton(view: HTMLElement): HTMLElement | null {
  const b = view.querySelector<HTMLElement>('div.T-I[role="button"][act="20"]');
  if (!b) return null;
  const group = b.closest<HTMLElement>('.G-Ni');
  return group && group.style.display === 'none' ? null : b;
}

/**
 * Gmail's "Loading…" notice at the top of the page: body > div.vY. It is
 * always in the page, and hidden by its class nq. When it hides after
 * Refresh was pressed, the list is up to date (live 2026-12-23: in 21 of
 * 21 refreshes the rows had changed 0.08-0.2s before it hid). That it
 * shows says nothing: it often shows only after Gmail's server answered,
 * at times for less than a millisecond.
 */
export const loadingNotice = (doc: Document): HTMLElement | null => doc.querySelector<HTMLElement>('body > div.vY');

/** A value of the notice's class with which it is on show. */
export const showsLoading = (cls: string | null): boolean => cls !== null && !/(^|\s)nq(\s|$)/.test(cls);

/** What one of Gmail's own buttons does to a conversation. ('trash' is its Delete. Its "Delete forever", act 17, stands in its Trash view only and is known nowhere here: nothing ever presses it.) */
export type ButtonAct = 'archive' | 'trash' | 'read' | 'unread';

const ROW_BUTTON: Record<ButtonAct, string> = { archive: 'brq', trash: 'bru', read: 'brr', unread: 'SHFPQe' };

/**
 * A row's own button for `act`. Every row has its buttons always, on show
 * only under the mouse: ul.bqY > li.bqX, with brq Archive, bru Delete, brv
 * Snooze, and brr "Mark as read" on an unread row or SHFPQe "Mark as
 * unread" on a read one (never both: the button names the state it sets).
 * None when the row has no such button, or more than one.
 */
export function rowButton(tr: HTMLElement, act: ButtonAct): HTMLElement | null {
  const found = tr.querySelectorAll<HTMLElement>(`ul.bqY > li.bqX.${ROW_BUTTON[act]}`);
  return found.length === 1 ? found[0]! : null;
}

/**
 * A row of Gmail's list is ticked: it has class x7, and its box says so.
 * (Either is enough: a tick that shows in one of them only is still a
 * tick a button of the toolbar may go by.)
 */
export const isTicked = (tr: HTMLElement): boolean => tr.classList.contains('x7') || tickBox(tr)?.getAttribute('aria-checked') === 'true';

/** A row's tick box (td.oZ-x3 > div.oZ-jc.T-Jo). A plain click on it ticks the row, within the click, and unticks it (live 2026-12-24). */
export const tickBox = (tr: HTMLElement): HTMLElement | null => tr.querySelector<HTMLElement>('.oZ-jc[role="checkbox"]');

/**
 * A row's star, td.apU span.T-KT. What it is its class says at once: aXw is
 * "not starred", T-KT-Jp the plain yellow star, anything else one of the
 * other kinds. (Its label says so too, but up to 2.1s later: live
 * 2026-12-23.)
 */
export const starOf = (tr: HTMLElement): HTMLElement | null => tr.querySelector<HTMLElement>('td.apU span.T-KT');

/**
 * The stars in Gmail's reader, one in the head of each message that is
 * drawn there, first to last. It is of the same make as a row's, but for a
 * mark of its own (byM), and for one that is not on, which says nothing at all:
 * a plain T-KT, without the aXw a row has there (live 2026-12-26).
 */
export const headStars = (view: HTMLElement): HTMLElement[] => [...view.querySelectorAll<HTMLElement>('span.T-KT')];

/** There is a star, of whatever kind. (One that carries no mark at all, neither of "not starred" nor of a kind, is taken for none.) */
export const isOn = (star: Element): boolean => !star.classList.contains('aXw') && [...star.classList].some((c) => c !== 'T-KT');

/** Everything a row says in words: its text, and what its star is called (which follows the star itself late). */
export const wordsOf = (tr: HTMLElement): string => KeptRows.of(tr)?.words(tr, readWords) ?? readWords(tr);
const readWords = (tr: HTMLElement): string => `${tr.textContent ?? ''}\n${starOf(tr)?.getAttribute('aria-label') ?? ''}`;

/** The Snooze button of a row that this stands in: it opens a menu of Gmail's. */
export const snoozeAt = (el: Element): HTMLElement | null => el.closest<HTMLElement>('ul.bqY > li.bqX.brv');

/** That button of this row. */
export const snoozeOf = (row: Element | undefined): HTMLElement | null => row?.querySelector<HTMLElement>('ul.bqY > li.bqX.brv') ?? null;

/** Which of a row's own buttons this stands in. None: beside them, or in Snooze (`snoozeAt`), which is no change by itself. */
export function buttonAt(el: Element): ButtonAct | null {
  const li = el.closest('ul.bqY > li.bqX');
  const acts = Object.keys(ROW_BUTTON) as ButtonAct[];
  return (li && acts.find((act) => li.classList.contains(ROW_BUTTON[act]))) ?? null;
}

/**
 * The row Gmail's own cursor is on (class btb): the one Gmail's keys act on
 * while none is ticked. Gmail shows it only where its keys are turned on in
 * its settings (live 2026-12-12). None when no row has it, or more than one.
 */
export function cursorRow(view: HTMLElement): HTMLElement | null {
  const found = rowEls(view).filter((tr) => tr.classList.contains('btb'));
  return found.length === 1 ? found[0]! : null;
}

/** Gmail's cursor shows on this list. */
export const cursorShows = (view: HTMLElement): boolean => rowEls(view).some((tr) => tr.classList.contains('btb'));

/** What a button of the toolbar over a list does to its ticked rows. ('inbox' is its Move to Inbox: seen beside Archive over the list of a search, live 2026-12-25. Its number there is taken to be the reader's.) */
export type ListAct = ButtonAct | 'inbox';
const LIST_ACT: Record<ListAct, string> = { archive: '7', trash: '10', read: '1', unread: '2', inbox: '8' };

/**
 * The button for `act` in the toolbar over a list, which acts on every
 * ticked row of it at once. It stands in the list's own view, where
 * Refresh is (.G-Ni in .G-tF in .bzn in .Cq.aqL[gh=mtb] in .nH.aqK in
 * .G-atb[gh=tm]). With nothing ticked its group (.G-Ni) has display:none.
 * With rows ticked the groups are on show, and of "Mark as read" and "Mark
 * as unread" the one that does not apply is hidden by a display:none of
 * its own: "unread" is on show when every ticked row is read, else "read"
 * is. They change places 47-60ms after the ticks did; until then the one
 * for the ticks of before is on show, or, at the first tick after the
 * page was loaded, both are for some 25ms (live 2026-12-24). None when it
 * is not there to be pressed, or when there is more than one. (Toolbars with
 * the same buttons that are out of sight are in the page too, live
 * 2026-12-25: only one that is drawn in this very view counts.)
 */
export function listButton(view: HTMLElement, act: ListAct): HTMLElement | null {
  let found = [...view.querySelectorAll<HTMLElement>(`div.G-atb div.T-I[act="${LIST_ACT[act]}"]`)].filter((b) => inSight(b, view));
  if (found.length > 1) found = found.filter((b) => isDrawn(b, view));
  return found.length === 1 ? found[0]! : null;
}

/** A button of Gmail's says that it cannot be pressed now: a press would be lost (act/ready.ts). The class is the one its arrow to older mail has where there is none. */
export const isOff = (button: Element): boolean => button.getAttribute('aria-disabled') === 'true' || button.classList.contains('T-I-JE');

/** What a button of the reader's toolbar does to the email that is up. ('inbox' is its Move to Inbox: under '#all/<id>' it is always there, under '#inbox/<id>' never.) */
export type ReaderAct = Exclude<ButtonAct, 'read'> | 'inbox';

/** The numbers Gmail gives the buttons of its reader's toolbar. */
const READER_ACT: Record<ReaderAct, string> = { archive: '7', trash: '10', unread: '2', inbox: '8' };

/**
 * The button for `act` in the toolbar of Gmail's reader. That toolbar is
 * not in the reader's view: it stands over Gmail's views (div.aeH >
 * div.G-atb > div[gh=mtb]), with Back, Archive, Report spam, Delete, Mark
 * as unread and more, each in a group Gmail hides when it does not apply.
 * None when there is no such button on show, or more than one. (An email
 * that is up has no "Mark as read": Gmail marks it by itself.)
 */
export function readerButton(doc: Document, act: ReaderAct): HTMLElement | null {
  const found = [...doc.querySelectorAll<HTMLElement>(`div.aeH div[gh="mtb"] div.T-I[act="${READER_ACT[act]}"]`)].filter((b) => {
    for (let el: HTMLElement | null = b; el && !el.classList.contains('aeH'); el = el.parentElement) if (el.style.display === 'none') return false;
    return true;
  });
  return found.length === 1 ? found[0]! : null;
}

// ---- labels ----

/** A button of a toolbar is there to be pressed: nothing it stands in is hidden, up to `top`. */
const inSight = (b: HTMLElement, top: Element): boolean => {
  for (let el: HTMLElement | null = b; el && el !== top; el = el.parentElement) if (el.style.display === 'none') return false;
  return true;
};

/**
 * Gmail's Labels button in a toolbar: div.T-I.mw with the icon div.asb in
 * it, and no number. Its neighbour with the icon div.ase is Move to, which
 * looks much the same and takes the mail out of the inbox: a button with
 * that icon is never this one (live, 2026-12-24).
 */
const isLabels = (b: Element): boolean => b.matches('div.T-I.mw') && !!b.querySelector('div.asb') && !b.querySelector('div.ase');
/** The id of our still picture of an email (emailStill.ts). It has the reader's toolbar in it, as that was. */
export const STILL_ID = 'tidings-email-still';
/** Its id once another email is up behind it, for the moment until it is gone: nobody takes it for the one that is read any more (where that is scrolled to, what of it moves). */
export const LAST_ID = `${STILL_ID}-last`;
/** Either of them. */
export const STILLS = `[id^="${STILL_ID}"]`;
const labelsIn = (bar: Element, top: Element): HTMLElement | null => {
  const found = [...bar.querySelectorAll<HTMLElement>('div.T-I.mw')].filter((b) => isLabels(b) && inSight(b, top));
  return found.length === 1 ? found[0]! : null;
};

/**
 * Every Labels button on the page, in sight or not: each list has one in its toolbar, and the reader has one. (Not the one
 * in our picture of an email. Taken while the menu was open it went on saying so, and that was read as the user's doing.)
 */
export const labelButtons = (doc: Document): HTMLElement[] => [...(doc.getElementsByClassName('mw') as HTMLCollectionOf<HTMLElement>)].filter((b) => isLabels(b) && !b.closest(STILLS));

/** The Labels button this is part of. */
export function labelButtonAt(el: Element | null): HTMLElement | null {
  const b = el?.closest?.<HTMLElement>('div.T-I.mw');
  return b && isLabels(b) && !b.closest(STILLS) ? b : null;
}

/**
 * Gmail's toolbar over the list in this view. On a page of search results
 * hidden ones stand in the page beside it, with buttons of the same marks
 * (live, 2026-12-25): it is the one that is on show. Where none is, as
 * Gmail has put all of it away for a moment, the first.
 */
export function listToolbar(view: HTMLElement): HTMLElement | null {
  const all = [...view.querySelectorAll<HTMLElement>('div.G-atb')];
  return all.find((bar) => inSight(bar, view)) ?? all[0] ?? null;
}

/** Gmail's Labels button over a list, for all its ticked rows at once. On show only while a row is ticked. */
export function listLabels(view: HTMLElement): HTMLElement | null {
  const bar = listToolbar(view);
  return bar && labelsIn(bar, view);
}

/** Gmail's Labels button in the toolbar of its reader, for the email that is up. */
export function readerLabels(doc: Document): HTMLElement | null {
  const bar = doc.querySelector('div.aeH');
  return bar && labelsIn(bar, bar);
}

/** The subject of the email that is up in this view. */
export const subjectIn = (view: HTMLElement): string => text(view.querySelector('h2.hP'));

/** The email Gmail's reader has up in this view, whatever the address says. */
export const emailIn = (view: HTMLElement): ThreadId | null => heads(view).find((h) => h.matches('h2[data-thread-perm-id]'))?.getAttribute('data-thread-perm-id') || null;
/** (Asked for several times at each look, most of all over a list, where all of it is gone through for nothing. A list by class the browser keeps itself, until something came, went or got another class.) */
const heads = (view: HTMLElement): Element[] => [...view.getElementsByClassName('hP')];

/**
 * What the head of an email says of its conversation, in the chips beside
 * the subject (div.hN, the whole name in data-name): where it is, and which
 * labels it has. One that is in neither the inbox nor Trash (archived) has
 * no chip that says so. Under '#all/<id>' the chips are all that tells where
 * it is: the buttons are the same wherever that is (live, 2026-12-23). None
 * while no email is up in this view.
 */
export function headOf(view: HTMLElement): Pick<Facts, 'inbox' | 'trash' | 'labels'> | null {
  const head = view.querySelector('h2.hP[data-thread-perm-id]')?.parentElement;
  if (!head) return null;
  const doc = view.ownerDocument;
  const names = [...head.querySelectorAll('.hN[data-name]')].map((c) => c.getAttribute('data-name')!.trim());
  const has = (folder: string): boolean => names.includes(folder) || names.includes(folderName(doc, folder) ?? folder);
  const system = systemNames(doc);
  return { inbox: has('Inbox'), trash: has('Trash'), labels: [...new Set(names)].filter((n) => n && !system.has(n)) };
}

/**
 * Gmail's label menu, for a style sheet. It comes right under body, and is
 * kept there. Move to's menu has a filter box too, and is the user's own: it
 * is known by its class aX2, and by its items, which are of another make
 * (div.J-N). So what is meant here is a menu with a filter box that is not
 * Move to's: also one that has nothing in it yet.
 */
export const LABEL_MENU = 'body > div.J-M[role="menu"]:has(input.bqf):not(.aX2):not(:has(div.J-N))';

/** Gmail's menus with a filter box, up or not. (Looked for among the few things right under body, and not in the whole page: this is asked at every look.) */
const boxed = (doc: Document): HTMLElement[] => [...(doc.body?.children ?? [])].filter((m): m is HTMLElement => m.matches('div.J-M[role="menu"]') && !!filterBox(m as HTMLElement));

/** A menu of Gmail's stands on the page. Gmail takes them off with an inline display:none (live). One that stands need not be open: menu.ts. */
export const stands = (menu: HTMLElement): boolean => menu.isConnected && menu.style.display !== 'none';

/** The mark on a label menu that is put away (menu.ts): whether it stands or not, it is not in sight, and nobody has it open. */
export const AWAY = 'data-tidings-away';

/**
 * Gmail's label menus, up or not. There is one for the list, and in the
 * reader one for each email that was opened, all kept in the page once they
 * were opened. They are known by their Apply, which they have also while
 * that is hidden: Move to has none.
 */
export const labelMenus = (doc: Document): HTMLElement[] => boxed(doc).filter((m) => m.querySelector('div.J-LC[role="menuitemcheckbox"], div.J-JK[role="menuitem"]:not([act])'));

/** The label menu that is up. None that is put away. */
export const labelMenu = (doc: Document): HTMLElement | null => labelMenus(doc).find((m) => stands(m) && !m.hasAttribute(AWAY)) ?? null;

/**
 * Gmail's menu Move to, while the user has it open: with v, or with the
 * mouse. Gmail keeps one for the list and one for each email, like its label
 * menus, and one that stands need not be open: of several that stand it is
 * the one with the browser's focus in it.
 */
export const moveMenu = (doc: Document): HTMLElement | null => {
  const all = boxed(doc).filter((m) => stands(m) && (m.matches('.aX2') || !!m.querySelector('div.J-N')));
  return all.find((m) => m.contains(doc.activeElement)) ?? all[0] ?? null;
};

/**
 * What the button of a menu says of it: whether Gmail counts it as open. It
 * says so on the Labels button of the list and of the reader, and changes it
 * within the press (live, 2026-12-25). Null: it says nothing.
 */
export function menuSays(button: Element): 'open' | 'closed' | null {
  const says = button.getAttribute('aria-expanded');
  return says === 'true' ? 'open' : says === 'false' ? 'closed' : null;
}

/** The menu's filter box. */
export const filterBox = (menu: HTMLElement): HTMLInputElement | null => menu.querySelector<HTMLInputElement>('input.bqf');

/** The labels the menu shows, in Gmail's order. */
export const labelItems = (menu: HTMLElement): HTMLElement[] => [...menu.querySelectorAll<HTMLElement>('div.J-LC[role="menuitemcheckbox"][title]')];

/** The whole path of the label an item is for. */
export const itemLabel = (item: Element): string => item.getAttribute('title') ?? '';

/** The one item for exactly this label. None when there is none, or more than one. */
export function labelItem(menu: HTMLElement, label: string): HTMLElement | null {
  const found = labelItems(menu).filter((e) => itemLabel(e) === label);
  return found.length === 1 ? found[0]! : null;
}

/** Whether the conversations the menu is for have the label: all, none, or some of them. */
export function itemCheck(item: Element): 'on' | 'off' | 'some' {
  const a = item.getAttribute('aria-checked');
  return a === 'true' ? 'on' : a === 'mixed' ? 'some' : 'off';
}

/**
 * What the menu has under its line that is on show and has no number:
 * Apply, once it is needed. (Create new has 14, Manage labels 78. Apply is
 * not told by its word, which is in the language of the page.)
 */
export const unnumbered = (menu: HTMLElement): HTMLElement[] => [...menu.querySelectorAll<HTMLElement>('div.J-JK[role="menuitem"]:not([act])')].filter((e) => inSight(e, menu));

/** What Gmail has a button for over its list that no command of ours stands for. */
export type OwnAct = 'spam' | 'snooze' | 'tasks' | 'move' | 'more' | OtherAct;
/** One we know nothing of, by Gmail's number for it. */
export type OtherAct = `other:${string}`;
/** Its marks: Gmail's number for it (Report spam 9, Snooze 290, Add to Tasks 95: live over an email, 2026-12-16), or, where it has none, its icon (Move to) or its class (More). */
const OWN_ACT: Record<Exclude<OwnAct, OtherAct>, string> = { spam: '[act="9"]', snooze: '[act="290"]', tasks: '[act="95"]', move: ':has(div.ase)', more: '.nf' };

/** The button of Move to, over a list or over an email. */
export const MOVE_BUTTON = `div.G-atb div.T-I${OWN_ACT.move}`;

/** That button over a list, for all its ticked rows at once. None where it is not on show, or where more than one looks like it. (That a list's toolbar has the marks of the reader's is taken to be so.) */
export function gmailsButton(view: HTMLElement, act: OwnAct): HTMLElement | null {
  const marks = act in OWN_ACT ? OWN_ACT[act as keyof typeof OWN_ACT] : `[act="${act.slice('other:'.length)}"]`;
  let found = [...view.querySelectorAll<HTMLElement>(`div.G-atb div.T-I${marks}`)].filter((b) => inSight(b, view));
  // (Over the list of a search there are others out of sight, as for `listButton`.)
  if (found.length > 1) found = found.filter((b) => isDrawn(b, view));
  return found.length === 1 ? found[0]! : null;
}

/** Gmail's menus right under body, of whatever kind, open or not: once made they stay there (came.ts tells which of them is open). (Looked for among the few things there, as `boxed` does.) */
export const menusOf = (doc: Document): HTMLElement[] => [...(doc.body?.children ?? [])].filter((m): m is HTMLElement => m.matches('div[role="menu"]'));

/** Mute, in the menu under More: known by its icon (live 2026-12-18). */
export function muteItem(menu: HTMLElement): HTMLElement | null {
  const found = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter((item) => item.querySelector('.vObQUe') && item.getAttribute('aria-disabled') !== 'true');
  return found.length === 1 ? found[0]! : null;
}

/** "Add star" (true) or "Remove star" (false) in that menu, over an open email and for ticked rows: known by its icon. (Not by the number Gmail logs it under, which over an email is another one, and the same for both: live in 1.0.512.) Null: any other entry. */
export function starItem(item: Element): boolean | null {
  return item.querySelector('.PsK1ye') ? true : item.querySelector('.H9wCl') ? false : null;
}

/** "Remove star", where it applies. */
export function unstarItem(menu: HTMLElement): HTMLElement | null {
  const found = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter((item) => starItem(item) === false && !item.classList.contains('J-N-JE') && item.getAttribute('aria-hidden') !== 'true');
  return found.length === 1 ? found[0]! : null;
}

/** A dialog of Gmail's is up. */
export const dialogUp = (doc: Document): boolean => [...doc.querySelectorAll<HTMLElement>('body > div[role="dialog"], body > div[role="alertdialog"]')].some((d) => d.style.display !== 'none');

/** The mark on our own notice (notice.ts), a copy that stands beside Gmail's: whoever reads Gmail's notice passes it over. */
export const OUR_NOTICE = 'data-tidings-notice';

/**
 * Gmail's notice at the bottom of the page (div.b8.UC, role alert, in
 * body > div.tVu25, outside Gmail's column). While it is on show it has class bAp.
 * Never our own copy of it.
 */
export const notice = (doc: Document): HTMLElement | null => firstOutside(doc, `div.b8.UC.bAp:not([${OUR_NOTICE}])`);

/**
 * Gmail's Undo, as its notice offers it for the last thing Gmail was told:
 * span#link_undo in the notice. Each offer is an element of its own (live
 * 2026-12-22): the same element is the same offer, another one is another
 * offer. None when no notice with Undo is on show. Our own notice never
 * offers one.
 */
export function undoLink(doc: Document): HTMLElement | null {
  const link = doc.getElementById('link_undo');
  return link && link.closest(`div.b8.UC:not([${OUR_NOTICE}])`)?.classList.contains('bAp') ? link : null;
}

const FOLDERS: Record<string, string> = { Inbox: 'inbox', Starred: 'starred', Important: 'imp', Sent: 'sent', Drafts: 'drafts', Spam: 'spam', Trash: 'trash' };

/** The address of one of them, or of a category. */
const OWN_LINK = new RegExp(`#(${Object.values(FOLDERS).join('|')}|category/[a-z]+)$`);

/**
 * The names of Gmail's own folders and categories, which it writes on rows
 * the way it writes labels: in English, and as the sidebar's links name them
 * in the page's language (a.J-Ke, address ending in #inbox, #starred, ...,
 * #category/social). A category is no label: mail that has nothing else is
 * mail without a label, for Gmail too (has:nouserlabels).
 */
export function systemNames(doc: Document): Set<string> {
  const out = new Set([...Object.keys(FOLDERS), ...CATEGORIES]);
  // (By class alone, for the browser keeps such a list itself: this is asked at each look, of the whole page.)
  for (const link of doc.getElementsByClassName('J-Ke')) if (link.matches('a[href]') && OWN_LINK.test(link.getAttribute('href')!)) out.add(text(link));
  out.delete('');
  return out;
}

/** One of them in the page's language. None where the sidebar has no link to it. */
const folderName = (doc: Document, folder: string): string | null => doc.querySelector(`a.J-Ke[href$="#${FOLDERS[folder]}"]`)?.textContent?.trim() || null;

/** What Gmail writes on a row with a draft in it, where none was seen yet: its name for the drafts, and in English for one. */
export function draftWord(doc: Document): string {
  const name = folderName(doc, 'Drafts') ?? 'Drafts';
  return name === 'Drafts' ? 'Draft' : name;
}

const inboxNames = new WeakMap<Document, string>();

/** What the page calls the inbox, in its own language. (It stays the same while the page stands: looked up until it is found.) */
export function inboxName(doc: Document): string {
  const name = inboxNames.get(doc) ?? folderName(doc, 'Inbox');
  if (name) inboxNames.set(doc, name);
  return name ?? 'Inbox';
}

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').trim();

/**
 * What a row of the inbox says about its conversation. None when it is not
 * a conversation's row (it carries no ids).
 *
 * - unread: the row has class zE (read: yO).
 * - star: td.apU span.T-KT; aXw marks "not starred". Which star it is
 *   stands in the label, in quotes ('Starred with "red-bang"').
 * - labels: div.at[title], the title being the label's whole path; its
 *   colour is written on the chip itself.
 * - attachment: the paperclip, td.yf img.yE.
 * - importance: the marker's words (.pG[aria-label]). With Gmail's setting
 *   "Don't show markers" no row has one (live, 2026-12-25), and in another
 *   language its words are none we know: then the row does not say.
 */
export function readRow(tr: HTMLElement, system: ReadonlySet<string>): Row | null {
  const ids = tr.querySelector('[data-thread-id][data-legacy-thread-id]');
  const id = ids?.getAttribute('data-thread-id')?.replace(/^#/, '');
  const legacy = ids?.getAttribute('data-legacy-thread-id');
  if (!id || !legacy) return null;

  const star = starOf(tr);
  const starred = !!star && !star.classList.contains('aXw');
  const said = star?.getAttribute('aria-label') ?? star?.getAttribute('data-tooltip') ?? '';

  const labels: string[] = [];
  const labelColors: Record<string, string> = {};
  for (const chip of tr.querySelectorAll('.at[title]')) {
    const name = (chip.getAttribute('title') ?? '').trim();
    if (name) learnChip(chip, name, !system.has(name));
    if (!name || system.has(name) || labels.includes(name)) continue;
    labels.push(name);
    labelColors[name] = /background-color:\s*([^;]+)/.exec(chip.getAttribute('style') ?? '')?.[1]?.trim() ?? '';
  }

  const senders: string[] = [];
  for (const s of tr.querySelectorAll('.yW [email]')) {
    const name = (s.getAttribute('name') || s.textContent || '').trim();
    if (name && !senders.includes(name)) senders.push(name);
  }

  const marker = tr.querySelector('.pG[aria-label]')?.getAttribute('aria-label') ?? '';

  const facts: Facts = {
    id,
    inbox: true,
    unread: tr.classList.contains('zE'),
    starred,
    star: starred ? (/"([^"]+)"/.exec(said)?.[1] ?? null) : null,
    important: /not important/i.test(marker) ? false : /important/i.test(marker) ? true : null,
    attachment: !!tr.querySelector('td.yf img.yE'),
    labels,
    labelColors,
    senders,
    subject: text(tr.querySelector('.bog')),
  };
  return { id, legacy, facts, el: tr };
}

/** Who the mail of a row is from: the first name it shows, with its address. Empty when no address is there. */
export function senderIn(tr: Element): string {
  const s = tr.querySelector('[email]');
  return s ? `${s.getAttribute('name') ?? ''} <${s.getAttribute('email')}>`.trim() : '';
}

/** The short id a row carries: the one an address of Gmail's can be written with by hand. */
export const shortIn = (tr: Element): string | null => tr.querySelector('[data-legacy-thread-id]')?.getAttribute('data-legacy-thread-id') || null;

/** The rows of a list, read. (One in which nothing changed since is not read again: keptRows.ts.) A conversation is taken once, where it stands first. */
export function readRows(view: HTMLElement, system: ReadonlySet<string>): Row[] {
  const out: Row[] = [];
  const seen = new Set<ThreadId>();
  const read = (tr: HTMLElement): Row | null => readRow(tr, system);
  const all = rowEls(view);
  for (const row of KeptRows.of(view)?.rows(all, system, read) ?? all.map(read)) {
    if (!row || seen.has(row.id)) continue;
    seen.add(row.id);
    out.push(row);
  }
  return out;
}

/** The names one of Gmail's folders goes by on this page: in English, and in the page's language. */
const namesOf = (doc: Document, folder: 'Inbox' | 'Trash'): Set<string> => new Set([folder, folderName(doc, folder) ?? folder]);

/** Gmail's chip for mail in Trash has this name. */
export const isTrashName = (doc: Document, name: string): boolean => namesOf(doc, 'Trash').has(name);

/**
 * The rows of a search of Gmail's, read. They are made as the inbox's are,
 * and each says besides where its conversation is, in a chip of Gmail's own
 * like a label's: "Inbox", "Trash" (live 2026-12-23). One that says neither
 * is archived. But where the words ask for mail of the inbox alone
 * (`onlyInbox`), Gmail leaves the chip "Inbox" out on all of them (seen live):
 * then none has it, and all are in the inbox.
 */
export function readFound(view: HTMLElement, onlyInbox = false): Row[] {
  const doc = view.ownerDocument;
  const [inbox, trash] = [namesOf(doc, 'Inbox'), namesOf(doc, 'Trash')];
  const rows = readRows(view, systemNames(doc)).map((r) => {
    const chips = [...r.el.querySelectorAll('.at[title]')].map((c) => c.getAttribute('title')!.trim());
    return { ...r, facts: { ...r.facts, inbox: chips.some((c) => inbox.has(c)), trash: chips.some((c) => trash.has(c)) } };
  });
  if (!onlyInbox || rows.some((r) => r.facts.inbox)) return rows;
  return rows.map((r) => ({ ...r, facts: { ...r.facts, inbox: !r.facts.trash } }));
}
