/**
 * Mail that was changed in another tab, on the phone or by a rule: when Gmail is
 * asked for it. What the numbers in Gmail's menu tell of that, and what is to
 * be read for it, lib/core/numbers.ts says. Here is the time for it.
 *
 * - They are looked at after each Refresh of ours (app.ts says when that is:
 *   when the number in the title moves, when the tab is looked at again, and
 *   every two minutes), a moment later (SETTLE_MS), for the numbers can come
 *   behind the rows. What the first page shows is known by then.
 * - Never with an email up, and never with anything of the user's still to be
 *   done: Gmail is not sent anywhere then. Nothing is lost by that. The numbers
 *   go on differing, and once the email is closed Gmail's list is loaded afresh
 *   as ever, and they are looked at again.
 * - No sooner than PACE_MS after the last time something was read for them.
 * - The runner makes the search last of all, and ends it at once when the user
 *   wants anything of Gmail (Runner.check). It is made another time then.
 *
 * OUR OWN CHANGES. A search was asked for before the user pressed e, and comes
 * after it: the change waits still, and stands on top of whatever a row says
 * (lib/core/mail.ts). But one Gmail was told of already is another matter. A
 * search goes by what Gmail's server knows, and that hears of a change later,
 * over a minute at times (told.ts): mail archived a moment ago is found "in the
 * inbox", and would be back in our list. So what a search says of mail that Gmail
 * was told something of in the last HELD_MS is not gone by at all.
 */
import type { Core } from '../core/core';
import { Numbers, type Ask, type Said } from '../core/numbers';
import type { PortEvent } from '../core/port';
import type { Runner } from '../core/runner';
import { INBOX, type ThreadId } from '../core/types';
import type { Env } from '../engine/env';
import { HELD_MS } from './told';

/** Between two readings for the numbers, at the least. */
export const PACE_MS = 60_000;
/** So long after the rows of a Refresh, or after anything that was done here, the numbers are taken as they are. */
export const SETTLE_MS = 1_500;
/** Something else is being done: looked at again after this. */
export const AGAIN_MS = 1_000;
/** What Gmail was told is noted no closer together than this. */
const NOTE_MS = 5_000;

export class Elsewhere {
  private numbers: Numbers;
  /** What is to be done about them: they are taken as they are, for the whole inbox was read, or they are compared. */
  private due: 'settle' | 'compare' | null = null;
  private timer: (() => void) | null = null;
  /** The user did nothing for a moment: what they did before is in Gmail's numbers by then. */
  private quiet: (() => void) | null = null;
  private last = -Infinity;
  /** How far the core's counter had come, and when. */
  private marks: { to: number; at: number }[] = [];
  private unwatch: () => void;

  /** `says`: what Gmail's menu says now. */
  constructor(
    private env: Pick<Env, 'now' | 'after'>,
    private core: Core,
    private runner: Pick<Runner, 'idle' | 'check' | 'refresh'>,
    private says: () => Said,
    hidden: () => readonly string[],
  ) {
    this.numbers = new Numbers(core.mail, hidden);
    this.unwatch = core.watch(() => {
      this.mark();
      this.quiet?.();
      this.quiet = env.after(SETTLE_MS, () => {
        this.quiet = null;
        if (core.readThrough) this.numbers.note(says());
      });
    });
  }

  /** What Gmail said, once the core knows it. */
  heard(ev: PortEvent): void {
    if (ev.type !== 'rows' || ev.list !== INBOX) return;
    if (ev.complete || (ev.asked && ev.short)) this.due = 'settle';
    else if (ev.asked) return;
    else this.due ??= 'compare';
    this.wait(SETTLE_MS);
  }

  stop(): void {
    this.unwatch();
    this.quiet?.();
    this.timer?.();
    this.quiet = this.timer = null;
    this.due = null;
  }

  private wait(ms: number): void {
    this.timer?.();
    this.timer = this.env.after(ms, () => {
      this.timer = null;
      this.look();
    });
  }

  private look(): void {
    const { core, runner, due } = this;
    if (!due || !core.readThrough) return;
    const { open, guest } = core.view;
    const up = open !== null || guest !== null;
    // (With an email up it can be long before there is nothing left to be done: they are looked at once it is closed.)
    if (!runner.idle() || core.owes()) return up ? undefined : this.wait(AGAIN_MS);
    if (due === 'settle') {
      this.due = null;
      return this.numbers.settle(this.says());
    }
    if (up) return;
    const left = this.last + PACE_MS - this.env.now();
    if (left > 0) return this.wait(left);
    this.due = null;
    const ask = this.numbers.asks(this.says());
    if (!ask) return;
    this.last = this.env.now();
    if (ask.labels.length) this.search(ask);
    else runner.refresh();
  }

  private search(ask: Ask): void {
    const to = this.served();
    const sure = (id: ThreadId): boolean => !this.core.mail.toldSince(id, to);
    this.runner.check(this.numbers.search(ask.labels), sure, (came, cut) => {
      if (cut) this.numbers.cut(ask);
      else if (came) this.numbers.answered(ask, this.says(), came.rows, came.complete, sure);
      else this.numbers.failed(ask, this.says());
      // (There may be more to it than that search has shown, or it is to be made again.)
      this.due ??= 'compare';
      this.wait(PACE_MS);
    });
  }

  // ---- what Gmail's server knows of ----

  private mark(): void {
    const now = this.env.now();
    const to = this.core.mail.now();
    const last = this.marks.at(-1);
    if (last && (last.to === to || now - last.at < NOTE_MS)) return;
    this.marks.push({ to, at: now });
    while (this.marks.length > 1 && now - this.marks[1]!.at >= HELD_MS) this.marks.shift();
  }

  /** What Gmail was told up to this number of the counter its server has heard of by now. */
  private served(): number {
    const now = this.env.now();
    return this.marks.findLast((m) => now - m.at >= HELD_MS)?.to ?? 0;
  }
}
