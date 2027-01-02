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
 *   gave, and the search for the label goes first: each of its rows is one for the
 *   list. A page of all sent mail may have none. It is read on, page after page, as
 *   long as the user is at the end of the list, until there is no more of it: in
 *   the moments in which they touch nothing (runner.ts), for Gmail is slow to
 *   answer a key while it loads a page.
 * - All sent mail is the same for every label. So what was read of it stays as the
 *   user goes from one to the other, and only its first page is read again, and the
 *   search for the label. A Refresh reads all of it again. In both ways the old rows
 *   stand until the new first page is in.
 * - Which conversations the user has written in only these pages say. Mail of the
 *   bundle in the inbox is not on it before they do.
 * - A page that is read again speaks for its own part of the list, as in
 *   "View all" (allMail.ts).
 */
import { AHEAD, queryOf, type Asking } from './allMail';
import { Kept } from './kept';
import type { Mail } from './mail';
import type { PanelSettings } from './panel';
import type { FoundPage } from './port';
import { searchOf, sentOf, type Facts, type ListKey, type ThreadId, type Total, type ViewKey } from './types';

/** All sent mail. */
export const SENT_MAIL = searchOf('in:sent');

/** What a page does not show any more: where it stood, in the list as it was. */
type Gone = Map<ThreadId, { list: readonly ThreadId[]; at: number }>;

/** One of the two searches, as far as it was read. */
class Found {
  /** What its pages have shown since they are being read, in Gmail's order. */
  read: ThreadId[] = [];
  /** What stood below that the last time. */
  rest: ThreadId[] = [];
  /** With the next first page what was read so far counts as not read. */
  afresh = true;
  end = false;
  private size = 0;
  /** The next page is this one at least: the one before had nothing new. */
  private least = 1;

  /** The page that comes next: with three of the first one deleted, Gmail's second begins three further down. */
  next(stands: (id: ThreadId) => boolean): number {
    return Math.max(this.least, Math.floor(this.read.filter(stands).length / Math.max(1, this.size)) + 1);
  }

  /** Page `n` has these. `last`: it is the last one. Null: Gmail does not say. Returns what stood among them and is gone. */
  answered(n: number, ids: readonly ThreadId[], last: boolean | null): Gone {
    if (n === 1 && this.afresh) {
      this.rest = [...this.read, ...this.rest];
      this.read = [];
      this.afresh = this.end = false;
    }
    const had = new Set(this.read);
    const ends = !ids.length || (last ?? (n > 1 && ids.length < this.size));
    const gone: Gone = new Map();
    /** What is left of `list` below these rows. */
    const below = (list: readonly ThreadId[], rows: ReadonlySet<ThreadId>): ThreadId[] => {
      const to = ends ? list.length : list.findLastIndex((id) => rows.has(id));
      return list.filter((id, at) => !rows.has(id) && (at > to || !gone.set(id, { list, at })));
    };
    const rows = new Set(n === 1 ? ids : ids.filter((id) => !had.has(id)));
    if (n === 1) {
      this.size = ids.length;
      this.read = [...rows, ...below(this.read, rows)];
    } else this.read = [...this.read, ...rows];
    this.rest = below(this.rest, rows);
    this.least = [...rows].some((id) => !had.has(id)) ? 1 : n + 1;
    // (The first page alone, read again, takes nothing back of what was read below it.)
    this.end = ends || (n === 1 && this.end);
    return gone;
  }
}

export class SentMail {
  /** The screen that all of this is about: the one that is up, or was last. */
  private key: ViewKey | null = null;
  /** The search for the label, as it was last asked for. */
  private list: ListKey | null = null;
  private own = new Found();
  /** All sent mail, whatever its labels. */
  private sent = new Found();
  /** What a page asked for at `stamp` did not show any more, with what stood below it. It is on the list all the same where the user has changed it since: that the page could not show. */
  private gone = new Map<ThreadId, { list: readonly ThreadId[]; at: number; stamp: number }>();
  private due: Asking | null = null;
  private asked: Asking | null = null;
  /** The search that was made last could not be made. */
  failed = false;
  /** Raised as the user comes to another screen, and by each answer: `own`, `sent` and `gone` change with nothing else. */
  private turn = 0;
  private line = new Kept<readonly ThreadId[]>();
  private reached = new Kept<number>();

  constructor(
    private mail: Mail,
    private settings: () => PanelSettings,
  ) {}

  /** The user goes to a screen: where it is a "Sent", Gmail is asked for its first pages. */
  come(key: ViewKey): void {
    this.due = null;
    if (sentOf(key) === null) return;
    if (key !== this.key) Object.assign(this, { key, list: null, own: new Found(), failed: false }), this.turn++;
    this.own.afresh = true;
    this.renew(false);
  }

  /** The first page is to be read again. `whole`: and the further ones after it, once the user is there. */
  renew(whole: boolean): void {
    if (whole) this.own.afresh = this.sent.afresh = true;
    // (All sent mail first: its rows stand above what the search for the label adds, and nothing in sight moves then.)
    this.due = { list: SENT_MAIL, page: 1 };
  }

  // ---- what is on it ----

  /** The rows, newest first. */
  rows(key: ViewKey): readonly ThreadId[] {
    if (key !== this.key) return [];
    const list = this.mail.list(key);
    return this.line.of([list, this.mail.rev, this.turn], () => this.among(new Set(list)));
  }

  /** The same, of the mail that has the label. */
  private among(on: ReadonlySet<ThreadId>): ThreadId[] {
    const rows = new Set([...this.sent.read, ...this.sent.rest, ...this.own.read, ...this.own.rest].filter((id) => on.has(id)));
    const out = [...rows];
    // (Brought back by the user, it goes where it was.)
    for (const [id, { list, at, stamp }] of [...this.gone].reverse()) {
      if (!on.has(id) || rows.has(id) || !this.mail.touched(id, stamp)) continue;
      const next = list.find((x, i) => i > at && rows.has(x));
      out.splice(next === undefined ? out.length : out.indexOf(next), 0, id);
      rows.add(id);
    }
    return out;
  }

  /** The number over the list. Gmail has none for it: "many", until all of it was read. Null: nothing was yet. */
  count(): Total | null {
    const of = this.key === null ? 0 : this.rows(this.key).length;
    if (!of && this.sent.afresh) return null;
    return this.sent.end ? { of } : { says: 'many' };
  }

  // ---- what Gmail is asked ----

  /** What is to be read with the user on the row `i` (from 0). Null: nothing. */
  private needs(i: number): Asking | null {
    const { key, own, sent } = this;
    const label = key === null ? null : sentOf(key);
    if (key === null || label === null) return null;
    if (sent.afresh) return { list: SENT_MAIL, page: 1 };
    // (With all of it read there is nothing the other search could add.)
    if (sent.end) return null;
    // (By the labels that are known of now: the rows that came in may have told of more.)
    const list = searchOf(`${queryOf(label, this.settings(), this.mail)} in:sent`);
    if (own.afresh || list !== this.list) return { list, page: 1 };
    const rows = this.rows(key);
    const reach = this.reached.of([rows, this.turn], () => {
      const of = new Set(sent.read);
      return rows.findLastIndex((id) => of.has(id));
    });
    if (!own.end && reach < rows.length - 1 && i >= rows.length - 1 - AHEAD) {
      const on = new Set(rows);
      return { list, page: own.next((id) => on.has(id)) };
    }
    return i >= reach - AHEAD ? { list: SENT_MAIL, page: sent.next((id) => !this.mail.shown(id)?.trash) } : null;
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
    if (what.list !== SENT_MAIL && what.list !== this.list) this.list = what.list, (this.own.afresh = true);
    this.due = null;
    this.failed = false;
  }

  /** It was cut short: it is due again, if it is still wanted. */
  again(list: ListKey): void {
    if (this.asked?.list !== list) return;
    if (this.of(list)) this.due ??= this.asked;
    this.asked = null;
  }

  /** For whoever puts the rows of a page in order: the row they come after. (Of all sent mail only what has a label is known: Core.loaded.) */
  after(list: ListKey, page: FoundPage): ThreadId | null {
    return (page.n > 1 && this.of(list)?.read.findLast((id) => this.mail.has(id))) || null;
  }

  private of(list: ListKey): Found | null {
    return list === SENT_MAIL ? this.sent : list === this.list ? this.own : null;
  }

  /** The answer. The mail in it is known already (Mail.observe). */
  answered(list: ListKey, stamp: number, rows: readonly Facts[], complete: boolean, page: FoundPage): void {
    if (this.asked?.list !== list) return;
    this.asked = null;
    const found = this.of(list);
    if (!found) return;
    this.failed = !rows.length && !complete;
    if (this.failed) return;
    this.turn++;
    const ids = rows.map((f) => f.id);
    for (const id of ids) this.gone.delete(id);
    const gone = found.answered(page.n, ids, page.total === null ? null : page.to >= page.total);
    for (const [id, was] of gone) this.gone.set(id, { ...was, stamp });
    // (Not in one of the two any more is in neither: the one is part of the other.)
    if (found === this.sent && gone.size) for (const part of ['read', 'rest'] as const) this.own[part] = this.own[part].filter((id) => !gone.has(id));
  }
}
