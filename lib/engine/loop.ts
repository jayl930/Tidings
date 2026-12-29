/**
 * What the parts of the engine know of the loop that runs them
 * (gmailPort.ts): these few words, and nothing else of it. The loop looks
 * at Gmail whenever something changed, and in each look every part gets its
 * turn: it says what it found, and does the one thing that is next. A part
 * never waits, never names the loop's class, and reaches into no other
 * part: what it needs of one it is handed, by a name that says what for.
 */
import type { PortEvent } from '../core/port';
import type { ThreadId } from '../core/types';
import type { Where } from './dom';
import type { Door } from './env';
import type { Coming } from './visits';

/** How long Gmail gets to be there at all, before a read of the inbox is given up. */
export const START_MS = 30_000;
/** How long it gets to show an email asked for by its id (0.15-0.2s, 1.5s the first time) before it counts as not shown. */
export const OPEN_MS = 10_000;
/** How long it gets to bring its list back (0.1-0.4s). */
export const BACK_MS = 5_000;

/** The loop itself. */
export interface Loop {
  readonly env: Door;
  /** Something for the core to hear: it is said once the look is over. */
  say(ev: PortEvent): void;
  /** Look at Gmail now: the time for something is up, or something came back. */
  settle(): void;
  /** The same, and the list on show is read once more, whether or not anything changed in it. */
  reread(): void;
}

/** The one request Gmail is busy with, for the part that sees to it. */
export interface Turn extends Loop {
  /** The view Gmail has on show. */
  view(): HTMLElement | null;
  /** The request is over: this is its answer. */
  over(ev: PortEvent): void;
  /** It gets this long, from now. */
  limit(ms: number): void;
  unlimit(): void;
  /** Its time is running. (Not when it is up, and not when none was set.) */
  limited(): boolean;
  /** Its time is up. */
  late(): boolean;
  /** It can only go on once Gmail's address changes, which tells itself: no need to keep looking. */
  sleep(): void;
  /** It has to wait for something else first. Where the user takes Gmail meanwhile is told as ever. */
  track(w: Where): void;
  /** Gmail's address names an email that is not up: whether that is still to come (visits.ts). */
  coming(w: Where): Coming;
  /** The email on show is on its way out: the user has sent Gmail on to another one, and nothing is pressed over this one any more. */
  outgoing(w: Where): boolean;
}

/** What the core was last told that Gmail's reader shows, for the parts that make Gmail leave it. */
export interface Reader {
  shown(): ThreadId | null;
  /** Since when the email it has on show is up, as far as that was seen. */
  upSince(): number;
  /** The reader shows this email now, or none: said as it is, not as the user's doing. */
  moved(id: ThreadId | null): void;
}

/** What is still to be done about Gmail's list of the inbox, once Gmail is free. */
export interface Upkeep {
  /** The first page is to be loaded afresh: its kept rows are not kept up to date. */
  freshen(): void;
  /** A Refresh of the loop's own, pressed for that, is on its way. */
  freshening(): boolean;
  /** The inbox is to be read again. */
  again(): void;
  /** Whatever was to be caught up with, a read has done. */
  caughtUp(): void;
  /** Gmail's list came back fresh: its page is as this code knows it. */
  sound(): void;
  /**
   * Gmail's page is not as this code knows it: until its list comes back
   * fresh, nothing read here is to be gone by. `blocked`: Refresh was not
   * there to be pressed (it is not while rows are ticked). The inbox is
   * read once it is.
   */
  broken(blocked: boolean): void;
}
