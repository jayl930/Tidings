/**
 * Gmail stands on the list the user looks at, so that it loads that mail
 * ahead. A mail Gmail has already is up in 0.05 to 0.15 s, one it has not in
 * 0.5 to 1 s, in a slow hour 3. It loads ahead what is on the list it has on
 * show, and nothing else does it: no mouse, no cursor, no email opened by its
 * address (live 2026-12-27, round 24). Our list is all the user sees, and Gmail's was
 * the first page of the inbox whatever they looked at.
 *
 * THE DESIGN. With nothing asked of Gmail it is sent behind our list (away.ts)
 * to the list that has the mail around the cursor: a page of the inbox, or a
 * search. Which one, and whether there is any need, lib/core/ahead.ts says. It
 * is a trip like any other, with two differences: it is for no request, and it
 * has no end. So everything that holds for a trip holds here: nobody sees that
 * list, the title and the search box stay as they were, the tab's history has
 * our one step in it and no more, and a tab loaded again begins at its inbox.
 *
 * WHEN. The one time there is to load anything is while the user looks at the
 * list: with an email up Gmail loads nothing. Who clicks a bundle opens a mail
 * of it a second later, or goes down with j first. So (live round 25: with Gmail leaving half a second after the last
 * key the mail was up in 0.6 to 1 s, and with it leaving 70 ms after the click in 0.3):
 * - For a screen the user has just come to it goes at once, which is as soon
 *   as ours is painted (`draw`), whatever keys they press meanwhile. One that
 *   opens an email has Gmail go to that instead, from wherever it is by then.
 * - A bundle they step over in the panel is not one they have come to before
 *   they stay on it (STEP_MS).
 * - Where the mail around the cursor is there, and only some further down is
 *   not (`further`), half a second after the screen came.
 * - On the same screen again, or still, it goes as the cursor comes near mail
 *   that is not there. Moves (MOVES, the wheel) hold nothing up. Any other key
 *   does, for half a second (REST_MS): e, e, e on rows of the inbox's first page
 *   would have Gmail leave and come back for each.
 * - Never from a list that is not in yet to another one: Gmail makes every
 *   search it is sent to, one after the other. It goes on to the last one they came to once the first is there.
 *
 * WHY IT STAYS THERE, and does not come and go. What was loaded is thrown away
 * 24 s after the list was left, and the whole of it (300 kB) takes 12 to 15 s
 * again. As long as the list is on show it is kept, for one request of the list
 * itself. "At rest Gmail is at its inbox" is given up for that. What it stood for:
 * - Whatever is asked for goes first. The moment there is a request of any
 *   kind, a Refresh that is due, or something of the user's own for Gmail to do,
 *   it is not to stay (`free`), and that is looked at before anything else in a
 *   look. To an email it goes from here straight (`goOn`), and to a change by id
 *   (act/straight.ts). Everything else begins at the inbox's list, 0.1 to 0.4 s
 *   later than it did. Our own list has shown it at once, as ever.
 * - A change is not made in that list, though the row is there. What proves a
 *   change goes by the inbox's rows, and a search holds a row that went for
 *   0.8 s. It could save 0.3 s that nobody sees.
 * - New mail. The inbox's list never told of it: Gmail does not keep it up to
 *   date (lib/app/app.ts). What tells is the number beside "Inbox" in Gmail's
 *   menu, which is there whatever list is on show and goes into the title
 *   (title.ts), and a look every two minutes. Both want a Refresh, and for that
 *   Gmail comes home, and is here again after it. So our list is as old as it
 *   was, and no older.
 *
 * WHEN NOT.
 * - Before the last change is seen to be made. Sent on 1 s after e, with the row
 *   still there, a tab kept something it had not told for over ten minutes (live
 *   round 25). `free` says so.
 * - While Gmail's notice has an Undo in it that is for that change. It outlasts
 *   the way to a search (live round 25), but a Refresh takes it away, and that is
 *   due after most things and waits for it: Gmail would go, come back for that,
 *   and go again. For a screen the user has just come to, the next bundle after
 *   one they have cleared, it goes all the same: that would be ten seconds.
 * - While somebody types, or has something of Gmail's open. In Gmail's search box
 *   it comes home at once: that is the user's.
 * - In a tab nobody looks at. The browser may throw that away and load it again
 *   later, with no word to anyone, and it would begin at our search. (For the
 *   same reason, and for a tab that is copied, it is noted all the while where
 *   Gmail is: `tells`.)
 * - In the first seconds of a tab, before its first page is loaded (FIRST_MS),
 *   unless the user has done something by then. What of that page is not loaded
 *   yet counts as missing then, like any other mail (LOADED).
 * - To a list that did not come: not before the user has done something else, or
 *   Gmail would be sent there over and over (`barred`). (The browser's Back from
 *   here is no such case. It leads to another screen of ours, and Gmail goes on to
 *   the list of that, over the step that holds it: lib/app/steps.ts.)
 *
 * NOT WITH AN EMAIL UP, so who reads a bundle with j comes to mail that is not
 * there: what was loaded before the first Enter is thrown away 24 to 35 s after
 * that, and each email from there on takes 0.5 to 1.1 s (live round 26, C2). It
 * was looked for how Gmail could have the next one or two by then, and it is left
 * as it is:
 * - The address of an email loads nothing but that email, also under the page or
 *   the search it was opened from. A list that stays beside it, as in Gmail's own
 *   split, is another matter, and round 24 (H5 and H8) had that wrong: 40 s after
 *   the first email was opened from it the next nine came up in 0.05 to 0.5 s,
 *   most in 0.1 to 0.2, also with that list shut to no width; by address 3 of 18
 *   came up within the 0.6 s of a step (live 2026-12-29). We open by address.
 * - So Gmail would have to go to the list and back, behind a still picture of the
 *   email, as it does to be told of changes (stay.ts). By the numbers of rounds
 *   24 to 26: the search is there after 0.65 to 1.15 s, the first mail that is
 *   missing 0.4 s later and four more by 0.9, the email is back in 0.1 to 0.2, and
 *   its picture goes up to 0.3 s after that. That is 1.3 to 2 s of a picture, for
 *   0.4 to 1 s less at each of the next two to five emails, where the user comes to
 *   them within half a minute. Who goes on every second never gives it the 3 s of
 *   rest it needs, and that is who waits the most. Who reads for longer would have
 *   the email under their eyes taken away and built anew once every few emails,
 *   for nothing they asked for: every flaw of rounds 24 to 26 about the place in an
 *   email came of such a trip.
 * Nothing of ours is in that time: Gmail is sent on in the first frame after the j
 * (lib/fakepage/pace.test.ts, beside Gmail alone).
 */
import { LOADS, type OnScreen, type Place } from '../core/ahead';
import { INBOX, SEARCH, type ThreadId, type ViewKey } from '../core/types';
import { pageSize } from './act/far';
import type { Away, Trip } from './away';
import { pageHash } from './dom';
import { ids, type Pages, type Parts } from './inbox';
import type { Loop } from './loop';
import { popupUp, typing } from './popups';
import { isOurs } from './press';
import { searchHash, SEARCH_MS } from './search';

/** So long after the user came to a screen Gmail is told to leave at the latest. Before that it is once ours is painted, which nothing Gmail does keeps it from then. */
export const SOON_MS = 50;
/** So long they stay on a bundle in the panel that they do not only step over. */
export const STEP_MS = 200;
/** Their hands are off for so long, but for moves. */
export const REST_MS = 500;
/** So long after its list came Gmail has loaded the mail of its first page. */
export const FIRST_MS = 12_000;
/** Something is in the way that does not tell when it is over: it is looked at again after this. */
export const AGAIN_MS = 1_000;
/** How far down Gmail has loaded its first page, by how long that was on show, ms (live round 24: visits differed by a third either way). */
const LOADED: readonly (readonly [ms: number, rows: number])[] = [
  [13_000, LOADS],
  [7_500, 20],
  [5_000, 10],
  [2_500, 5],
];
/** Keys that only move in our list, or do nothing by themselves. */
const MOVES = new Set(['j', 'k', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', 'Shift', 'Control', 'Alt', 'Meta']);

/** What the user looks at, and where Gmail should be for that. No place: where it is anyway. */
export interface Wanted {
  key: ViewKey;
  place: Place | null;
}

interface Stand {
  trip: Trip;
  to: string;
  for: ViewKey;
  /** The user had just come to that screen: an Undo on offer does not have it come back. */
  fresh: boolean;
  given: boolean;
}

const HANDS = ['keydown', 'mousedown', 'wheel', 'touchstart'] as const;

const addressOf = ({ list, page }: Place): string => (list === INBOX ? pageHash(page) : searchHash(list.slice(SEARCH.length)) + (page > 1 ? `/p${page}` : ''));

export class Ahead {
  /** What the user looks at. Null: an email, or something is still under way. `has`: Gmail has this mail. `size`: so many rows are on a page of its. Set by whoever has the core. Without it Gmail stays at its inbox. */
  finds: ((has: (id: ThreadId) => boolean, size: number) => Wanted | null) | null = null;
  /** Gmail is at this address for that. Null: it is not any more. */
  tells: (at: string | null) => void = () => {};

  private on = false;
  private seen = true;
  /** Gmail on its way there, or there. `for`: the screen it is for. `given`: it is not to stay any longer. */
  private at: Stand | null = null;
  /** The screen, or what is known of the mail, is another than it was when that was last looked at. */
  private due = false;
  /** That was then. */
  private dueAt = -Infinity;
  /** The screen the user is on, and since when. `fresh`: they have only moved on it since, and Gmail was not sent anywhere for it yet. */
  private screen: (OnScreen & { at: number; fresh: boolean }) | null = null;
  /** What was due since then is painted. And the end of the wait for that. */
  private drawn = false;
  private draws: (() => void) | null = null;
  /** The user has done something in this tab, and when they last did more than move. */
  private touched = false;
  private handAt = -Infinity;
  /** Gmail's first page is on show since then, and was before that for so long. */
  private home = { since: null as number | null, ms: 0 };
  /** Until then Gmail stays at its inbox. */
  private until = -Infinity;
  /** When Gmail was first free in this tab. */
  private begun: number | null = null;
  /** This list did not come: Gmail is not sent there again before the user has done something. */
  private barred: string | null = null;
  /** The emails that were up in this tab. */
  private had = new Set<ThreadId>();
  private timer: { at: number; stop(): void } | null = null;
  private stops: (() => void)[] = [];

  /** `free`: nothing is asked of Gmail, and nothing waits for its inbox. `fresh`: an Undo on offer does not count, nor what waits for that. */
  constructor(
    private loop: Loop,
    private inbox: Pick<Pages, 'home'> & Pick<Parts, 'parted'>,
    private behind: Pick<Away, 'go' | 'onTo' | 'stands' | 'box'>,
    private free: (fresh: boolean) => boolean,
  ) {}

  start(): void {
    this.on = true;
    const win = this.loop.env.doc.defaultView;
    for (const type of HANDS) win?.addEventListener(type, this.hand, { capture: true, passive: true });
    this.stops.push(() => HANDS.forEach((type) => win?.removeEventListener(type, this.hand, { capture: true })));
  }

  stop(): void {
    this.on = false;
    for (const s of this.stops.splice(0)) s();
    this.timer?.stop();
    this.timer = null;
    this.draws?.();
    if (this.at) this.tells(null);
    this.at = null;
  }

  /** Gmail is wanted at its inbox by someone who sends it on from there without asking here: it comes back, and stays there for so long. */
  pause(ms: number): void {
    this.until = this.loop.env.now() + ms;
    if (this.at) this.loop.settle();
  }

  /** The screen, or what is known of the mail, is another. */
  look(on: OnScreen | null = this.screen): void {
    const now = this.loop.env.now();
    const was = this.screen;
    // (Or they have gone from the panel into the list of the bundle that was lit there.)
    if (on && (on.key !== was?.key || (was.steps && !on.steps))) this.screen = { ...on, at: now, fresh: true };
    else if (on) was!.steps = on.steps;
    if (!this.on) return;
    if (!this.due) this.dueAt = now;
    this.due = true;
    this.draw();
    this.wait(Math.max(SOON_MS, this.from() - now));
  }

  /** Gmail is looked at once the browser has painted what we draw in this step: right after the next frame. */
  private draw(): void {
    const { env } = this.loop;
    this.draws?.();
    this.drawn = false;
    this.draws = env.frame(() => {
      this.draws = env.after(0, () => {
        this.draws = null;
        this.drawn = true;
        this.loop.settle();
      });
    });
  }

  /** The tab is looked at, or it is out of sight. */
  sight(on: boolean): void {
    this.seen = on;
    if (on) this.look();
    else if (this.at) this.loop.settle();
  }

  /** This one is up: Gmail has it from here on. */
  up(id: ThreadId): void {
    this.had.add(id);
  }

  /** Gmail is there, and nothing has to be looked at before something changes. */
  get rests(): boolean {
    return !!this.at?.trip.view && !this.at.trip.over;
  }

  // ---- for the loop ----

  /** As things stand at this look, before anything is done about where Gmail is. `home`: it has the first page of its inbox on show. */
  step(home: boolean): void {
    this.counts(home);
    const { at } = this;
    if (!at) return;
    if (at.trip.late) this.barred = at.to;
    if (at.trip.over) {
      this.at = null;
      this.tells(null);
      return this.look();
    }
    if (!at.trip.view || !this.stays(at.fresh) || !this.isTime()) return;
    const want = this.asks();
    if (!want) return;
    const to = want.place && addressOf(want.place);
    // (All that is near the cursor was opened by now, on the same screen: it stays for the rest.)
    if (to === at.to || (to === null && want.key === at.for)) return;
    // (It is not to stay here either way.)
    at.given = true;
    const trip = to === null ? null : this.behind.onTo(to, this, { ms: SEARCH_MS });
    if (trip) this.sent(trip, to!, want.key);
    else if (to !== null) this.look();
  }

  /** Gmail is free, and at its inbox. */
  go(): void {
    if (this.at || !this.finds || !this.due || !this.seen) return;
    this.begun ??= this.loop.env.now();
    if (!this.isTime()) return;
    const { doc } = this.loop.env;
    if (!this.stays(!!this.screen?.fresh) || typing(doc, { target: null }) || popupUp(doc)) return this.wait(AGAIN_MS);
    const want = this.asks();
    const to = want?.place ? addressOf(want.place) : null;
    if (to !== null && to !== this.barred) this.sent(this.behind.go(to, this, { ms: SEARCH_MS }), to, want!.key);
  }

  // ---- inside ----

  private sent(trip: Trip, to: string, key: ViewKey): void {
    const { screen } = this;
    const at: Stand = (this.at = { trip, to, for: key, fresh: !!screen?.fresh, given: false });
    if (screen?.key === key) screen.fresh = false;
    this.behind.stands(trip, () => {
      at.given ||= !this.stays(at.fresh);
      return !at.given;
    });
    this.tells(to);
  }

  private stays(fresh: boolean): boolean {
    return !!this.finds && this.seen && this.loop.env.now() >= this.until && this.free(fresh) && !this.behind.box.isBusy();
  }

  /** Whether Gmail's first page is on show from now on. */
  private counts(on: boolean): void {
    const { home } = this;
    if (on === (home.since !== null)) return;
    const now = this.loop.env.now();
    if (!on) home.ms += now - home.since!;
    home.since = on ? now : null;
  }

  /** So many rows of it Gmail has loaded. */
  private get loaded(): number {
    const { since, ms } = this.home;
    const all = ms + (since === null ? 0 : this.loop.env.now() - since);
    return LOADED.find(([from]) => all >= from)?.[1] ?? 0;
  }

  private asks(): Wanted | null {
    const { home, parted } = this.inbox;
    if (!this.due || !home) return null;
    const first = new Set(ids(home.rows).slice(0, this.loaded));
    const want = this.finds!((id) => this.had.has(id) || first.has(id), pageSize(home));
    if (!want) return null;
    const later = want.place?.further ? (this.screen?.at ?? 0) + REST_MS - this.loop.env.now() : 0;
    if (later > 0) return this.wait(later), null;
    this.due = false;
    // (An inbox that Gmail splits has no such pages.)
    return parted && want.place?.list === INBOX ? { ...want, place: null } : want;
  }

  /** From when on Gmail may leave for what is looked at: see "When" at the top of this file. */
  private from(): number {
    const { screen } = this;
    const soon = this.drawn ? 0 : SOON_MS;
    // (Not free so far: whether it is by now is looked at soon.)
    if (!this.touched) return this.begun === null ? -Infinity : this.begun + FIRST_MS;
    if (screen?.fresh) return screen.at + (screen.steps ? STEP_MS : soon);
    return Math.max(this.handAt + REST_MS, this.dueAt + soon);
  }

  /** It is after that. False: it is looked at again then. */
  private isTime(): boolean {
    if (!this.due) return false;
    const left = this.from() - this.loop.env.now();
    if (left > 0) this.wait(left);
    return left <= 0;
  }

  /** Gmail is looked at again after so long, or sooner where that is to be already. */
  private wait(ms: number): void {
    const { env } = this.loop;
    const at = env.now() + ms;
    if (this.timer && this.timer.at <= at) return;
    this.timer?.stop();
    const stop = env.after(ms, () => {
      this.timer = null;
      this.loop.settle();
    });
    this.timer = { at, stop };
  }

  private hand = (e: Event): void => {
    if (isOurs(e)) return;
    const { key } = e as KeyboardEvent;
    this.touched = true;
    if (e.type === 'mousedown' || (e.type === 'keydown' && !MOVES.has(key))) {
      this.handAt = this.loop.env.now();
      if (this.screen) this.screen.fresh = false;
    }
    if (this.barred === null) return;
    this.barred = null;
    this.look();
  };
}
