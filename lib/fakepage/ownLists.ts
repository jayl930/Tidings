/**
 * Gmail's lists beside the inbox (Sent, Drafts, a label, a search, Trash)
 * as places to work in, and the keys Gmail has there and for going from one
 * view to the next: for the stand-in page (page.ts), which draws them.
 *
 * Seen on real Gmail:
 * - Its keys are there only when they are turned on in its settings, and
 *   only then a row of a list has its cursor (class btb).
 * - g and a letter within about a second goes to a view: i the inbox,
 *   s Starred, b Snoozed, t Sent, d Drafts, a All Mail. l puts "label:" into
 *   the search box. (Any other letter is the key it is without the g: taken
 *   to be so.)
 * - j and k move the cursor, and with an email in the pane of the split
 *   layout bring up the next one. o opens the cursor's email, u leads back
 *   to the list, x ticks the row, # deletes and e archives what is ticked,
 *   else what is up. With only the cursor on a row they do nothing ("No
 *   conversations selected"). A row's own buttons are about that row, "Mark
 *   as read" and "Mark as unread" too (once nothing here did what those two
 *   say, and random use took Gmail for one that lets the press go by).
 * - An email is at the list's address and its own id ("sent/<id>"), and
 *   Back leads to that list. In the pane of the split layout the address
 *   stays as it was.
 * - In Trash and in Spam deleting is for good, and in Drafts a draft is
 *   discarded for good. (That a row's own button does so there too is
 *   taken to be so: `forever` has whatever was.)
 */
import type { Facts, Op, ThreadId } from '../core/types';

/** What this needs of the page. */
export interface ListsPage {
  doc: Document;
  now(): number;
  /** Gmail's address after the '#'. */
  address(): string;
  /** Gmail goes there by its own hand. */
  visit(hash: string): void;
  /** The list on show, when it is one of these. */
  list(): HTMLElement | null;
  /** The conversation Gmail's reader has up, when it was opened from one of these lists. */
  reading(): ThreadId | null;
  /** The email of a conversation as this address names it. */
  emailOf(id: ThreadId): string;
  /** Its email comes up in the pane beside the list. False: there is no pane. */
  inPane(list: HTMLElement, id: ThreadId): boolean;
  /** The pane is empty again. */
  emptied(list: HTMLElement): void;
  facts(id: ThreadId): Facts | undefined;
  /** Gmail moves these conversations to Trash, archives them, or marks them read or unread. */
  change(op: Op, ids: ThreadId[]): void;
  /** The star of this one is clicked. `shows`: its row says so, by the marks of the star. */
  star(id: ThreadId, shows: (marks: string) => void): void;
  /** Snooze's menu opens at the button of this one's row. */
  snooze(id: ThreadId, button: Element): void;
  touch(el: HTMLElement): void;
  /** Gmail writes this into its search box. */
  search(words: string): void;
}

/** Where a letter after g leads. */
const GO: Record<string, string> = { i: 'inbox', s: 'starred', b: 'snoozed', t: 'sent', d: 'drafts', a: 'all' };
const GO_MS = 1000;
/** An email of one of the lists, by its address: the list's, and Gmail's id for it. ('all/<id>' is the page's own to show.) */
const EMAIL = /^((?:sent|drafts|starred|snoozed|trash|spam|imp)|(?:label|search)\/[^/]+)\/([A-Za-z]+)$/;

export class OwnLists {
  /** Conversations that were deleted for good. No key of ours may ever do that. */
  readonly forever: ThreadId[] = [];
  /** The keys Gmail did something for, each by its letter, one after g with the g. */
  readonly heard: string[] = [];
  private gAt = -Infinity;
  private pressed: Element | null = null;
  private lists = new Map<HTMLElement, string>();

  constructor(private page: ListsPage) {}

  /** The list and the id in the address of an email of one of them. */
  static email(hash: string): { list: string; id: string } | null {
    const m = EMAIL.exec(hash);
    return m && { list: m[1]!, id: m[2]! };
  }

  /** A list was drawn: its rows and its buttons do something from now on. */
  adopt(el: HTMLElement, hash: string): void {
    this.lists.set(el, hash);
    const button = (e: Event): Element | null => (e.target as Element | null)?.closest?.('.G-tF .T-I[act]') ?? null;
    el.addEventListener('mousedown', (e) => (this.pressed = button(e)));
    el.addEventListener('mouseup', (e) => {
      const b = button(e);
      if (!b || b !== this.pressed) return;
      const act = b.getAttribute('act');
      if (act === '10') this.remove(el);
      if (act === '7') this.leave(el, 'archive');
    });
    el.addEventListener('click', (e) => {
      const at = e.target as Element | null;
      const tr = at?.closest?.('tr.zA');
      if (!tr) return;
      if (at!.closest('[role="checkbox"]')) return this.tick(el, tr);
      const star = at!.closest('td.apU .T-KT');
      if (star) this.page.star(idOf(tr), (marks) => ((star.className = marks), this.page.touch(el)));
      if (at!.closest('li.bru')) this.gone(el, [tr]);
      if (at!.closest('li.brq')) this.page.change({ type: 'archive' }, [idOf(tr)]);
      const snooze = at!.closest('li.brv');
      if (snooze) this.page.snooze(idOf(tr), snooze);
      const mark = at!.closest('li.brr, li.SHFPQe');
      if (mark) this.mark(el, tr, mark);
    });
  }

  /** A list came on show: mail that is in Trash is in no other, and with Gmail's keys on the cursor is on a row. */
  came(el: HTMLElement, keys: boolean): void {
    if (!this.lists.has(el)) return;
    if (!this.forGood(el)) for (const tr of this.rows(el)) if (this.page.facts(idOf(tr))?.trash) tr.remove();
    if (keys && !this.cursor(el)) this.rows(el)[0]?.classList.add('btb');
  }

  /** The user clicked a row of a list on show, or pressed o: its email comes up. */
  open(el: HTMLElement, tr: Element): void {
    for (const other of this.rows(el)) other.classList.toggle('btb', other === tr && !!this.cursor(el));
    const id = idOf(tr);
    if (!this.page.inPane(el, id)) this.page.visit(`${this.lists.get(el)}/${this.page.emailOf(id)}`);
  }

  /** It is one of these lists. */
  has(el: HTMLElement): boolean {
    return this.lists.has(el);
  }

  /** A letter is typed at the page, with Gmail's keys turned on. True: it was one that came after a g, and nothing else is done for it. */
  typed(letter: string): boolean {
    const after = this.page.now() - this.gAt < GO_MS;
    this.gAt = letter === 'g' ? this.page.now() : -Infinity;
    if (!after || (!GO[letter] && letter !== 'l')) {
      if (letter !== 'g') this.alone(letter);
      return false;
    }
    this.heard.push('g ' + letter);
    if (letter === 'l') this.page.search('label:');
    else if (GO[letter] !== this.page.address()) this.page.visit(GO[letter]!);
    return true;
  }

  /** A letter with no g before it. */
  private alone(letter: string): void {
    const list = this.page.list();
    const up = this.page.reading();
    if (up !== null) {
      if (letter === 'u') this.page.visit(this.page.address().replace(/\/[^/]+$/, ''));
      else return;
    } else if (!list || !this.lists.has(list)) return;
    else if (letter === 'j' || letter === 'k') this.move(list, letter === 'j' ? 1 : -1);
    else if (letter === 'o') this.cursor(list) && this.open(list, this.cursor(list)!);
    else if (letter === 'u') this.page.emptied(list);
    else if (letter === 'x') this.cursor(list) && this.tick(list, this.cursor(list)!);
    else if (!this.about(list).length) return;
    else if (letter === '#') this.remove(list);
    else if (letter === 'e') this.leave(list, 'archive');
    else return;
    this.heard.push(letter);
  }

  /** Its rows by their conversations' numbers, the one with the cursor in brackets, a ticked one with a star. */
  says(el: HTMLElement): string {
    return this.rows(el)
      .map((tr) => {
        const n = idOf(tr).replace(/^.*:/, '') + (tr.classList.contains('x7') ? '*' : '');
        return tr.classList.contains('btb') ? `[${n}]` : n;
      })
      .join(' ');
  }

  private rows(el: HTMLElement): Element[] {
    return [...el.querySelectorAll('tr.zA')];
  }
  private cursor(el: HTMLElement): Element | null {
    return el.querySelector('tr.zA.btb');
  }
  private forGood(el: HTMLElement): boolean {
    return /^(trash|spam|drafts)$/.test(this.lists.get(el) ?? '');
  }

  private move(el: HTMLElement, by: number): void {
    const rows = this.rows(el);
    const at = rows.findIndex((tr) => tr.classList.contains('btb'));
    const to = rows[Math.max(0, Math.min(rows.length - 1, at + by))];
    if (!to) return;
    for (const tr of rows) tr.classList.toggle('btb', tr === to);
    if (el.querySelector('h2.hP')) this.page.inPane(el, idOf(to));
    this.page.touch(el);
  }

  private tick(el: HTMLElement, tr: Element): void {
    const on = tr.classList.toggle('x7');
    tr.querySelector('.oZ-jc')?.setAttribute('aria-checked', String(on));
    this.bar(el);
  }

  /** The toolbar has the buttons for ticked rows while there are any. */
  private bar(el: HTMLElement): void {
    if (el.querySelector('h2.hP')) return;
    const some = !!el.querySelector('tr.x7');
    for (const b of el.querySelectorAll<HTMLElement>('.G-tF .T-I[act]')) b.closest<HTMLElement>('.G-Ni')!.style.display = (b.getAttribute('act') === '20') === some ? 'none' : '';
    this.page.touch(el);
  }

  /** What Gmail's keys are about in the list: the ticked rows, else the email in the pane. */
  private about(el: HTMLElement): Element[] {
    const rows = this.rows(el);
    const ticked = rows.filter((tr) => tr.classList.contains('x7'));
    if (ticked.length) return ticked;
    const up = el.querySelector('h2.hP')?.getAttribute('data-thread-perm-id');
    return rows.filter((tr) => idOf(tr) === up);
  }

  private remove(el: HTMLElement): void {
    this.gone(el, this.about(el));
  }

  private gone(el: HTMLElement, rows: Element[]): void {
    if (this.forGood(el)) this.forever.push(...rows.map(idOf));
    else this.page.change({ type: 'trash' }, rows.map(idOf));
    this.take(el, rows);
  }

  private leave(el: HTMLElement, type: 'archive'): void {
    this.page.change({ type }, this.about(el).map(idOf));
    for (const tr of this.rows(el)) if (tr.classList.contains('x7')) this.tick(el, tr);
  }

  /** A row's own "Mark as read" (.brr), or as unread: the row says so from then on, and its button is the other one. */
  private mark(el: HTMLElement, tr: Element, button: Element): void {
    const on = button.matches('.brr');
    this.page.change({ type: 'read', on }, [idOf(tr)]);
    // (Not where Gmail did nothing.)
    const unread = !!this.page.facts(idOf(tr))?.unread;
    tr.classList.toggle('zE', unread);
    tr.classList.toggle('yO', !unread);
    button.classList.toggle('brr', unread);
    button.classList.toggle('SHFPQe', !unread);
    button.setAttribute('data-tooltip', unread ? 'Mark as read' : 'Mark as unread');
    this.page.touch(el);
  }

  /** These rows are out of the list, and the cursor is on the one that comes after them. */
  private take(el: HTMLElement, out: Element[]): void {
    const rows = this.rows(el);
    const at = rows.findIndex((tr) => tr.classList.contains('btb'));
    const next = rows.slice(Math.max(at, 0)).find((tr) => !out.includes(tr)) ?? rows.filter((tr) => !out.includes(tr)).pop();
    const had = at >= 0;
    for (const tr of out) tr.remove();
    if (had && next && !this.cursor(el)) next.classList.add('btb');
    if (el.querySelector('h2.hP')) this.page.emptied(el);
    this.bar(el);
    this.page.touch(el);
  }
}

const idOf = (tr: Element): ThreadId => tr.querySelector('[data-thread-id]')!.getAttribute('data-thread-id')!.slice(1);
