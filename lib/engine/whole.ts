/**
 * When the whole inbox is read again, page by page.
 *
 * Gmail's list has 100 conversations to a page, and only its first page can
 * be had without going anywhere. The further ones are read by sending Gmail
 * to them (scan.ts): its address runs through 'inbox/p2', 'inbox/p3' for some
 * two seconds, which anyone can see in the address bar, and with each step
 * Gmail empties its search box (live 2026-12-25). So that is done
 * - once as a tab starts, and when the user asks for a refresh;
 * - when the first page says that something happened it cannot tell: Gmail's
 *   count of the inbox is another than that of the conversations known
 *   (Inbox.count), or a change was never answered (runner.ts);
 * - when Gmail comes back to its inbox from something else of its own (Sent,
 *   a search, Meet) and the last whole reading is WHOLE_MS old by then. When
 *   it is not, the first page is loaded afresh, as it is by every timer
 *   (app.ts), and the whole inbox is read as soon as that reading is WHOLE_MS
 *   old.
 *
 * What the first page does not tell, and what does. The user in another tab, a
 * phone or a rule may change mail that stands on a further page.
 * - It left the inbox: Gmail's count is one less, and is seen with the first
 *   page. All of it is read a second later.
 * - It left, and another came: new mail stands on the first page, is known
 *   from there on, and the count is one less than what is known. The same.
 * - It was read or marked as unread, or is unread and got another label: no
 *   count of the inbox says so, but the numbers in Gmail's menu do, some 100s
 *   later (live round 25). They are looked at after each look at the first page,
 *   and what they tell of is searched for (lib/core/numbers.ts).
 * - It got a star, or it is read and got another label, or two changes made up
 *   for each other (one left, and an old one came back further down): NOTHING
 *   says so. It is seen when the whole inbox is read the next time for any of
 *   the reasons above, and a tab that is left alone has none: that can be
 *   hours. WHOLE_MS is no promise there. It is how old the last whole reading
 *   may be when Gmail comes back to its inbox, and there is no timer for a tab
 *   that never leaves it.
 * (What the user does in this tab with Gmail's own buttons is told at once,
 * hands.ts.)
 */
import type { Env } from './env';

/** A whole reading holds for this long where nothing speaks against it, ms: one round of the timer that has the first page loaded afresh (FRESHEN_EVERY_MS, app.ts). */
export const WHOLE_MS = 120_000;

export class Whole {
  private timer: (() => void) | null = null;

  /** `since`: when the whole inbox was last read. Null: it was not, or the last reading could not tell all of it. `due`: it is to be read again. */
  constructor(
    private env: Pick<Env, 'now' | 'after'>,
    private since: () => number | null,
    private due: () => void,
  ) {}

  /** Gmail is back on its inbox after something else. True: the first page will do for now. */
  returned(): boolean {
    const since = this.since();
    const left = since === null ? 0 : since + WHOLE_MS - this.env.now();
    if (left <= 0) return false;
    this.timer ??= this.env.after(left, () => {
      this.timer = null;
      this.due();
    });
    return true;
  }

  /** The whole inbox was read, or nothing is to be waited for any more. */
  done(): void {
    this.timer?.();
    this.timer = null;
  }
}
