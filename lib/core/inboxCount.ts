/**
 * How many conversations the inbox has, while not all of its pages were read.
 * A tab has the rows of Gmail's first page at once, and those of the others
 * seconds later, or minutes, where an email is up meanwhile. "1–50 of 50" over
 * the first page of 60 is not true, and Gmail's own list says "1–50 of 60".
 *
 * - Gmail's count is taken once, with the first page it stands over, and from
 *   there on it is the rows that tell: what is not known yet gets less with each
 *   conversation a page or a search brings that nobody had a row of. Mail that
 *   goes or comes makes our list shorter or longer, and leaves the rest as it is.
 *   (Gmail's count moves a moment apart from its rows, and would be seen
 *   going there and back.)
 * - Read to its end the inbox is counted by its rows alone (Core.toCome).
 *   Gmail's count over its first page stays off for minutes at times (187 for
 *   140, live 2026-12-18).
 * - Where Gmail does not count ("1–50 of many"), its word for that is said.
 */
import type { Total } from './types';

export class InboxCount {
  /** So many more there are than known, or Gmail's word where it does not count. Null: nobody has said. */
  private more: number | string | null = null;

  /** Gmail counts `total` over a page of `rows` it has just loaded, and `others` are known to be in the inbox that do not stand there. */
  said(total: Total, rows: number, others: number): void {
    this.more = 'says' in total ? total.says : Math.max(0, total.of - rows - others);
  }

  /** So many are known now that nobody knew of, and they were in the inbox before. (Less than none: they are as unknown again as they were.) */
  came(n: number): void {
    if (typeof this.more === 'number') this.more = Math.max(0, this.more - n);
  }

  /** How many it has beside those that are known, or Gmail's word for it. Null: nobody can say. */
  get rest(): number | string | null {
    return this.more;
  }
}
