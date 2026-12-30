/**
 * The new structure and the stand-in for Gmail in one page, for
 * e2e/v2-search.mjs. The extension runs in a world of its own, where a test
 * cannot reach its engine, and nobody on the screen asks for a search yet.
 * So the app is started here by the page itself, with the browser as its
 * world as in Gmail's tab, and the test has it as `tidings` on the window.
 *
 * `ask` is what the test asks of the engine by itself. The runner takes
 * that for a request of its own that is still with Gmail, and asks for
 * nothing else until the answer is in. The core hears of it as it will of a
 * search it has asked for.
 */
import './gmail';
import { DEFAULT_PREFS, PREFS_KEY } from '../../lib/app/stored';
import { startApp, type App } from '../../lib/app/app';
import type { PortEvent } from '../../lib/core/port';
import type { ListKey } from '../../lib/core/types';
import { browserClock } from '../../lib/app/outside';
import { joinTabs } from '../../lib/app/tabs';
import { browserEnv } from '../../lib/engine/browser';

export interface Hook {
  app: App;
  /** The engine reads `list`: what it answers, and how long it took, ms. */
  ask(list: ListKey): Promise<{ ev: Extract<PortEvent, { type: 'rows' }>; ms: number }>;
}

declare global {
  interface Window {
    tidings?: Hook;
  }
}

/** Nothing is kept anywhere: the user has set nothing but this. */
const kept = {
  read: (key: string, fn: (value: unknown) => void) => void setTimeout(() => fn(key === PREFS_KEY ? DEFAULT_PREFS : null), 1),
  watch: () => () => {},
  write: (_key: string, _value: unknown, done: (kept: boolean) => void) => void setTimeout(() => done(true), 1),
};

const begin = (): void => {
  const app = startApp(browserEnv(window), { onWake: () => () => {}, onSight: () => () => {}, visible: () => true, options: () => {}, clock: browserClock(window), joins: () => joinTabs(window) }, kept);
  const { runner, engine, core } = app;
  const turn = runner as unknown as { busy: boolean };
  let waits: ((ev: Extract<PortEvent, { type: 'rows' }>) => void) | null = null;
  const handle = runner.handle.bind(runner);
  runner.handle = (ev) => {
    const done = ev.type === 'rows' && ev.asked ? waits : null;
    if (done) waits = null;
    handle(ev);
    if (done && ev.type === 'rows') done(ev);
  };
  window.tidings = {
    app,
    ask: (list) =>
      new Promise((done) => {
        const since = performance.now();
        turn.busy = true;
        waits = (ev) => done({ ev, ms: performance.now() - since });
        engine.read(list, core.mail.tick());
      }),
  };
};
// (The page builds itself in a task of its own, asked for before this one.)
setTimeout(begin, window.tidingsSetup.lateMs ?? 0);
