/**
 * Gmail's notice for what nobody pressed a key for is not shown.
 *
 * We tell Gmail some things by ourselves, behind our list: mail that was
 * opened there to be archived is made unread again, and what z takes back
 * goes back into the inbox by itself where Gmail's own Undo is not to be had.
 * Gmail says so like anything else, some 0.07 to 0.4s later: "Conversation
 * marked as unread. Undo", "Conversation moved to Inbox. Undo" (live rounds 22
 * and 23), for ten seconds. The user would be offered an Undo for something
 * they never did, and one press of it brings about what they did not want: the
 * mail is read, or archived again after their z.
 *
 * - Which notice is one of those is told by the change Gmail was told of, not
 *   by its words, which are in the user's language: Gmail is told of one
 *   change at a time, and the next one waits for the notice of the one before
 *   (answers.ts). So the notices that come up after such a change, and before
 *   anything else is told, are for it. (Two of our changes can go in one step,
 *   act/pair.ts: Gmail may have one notice for them, or two.)
 * - It is put out of sight before it was painted, and stays so for as long as it
 *   is up, with the room it has on the page (notice.ts: nothing moves for it).
 *   The next notice shows. Gmail's own element is left as it is: whoever
 *   reads the notice (answers.ts) finds it as ever.
 * - What stood there before is gone all the same: Gmail has one notice, and
 *   its Undo is for the last thing it was told. z still takes back what the
 *   user did.
 */
import type { Env } from './env';
import { HUSHED, isNewNotice, noticeUp, type NoticeUp } from './notice';
import { OUR_NOTICE } from './dom';

/** A notice for a change comes within this, ms (0.07 to 0.4s, live). */
export const COMES_MS = 1500;

export class Hush {
  /** The notice as it was at the last look. */
  private seen: NoticeUp | null = null;
  /** Until then a new one is for a change nobody pressed a key for. */
  private until = -Infinity;
  private stops: (() => void)[] = [];

  /** `unasked`: nobody pressed a key for the change with this number. */
  constructor(
    private env: Pick<Env, 'doc' | 'now' | 'after' | 'watch'>,
    private unasked: (cmd: number) => boolean,
  ) {}

  private get root(): HTMLElement {
    return this.env.doc.documentElement;
  }

  /** The notice that is up is one of those. */
  get on(): boolean {
    return this.root.hasAttribute(HUSHED);
  }

  /** Gmail was told of a change at this very moment. `undone`: by its own Undo, and it says no more than that. */
  told(cmd: number, undone: boolean): void {
    if (undone || !this.unasked(cmd)) {
      this.until = -Infinity;
      return;
    }
    const { env } = this;
    // (What is up now came before it.)
    this.look();
    this.until = env.now() + COMES_MS;
    if (this.stops.length) return;
    const gmails = env.doc.querySelector(`div.b8.UC:not([${OUR_NOTICE}])`);
    if (gmails) this.stops.push(env.watch(gmails, () => this.look()));
  }

  /** The notice may be another one by now. */
  look(): void {
    const now = noticeUp(this.env.doc);
    const other = isNewNotice(this.seen, now);
    this.seen = now;
    const ours = this.env.now() < this.until;
    if (other && ours) this.root.setAttribute(HUSHED, '');
    else if (other || !now) this.root.removeAttribute(HUSHED);
    if (!ours && !this.on) this.leave();
  }

  /** Nothing is waited for any more. */
  private leave(): void {
    for (const stop of this.stops.splice(0)) stop();
  }

  stop(): void {
    this.until = -Infinity;
    this.leave();
    this.root.removeAttribute(HUSHED);
  }
}
