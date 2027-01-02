/**
 * Whose mail it is, as what we keep goes by: the address Gmail's page names,
 * and the account's place among the signed-in ones where it names none. Gmail's
 * top bar says it, which is there up to a second before its list, and may come
 * after it. So the page is watched until it says so.
 */
import { accountOf, accountSlot } from '../engine/dom';
import type { Env } from '../engine/env';

/** So long the page gets to say it once its mail is there. After that the account's place stands in, for good. */
export const ACCOUNT_WAIT_MS = 5000;

export interface Whose {
  /** The page is looked at now: `there` may be another thing than before with nothing changed on it. */
  look(): void;
  stop(): void;
}

/** `use` is told once, at once where the page says it already. `there`: Gmail's mail is there. */
export function whose(env: Env, there: () => boolean, use: (account: string) => void): Whose {
  const { doc } = env;
  let bound: (() => void) | null = null;
  let over = false;
  const stop = (): void => {
    over = true;
    unwatch();
    bound?.();
  };
  const is = (account: string): void => {
    stop();
    use(account);
  };
  const look = (): void => {
    if (over) return;
    const account = accountOf(doc);
    if (account !== null) is(account);
    else if (there()) bound ??= env.after(ACCOUNT_WAIT_MS, () => is(accountOf(doc) ?? accountSlot(doc.location?.pathname ?? '')));
  };
  const unwatch = env.watch(doc.documentElement, look);
  look();
  return { look, stop };
}
