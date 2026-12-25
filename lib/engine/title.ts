/**
 * The tab's title, while Gmail is somewhere behind our list for us.
 *
 * Gmail writes a title for every view it has on show: "Inbox (3) - address -
 * Gmail", "Search results - ...", the subject of an email. It does so too
 * where we sent it for something it had to look up (away.ts), and the user
 * sees none of that but the title, in the tab and in the browser's history.
 * What they do see is our list, so the title stays the inbox's all that
 * time, as Gmail last wrote it.
 *
 * - The number in it goes on: Gmail's menu at the left has it beside its
 *   entry for the inbox, whatever view is on show.
 * - Gmail writes its title once for each view and not again. So what it wrote
 *   meanwhile is kept, and put back where the user comes to see that very
 *   thing: an email that was looked at behind our list and is opened now, or
 *   a view they have taken Gmail to themselves.
 * - Back at the inbox Gmail writes the inbox's title itself. That counts
 *   from then on.
 */
import { BEHIND } from './column';
import { inboxName, pageOf } from './dom';
import type { Env } from './env';

/** While Gmail is behind our list it is looked at this often: for the number in its menu, and whether it is back. */
export const COUNT_MS = 250;

/**
 * The number of unread mail as Gmail writes it into the tab's title
 * ("Inbox (3) - …"), '' where it names none. Null: the title is not the
 * inbox's. While Gmail is behind our list on a search or on another
 * conversation it has that view's title, with another number or none, and
 * the inbox's again a moment after: neither is a sign that anything
 * happened. `inbox`: what the page calls it.
 */
export function unreadIn(title: string, inbox: string): string | null {
  const rest = title.startsWith(inbox) ? /^(?:\s*\(([\d.,\s]+)\))?(?:\s*-|$)/.exec(title.slice(inbox.length)) : null;
  return rest && (rest[1]?.replace(/\D/g, '') ?? '');
}

/** The number beside the inbox in Gmail's menu, as it is written there. Empty when nothing is unread, null when the menu does not say. */
function counted(doc: Document): string | null {
  const line = doc.querySelector('a.J-Ke[href$="#inbox"]')?.closest('.TO');
  return line ? (line.querySelector('.bsU')?.textContent?.trim() ?? '') : null;
}

export class Title {
  /** The inbox's title, as Gmail wrote it last. */
  private inbox: string | null = null;
  /** What Gmail wrote while it was behind our list, and what stands there in its place. Null: the title is Gmail's own. */
  private over: { gmails: string; ours: string } | null = null;
  private again: (() => void) | null = null;

  constructor(private env: Env) {}

  /** The title is made to say what the user sees. Asked whenever something was written into it, or the engine had something to say. */
  look(): void {
    const { doc } = this.env;
    const name = inboxName(doc);
    const gmails = this.over && doc.title === this.over.ours ? this.over.gmails : doc.title;
    this.over = null;
    this.again?.();
    this.again = null;
    if (unreadIn(gmails, name) !== null) this.inbox = gmails;
    if (!doc.documentElement.hasAttribute(BEHIND)) {
      // (On the way back to the inbox Gmail is about to write its title: until then the one that stands there is right.)
      if (pageOf(this.env.hash()) === null) this.write(gmails);
      return;
    }
    this.again = this.env.after(COUNT_MS, () => this.look());
    if (this.inbox === null) return;
    const n = counted(doc);
    const ours = n === null ? this.inbox : name + (n && ` (${n})`) + this.inbox.slice(name.length).replace(/^\s*\([\d.,\s]+\)/, '');
    if (ours !== gmails) this.over = { gmails, ours };
    this.write(ours);
  }

  stop(): void {
    this.again?.();
    this.again = null;
  }

  private write(title: string): void {
    const { doc } = this.env;
    if (doc.title !== title) doc.title = title;
  }
}
