/**
 * "View all" of a pinned bundle: every conversation with its label, wherever
 * it is but in Trash and Spam (screen 'all:<path>', types.ts). What is on it
 * and in what order, and what Gmail has to be asked for it.
 *
 * - The inbox tells of its own mail alone. The rest a search of Gmail's for
 *   the label tells, page after page as Gmail has them: the first one when
 *   the screen comes up, each further one when the user comes near the end
 *   of what is there, and none before that. A label can have thousands.
 * - Until the first page is in, what is known shows: the bundle's mail in the
 *   inbox at first, and what was there the last time when the user comes back
 *   to the same label. Mail of the inbox that the pages read so far do not
 *   reach stands below them, and what lies between comes in as they are read.
 * - A conversation in it is the same one as in the inbox, in a bundle and on
 *   Home: a change made here shows there, and the other way round. What was
 *   on this screen stays when it is archived. It goes when its label is taken
 *   off or when it is deleted, and is back on undo.
 * - A page that is read again (a refresh, the tab looked at again) speaks for
 *   its own part of the list. What stood between its rows and is not on it
 *   any more is gone, unless the user has changed it since: that the search
 *   could not show (`joins`). So is what stood between it and the page it
 *   comes right after, and what stood below the last page. What stood
 *   where goes by those pages themselves (`listed`). The order the mail has
 *   (Mail.all) is a guess for what is outside the inbox, and each search
 *   moves it: the one for Home put mail of the first page below the last row
 *   of that, and the second page took it for gone while Gmail had it.
 * - The rows stand in the order of those pages too (`inOrder`), and do not
 *   move as Home is read. What the inbox has shown at another place since
 *   (it got a new message), or what no page has shown, goes in between by
 *   its place in the inbox: that Gmail's own lists tell.
 * - When the user comes to the screen or presses Refresh, the pages after the
 *   first are read again too as they go down: mail can have got the label
 *   somewhere in the middle. While it only stands on screen (the tab looked
 *   at again) the first page has to do: a user far down would have one page
 *   after the other read each time.
 * - Which page comes next goes by how many conversations Gmail still has of
 *   those we have seen, not by how many pages were read: with three of the
 *   first page deleted, Gmail's second page begins three further down.
 * - How many there are Gmail says, over each page. What left the list or
 *   joined it since is taken off that or added to it. At the end of the list
 *   the rows are counted.
 */
import type { Grouping } from './bundles';
import { Kept } from './kept';
import type { Mail } from './mail';
import { mergeOrder } from './order';
import { spelled } from './home';
import type { PanelSettings } from './panel';
import type { FoundPage } from './port';
import { allOf, searchOf, type Facts, type ListKey, type ThreadId, type ViewKey, type Total } from './types';

/** The next page is asked for when the user has come so near to the last row Gmail's pages have shown. */
export const AHEAD = 15;

/** A page of a search, as it is asked for. */
export interface Asking {
  list: ListKey;
  page: number;
}

/** A label in the words of Gmail's search, as Gmail writes them itself. One with no letter and no digit has only its name. */
const wordFor = (label: string): string => 'label:' + (spelled(label) || `"${label}"`);

/** The search for all mail of these labels. */
export const queryFor = (labels: readonly string[]): string => (labels.length === 1 ? wordFor(labels[0]!) : `(${labels.map(wordFor).join(' OR ')})`);

/** The labels a bundle is made of: where it is one for a top-level label, those below it too, for a search for a label finds nothing of them. `labels`: all that are known of. */
export function under(label: string, { nested, hidden }: Grouping, labels: () => readonly string[]): string[] {
  if (nested !== 'parent') return [label];
  return [label, ...[...new Set(labels())].filter((l) => l.startsWith(label + '/') && !hidden.includes(l)).sort()];
}

/** The search for all mail of a bundle, by the labels that are known of now. */
export const queryOf = (label: string, settings: PanelSettings, mail: Mail): string =>
  queryFor(under(label, settings, () => [...settings.pinned, ...mail.labels()]));

/** What stands above everything that a page can show. */
const TOP = '';

/** Rows that others are put in between. */
class Line {
  private up = new Map<ThreadId | null, ThreadId | null>();
  private down = new Map<ThreadId | null, ThreadId | null>();

  constructor(rows: readonly ThreadId[]) {
    for (const id of rows) this.put(id, null);
  }

  /** The one above `id` (of null: the last one). Null: there is none. */
  above(id: ThreadId | null): ThreadId | null {
    return this.up.get(id) ?? null;
  }

  /** Just above `before`, or, with none, at the end. */
  put(id: ThreadId, before: ThreadId | null): void {
    const up = this.above(before);
    this.up.set(id, up).set(before, id);
    this.down.set(up, id).set(id, before);
  }

  all(): ThreadId[] {
    const out: ThreadId[] = [];
    for (let id = this.down.get(null) ?? null; id !== null; id = this.down.get(id) ?? null) out.push(id);
    return out;
  }
}

export class AllMail {
  /** The screen that all of this is about: the one that is up, or was last. */
  private key: ViewKey | null = null;
  /** Its search, as it was last asked for. */
  private list: ListKey | null = null;
  /** The conversations that are on it, as long as they belong there. */
  private here = new Set<ThreadId>();
  /** Those among them that Gmail's pages have shown, and that its number speaks of. */
  private counted = new Set<ThreadId>();
  /** What Gmail's pages have shown, in the order it has there. (Also of an earlier reading, until the pages are there again.) */
  private listed: ThreadId[] = [];
  /** The page that was read last. */
  private page = 0;
  private total: Total | null = null;
  /** When the page was asked for that showed each of them last. */
  private listedAt = new Map<ThreadId, number>();
  /** When the last answer was asked for: what Gmail was told after that, it does not show. */
  private stamp = 0;
  /** The same of the first page. */
  private topAt = 0;
  /** How many rows Gmail has on a page. */
  private size = 0;
  /** The next page is this one at least: the one before had nothing new. */
  private least = 1;
  /** Gmail has no more than was read. */
  private end = false;
  /** What is to be asked for: the first page, or the one that comes next. */
  private due: 'anew' | 'on' | null = null;
  /** With the next first page, what the further ones showed counts as not read. */
  private afresh = false;
  /** What is with Gmail. */
  private asked: 'anew' | 'on' | null = null;
  /** The search that was made last could not be made. */
  failed = false;
  /** Raised as the user comes to another screen, and by each answer: what the rows go by changes with nothing else of the above. */
  private turn = 0;
  private ours = new Kept<readonly ThreadId[]>();
  private number = new Kept<Total | null>();
  /** The rows as they stood at the last look. */
  private looked: readonly ThreadId[] | null = null;

  constructor(
    private mail: Mail,
    private settings: () => PanelSettings,
  ) {}

  /** The user goes to a screen: where it is a "View all", Gmail is asked for its first page. */
  come(key: ViewKey): void {
    this.due = null;
    if (allOf(key) === null) return;
    if (key !== this.key) {
      Object.assign(this, { key, list: null, listed: [], page: 0, total: null, stamp: this.mail.now(), size: 0, least: 1, end: false, asked: null, failed: false });
      this.here.clear();
      this.counted.clear();
      this.listedAt.clear();
      this.turn++;
    }
    this.renew(true);
  }

  /** The first page is to be read again. `whole`: and the further ones after it, once the user is there. */
  renew(whole: boolean): void {
    this.due = 'anew';
    this.afresh ||= whole;
  }

  // ---- what is on it ----

  /** On the list though no page has shown it: mail that is known to be in the inbox, and what the user has just given the label or brought back. */
  private joins(id: ThreadId): boolean {
    return !!this.mail.shown(id)?.inbox || this.mail.touched(id, this.stamp);
  }

  /** The rows, newest first. */
  rows(key: ViewKey): readonly ThreadId[] {
    const list = this.mail.list(key);
    if (key !== this.key) return list.filter((id) => this.joins(id));
    return this.ours.of([list, this.mail.rev, this.turn], () => this.inOrder(list.filter((id) => this.here.has(id) || this.joins(id))));
  }

  /**
   * These rows, which come in the order the mail has, as Gmail's pages have
   * them. The others go in by the mail of the inbox next to them: above it,
   * and above what is archived there, for they are newer, or as good as.
   * Mail of the inbox with none of the pages' below it is older than they
   * reach, and stands at the end. (Unless they have shown it before, or the
   * user has just changed it: it is where it was, as what is archived.)
   */
  private inOrder(rows: readonly ThreadId[]): ThreadId[] {
    const on = new Set(rows);
    const own = new Set(this.listed.filter((id) => on.has(id) && !this.mail.roseSince(id, this.listedAt.get(id) ?? 0)));
    const inbox = (id: ThreadId): boolean => !!this.mail.shown(id)?.inbox;
    const older: ThreadId[] = [];
    /** The rows as they are to stand, each with its neighbours. (A list would be gone through once for each that goes in.) */
    const line = new Line([...own]);
    // (From the last one up: what is below each is known then.)
    let below: ThreadId | undefined;
    let next: ThreadId | undefined;
    for (const id of rows.slice().reverse()) {
      if (!own.has(id)) {
        const rose = inbox(id) && (below !== undefined || this.mail.roseSince(id, this.topAt));
        if (inbox(id) && !rose && !this.listedAt.has(id) && !this.mail.touched(id, this.topAt)) {
          older.push(id);
          continue;
        }
        let before = (rose ? below : next) ?? null;
        if (rose) for (let up = line.above(before); up !== null && own.has(up) && !inbox(up); up = line.above(before)) before = up;
        line.put(id, before);
      }
      if (inbox(id)) below = id;
      next = id;
    }
    return [...line.all(), ...older.reverse()];
  }

  /** After every change. What joined the screen `key` stays on it from then on. */
  look(key: ViewKey): void {
    if (key !== this.key) return void (this.due = null);
    const rows = this.rows(key);
    if (rows === this.looked) return;
    this.looked = rows;
    for (const id of rows) this.here.add(id);
  }

  /** The number over the list. Null: Gmail has not said it yet. */
  count(): Total | null {
    const { key, total } = this;
    if (key === null || !total) return null;
    const rows = this.rows(key);
    if (this.end) return { of: rows.length };
    if (!('of' in total)) return total;
    return this.number.of([rows, this.turn], () => {
      const on = new Set(rows);
      const gone = [...this.counted].filter((id) => !on.has(id)).length;
      const joined = rows.slice(0, this.reach(rows) + 1).filter((id) => !this.counted.has(id)).length;
      return { of: Math.max(rows.length, total.of - gone + joined) };
    });
  }

  /** The place among the rows of the last one that Gmail's pages have shown. -1: none is there. */
  private reach(rows: readonly ThreadId[]): number {
    return rows.reduce((to, id, i) => (this.counted.has(id) ? i : to), -1);
  }

  // ---- what Gmail is asked ----

  /**
   * The user has come down to the row `i` of the list (from 0). True: the
   * next page is asked for. Not after a search that could not be made: this
   * is called after every answer, and with the user in Gmail's search box
   * each search is refused in the same moment. Asked again right away, that
   * went on for ever and the page stood still. (It is made again after a
   * while: lib/screen/further.ts.)
   */
  down(i: number): boolean {
    if (this.key === null || !this.total || this.end || this.due || this.asked || this.failed) return false;
    if (i < this.reach(this.rows(this.key)) - AHEAD) return false;
    this.due = 'on';
    return true;
  }

  /** There is more of it than was read, as far as is known. (After a search that could not be made: once it is asked for again.) */
  get more(): boolean {
    return this.key !== null && !this.end && (!this.failed || this.due !== null);
  }

  /** What comes below the last row is wanted now, however the last search went. False: nothing does. */
  want(): boolean {
    if (this.key === null || this.end) return false;
    if (!this.asked) this.due ??= this.total ? 'on' : 'anew';
    return true;
  }

  /** What is due to be asked for. */
  next(): Asking | null {
    const label = this.key === null ? null : allOf(this.key);
    if (!this.due || label === null) return null;
    if (this.due === 'anew' || this.list === null) return { list: searchOf(queryOf(label, this.settings(), this.mail)), page: 1 };
    const on = new Set(this.rows(this.key!));
    const still = [...this.counted].filter((id) => on.has(id)).length;
    return { list: this.list, page: Math.max(this.least, Math.floor(still / this.size) + 1) };
  }

  /** It goes to Gmail now. */
  goes({ list }: Asking): void {
    this.asked = this.due;
    this.due = null;
    this.list = list;
    this.failed = false;
  }

  /** It was cut short: it is due again, if it is still wanted. */
  again(list: ListKey): void {
    if (list === this.list) this.due ??= this.asked;
    this.asked = null;
  }

  /** For whoever puts the rows of a page in order: the row they come after. */
  after(list: ListKey, page: FoundPage): ThreadId | null {
    return (list === this.list && page.n > 1 && this.listed[this.read() - 1]) || null;
  }

  /** How many places of `listed` the pages read so far take up: the next one goes on below them. */
  private read(): number {
    return this.listed.findLastIndex((id) => this.counted.has(id)) + 1;
  }

  /** The answer. The mail in it is known already (Mail.observe). */
  answered(list: ListKey, stamp: number, rows: readonly Facts[], complete: boolean, page: FoundPage): void {
    if (list !== this.list) return;
    this.asked = null;
    this.failed = !rows.length && !complete;
    if (this.failed) return;
    this.turn++;
    const first = page.n === 1;
    const found = rows.map((f) => f.id);
    if (first) this.size = found.length;
    if (first && this.afresh) this.counted.clear();
    if (first) this.afresh = false;
    this.end = !found.length || (page.total === null ? !first && found.length < this.size : page.to >= page.total);
    if (first || found.length) this.total = page.total === null ? { says: page.says } : { of: page.total };
    this.least = found.some((id) => !this.counted.has(id)) ? 1 : page.n + 1;
    this.stamp = stamp;
    if (first) this.topAt = stamp;
    this.missing(found, page.n);
    for (const id of found) this.here.add(id), this.counted.add(id), this.listedAt.set(id, stamp);
    this.page = page.n;
    // (Gmail's number does not speak any more of what it was told to take away before this was asked for.)
    if (this.key === null) return;
    const on = new Set(this.mail.list(this.key));
    for (const id of this.counted) if (!on.has(id) && !this.mail.touched(id, stamp)) this.counted.delete(id);
  }

  /**
   * What stood where these rows of page `n` stand, and is not among them, is
   * gone. A further page says nothing against what the pages before it have
   * shown: where some of that is gone, the first one tells the next time.
   */
  private missing(found: readonly ThreadId[], n: number): void {
    const above = n === 1 ? 0 : this.read();
    const rows = n === 1 ? found : found.filter((id) => !this.counted.has(id));
    const has = new Set(rows);
    // (It goes on where the page before it ended. After another one it begins with its own first row.)
    const on = n <= this.page + 1;
    const last = this.listed[above - 1];
    const below = mergeOrder([TOP, ...this.listed.slice(above)], [TOP, ...rows]).slice(1);
    const from = on ? 0 : below.indexOf(rows[0]!);
    const to = this.end ? Infinity : below.indexOf(rows.at(-1)!);
    const gone = below.filter((id, i) => !has.has(id) && i >= from && i <= to);
    // What no page has shown yet (mail of the inbox, archived here) stands where the mail's own order has it.
    const at = new Map(this.mail.all().map((id, i) => [id, i]));
    const first = n === 1 ? -1 : Math.min(at.get(rows[0]!) ?? Infinity, on && last !== undefined ? at.get(last)! + 1 : Infinity);
    const known = new Set(this.listed);
    for (const id of this.here) {
      if (has.has(id) || known.has(id)) continue;
      if (this.end || (at.get(id)! >= first && at.get(id)! <= at.get(rows.at(-1)!)!)) gone.push(id);
    }
    for (const id of gone) this.here.delete(id), this.counted.delete(id);
    this.listed = [...this.listed.slice(0, above).filter((id) => !has.has(id)), ...below.filter((id) => !gone.includes(id))];
  }
}
