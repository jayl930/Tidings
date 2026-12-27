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
 *   They are waited for ROW_MS, once: a row that does not come then is there
 *   the next time Gmail's list is on show, as before.
 */
import type { ThreadId } from '../core/types';
import type { Env } from './env';

/** Gmail's list is kept on show for so long at most until it has those rows, ms. */
export const ROW_MS = 300;

export class RowsDue {
  private ids = new Set<ThreadId>();
  /** The email Gmail has left for what waited, and goes back to. */
  private back: ThreadId | null = null;
  private wait: { over: boolean; stop(): void } | null = null;

  /** `known`: Gmail has drawn a row of this one, or draws none on the page that will be on show. */
  constructor(
    private env: Pick<Env, 'after'>,
    private known: (id: ThreadId) => boolean,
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
    this.wait ??= {
      over: false,
      stop: this.env.after(ROW_MS, () => {
        this.wait!.over = true;
        this.again();
      }),
    };
    return true;
  }

  /** An email is up, or none is to be. */
  done(): void {
    this.wait?.stop();
    this.wait = this.back = null;
    this.ids.clear();
  }
}
