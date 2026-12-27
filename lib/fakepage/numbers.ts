/**
 * The numbers in Gmail's menu at the left, for the stand-in page (page.ts):
 * how much unread mail the inbox has, and each label.
 *
 * - What is done in this tab is in them at once (24 to 37ms after an unread
 *   email came up, live round 13).
 * - What was changed anywhere else comes into them by itself, and late: after
 *   some 100s, while no list of Gmail's said anything of it (live round 25,
 *   J4). Whether a Refresh brings them sooner nobody has looked: here it does
 *   not.
 * - Beside a label it is all mail with that label that is counted, also what is
 *   not in the inbox any more, but nothing in Trash. A label with nothing
 *   unread has its line and no number.
 * - The title of the inbox has the inbox's number in it, and follows it.
 *
 * They are there from the moment a scene asks for them (`start`).
 */
import type { Facts, ThreadId } from '../core/types';

/** So long after something was changed elsewhere Gmail's numbers say so, ms. */
export const NUMBERS_MS = 100_000;

export interface NumbersPage {
  doc: Document;
  now(): number;
  after(ms: number, fn: () => void): void;
  /** Every conversation there is, and when it was last changed elsewhere. */
  all(): Iterable<Facts>;
  changedAt(id: ThreadId): number | undefined;
  /** It counts for the number beside the inbox. */
  inInbox(f: Facts): boolean;
  touch(el: Element): void;
  /** The number beside the inbox is another one now. */
  retitle(): void;
}

export class MenuNumbers {
  /** They are on the page. */
  on = false;
  /** Unread mail of the inbox, as the menu has it. */
  inbox = 0;
  /** How each conversation was when it was last counted. */
  private known = new Map<ThreadId, Facts>();
  private says = '';
  private late = NUMBERS_MS;
  private busy = false;

  constructor(private page: NumbersPage) {}

  /** `late`: how late a change made elsewhere is in them, where a scene has less time than there is on real Gmail. */
  start(late = NUMBERS_MS): void {
    this.on = true;
    this.late = late;
    for (const f of this.page.all()) this.known.set(f.id, f);
    this.write();
  }

  /** Something was changed elsewhere. */
  later(): void {
    if (this.on) this.page.after(this.late, () => this.write());
  }

  /** They are as Gmail has them now. */
  write(): void {
    if (!this.on || this.busy) return;
    const { page } = this;
    const counts = new Map<string, number>();
    const there = new Set<ThreadId>();
    let inbox = 0;
    for (const now of page.all()) {
      there.add(now.id);
      const at = page.changedAt(now.id);
      if (at === undefined || page.now() - at >= this.late) this.known.set(now.id, now);
      for (const l of now.labels) if (!counts.has(l)) counts.set(l, 0);
      const f = this.known.get(now.id);
      if (!f?.unread || f.trash) continue;
      if (page.inInbox(f)) inbox++;
      for (const l of f.labels) counts.set(l, (counts.get(l) ?? 0) + 1);
    }
    for (const id of this.known.keys()) if (!there.has(id)) this.known.delete(id);
    const lines = [...counts].sort(([a], [b]) => a.localeCompare(b));
    const says = JSON.stringify([inbox, lines]);
    if (says === this.says) return;
    this.says = says;
    const moved = inbox !== this.inbox;
    this.inbox = inbox;
    this.busy = true;
    this.draw(inbox, lines);
    if (moved) page.retitle();
    this.busy = false;
  }

  private draw(inbox: number, lines: readonly (readonly [string, number])[]): void {
    const menu = this.page.doc.querySelector('.aeN')!;
    const line = (link: Element, n: number): void => {
      let to = link.closest('.TO');
      if (!to) {
        to = this.page.doc.createElement('div');
        to.className = 'TO';
        link.before(to);
        to.append(link);
      }
      const says = n ? n.toLocaleString('en-US') : '';
      const was = to.querySelector('.bsU');
      if ((was?.textContent ?? '') === says) return;
      was?.remove();
      if (says) to.insertAdjacentHTML('beforeend', `<div class="bsU">${says}</div>`);
    };
    line(menu.querySelector('a[href$="#inbox"]')!, inbox);
    for (const [label, n] of lines) {
      const at = '#label/' + encodeURIComponent(label).replace(/%20/g, '+');
      let link = [...menu.querySelectorAll('a')].find((a) => a.getAttribute('href')!.endsWith(at));
      if (!link) {
        link = this.page.doc.createElement('a');
        link.className = 'J-Ke n0';
        link.setAttribute('href', 'https://mail.google.com/mail/u/0/' + at);
        link.textContent = label.split('/').pop()!;
        menu.append(link);
      }
      line(link, n);
    }
    this.page.touch(menu);
  }
}
