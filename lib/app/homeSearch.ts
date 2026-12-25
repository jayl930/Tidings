/**
 * When Home asks Gmail. What is on Home of the mail that is not in the
 * inbox only a search of Gmail's tells (lib/core/onHome.ts). It takes Gmail
 * a second or two, so it is asked for
 * - when the tab starts, and when the user asks for a refresh;
 * - when Home comes on screen and the last one is more than a minute old;
 * - while Home is on screen, whenever the inbox is brought up to date;
 * - when the user set other sections.
 * The runner finds the moment for it, after everything else.
 *
 * A tab that starts on Home shows no rows there until it is known what is
 * on it: rows that come in a second later would push the cards down under
 * the user's eyes. Its cards stand there meanwhile, with grey shapes for
 * their rows (lib/screen/around.ts). But not for longer than 10 s after the
 * inbox was read, which is as long as the structure in use waits.
 */
import type { Core } from '../core/core';
import type { Runner } from '../core/runner';
import { HOME, type ListKey } from '../core/types';
import type { Env } from '../engine/env';

/** Home that comes on screen is asked for again when the last search is older than this. */
export const HOME_OLD_MS = 60_000;
/** How long Home waits for its search at the start of a tab, once the inbox was read. */
export const HOME_WAIT_MS = 10_000;

/** Gmail's bare inbox: no address at all, or just that. A tab opened on it starts on Home. */
export const isBareInbox = (address: string): boolean => address === '' || address === 'inbox';

export class HomeSearch {
  /** When the last one was asked for, and which it was. */
  private at = -Infinity;
  private last: ListKey | null = null;
  /** Home was on screen when this was last looked at. */
  private on = false;
  /** Ends the wait at the start. */
  private limit: (() => void) | null = null;
  private unwatch: () => void;

  constructor(
    private env: Env,
    private core: Core,
    private runner: Runner,
  ) {
    this.unwatch = core.watch(() => this.look());
  }

  /** Gmail is asked as soon as it is free for it. (Where the inbox says it all, the runner asks nothing.) */
  ask(): void {
    this.at = this.env.now();
    this.last = this.core.homeSearch();
    this.runner.search();
  }

  /** The inbox is brought up to date: Home with it, while it is on screen. */
  freshen(): void {
    if (this.core.view.key === HOME) this.ask();
  }

  /** Something changed in the core. */
  private look(): void {
    const { core } = this;
    const came = core.view.key === HOME && !this.on;
    this.on = core.view.key === HOME;
    // (Until the inbox was read there is no telling how long Gmail takes to be there at all.)
    if (core.waiting && !core.resorting) this.limit ??= this.env.after(HOME_WAIT_MS, () => core.await(false));
    if (this.at === -Infinity) return;
    if ((came && this.env.now() - this.at > HOME_OLD_MS) || core.homeSearch() !== this.last) this.ask();
  }

  stop(): void {
    this.unwatch();
    this.limit?.();
  }
}
