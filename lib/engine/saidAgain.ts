/**
 * An email that was asked for, and that Gmail never set out for: its address
 * is said once more.
 *
 * The rule: where Gmail was sent on to an email from one of ours under '#all',
 * the user still waits for that email, it is not up AGAIN_MS later, and Gmail
 * does not say that it is loading anything, it is asked for once more, once.
 *
 * Live round 24, 4 of 49 quick openings: sent to '#all/X' to change that one,
 * and on to '#inbox/Y' some 50ms later, for the user had asked for Y by then,
 * nothing came of it for 1.8 to 2.8s. As it leaves '#all/X' by itself Gmail
 * can let an address go by that comes in that moment (so it reads, it was not
 * seen: what we know is that Y was there 0.2s after it was asked for the next
 * time). Until then the email was waited for as long as any (OPEN_MS).
 *
 * Nothing on the page tells such an address from one that Gmail is slow over:
 * by its address the old view stays until the new text is there, 6 of 6. So it
 * goes by the time. An email Gmail has is up after 64 to 157ms, one it has to
 * load after 471 to 1047 (F1 and F2 of that round), and after 2 to 3s in an
 * hour in which its server was slow. AGAIN_MS is past the first two. Said again
 * in a slow hour nothing is lost: the request that is under way ends and is
 * kept (H2), and an email that comes up twice for it is seen to (strays.ts,
 * `twice`).
 *
 * An email asked for from a list, or from another email, was never lost. That
 * goes for the list Gmail stands on behind ours as well (ahead.ts), from where
 * most of them are asked for.
 *
 * Whoever has gone on to another email by then, or has closed this one, does
 * not get it: Gmail would have it up for nobody, and mark it as read. It is
 * given up instead, and what they are at by now has its turn at once.
 *
 * The browser tells nobody of an address the tab is at already. So Gmail is
 * sent to its inbox first, which is what our list stands for anyway, and on
 * from there once it has heard of that (GAP_MS: an address set 30ms after
 * another one is gone to at once, live round 13). Both are written over the
 * step the tab is on: its history is as long as before.
 */
import { cleanHash } from './dom';
import type { Env } from './env';

export const AGAIN_MS = 1_200;
export const GAP_MS = 30;

export class SaidAgain {
  private due: { to: string; since: number; between: boolean } | null = null;

  constructor(
    private env: Env,
    private loading: () => boolean,
    private settle: () => void,
  ) {}

  /** Gmail was sent on to this address from an email of ours. */
  sent(to: string): void {
    this.due = { to, since: this.env.now(), between: false };
    this.env.after(AGAIN_MS, this.settle);
  }

  /** The email is up, or is not waited for any more. */
  drop(): void {
    this.due = null;
  }

  /** Gmail is at its inbox for the moment, on its way there once more. */
  get between(): boolean {
    return !!this.due?.between && cleanHash(this.env.hash()) === 'inbox';
  }

  /**
   * At each look at which it is not up. `wanted`: the user still waits for it.
   * 'said': it is being said again, and that Gmail is at its inbox is nobody's
   * word. 'over': it was lost, and nobody waits for it any more.
   */
  again(wanted: boolean): 'said' | 'over' | null {
    const { due, env } = this;
    if (!due) return null;
    const at = cleanHash(env.hash());
    const waited = env.now() - due.since;
    // (The user, or Gmail, has gone somewhere else.)
    if (at !== (due.between ? 'inbox' : due.to)) return this.drop(), null;
    if (!due.between && (waited < AGAIN_MS || this.loading())) return null;
    if (!wanted) return this.drop(), 'over';
    if (due.between) {
      if (waited < GAP_MS) return 'said';
      this.drop();
      env.go(due.to);
      return 'said';
    }
    this.due = { to: due.to, since: env.now(), between: true };
    env.go('inbox');
    env.after(GAP_MS, this.settle);
    return 'said';
  }
}
