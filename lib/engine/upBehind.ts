/**
 * An email that comes up behind our list a second time. Gmail marks as read
 * what it has up, and nobody reads it there. So whoever sent Gmail there says
 * it as soon as the email is up ('peeked', port.ts), and what was known of it
 * before counts: mail that was unread is made unread again.
 *
 * But it can come up once more, in a view of its own, often with the first
 * still up: Gmail went off on its way there, and was sent on (strays.ts), so
 * it was asked for twice. That was seen by nobody, 5 to 115ms after "mark as
 * unread" was told: our list said unread, and Gmail had it as read. So it is
 * said once for each view of it, whoever is waiting for what by then.
 *
 * (One that has been up as the user's since is theirs: Gmail still has it on
 * show as it leaves it for something behind our list.)
 */
import type { ThreadId } from '../core/types';
import { emailIn } from './dom';

export class UpBehind {
  /** The one it was said of last, and in which view it was. */
  private last: { id: ThreadId; view: HTMLElement } | null = null;

  /** At each look, with the view on show. The email that has just come up there once more. */
  look(view: HTMLElement | null, behind: boolean): ThreadId | null {
    const { last } = this;
    if (!last || !view || view === last.view || emailIn(view) !== last.id) return null;
    if (behind) return last.id;
    this.last = null;
    return null;
  }

  /** It is about to be said of this one. False: it was, of this very view. */
  says(view: HTMLElement | null, id: ThreadId): boolean {
    if (view && this.last?.view === view && this.last.id === id) return false;
    this.last = view ? { id, view } : null;
    return true;
  }
}
