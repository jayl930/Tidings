/**
 * Gmail opens the last email of its split pane again by itself: for the
 * stand-in page (page.ts), where a scene turns it on (`on`).
 *
 * Seen on real Gmail, in the split layout. The notes are those of the
 * earlier version of Tidings, which worked in that pane (git show
 * 576174f^:<file>):
 * - An email is closed (Gmail's key u), and rows are ticked. When the last
 *   tick goes, whoever took it off, the email is in the pane again 0.1 to
 *   0.9s later, and is marked as read: 2026-12-14, 5 of 5, in plain Gmail too
 *   (e2e/reopen.mjs, e2e/fake-gmail.html). The same where ticked rows are
 *   archived, once they have left, 1.9s after the press for three of them
 *   (2026-12-18, lib/gmail-dom/watch.ts).
 * - A right click on a row, which ticks it, brings it back at once, with the
 *   row still ticked (2026-12-18, e2e/reopen.mjs and commit d6bbbdd).
 * - The closed email is archived by the button of its row, and the one below
 *   it too: 2.6s later, once its row was gone, it was in the pane, with no
 *   tick ever (2026-12-18, seen once: lib/gmail-dom/reader.ts,
 *   e2e/reopen-out.mjs).
 * - A list is left with an email open in its pane. Nothing of that is left in
 *   the page, and when the list is back on show the email is opened again
 *   and marked as read (2026-12-21, lib/gmail-dom/keptEmail.ts, commit
 *   14510ce).
 * - Dragging a row does what ticking it does (2026-12-19, e2e/reopen.mjs).
 *   Not here: nothing of ours drags a row of Gmail's.
 *
 * Not known, and taken as said here:
 * - How long after the list is back the email is: as after a click on a row.
 *   And how soon it is read: at once, which is the hardest.
 * - Whether an email that was opened by its address, as Tidings opens one,
 *   and so stood alone at the full width, is "the last one" too. Here it is
 *   not: all of the above was seen of emails that had been in the pane.
 * - Lists other than the first page of the inbox. Here they do nothing.
 */
import type { ThreadId } from '../core/types';

/** What this needs of the page. */
export interface PanePage {
  after(ms: number, fn: () => void): void;
  between(lo: number, hi: number): number;
  /** The inbox's list is on show. */
  there(): boolean;
  /** This email comes up in its pane, a moment later, if `still` holds by then. */
  open(id: ThreadId, still: () => boolean): void;
  /** Its pane says that no email is open. */
  empty(): void;
}

export class PaneAgain {
  /** Gmail does this. */
  on = false;
  /** The emails it opened by itself, in order. */
  readonly opened: ThreadId[] = [];
  /** The email that is in the pane, or was as the list was left. */
  private up: ThreadId | null = null;
  /** The one that was in it last. */
  private last: ThreadId | null = null;
  /** The one Gmail is about to open by itself. */
  private due: ThreadId | null = null;
  /** Rows were ticked at the last look, and the last email had a row. */
  private ticked = false;
  private rowed = false;

  constructor(private page: PanePage) {}

  /** This email is in the pane now. */
  came(id: ThreadId): void {
    if (this.due === id) this.opened.push(id);
    this.due = null;
    this.up = this.last = id;
  }

  /** The user closes it. */
  close(): void {
    this.up = this.due = null;
    this.page.empty();
  }

  /** So many rows of the list are ticked now, and these conversations have one. */
  look(ticked: number, has: (id: ThreadId) => boolean): void {
    const none = this.ticked && !ticked;
    const rowed = this.last !== null && has(this.last);
    const left = this.rowed && !rowed;
    this.ticked = ticked > 0;
    this.rowed = rowed;
    if (none) this.again(100, 900);
    else if (left) this.again(50, 150);
  }

  /** The right button of the mouse went down on a row. */
  rightClick(): void {
    this.again(0, 0);
  }

  /** The list goes out of sight. */
  hides(): void {
    if (this.up !== null) this.page.empty();
  }

  /** The list is on show again. */
  shows(): void {
    if (this.up !== null) this.brings(this.up);
  }

  /** It is there again after a while (ms, from and to). (The page's dice are only thrown where it is: every other scene goes as it went.) */
  private again(lo: number, hi: number): void {
    const id = this.last;
    if (!this.on || id === null || this.up !== null) return;
    this.page.after(this.page.between(lo, hi), () => this.up === null && this.last === id && this.page.there() && this.brings(id));
  }

  private brings(id: ThreadId): void {
    this.due = id;
    this.page.open(id, () => this.due === id && this.page.there());
  }
}
