/**
 * "Sort existing mail" (lib/sort) in a tab of the new structure. The options
 * page asks for it, and a tab of Gmail does it, in Gmail's own settings: it
 * has nothing to do with our list, and works with bundles on or off. What
 * works there is shared with the structure in use, and knows neither. This
 * hands it what it needs of the tab:
 *
 * - Whose mail it is, as the bundle settings are kept (app.ts): the address
 *   Gmail's page names, and the account's place where it names none.
 * - The way to Gmail's list of filters and back. Gmail is sent there once it
 *   has nothing left to do for us: what the user pressed a moment ago would
 *   have to wait until it is back. It is one more view of Gmail's own, with
 *   our panel beside it and Gmail's own keys, and the core's view stays what
 *   it was: afterwards the same bundle is there with the same row under the
 *   cursor, or the same email. The address is written over, both ways, so
 *   the tab's history is as it was.
 * - Someone who went somewhere else meanwhile stays there.
 */
import { BEHIND } from '../engine/column';
import { accountOf, accountSlot, cleanHash, mainView } from '../engine/dom';
import type { Env } from '../engine/env';
import { ACCOUNT_ASK_MS, ACCOUNT_WAIT_MS, type App } from './app';

/** Where Gmail lists its filters. */
export const FILTERS = 'settings/filters';
/** Gmail gets this long to be through with what it does for us. It is sent there all the same then. (The options page gives up on a tab that does not answer after 10 s.) */
export const FREE_MS = 5_000;
/** How often it is looked whether it is. */
const LOOK_MS = 50;

/** The way to Gmail's filters: goes there, and gives the way back. */
export interface Way {
  out(): Promise<() => void>;
}
/** What does the work, for this account's mail. Returns the call that ends it (lib/sort/runner.ts). */
export type Sorter = (account: string, way: Way) => () => void;

/** `app`: what there is while bundles are on. */
export function startSorting(env: Env, app: () => App | null, sorter: Sorter): () => void {
  const { doc } = env;
  let end: () => void = () => {};
  let over = false;

  /** Nothing is with Gmail, nothing waits that it could be told where it is now, and no reply is still to be saved there. (What waits for the end of a reading waits for that all the same.) */
  const free = (): boolean => {
    const a = app();
    // (Where Gmail stands behind our list with nothing to do, it comes back first: lib/engine/ahead.ts.)
    a?.engine.ahead.pause(FREE_MS);
    return !a || (a.runner.done && !a.engine.staying && !doc.documentElement.hasAttribute(BEHIND));
  };
  const way: Way = {
    out: () =>
      new Promise((gone) => {
        const began = env.now();
        const look = (): void => {
          if (over) return;
          if (!free() && env.now() - began < FREE_MS) return void env.after(LOOK_MS, look);
          const back = cleanHash(env.hash());
          env.go(FILTERS);
          gone(() => {
            if (cleanHash(env.hash()) === FILTERS) env.go(back);
          });
        };
        look();
      }),
  };

  /** `left`: for so long Gmail's page is still asked whose it is, once it shows anything. */
  const who = (left: number): void => {
    const account = accountOf(doc) ?? (left <= 0 ? accountSlot(doc.location?.pathname ?? '') : null);
    end = account === null ? env.after(ACCOUNT_ASK_MS, () => who(mainView(doc) ? left - ACCOUNT_ASK_MS : left)) : sorter(account, way);
  };
  who(ACCOUNT_WAIT_MS);

  return () => {
    over = true;
    end();
  };
}
