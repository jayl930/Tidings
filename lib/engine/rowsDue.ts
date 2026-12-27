/**
 * Mail Gmail has put back into its inbox behind an open email, and of which it
 * never drew a row in this tab. Our rows are copies of Gmail's. As a rule there
 * is one from before the mail was archived. After a reload there is none: two
 * emails brought back by z z, F5 on the third, and Gmail was told of both in a
 * quiet moment, with the email up (the trip in lib/core/runner.ts). From the
 * last of them it goes straight on to the email, and its list is not on show
 * after that change. The mail was in Gmail's inbox, and not in our list
 * beside the email for as long as that was read.
 *
 * So Gmail's list comes on show once more before the email does, behind the
 * picture of it (lib/screen/stay.ts), until the rows were read:
 * - Only for the email that Gmail left for this and comes back to by itself.
 *   Another one the user has gone on to is not kept waiting.
 * - Not for mail whose row stands on a further page: none comes (act/further.ts).
 * - The rows come with the list or a moment later (0.18 to 0.2s after the press,
 *   live 2026-12-24; 163ms after the reader was closed, for Gmail's own Undo).
 *   They are waited for ROW_MS.
 * - That was for mail that had a row in the tab before. After a reload it has
 *   none, and Gmail puts none there for it: 49 and 143s later the mail was still
 *   missing beside the email (live round 24, three of three). So Gmail's Refresh
 *   is pressed in the same visit where a row does not come, and waited for
 *   (0.6 to 1.1s, LOAD_MS at the most). What is not there then is on a further
 *   page, or comes the next time Gmail's list is on show.
 * - With no email up Gmail's list stays on show after that. Where it has no row
 *   for the mail SHOWN_MS later it is loaded afresh as soon as nothing keeps that
 *   from being done, as Gmail's own Undo on offer does (`late`): else the mail was
 *   missing for up to two minutes. A row that comes by itself is there by then.
 */
import type { ThreadId } from '../core/types';
import type { Env } from './env';

/** Gmail's list is kept on show for so long at most until it has those rows, ms. */
export const ROW_MS = 300;
/** And for so long at most once Refresh was pressed for them, ms. */
export const LOAD_MS = 1_500;
/** With no email up its list has been on show for so long without them before Refresh is pressed, ms. */
export const SHOWN_MS = 1_000;

interface Wait {
  over: boolean;
  stop(): void;
}

export class RowsDue {
  private ids = new Set<ThreadId>();
  /** The email Gmail has left for what waited, and goes back to. */
  private back: ThreadId | null = null;
  private wait: Wait | null = null;
  /** Those that had none when the email was back. */
  private missing = new Set<ThreadId>();
  /** With Gmail's list on show and nothing asked of it, they are waited for there. */
  private rest: Wait | null = null;

  /**
   * `known`: Gmail has drawn a row of this one, or draws none on the page that will be on show.
   * `load`: Gmail's Refresh is pressed over its list. False: it cannot be right now.
   */
  constructor(
    private env: Pick<Env, 'after'>,
    private known: (id: ThreadId) => boolean,
    private load: () => boolean,
    private again: () => void,
  ) {}

  /** Gmail left this email by our doing, for something else than the user's own. */
  leaves(id: ThreadId | null): void {
    if (id !== null) this.back = id;
  }

  /** Gmail has brought these back. */
  told(ids: readonly ThreadId[]): void {
    for (const id of ids) this.ids.add(id);
  }

  /** On its way to this email Gmail is to have its list on show first. */
  before(id: ThreadId): boolean {
    if (id !== this.back || this.wait?.over) return false;
    for (const x of this.ids) if (this.known(x)) this.ids.delete(x);
    return this.ids.size > 0;
  }

  /** Gmail's list is on show, and this email is asked for. True: not yet. */
  waits(id: ThreadId): boolean {
    if (!this.before(id)) return false;
    if (!this.wait) {
      const over = (): void => {
        this.wait!.over = true;
        this.again();
      };
      const wait: Wait = (this.wait = { over: false, stop: () => {} });
      wait.stop = this.env.after(ROW_MS, () => {
        if (!this.before(id) || !this.load()) return over();
        wait.stop = this.env.after(LOAD_MS, over);
      });
    }
    return true;
  }

  /** Refresh has come back, and Gmail's list has been read: what has no row in it has none on that page. */
  loaded(): void {
    this.ids.clear();
    this.missing.clear();
    this.rest?.stop();
    this.rest = null;
  }

  /** Gmail's list is on show, and nothing is asked of it. True, once: rows have been missing there for so long that it is to be loaded afresh. */
  late(): boolean {
    for (const id of this.ids) this.missing.add(id);
    this.ids.clear();
    for (const id of this.missing) if (this.known(id)) this.missing.delete(id);
    if (this.missing.size && !this.rest) {
      const rest: Wait = (this.rest = { over: false, stop: () => {} });
      rest.stop = this.env.after(SHOWN_MS, () => {
        rest.over = true;
        this.again();
      });
    }
    if (!this.rest?.over) return false;
    this.rest = null;
    const late = this.missing.size > 0;
    this.missing.clear();
    return late;
  }

  /** Nothing is waited for any more. */
  stop(): void {
    this.done();
    this.loaded();
  }

  /** An email is up, or none is to be. */
  done(): void {
    for (const id of this.ids) this.missing.add(id);
    this.wait?.stop();
    this.wait = this.back = null;
    this.ids.clear();
  }
}
