/**
 * For random use (randomRun.ts): what the rules may not ask of the product,
 * since the user has just done something with Gmail itself, and what they do
 * ask of it about mail nobody has seen.
 */
import type { View } from '../core/view';
import type { Facts, Op, ThreadId } from '../core/types';

/** What the user pressed in Gmail is seen after this long at the latest. */
const SEEN_MS = 200;

/**
 * This mail was up in Gmail's reader (`shows`: as far as the runner knows),
 * and a key of the user's own has taken Gmail from there in this moment
 * (`handAt`). A change to it that is told right then is meant for the email
 * that is up, as the one the user has open always goes first.
 */
export const stillUp = (id: ThreadId, shows: ThreadId | null, now: number, handAt: number): boolean => id === shows && now - handAt <= SEEN_MS;

/**
 * The email the user went to by its address had no row on our screen, and has
 * one now, by a star they gave it in Gmail's reader for one. From here on it
 * is the email being read, and the cursor is on it (Core.takeIn).
 */
export const takenIn = (guest: ThreadId | null, { open, cursor }: Pick<View, 'open' | 'cursor'>): boolean => guest !== null && open === guest && cursor === guest;

/**
 * The user has sent Gmail on (to its Sent, to a search, to another email), and
 * it has the email they were on up until that is in: its `address` names this
 * one (`names`) no more. Whether that is seen nobody can say, and nothing is
 * asked of it. Seed "3303,paged" of lib/fakepage: up for 0.13s, away for
 * something else that Gmail was told, and up again for 0.37s on the way to
 * Sent. With the inbox's address it is on its way to our list: whether that
 * stands before it the page says.
 */
export const onItsWayOut = (address: string, names: readonly string[]): boolean => !/^inbox(\/p\d+)?$/.test(address) && !names.some((name) => address.endsWith('/' + name));

/**
 * Gmail has this mail as unread, and has made a "mark as unread" of ours for
 * it since it came up (`did` from `from` on; `about`: the mail a command is
 * for). It does not mark it as read by itself after that. That Gmail has it
 * as unread is not enough: it marks an email up to 3s after it came up, and
 * until then a "mark as unread" is what keeps it from that. (One that finds
 * the mail unread still is in `did` with no mail to its name.)
 */
export const unreadSince = (id: ThreadId, from: number, did: readonly { cmd: number; op: Op }[], box: ReadonlyMap<ThreadId, Pick<Facts, 'unread'>>, about: (cmd: number) => readonly ThreadId[] | undefined): boolean =>
  !!box.get(id)?.unread && did.slice(from).some((d) => d.op.type === 'read' && !d.op.on && !!about(d.cmd)?.includes(id));

/** The rule is 0.3s (SEEN_MS in lib/screen/unseen.ts). It counts from a frame, and one is painted every 16ms: nothing is asked of what is this near to it, ms. */
const NEAR = { less: 280, more: 340 };

/**
 * Mail nobody has seen is not read, and mail somebody has seen is not made
 * unread again. This goes by what the page has on show at each moment, not by
 * what the product takes for seen.
 *
 * Gmail does not mark every email as read that the user has read. One it still
 * has as unread as they leave it (`unread`) stays so, and seen or not, it is
 * put back to that when Tidings opens it behind our list later on. Seeds 3400
 * and "3386,paged" of lib/fakepage.
 */
export class SeenMail {
  /** The email that is up, unread as it came up: since when it is on show without a break, and for how long it was at most. `perhaps`: something was done meanwhile that may count, or a picture of it stood there, or it was on its way out. */
  private up: { id: ThreadId; since: number | null; most: number; perhaps: boolean } | null = null;
  /** Gone on from before anybody had seen it: it has to be unread again. */
  private unseen = new Set<ThreadId>();
  /** On show for long enough, and read in Gmail as it was left: nothing but the user makes it unread. */
  private seen = new Set<ThreadId>();

  constructor(private unread: (id: ThreadId) => boolean = () => false) {}

  /** Gmail has this one up from now on (null: none), and the user is on `on`. `unread`: on our screen it was. */
  cameUp(id: ThreadId | null, unread: boolean, now: number): void {
    if (id !== null && id === this.up?.id) return;
    const left = this.up?.id;
    this.over(now);
    if (left !== undefined && this.unread(left)) this.seen.delete(left);
    if (id === null) return;
    this.unseen.delete(id);
    this.seen.delete(id);
    this.up = unread ? { id, since: null, most: 0, perhaps: false } : null;
  }

  /** At each moment: the email that is on show, itself. `perhaps`: a picture stands there, of whichever, or it is on its way out. */
  looks(id: ThreadId | null, now: number, perhaps = false): void {
    const { up } = this;
    if (!up) return;
    up.perhaps ||= perhaps && id === up.id;
    const on = id === up.id && !perhaps;
    if (up.since !== null) up.most = Math.max(up.most, now - up.since);
    up.since = on ? (up.since ?? now) : null;
  }

  /** The user did something that may be about the email that is up. */
  touches(): void {
    if (this.up) this.up.perhaps = true;
  }

  /** Somebody has decided whether this one is read: the user, by a key or in Gmail, or anybody elsewhere. Or nothing came of making it unread again. */
  decided(id: ThreadId): void {
    this.unseen.delete(id);
    this.seen.delete(id);
    if (this.up?.id === id) this.up = null;
  }

  /** The user has just picked something in a menu of Gmail's: mail that was read or unread before that (`were`) and is not any more is so by their word. (The engine need not hear of it: seed "314,clicks" of lib/fakepage, "Mark as read" in a menu that came up late.) */
  picked(were: ReadonlyMap<ThreadId, boolean>, box: ReadonlyMap<ThreadId, { unread: boolean }>): void {
    for (const [id, unread] of were) if (box.get(id)?.unread !== unread) this.decided(id);
  }

  /** It was up long enough: it is not made unread for want of being seen. (While it is up, Gmail may be about to mark it.) */
  wasSeen(id: ThreadId, now: number): boolean {
    if (this.up?.id === id) this.over(now);
    return this.seen.has(id);
  }

  /** All that has to be unread by now. */
  get due(): readonly ThreadId[] {
    return [...this.unseen];
  }

  private over(now: number): void {
    const { up } = this;
    this.up = null;
    if (!up) return;
    const most = Math.max(up.most, up.since === null ? 0 : now - up.since);
    if (most > NEAR.more) this.seen.add(up.id);
    else if (most < NEAR.less && !up.perhaps) this.unseen.add(up.id);
  }
}
