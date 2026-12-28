/**
 * What Gmail was told, shows as done, and may lose all the same. Gmail keeps
 * a change to itself for a while before its server hears of it: over a minute
 * at times, with the tab in front (live rounds 10 and 11). A tab that is
 * loaded anew in that time loses it, without a word: the mail the user
 * archived a moment ago is back. That is so in Gmail without us as well.
 *
 * So such a change stays written down for a while longer (HELD_MS), marked as
 * told, and the next tab makes it once more where the mail is as it was
 * before the key.
 *
 * That may be wrong. The change may have come through, and the user may have
 * taken it back somewhere else, on a phone: nothing in Gmail's list tells
 * that from a change that was lost. What keeps it unlikely is the time alone.
 * Two minutes after the key it is over, also for a tab that is opened later:
 * for the mistake somebody has to press e here, bring the mail back on the
 * phone and open Gmail here again, all within that. An hour later it would be
 * likely: mail marked as unread at the desk is read on the way home, and mail
 * brought back is archived there. So what was lost with a tab that was closed
 * for the night stays lost, as it is without us.
 *
 * The same two minutes hold for a change that Gmail was given and had not shown
 * yet to have made as the tab went: it may have come through just as well, and
 * the mail be brought back elsewhere since. They count from when that tab was
 * last there with it (`given`): from the press, and made new every RENEW_MS for
 * as long as it stays open. A tab that is there sees for itself what becomes of
 * the mail. What Gmail was never given has no such end. Gmail cannot have
 * made it, and the archive of a tab that was closed is made the next day.
 *
 * What Gmail itself does to send it is no measure: that the tab was out of
 * sight and is back has it sent most of the time (13 of 16), and its question
 * before a page goes says nothing.
 *
 * Written down are the last word on each thing of each conversation, and
 * nothing that was decided anew since: by the user here, whether with a key
 * or with Gmail's own buttons, or anywhere else, where this tab has heard of
 * it.
 */
import type { Owing } from './owedNotes';

/** So long after Gmail was told a change may be lost, and is made again by the next tab, ms. */
export const HELD_MS = 120_000;

/** So often a tab says that it is still there with a change Gmail was given and has not shown to have made, ms. (Out of sight its timers run once a minute.) */
export const RENEW_MS = 30_000;

export class Told {
  /** By what it is about. */
  private all = new Map<string, Owing>();
  private timer: (() => void) | null = null;

  /** `over`: some of it has had its time, and is not to be written down any more. */
  constructor(
    private clock: { now(): number; after(ms: number, fn: () => void): () => void },
    private over: () => void,
  ) {}

  /** Gmail has made this change. */
  add(thing: string, o: Owing): void {
    this.all.delete(thing);
    this.all.set(thing, { ...o, told: this.clock.now() });
    this.wait();
  }

  /** Somebody has decided otherwise. */
  drop(thing: string): void {
    this.all.delete(thing);
  }

  /** What is to be written down, but for what `stands` says no to. `gone` says of which it is known that it is not so any more: those are dropped. */
  now(stands: (thing: string) => boolean, gone: (o: Owing) => boolean): Owing[] {
    for (const [thing, o] of this.all) if (!fresh(o, this.clock.now()) || gone(o)) this.all.delete(thing);
    return [...this.all].filter(([thing]) => stands(thing)).map(([, o]) => o);
  }

  stop(): void {
    this.timer?.();
    this.timer = null;
  }

  private wait(): void {
    if (this.timer) return;
    const [first] = this.all.values();
    if (!first) return;
    this.timer = this.clock.after(first.told! + HELD_MS - this.clock.now() + 1, () => {
      this.timer = null;
      this.over();
      this.wait();
    });
  }
}

/** It is not so long ago that Gmail was told, or it never was. */
export const fresh = ({ told, given }: Owing, now: number): boolean => {
  const since = told ?? given;
  return since === undefined || now - since <= HELD_MS;
};
