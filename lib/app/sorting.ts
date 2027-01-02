/**
 * "Sort existing mail" (lib/sort) and the user's labels (lib/labels) in a tab of
 * Gmail. The options page asks for them, and a tab of Gmail does it, in Gmail's
 * own settings: it has nothing to do with our list, and works with bundles on
 * or off. What works there knows
 * nothing of the app. This hands it what it needs of the tab:
 *
 * - Whose mail it is, as the bundle settings are kept (app.ts): the address
 *   Gmail's page names, and the account's place where it names none.
 * - The way to that page of the settings and back. Gmail is sent there once it
 *   has nothing left to do for us: what the user pressed a moment ago would
 *   have to wait until it is back. It is one more view of Gmail's own, with
 *   our panel beside it and Gmail's own keys, and the core's view stays what
 *   it was: afterwards the same bundle is there with the same row under the
 *   cursor, or the same email. The address is written over, both ways, so
 *   the tab's history is as it was.
 * - Someone who went somewhere else meanwhile stays there.
 * - The engine is told of both ways: what the user was writing under an email is
 *   its to see to.
 */
import { BEHIND } from '../engine/column';
import { accountOf, accountSlot, cleanHash, mainView } from '../engine/dom';
import type { Wheel } from '../engine/env';
import { ACCOUNT_ASK_MS, ACCOUNT_WAIT_MS, type App } from './app';

/** Gmail gets this long to be through with what it does for us. It is sent there all the same then. (The options page waits for that, and for the look at them after it: ASK_MS in lib/options/store.ts.) */
export const FREE_MS = 5_000;
/** How often it is looked whether it is. */
const LOOK_MS = 50;

/** The way to a page of Gmail's settings: goes there, and gives the way back. (`changed`: the labels are not what they were, and the inbox is read afresh.) */
export interface Way {
  out(place: string): Promise<(changed?: boolean) => void>;
}
/** What does the work, for this account's mail. Returns the call that ends it (lib/sort/runner.ts, lib/labels/runner.ts). */
export type Sorter = (account: string, way: Way) => () => void;

/** `app`: what there is while bundles are on. */
export function startSorting(env: Wheel, app: () => App | null, sorter: Sorter): () => void {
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
    out: (place) =>
      new Promise((gone, no) => {
        const began = env.now();
        const look = (): void => {
          // (Nobody else gets their turn before this one is over.)
          if (over) return no(new Error('this tab is through'));
          if (!free() && env.now() - began < FREE_MS) return void env.after(LOOK_MS, look);
          const back = cleanHash(env.hash());
          const caret = app()?.engine.wayOut(place);
          env.go(place);
          gone((changed) => {
            const there = cleanHash(env.hash()) === place;
            if (there) env.go(back);
            caret?.(there);
            if (changed) app()?.refresh();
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
