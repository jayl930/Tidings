/**
 * "Sent" of a pinned bundle: every conversation with its label that the user
 * has written in, wherever it is but in Trash (screen 'sent:<path>', types.ts).
 *
 * - A search of Gmail's for the label among the sent mail goes by the single
 *   message: it leaves out a conversation whose label came with what the others
 *   wrote, and that is about half of them (live, 2026-12-31). The rows of all
 *   sent mail have the labels of the whole conversation. So both are read: the
 *   search for the label, which soon has something also of an old bundle, and the
 *   pages of all sent mail, of which those with the label are taken. These come first.
 * - What the search finds is among all sent mail, and in the same order. So the
 *   list is what the pages of sent mail read so far have of the label, and below
 *   that the rest of what the search found.
 * - The next page of either is read when the user comes near the end of what it
 *   gave. Of all sent mail a few are read in any case, for a label that is seldom
 *   written to, and with that it has to do until they go further down: the
 *   user's sent mail may be many years long.
 * - Which conversations the user has written in only these pages say. Mail of the
 *   bundle in the inbox is not on it before they do.
 * - A page that is read again speaks for its own part of the list, as in
 *   "View all" (allMail.ts).
 */
import { AHEAD, queryFor, type Asking } from './allMail';
import { under } from './bundleFirst';
import type { Mail } from './mail';
import type { PanelSettings } from './panel';
import type { FoundPage } from './port';
import { searchOf, sentOf, type Facts, type ListKey, type ThreadId, type Total, type ViewKey } from './types';

/** All sent mail. */
export const SENT_MAIL = searchOf('in:sent');
/** So many pages of all sent mail are read whatever they have of the label, and one more for each `AHEAD` rows the user goes down. */
export const PAGES = 3;

/** One of the two searches, as far as it was read. */
class Found {
  /** What its pages have shown since they are being read, in Gmail's order. */
  read: ThreadId[] = [];
  /** What stood below that the last time. */
  rest: ThreadId[] = [];
  /** The pages that were read. */
  pages = 0;
  end = false;
  private size = 0;
  /** The next page is this one at least: the one before had nothing new. */
  private least = 1;

  get all(): ThreadId[] {
    return [...this.read, ...this.rest];
  }

  /** It is read from the top again: what is known of it stands until then. */
  anew(): void {
    this.rest = this.all;
    this.read = [];
    this.pages = 0;
    this.least = 1;
    this.end = false;
  }

  /** The page that comes next: with three of the first one deleted, Gmail's second begins three further down. */
  next(stands: (id: ThreadId) => boolean): number {
    return this.pages ? Math.max(this.least, Math.floor(this.read.filter(stands).length / Math.max(1, this.size)) + 1) : 1;
  }

  /** Page `n` has these. `last`: it is the last one. Null: Gmail does not say. Returns what stood among them and is gone, each with what stood below it. */
  answered(n: number, ids: readonly ThreadId[], last: boolean | null): Map<ThreadId, ThreadId[]> {
    const had = new Set(this.read);
    const end = !ids.length || (last ?? (n > 1 && ids.length < this.size));
    const gone = new Map<ThreadId, ThreadId[]>();
    /** What is left of `list` below these rows. */
    const below = (list: readonly ThreadId[], rows: ReadonlySet<ThreadId>, all: boolean): ThreadId[] => {
      const to = all ? list.length : list.findLastIndex((id) => rows.has(id));
      return list.filter((id, i) => !rows.has(id) && (i > to || !gone.set(id, list.slice(i + 1))));
    };
    const rows = new Set(n === 1 ? ids : ids.filter((id) => !had.has(id)));
    if (n === 1) {
      this.size = ids.length;
      this.read = [...rows, ...below(this.read, rows, end)];
    } else this.read = [...this.read, ...rows];
    this.rest = below(this.rest, rows, end);
    this.least = [...rows].some((id) => !had.has(id)) ? 1 : n + 1;
    this.pages = Math.max(this.pages, n);
    this.end = end;
    return gone;
  }
}

export class SentMail {
  /** The screen that all of this is about: the one that is up, or was last. */
  private key: ViewKey | null = null;
  /** The search for the label. */
  private list: ListKey | null = null;
  private own = new Found();
  /** All sent mail, whatever its labels. */
  private sent = new Found();
  /** What a page asked for at `stamp` did not show any more, with what stood below it. It is on the list all the same where the user has changed it since: that the page could not show. */
  private gone = new Map<ThreadId, { below: ThreadId[]; stamp: number }>();
  private due: Asking | null = null;
  private asked: Asking | null = null;
  /** The search that was made last could not be made. */
  failed = false;

  constructor(
    private mail: Mail,
    private settings: () => PanelSettings,
  ) {}

  /** The user goes to a screen: where it is a "Sent", Gmail is asked for its first pages. */
  come(key: ViewKey): void {
    this.due = null;
    if (sentOf(key) === null) return;
    // (All sent mail is the same for every label.)
    if (key !== this.key) Object.assign(this, { key, list: null, own: new Found(), asked: null, failed: false });
    this.renew(true);
  }

  /** The first page is to be read again. `whole`: and the further ones after it, once the user is there. */
  renew(whole: boolean): void {
    const label = this.key === null ? null : sentOf(this.key);
    if (label === null) return;
    this.list = searchOf(`${queryFor(this.labels(label))} in:sent`);
    if (whole) this.own.anew(), this.sent.anew();
    // (All sent mail first: its rows stand above what the search for the label adds, and nothing in sight moves then.)
    this.due = { list: SENT_MAIL, page: 1 };
  }

  /** The labels a bundle is made of. */
  private labels(label: string): string[] {
    const settings = this.settings();
    return under(label, settings, () => [...settings.pinned, ...this.mail.all().flatMap((id) => this.mail.shown(id)!.labels)]);
  }

  // ---- what is on it ----

  /** The rows, newest first. */
  rows(key: ViewKey): ThreadId[] {
    if (key !== this.key) return [];
    const on = new Set(this.mail.list(key));
    const rows = [...new Set([...this.sent.read, ...this.sent.rest, ...this.own.all])].filter((id) => on.has(id));
    // (Brought back by the user, it goes where it was.)
    for (const [id, { below, stamp }] of [...this.gone].reverse()) {
      if (!on.has(id) || rows.includes(id) || !this.mail.touched(id, stamp)) continue;
      const next = below.find((x) => rows.includes(x));
      rows.splice(next === undefined ? rows.length : rows.indexOf(next), 0, id);
    }
    return rows;
  }

  /** The number over the list. Gmail has none for it: "many", until all of it was read. Null: nothing was yet. */
  count(): Total | null {
    if (this.key === null || (!this.own.pages && !this.sent.pages)) return null;
    return this.sent.end ? { of: this.rows(this.key).length } : { says: 'many' };
  }

  // ---- what Gmail is asked ----

  /** What is to be read with the user on the row `i` (from 0). Null: nothing. */
  private needs(i: number): Asking | null {
    const { key, own, sent, list } = this;
    if (key === null || list === null) return null;
    if (!sent.pages) return { list: SENT_MAIL, page: 1 };
    // (With all of it read there is nothing the other search could add.)
    if (sent.end) return null;
    if (!own.pages) return { list, page: 1 };
    const rows = this.rows(key);
    const of = new Set(sent.read);
    const reach = rows.findLastIndex((id) => of.has(id));
    const stands = (id: ThreadId): boolean => !this.mail.shown(id)?.trash;
    if (i >= reach - AHEAD && sent.pages < PAGES + Math.floor(Math.max(0, i) / AHEAD)) return { list: SENT_MAIL, page: sent.next(stands) };
    if (!own.end && i >= rows.length - 1 - AHEAD) return { list, page: own.next((id) => rows.includes(id)) };
    return null;
  }

  /** The user has come down to the row `i` of the list. True: a page is asked for. (Not after a search that could not be made: AllMail.down.) */
  down(i: number): boolean {
    if (this.due || this.asked || this.failed) return false;
    this.due = this.needs(i);
    return this.due !== null;
  }

  /** The row at the end of the list. */
  private get last(): number {
    return this.key === null ? -1 : this.rows(this.key).length - 1;
  }

  /** There is more of it to read below the last row. */
  get more(): boolean {
    return this.due !== null || this.asked !== null || (!this.failed && this.needs(this.last) !== null);
  }

  /** What comes below the last row is wanted now, however the last search went. False: nothing does. */
  want(): boolean {
    if (!this.asked) this.due ??= this.needs(this.last);
    return this.due !== null || this.asked !== null;
  }

  /** What is due to be asked for. */
  next(): Asking | null {
    return this.due;
  }

  /** It goes to Gmail now. */
  goes(what: Asking): void {
    this.asked = what;
    this.due = null;
    this.failed = false;
  }

  /** It was cut short: it is due again, if it is still wanted. */
  again(list: ListKey): void {
    if (this.asked?.list === list) this.due ??= this.asked;
    this.asked = null;
  }

  /** For whoever puts the rows of a page in order: the row they come after. */
  after(list: ListKey, page: FoundPage): ThreadId | null {
    return (page.n > 1 && this.of(list)?.read.at(-1)) || null;
  }

  private of(list: ListKey): Found | null {
    return list === SENT_MAIL ? this.sent : list === this.list ? this.own : null;
  }

  /** The answer. The mail in it is known already (Mail.observe). */
  answered(list: ListKey, stamp: number, rows: readonly Facts[], complete: boolean, page: FoundPage): void {
    const found = this.of(list);
    if (!found || this.asked?.list !== list) return;
    this.asked = null;
    this.failed = !rows.length && !complete;
    if (this.failed) return;
    const ids = rows.map((f) => f.id);
    for (const id of ids) this.gone.delete(id);
    for (const [id, below] of found.answered(page.n, ids, page.total === null ? null : page.to >= page.total)) {
      this.gone.set(id, { below, stamp });
      // (Not in one of the two any more is in neither: the one is part of the other.)
      if (found === this.sent) this.own.read = this.own.read.filter((x) => x !== id), (this.own.rest = this.own.rest.filter((x) => x !== id));
    }
  }
}
