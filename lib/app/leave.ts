/**
 * How our screen goes when the user switches bundles off with the tab open.
 * At the end nothing of ours is on the page, and Gmail is on its inbox, or
 * on what the user has up: an email, a view of Gmail's own.
 *
 * - The panel folds away in front of the user (lib/engine/turn.ts).
 * - What they did up to then is still told to Gmail: the row they archived
 *   with the key before is gone from their list already. That takes a tenth
 *   of a second where Gmail has the mail at hand, and a second or two where
 *   it has to look it up. Nothing new is begun, and a change that cannot be
 *   told where Gmail is now is given up (lib/core/runner.ts, `finish`).
 * - Our list stands in front of Gmail's column until Gmail is through and
 *   has its own list on show again: nobody sees what was opened behind ours.
 *   Then all of ours goes in one step.
 * - Not for ever: a Gmail that does not get there keeps nobody waiting for
 *   longer than LEAVE_MS. What it was not told by then it is never told, and
 *   it is taken back to its inbox from wherever it was sent.
 * - Gmail's column has another width afterwards, and Gmail is told
 *   (`measured`).
 */
import type { Runner } from '../core/runner';
import { BEHIND, panelOf, stageOf } from '../engine/column';
import { mainView, pageOf } from '../engine/dom';
import type { Env } from '../engine/env';
import type { GmailPort } from '../engine/gmailPort';
import { maySlide } from '../engine/slides';
import { foldAway, FOLDED_MS, measured, unfold } from '../engine/turn';

/** Gmail gets this long to be told what is still to be told, and to be back on its inbox, ms. */
export const LEAVE_MS = 5000;
/** How often it is looked whether that is so, ms. */
const LOOK_MS = 20;

/** What is to go. */
export interface Leaving {
  env: Env;
  runner: Runner;
  engine: GmailPort;
  /** Whatever stands open over our screen closes. */
  close(): void;
  /** Nothing of ours is on the page any more, and nothing more is asked of Gmail. */
  stop(): void;
}

/** `moves`: the panel folds away in front of the user. `done` runs once it is all over. Returns the call that ends it before that, without `done`. */
export function leave(app: Leaving, moves: boolean, done: () => void): () => void {
  const { env, runner, engine } = app;
  const { doc } = env;
  const began = env.now();
  app.close();
  runner.finish();
  engine.ahead.pause(LEAVE_MS);
  foldAway(doc);
  /** The user sees that, and is to see it through. */
  const folds = moves && panelOf(doc) !== null && maySlide(doc);

  /** Our list is on show, and Gmail's column behind it. */
  const ours = (): boolean => stageOf(doc) === 'list' || stageOf(doc) === 'list-split';
  /** Gmail has nothing left to do for us, and can be seen as it is. */
  const ready = (): boolean => {
    if (!runner.done || doc.documentElement.hasAttribute(BEHIND)) return false;
    return !ours() || (mainView(doc) === engine.homeView() && pageOf(env.hash()) === 1);
  };
  const end = (): void => {
    app.stop();
    measured(env);
    done();
  };
  let wait: () => void;
  const look = (): void => {
    const past = env.now() - began;
    // (A read of the inbox that was cut short leaves Gmail on a further page of it, or on its way there.)
    if (runner.done && ours() && (pageOf(env.hash()) ?? 1) > 1) engine.env.go('us', 'inbox');
    if (past >= LEAVE_MS || (past >= (folds ? FOLDED_MS : 0) && ready())) return end();
    wait = env.after(LOOK_MS, look);
  };
  wait = env.after(folds ? FOLDED_MS : 0, look);
  return () => {
    wait();
    unfold(doc);
  };
}
