/**
 * When Home asks Gmail. What is on Home of the mail that is not in the
 * inbox only a search of Gmail's tells (lib/core/onHome.ts). It takes Gmail
 * a second or two, so it is asked for
 * - when the tab starts: on Home before anything else is asked of Gmail
 *   (lib/core/runner.ts), as in the structure in use. That it is the user's
 *   own Home it asks for, it waits until their settings are read, which
 *   takes a moment;
 * - when the user asks for a refresh;
 * - when Home comes on screen and the last one is more than a minute old;
 * - while Home is on screen, whenever the inbox is brought up to date;
 * - when the user set other sections;
 * - when there is mail in the inbox of which only a search tells whether it
 *   belongs on Home, because Gmail's rows do not say what is important, and
 *   the last one did not know of it yet: new mail, or mail whose star was
 *   taken off. New mail comes one by one, and each of these searches takes
 *   Gmail off its list: so not sooner than 20 s after the last one
 *   (PACE_MS). And for a star not before Gmail's server knows that it is
 *   off: until then the search finds the mail for it, as if it were
 *   important (lib/core/onHome.ts, `learn`). When that is nobody can see.
 *   What is known is how long a change may be lost with its tab, over a
 *   minute at times: the same two minutes are waited here (told.ts).
 * The runner finds the moment for it, after everything else.
 *
 * A tab that starts on Home shows no rows there until that is answered:
 * rows that come in a second later would push the cards down under the
 * user's eyes. Its cards stand there meanwhile, with grey shapes for their
 * rows (lib/screen/around.ts). But not for longer than 10 s once Gmail has
 * its inbox there, which is as long as the structure in use waits. The rest
 * of the inbox is read after that, and moves nothing that is on screen
 * (lib/core/onHome.ts).
 */
import type { Core } from '../core/core';
import type { Runner } from '../core/runner';
import { HOME, INBOX, type ListKey } from '../core/types';
import type { Env } from '../engine/env';
import { HELD_MS } from './told';

/** Home that comes on screen is asked for again when the last search is older than this. */
export const HOME_OLD_MS = 60_000;
/** New mail of which only a search tells is asked for no sooner than this after the last search. */
export const PACE_MS = 20_000;
/** How long Home waits for its search at the start of a tab, once the inbox is there. */
export const HOME_WAIT_MS = 10_000;
/** How long the user's settings are waited for before Gmail is asked anything, once the inbox is there, and at most. */
export const RULES_MS = 1_000;
export const RULES_MOST_MS = 10_000;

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
  /** What ends the wait for the settings. Null: nothing waits for them. */
  private rules: (() => void)[] | null = null;
  /** Runs while Gmail's server may not know yet of everything Gmail was told. */
  private held: (() => void) | null = null;
  /** The number up to which it does. */
  private sent = 0;
  /** How far the numbers had come, each time that was noted, and its server may not know so much yet. */
  private marks: number[] = [];
  private unwatch: () => void;

  /** `known`: the settings that say what is on Home are the user's own. */
  constructor(
    private env: Env,
    private core: Core,
    private runner: Runner,
    private known: () => boolean = () => true,
  ) {
    core.sent(0);
    this.unwatch = core.watch(() => this.look());
    if (!core.waiting || known()) return;
    runner.hold(true);
    this.rules = [env.after(RULES_MOST_MS, () => this.go())];
  }

  /** Something about the settings is another thing than before. */
  told(): void {
    if (this.rules && this.known()) this.go();
  }

  /** The settings are there, or were waited for long enough. */
  private go(): void {
    if (!this.rules) return;
    for (const stop of this.rules) stop();
    this.rules = null;
    // (Asked for when only the defaults were known, it is another search by now.)
    this.last = this.core.homeSearch();
    this.runner.hold(false);
  }

  /** Gmail is asked as soon as it is free for it. (Where the inbox says it all, the runner asks nothing.) */
  ask(): void {
    this.at = this.env.now();
    this.last = this.core.homeSearch();
    this.runner.search();
  }

  /** The inbox is brought up to date: Home with it, while it is on screen. */
  freshen(): void {
    // (The first one is still to come, and is as fresh as any.)
    if (this.core.view.key === HOME && !this.core.waiting) this.ask();
  }

  /** Something changed in the core. */
  private look(): void {
    const { core } = this;
    const came = core.view.key === HOME && !this.on;
    this.on = core.view.key === HOME;
    // (Until some of the inbox was seen there is no telling how long Gmail takes to be there at all.)
    const there = !core.resorting || core.rows(INBOX).length > 0;
    if (there && this.rules?.length === 1) this.rules.push(this.env.after(RULES_MS, () => this.go()));
    if (core.waiting && there) this.limit ??= this.env.after(HOME_WAIT_MS, () => core.await(false));
    this.hold();
    if (this.at === -Infinity) return;
    const age = this.env.now() - this.at;
    if ((came && age > HOME_OLD_MS) || core.homeSearch() !== this.last || (age > PACE_MS && core.homeUnsure)) this.ask();
  }

  /** What Gmail was told by now its server knows HELD_MS later. How far that was is noted every PACE_MS, for as long as there is any of it: each change has its own time, and none waits for that of the one before. */
  private hold(): void {
    const to = this.core.mail.now();
    if (this.held) return;
    if (to === this.sent) return void (this.marks = []);
    this.marks.push(to);
    this.held = this.env.after(PACE_MS, () => {
      this.held = null;
      const known = this.marks.length * PACE_MS < HELD_MS ? this.sent : this.marks.shift()!;
      if (known !== this.sent) this.core.sent((this.sent = known));
      this.hold();
    });
  }

  stop(): void {
    this.unwatch();
    this.limit?.();
    this.held?.();
    for (const stop of this.rules ?? []) stop();
    this.rules = null;
  }
}
