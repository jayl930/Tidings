/**
 * The new structure in the page's own world, for e2e/v2-cards.mjs: started
 * as the extension starts it in Gmail's tab, with its inbox cut into cards
 * by the test. (The core cuts nothing yet, and the extension's own copy of
 * it runs out of the test's reach. The tab the test runs this in is one the
 * extension leaves alone.)
 *
 * What the test says on the window before: `tidingsKept`, what the user
 * set, and `tidingsCards`, the cards from the top, each with its name and
 * the conversations that belong in it.
 */
import { startApp, type App } from '../../lib/app/app';
import { bootStage } from '../../lib/app/boot';
import type { Kept } from '../../lib/app/item';
import { browserOutside } from '../../lib/app/outside';
import type { ThreadId, ViewKey } from '../../lib/core/types';
import { browserEnv } from '../../lib/engine/browser';

declare global {
  interface Window {
    tidingsKept?: Record<string, unknown>;
    tidingsCards?: { name: string; ids: ThreadId[] }[] | null;
    tidingsApp?: App;
  }
}

const held = new Map<string, unknown>(Object.entries(window.tidingsKept ?? {}));
const kept: Kept = {
  read: (key, fn) => fn(held.get(key) ?? null),
  watch: () => () => {},
  write(key, value, done) {
    held.set(key, value);
    done();
  },
};

bootStage(document);
const app = startApp(browserEnv(window), browserOutside(window, () => {}), kept);
const { core } = app;
core.groups = (key: ViewKey = core.view.key) => {
  const cards = window.tidingsCards;
  if (!cards || key !== 'inbox') return null;
  return cards.map(({ name, ids }) => {
    const mine = new Set(ids);
    return { id: name, name, ids: core.rows(key).filter((id) => mine.has(id)) };
  });
};
core.regroup();
window.tidingsApp = app;
