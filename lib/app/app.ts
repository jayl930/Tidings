/**
 * The new structure, started in Gmail's tab: the core, the runner, the
 * engine and the screen wired together, and the few decisions that belong
 * to none of them: when Gmail's list is brought up to date without anyone
 * asking.
 *
 * Gmail does not keep the list it has on show up to date by itself (seen
 * live, 2026-12-23), so its Refresh is pressed for it:
 * - when the tab is looked at again, or the network is back;
 * - when the number of unread mail in the tab's title moves (a cheap
 *   sign that something happened to the inbox);
 * - every two minutes while the tab is on show.
 * Never more often than once in ten seconds, and the engine only presses
 * when Gmail's list is on show and nothing else is asked of Gmail.
 */
import { DEFAULT_GROUPING, type Grouping } from '../core/bundles';
import { Core } from '../core/core';
import { Runner } from '../core/runner';
import { stageOf } from '../engine/column';
import type { Env } from '../engine/env';
import { GmailPort } from '../engine/gmailPort';
import { installKeys, type KeyMode } from '../screen/keys';
import { List } from '../screen/list';
import { Stage } from '../screen/stage';

/** What the app needs to know of the world around Gmail's page. */
export interface Outside {
  /** `fn` runs when the tab is looked at again, or the network is back. Returns the call that stops it. */
  onWake(fn: () => void): () => void;
  /** The tab is on show. */
  visible(): boolean;
}

export interface Screen {
  /** The screen is made to show how things stand now. */
  update(): void;
  /**
   * `fn` runs, and the screen is drawn once after it, however many changes
   * it made: for whoever hands the runner a word of the engine's.
   */
  during(fn: () => void): void;
  /** Nothing of ours stays on the page, and no key is taken any more. */
  stop(): void;
}

export interface App {
  core: Core;
  runner: Runner;
  engine: GmailPort;
  /** Gmail as it is without us: nothing of ours stays on the page, nothing more is asked of Gmail. */
  stop(): void;
}

/** After the inbox was brought up to date, the next time is this much later at the earliest. */
export const FRESHEN_GAP_MS = 10_000;
/** While the tab is on show the inbox is brought up to date this often, whatever else tells. */
export const FRESHEN_EVERY_MS = 120_000;

/** The number of unread mail as Gmail writes it into the tab's title ("Inbox (3) - …"). */
export const unreadIn = (title: string): string => /\(([\d.,\s]+)\)/.exec(title)?.[1]?.replace(/\D/g, '') ?? '';

/**
 * Our screen on Gmail's page: our own list, what is on show, the keys. It
 * is one computation from how things stand, made again after anything
 * changed: in the core, in what the engine saw of Gmail's page, in
 * Gmail's address. Whoever hands the engine's words to the runner does so
 * through `during`: a word can change the core several times over, and
 * the screen is drawn once for it. The engine has to be started already,
 * so that it has heard of a change of address before the screen goes by
 * it.
 */
export function startScreen(env: Env, core: Core, engine: GmailPort): Screen {
  const doc = env.doc;
  let on = true;
  /** Inside `during`: the screen is drawn when it is over. */
  let held = 0;
  let owed = false;
  /** Something our list is drawn from changed since it was last drawn: the core, or what the engine read of Gmail's rows. */
  let stale = true;
  const list = new List(core, engine);
  const stage = new Stage(
    doc,
    core,
    {
      homeView: () => engine.homeView(),
      atHome: () => engine.atHome(),
      get broken() {
        return engine.broken;
      },
      showing: () => engine.showing(),
    },
    (frame) => {
      list.into(frame.body);
      stale = true;
    },
  );
  const update = (): void => {
    if (!on) return;
    if (held) {
      owed = true;
      return;
    }
    stage.update();
    if (!stale) return;
    stale = false;
    list.render();
  };
  /** The list has to be drawn again, not only what is on show. */
  const redraw = (): void => {
    stale = true;
    update();
  };
  /** What the keys go by, as things stand at the moment of the key. */
  const keyMode = (): KeyMode => {
    update();
    const s = stageOf(doc);
    if (s === 'list' || s === 'list-split') return core.view.open === null ? 'list' : 'coming';
    if (s !== 'read' && s !== 'read-split') return 'off';
    // Gmail's own keys are about the email in its reader: they get through only while that is the email being
    // read and Gmail is not on its way to another.
    if (engine.moving || engine.showing() !== core.view.open) return s === 'read' ? 'changing' : 'coming';
    return s === 'read' ? 'reading' : 'reading-split';
  };
  const stops = [core.watch(redraw), installKeys(doc, core, keyMode), env.onHash(update)];
  engine.onLook = redraw;
  update();
  return {
    update,
    during(fn) {
      held++;
      try {
        fn();
      } finally {
        if (!--held && owed) {
          owed = false;
          update();
        }
      }
    },
    stop() {
      if (!on) return;
      on = false;
      engine.onLook = null;
      for (const s of stops.splice(0)) s();
      list.stop();
      stage.stop();
    },
  };
}

export function startApp(env: Env, outside: Outside, grouping: () => Grouping = () => DEFAULT_GROUPING): App {
  const doc = env.doc;
  const core = new Core(grouping);
  let on = true;
  let screen: Screen | null = null;
  const engine: GmailPort = new GmailPort(
    env,
    (ev) => {
      if (!screen) return runner.handle(ev);
      screen.during(() => {
        runner.handle(ev);
        screen!.update();
      });
    },
    () => core.mail.tick(),
  );
  const runner = new Runner(core, engine);

  // ---- bringing Gmail's list up to date ----
  let cool: (() => void) | null = null;
  let wanted = false;
  const freshen = (): void => {
    if (!on) return;
    if (cool) {
      wanted = true;
      return;
    }
    engine.freshen();
    cool = env.after(FRESHEN_GAP_MS, () => {
      cool = null;
      if (!wanted) return;
      wanted = false;
      freshen();
    });
  };
  let unread = unreadIn(doc.title);
  const retitled = (): void => {
    const now = unreadIn(doc.title);
    if (now === unread) return;
    unread = now;
    freshen();
  };
  let tick: (() => void) | null = null;
  const every = (): void => {
    tick = env.after(FRESHEN_EVERY_MS, () => {
      if (outside.visible()) woken();
      every();
    });
  };
  /** The tab is looked at (again): the screen is seen to as well, should anything have gone unnoticed. */
  const woken = (): void => {
    screen?.update();
    freshen();
  };

  const title = doc.querySelector('title');
  const stops = [outside.onWake(woken), ...(title ? [env.watch(title, retitled)] : [])];
  engine.start();
  screen = startScreen(env, core, engine);
  runner.refresh();
  every();

  return {
    core,
    runner,
    engine,
    stop() {
      if (!on) return;
      on = false;
      for (const s of stops.splice(0)) s();
      cool?.();
      tick?.();
      engine.stop();
      screen?.stop();
    },
  };
}
