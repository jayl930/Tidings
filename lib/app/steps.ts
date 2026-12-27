/**
 * The browser's Back and Forward, for the screens of ours. In the structure in
 * use a bundle is a search of Gmail's, and to go to one is a step of the tab's
 * history. Here Gmail's address says nothing of the screen, and Back led from a
 * bundle to the step below it, on which nothing was any different: a dead Back
 * (live 2026-12-27, round 25).
 *
 * THE RULE. Back undoes the last thing the user went to, and each Back changes
 * what is on show, or leaves the page:
 * - Every screen they go to (a bundle, Home, the whole inbox) is one step. Back
 *   leads to the screen before, with the cursor on the mail it was on.
 * - A bundle passed by in less than PASS_MS is none: the arrow keys in the panel
 *   go through many (the structure in use sends Gmail there after as long).
 * - An email is one step more for as long as it is up, however many are read
 *   one after the other. Closed, its step goes (`spare`, in lib/engine/env.ts), and Back leads to the screen before
 *   the list it was opened from. So it is where Gmail leaves the email by itself, for its list and by a step of its
 *   own, as it does for what is archived: that step goes as well, or the next email comes in its place (Env.go). (Each
 *   email read and archived was two steps more, and Back led through all of them again, one after the other.) A bundle clicked with an email up has the step
 *   of that.
 * - It leads to no email that was archived or deleted since, but on to the list that was opened from. Taken back (z), it is there again.
 * - "View all" is no step: Back leads to what was on show before the bundle.
 * - Neither is a way the screen went by itself, from a bundle that was emptied to
 *   the next one: an empty bundle is no place to go back to.
 * - Gmail's own views are its own steps, and stay below the bundle that is clicked
 *   from there.
 * - Where Gmail is sent behind our list never is one (lib/engine/away.ts).
 * - While Gmail is away from the email that is up (a trip: the head of
 *   lib/core/runner.ts) it has none on show, so nothing in it tells that the user
 *   left one. Back closes the email all the same, as Escape does (`leaves`). What
 *   Gmail is being told meanwhile is told, or goes later, as after any key.
 *
 * HOW. What the steps hold is kept in a list beside the history, by the key
 * the browser gives each step, and in the tab's own storage: the history is
 * still there when the tab is loaded anew, and so is this. Nothing is written into
 * history.state, which is Gmail's. A step of the same screen as the one before
 * can still come to be (Gmail adds one of its own, or the user is quicker than
 * the step of an email goes): Back goes one further there, and never out of the
 * page by itself.
 */
import type { Core } from '../core/core';
import { bundleOf, type ThreadId, type ViewKey } from '../core/types';
import { cleanHash, emailIn, isHome, mainView, pageOf } from '../engine/dom';
import type { Env } from '../engine/env';
import { longId } from '../engine/token';

/** A screen that was on show for less than this is not come back to, ms. */
export const PASS_MS = 200;
/** So many steps are known, the latest: as many as a browser keeps (Chromium). At its fullest that is some 4 KB in the tab's storage. */
export const MAX_STEPS = 50;
export const STEPS_NOTE = 'tidings-steps';
/** The address of an email, and of no page of a list. */
const AN_EMAIL = /^(?:inbox|all)\/(?!p\d+$)(.+)$/;

/** What a step shows, and whether it holds that screen or is one of an email over it. */
export interface Held {
  key: ViewKey;
  cursor: ThreadId | null;
  holds: boolean;
  /** It is that of an email Gmail has left by itself, for its list and by a step of its own on top: nobody comes back to it, until something is up on it again. */
  left?: boolean;
  /** It is that of an email (`cursor`) which was in the inbox as it was up: archived or deleted since, nobody comes back to it. */
  mail?: boolean;
}
export type Known = [step: string, is: Held][];

/** Where that is written down. */
export interface StepNotes {
  read(): Known;
  keep(known: Known): void;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** `store`: the tab's own, handed over as a call, because reaching for a blocked one throws. */
export function stepNotes(store: () => Store | null | undefined): StepNotes {
  let said = '';
  return {
    read() {
      try {
        const all = JSON.parse(store()?.getItem(STEPS_NOTE) ?? '[]') as unknown;
        if (!Array.isArray(all)) return [];
        return all.flatMap((one: unknown): Known => {
          const [step, key, cursor, holds] = Array.isArray(one) ? (one as unknown[]) : [];
          return typeof step === 'string' && typeof key === 'string' && key ? [[step, { key, cursor: typeof cursor === 'string' ? cursor : null, holds: holds === 1, ...(holds === 2 ? { mail: true } : {}) }]] : [];
        });
      } catch {
        return [];
      }
    },
    keep(known) {
      const now = JSON.stringify(known.map(([step, { key, cursor, holds, mail }]) => [step, key, cursor, holds ? 1 : mail ? 2 : 0]));
      if (now === said) return;
      said = now;
      try {
        store()?.setItem(STEPS_NOTE, now);
      } catch {
        // Blocked, or full: loaded anew the tab knows nothing of the steps before.
      }
    },
  };
}

/** What has to be known of Gmail. */
interface Place {
  /** Our screen stands in Gmail's place (GmailPort.atHome). */
  atHome(): boolean;
  /** The email the tab was opened on is still on its way: Gmail goes to its list and back for it. */
  arriving(): boolean;
  /** Gmail is on a trip, or on its way to the email that is up for the user. */
  away(): boolean;
  /** The email Gmail has on show (GmailPort.showing). */
  showing(): ThreadId | null;
}

export class Steps {
  private known: Map<string, Held>;
  /** The step a screen came to last, and when. */
  private young: { at: string; since: number } | null = null;
  /** The last way the screen went by itself that was seen here. */
  private passage: Core['passage'];
  /** Our screen was on show at the last look. */
  private home = false;
  /** Gmail did not have the email that is up then: it had left it by itself, for a change to it, and was not asked for it again yet. */
  private lost = false;
  /** The step that holds the list on show, before an email came up over it. */
  private list: string | null = null;
  /** The tab was on it still at the last look, with an email asked for over it. */
  private bare = false;
  /** The step it is on its way back to, for that. */
  private returns: string | null = null;
  /** It is on its way on from the step of such an email: whether our screen was on show as the user pressed Back. (By the address, that is so as soon as the step is written over.) */
  private went: boolean | null = null;
  private off: () => void;

  constructor(
    private env: Env,
    private core: Core,
    private place: Place,
    private notes: StepNotes,
  ) {
    this.passage = core.passage;
    this.known = new Map(notes.read());
    env.steps.recall([...this.known].filter(([, is]) => is.holds).map(([step]) => step));
    this.off = env.steps.onWalk((by) => this.walked(by));
  }

  stop(): void {
    this.off();
  }

  /** The screen, or Gmail's address, may be another: the step the tab is on is noted, and gets one on top where the user went somewhere. */
  look(): void {
    const { env, core } = this;
    const { key, cursor, open, guest } = core.view;
    const way = core.passage === this.passage ? null : core.passage;
    this.passage = core.passage;
    this.home = this.place.atHome();
    this.lost = (open ?? guest) !== this.place.showing();
    const stays = this.stays();
    if (stays || (open === null && guest === null && env.held())) this.list = env.steps.at();
    if (stays) env.parts();
    this.bare = (open ?? guest) !== null && this.list === env.steps.at();
    const ours = env.mine() || env.held();
    // (Nor with Gmail on its way to a view of its own, with our screen on show until that is in.)
    if (env.steps.at() === null || !this.home || this.place.arriving() || !(ours || isHome(env.hash(), false))) return;
    const was = this.now;
    // (With an email up the screen is another only for what is known of that email: the user goes nowhere by it.)
    if (was && !same(was.key, key) && open === null && guest === null) {
      if (way?.to === key) this.renames(was.key, key);
      else this.goes();
    }
    // (An email the user came to by its address is a step of their own, until it is closed.)
    if (!env.mine() && !env.held() && open === null && guest === null && pageOf(env.hash()) === 1) {
      if (env.by() === 'page') this.parted();
      this.holds(false);
    }
    // (Closed a moment ago, and Gmail sent on by the user before it was told: the step is that of the email still.)
    const left = open === null && guest === null && this.now?.mail && AN_EMAIL.test(cleanHash(env.hash())) ? this.now.cursor : null;
    const on = this.leadsTo(open ?? guest ?? left);
    this.note({ key, cursor: on ?? cursor, holds: env.held(), ...(this.ofInbox(on) ? { mail: true } : {}) });
    const under = env.held() ? this.known.get(this.under() ?? '') : undefined;
    if (under?.holds && same(under.key, key) && pageOf(env.hash()) === 1) {
      env.steps.spares();
      this.note({ ...this.now!, holds: false });
      this.parted();
    }
    this.notes.keep([...this.known]);
  }

  /**
   * An email has come up on the step that holds the list itself: a bundle was clicked while Gmail was on its way to one the
   * user had gone to by its address. It has a step of its own from here on, or Back would go over that of the bundle.
   */
  private stays(): boolean {
    const { env, core, place } = this;
    const up = core.view.open ?? core.view.guest;
    return up !== null && env.held() && up === place.showing() && AN_EMAIL.test(cleanHash(env.hash()));
  }

  /** What the step the tab is on was last seen to show. */
  private get now(): Held | undefined {
    return this.known.get(this.env.steps.at() ?? '');
  }

  private note(is: Held): void {
    const at = this.env.steps.at()!;
    this.known.set(at, is);
    // (First what the tab has no more: each email that is closed leaves one behind that goes with the next. After fifty of
    // them the screens below were forgotten, with their steps still there, and Back to one changed nothing.)
    if (this.known.size > MAX_STEPS) for (const [step] of this.known) if (!this.env.steps.there(step)) this.known.delete(step);
    for (const [step] of this.known) if (this.known.size > MAX_STEPS && step !== at) this.known.delete(step);
  }

  /**
   * The email the step leads to, with this one up for the user. That is the one before where they went on from it and Gmail is
   * not at the next one yet: left like that (archived, and Gmail's Sent clicked right after), the step has its address for good.
   */
  private leadsTo(up: ThreadId | null): ThreadId | null {
    const was = this.now;
    if (up === null || !was?.mail || was.cursor === null) return up;
    const [, named] = AN_EMAIL.exec(cleanHash(this.env.hash())) ?? [];
    return named !== undefined && named === longId(was.cursor) ? was.cursor : up;
  }

  /** This email is on the step, and in the inbox, or was as it came up there. */
  private ofInbox(up: ThreadId | null): boolean {
    if (up === null) return false;
    const was = this.now;
    return this.core.facts(up)?.inbox === true || (was?.mail === true && was.cursor === up);
  }

  /** The step is that of an email which was archived or deleted since. */
  private archived({ cursor, mail }: Held): boolean {
    return !!mail && cursor !== null && this.core.facts(cursor)?.inbox === false && AN_EMAIL.test(cleanHash(this.env.hash()));
  }

  /** Gmail has left the email of the step below by itself, where that is one of ours. (An email the user went to by its address keeps its place, and so does one they left themselves.) */
  private parted(): void {
    const { below, list } = this.env.steps;
    const [step, is] = [below(), this.known.get(below() ?? '')];
    if (is && step !== list()) this.known.set(step!, { ...is, left: true });
  }

  /** The step holds the screen from here on. */
  private holds(added: boolean): void {
    this.env.steps.hold(added);
    this.young = { at: this.env.steps.at()!, since: this.env.now() };
  }

  /** The user went to another screen. */
  private goes(): void {
    const { env, young } = this;
    const passing = young?.at === env.steps.at() && env.now() - young!.since < PASS_MS;
    // (The step of an email that is up is that of the bundle now, for the email closes with it. And the one Gmail was just
    // sent to its inbox by, for this very click, has shown nothing else yet: the core may take an email for up still that
    // was left for a view of Gmail's own a moment ago.)
    const blank = !env.held() && pageOf(env.hash()) !== null;
    this.holds(!passing && !env.mine() && !blank);
  }

  /**
   * The step below that may hold the list on show already. Below that of an email, too: Gmail has left that one by a step of
   * its own (it was archived, say), and Back led to it. Not before its list is in: until then the email is on Gmail's page.
   */
  private under(): string | null {
    const { env } = this;
    const view = mainView(env.doc);
    return view && emailIn(view) === null ? env.steps.list() : env.steps.below();
  }

  /** The screen went on by itself: no step tells of the one that was emptied. */
  private renames(from: ViewKey, to: ViewKey): void {
    const { env } = this;
    for (const step of [env.steps.at(), env.mine() ? env.steps.list() : null]) {
      const is = this.known.get(step ?? '');
      if (is && same(is.key, from)) this.known.set(step!, { ...is, key: to, cursor: null });
    }
  }

  /**
   * Back leads out of the email that is up, and Gmail will not say so: it has another one, or its list. (One they come
   * to by its address is the next they read. One whose step was added by us is not: Gmail left it by itself, for its list,
   * by a step of its own, and the email that is up came after it. Closed, the tab goes on from there to the list by itself.
   * Not from a view of Gmail's own, gone to before the email was up: Back leads to that email, and it comes up.)
   */
  private leaves(): boolean {
    return this.reads() && (this.lost || this.place.away());
  }

  /** An email was up for the user as they pressed Back, or asked for, and where they are now is none that they went to. */
  private reads(): boolean {
    const { env, core } = this;
    const { open, guest } = core.view;
    return (open ?? guest) !== null && ((env.mine() && this.home) || !AN_EMAIL.test(cleanHash(env.hash())));
  }

  /** That screen is on show again: the bundle, where it was all mail of a label that is not pinned any more. (It has no "View all" then, and nothing led from there to the bundle.) */
  private comes({ key, cursor }: Held): void {
    const { core } = this;
    core.comeBack(key, cursor);
    if (key !== bundleOf(key) && core.viewsAll === null) core.comeBack(bundleOf(key), cursor);
  }

  /** The user came to another step, by the browser's Back or Forward. Nobody has heard of the address yet. */
  private walked(by: -1 | 1): void {
    const { env, core } = this;
    const is = this.now;
    const { key, open, guest } = core.view;
    const due = this.returns;
    const home = this.went ?? this.home;
    this.returns = this.went = null;
    if (due !== null && due === env.steps.at()) return;
    // (The step of an email that was archived, say. It goes with the one Gmail has put on top of it, but only once nothing is
    // asked of Gmail any more, and until then Back brought that email up again. Gmail does not get to hear of its address.)
    // (Nor to that of an email they archived from a list since, wherever they press it.)
    if (by < 0 && is && ((is.left && home) || this.archived(is)) && open === null && guest === null) {
      this.went = home;
      env.go('inbox');
      if (!env.steps.on(by)) this.went = null;
      return;
    }
    if (is && !same(is.key, key)) {
      // (Asked for while Gmail was busy with something else, the email has no step yet: Back went over that of its list.)
      if (by > 0 || !this.bare || !this.reads()) return this.comes(is);
      core.close();
      this.returns = this.list;
      if (!env.steps.on(1)) this.returns = null;
      return;
    }
    if (by < 0 && this.leaves()) return core.close();
    if (!is) return;
    // (Nothing would be any different.)
    if (home && open === null && guest === null && pageOf(env.hash()) === 1) env.steps.on(by);
  }
}

/** Both are the same bundle, with all of its mail or that in the inbox. */
const same = (a: ViewKey, b: ViewKey): boolean => bundleOf(a) === bundleOf(b);
