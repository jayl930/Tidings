/**
 * Emails the user goes to by one of Gmail's own ways: a tab opened on an
 * email's address (from a notification, a bookmark, a reload while reading),
 * the browser's Forward, an address typed in. Gmail shows the email its
 * address names, whoever wrote the address; nobody here asked for it, and
 * nothing here takes it off the screen.
 *
 * How the pieces go together:
 * - The engine says that the email is up ('entered'), once it is. What is
 *   told here is what it has to know for that: whether an email on show is
 *   one the user came to or one on its way out, and how long an address may
 *   name an email Gmail does not show.
 * - The core has it as the email being read when it is mail of the inbox, as
 *   far as is known, and otherwise as a guest (Core.entered). The runner
 *   counts both as being read: no page is loaded under them, and none of
 *   them is closed or opened by it.
 * - The stage shows a guest as a view of Gmail's own, with our panel beside
 *   it (lib/screen/stage.ts).
 *
 * The first moments of a tab opened on an email. Gmail has nothing but its
 * reader then, and no list at all, in the split layout neither, until the
 * email is left. A tab that starts with bundles has the list fetched before
 * the email is in sight (arrival.ts). Where bundles are switched on with the
 * email in front of the user, or the list did not come, nothing here can say
 * whose mail it is. So it is a guest, and the read of the inbox the app asks
 * for at the start ends with nothing (scan.ts) and is made when the email is
 * left. (Going to the list for it, as the read did before, took the email
 * off the screen.) Should Gmail ever load its list beside the email, out of
 * sight, that one is read where it is (GmailPort.look), and the email is the
 * one being read from then on, our list beside it.
 */
import type { ThreadId } from '../core/types';
import { cleanHash, pageOf, type Where } from './dom';
import type { Env } from './env';
import { longId } from './token';

/** How long Gmail gets to show the email its address names before it is taken not to know it (0.1-1.6s seen). */
export const COME_MS = 10_000;
/** The same for a tab in which Gmail has nothing on show yet: it is still starting. */
export const FIRST_MS = 30_000;

/** How long Gmail gets to show anything else its address names (a search takes 1.2-3s), before it is taken not to get there. */
export const LOST_MS = 30_000;

/** An address of Gmail's that can be an email's. */
const EMAIL = /^(inbox|all)\/./;

/** Whether the email Gmail's address names is still to come up: it is not, or it has time left, or it had its time. */
export type Coming = 'no' | 'yes' | 'never';

export class Visits {
  /** The email that was up last, as the core was told, for as long as Gmail has had nothing else on show since. */
  private last: ThreadId | null = null;
  /** The address of an email that is not up, and the time it gets. */
  private due: { what: string; late: boolean; stop(): void } | null = null;
  /** The same for an address of something else, with the inbox's list still on show. */
  private lost: { what: string; late: boolean; stop(): void } | null = null;

  constructor(
    private env: Env,
    private settle: () => void,
  ) {}

  /** Nothing is waited for any more. */
  stop(): void {
    this.due?.stop();
    this.due = null;
    this.lost?.stop();
    this.lost = null;
  }

  /** At the beginning of each look: where Gmail is, and the email the core was last told of. */
  seen(w: Where, shown: ThreadId | null): void {
    if (w.at === 'list' || w.at === 'away') this.last = null;
    else if (shown !== null) this.last = shown;
  }

  /** Gmail's address names the email that is up: by the long id Gmail writes there, or by the short one. (Mail that is not in the inbox stands under '#all/<id>', where it was opened here.) */
  named(w: Extract<Where, { at: 'reader' }>): boolean {
    const h = cleanHash(this.env.hash());
    const long = longId(w.id);
    const short = w.view.querySelector('h2.hP')?.getAttribute('data-legacy-thread-id');
    return h === `inbox/${long}` || h === `inbox/${short}` || h === `all/${long}`;
  }

  /**
   * The email on show is the one that was up before, and the address names
   * another one already: it is on its way out, and nobody opened it.
   */
  passing(w: Where): boolean {
    return w.at === 'reader' && w.id === this.last && !this.named(w);
  }

  /**
   * The same, for whoever would press one of Gmail's buttons over it: which
   * of the two emails those are about by now nobody knows, so they are left
   * alone. (Of an email whose own address cannot be told from its id there
   * is no saying what the address names.)
   */
  outgoing(w: Where): boolean {
    return w.at === 'reader' && longId(w.id) !== null && this.passing(w);
  }

  /** The address names an email that is not up. */
  isDue(w: Where): boolean {
    const h = cleanHash(this.env.hash());
    return EMAIL.test(h) && pageOf(h) === null && !(w.at === 'reader' && this.named(w));
  }

  /** The address names an email that is not up. `view`: Gmail has something on show. */
  coming(w: Where, view: boolean): Coming {
    const h = cleanHash(this.env.hash());
    if (!EMAIL.test(h) || pageOf(h) !== null || (w.at !== 'none' && !this.passing(w))) {
      this.due?.stop();
      this.due = null;
      return 'no';
    }
    this.due = this.timed(this.due, `${view} ${h}`, view ? COME_MS : FIRST_MS);
    return this.due.late ? 'never' : 'yes';
  }

  /**
   * The user has sent Gmail to something else of its own (a search, Sent),
   * and it does not get there: for as long as that is so (`still`) its list
   * of the inbox is on show, and ours in front of it. The user may well be
   * back at work there, and nothing they do can be told while Gmail's address
   * is elsewhere. True: it has had its time. (Chat and Meet are no such
   * thing: with them on show the list may well be left in the page.)
   */
  stranded(still: boolean): boolean {
    if (still) this.lost = this.timed(this.lost, cleanHash(this.env.hash()), LOST_MS);
    else {
      this.lost?.stop();
      this.lost = null;
    }
    return !!this.lost?.late;
  }

  /** The time that `what` gets: what is left of it, or all of it where something else was waited for before. */
  private timed(was: Visits['due'], what: string, ms: number): NonNullable<Visits['due']> {
    if (was?.what === what) return was;
    was?.stop();
    const now = { what, late: false, stop: () => {} };
    now.stop = this.env.after(ms, () => {
      now.late = true;
      this.settle();
    });
    return now;
  }
}
