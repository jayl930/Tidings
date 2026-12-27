/**
 * A long rest: the user has an email up and has touched nothing for half a
 * minute. What nobody waits for goes to Gmail then, where it could go only by
 * leaving that email for a moment ("Mail nobody has seen" in
 * lib/core/runner.ts).
 *
 * That puts a still picture over the email for a second or so. It looks like
 * the email, but it takes no click. Somebody who goes through their mail
 * touches something every few seconds, and even in a long email they scroll
 * well within half a minute: who has not is away from the screen, or somewhere
 * else on it. Much later is no better: a phone lying beside the screen should
 * show the mail as this list does.
 */
export const LONG_MS = 30_000;

export class LongRest {
  private timer: (() => void) | null = null;

  constructor(
    private after: (ms: number, fn: () => void) => () => void,
    private rested: () => void,
  ) {}

  /** The user touches nothing from now on, or (false) they just did. (It may be said more than once.) */
  quiet(on: boolean): void {
    if (!on) return this.stop();
    this.timer ??= this.after(LONG_MS, this.rested);
  }

  stop(): void {
    this.timer?.();
    this.timer = null;
  }
}
