/**
 * Gmail stands on the list the user looks at, so that it loads that mail
 * ahead. A mail Gmail has already is up in 0.05 to 0.15 s, one it has not in
 * 0.5 to 1 s, in a slow hour 3. It loads ahead what is on the list it has on
 * show, and nothing else does it: no mouse, no cursor, no email that is up
 * (live 2026-12-27, round 24). The structure in use has Gmail at the bundle's
 * own list anyway. Here our list is all the user sees, and Gmail's was the
 * first page of the inbox whatever they looked at.
 *
 * THE DESIGN. With nothing asked of Gmail and the user's hands off for half a
 * second (REST_MS), it is sent behind our list (away.ts) to the list that has
 * the mail around the cursor: a page of the inbox, or a search. Which one, and
 * whether there is any need, lib/core/ahead.ts says. It is a trip like any
 * other, with two differences: it is for no request, and it has no end. So
 * everything that holds for a trip holds here: nobody sees that list, the title
 * and the search box stay as they were, the tab's history has our one step in it
 * and no more, and a tab loaded again begins at its inbox.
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
 * - While Gmail's notice has an Undo in it that is for the last change: whether
 *   it outlasts the way to a search was not looked up.
 * - While somebody types, or has something of Gmail's open. In Gmail's search box
 *   it comes home at once: that is the user's.
 * - In a tab nobody looks at. The browser may throw that away and load it again
 *   later, with no word to anyone, and it would begin at our search. (For the
 *   same reason, and for a tab that is copied, it is noted all the while where
 *   Gmail is: `tells`.)
 * - In the first seconds of a tab, before its first page is loaded (FIRST_MS),
 *   unless the user has done something by then.
 * - Where the user has just taken Gmail from here by the browser's Back: sent
 *   there again, it would add its step again, and Back would never lead further.
 *   Not before they have done something else (`barred`).
 *
 * Moves of the mouse do not count as the user's hands: who has clicked a bundle
 * is on the way to a row of it.
 *
 * NOT YET: with an email up. Whether an email opened under the address of a list
 * keeps the mail of that loaded is not known.
 */
import type { Place } from '../core/ahead';
import { INBOX, SEARCH, type ThreadId, type ViewKey } from '../core/types';
import { pageSize } from './act/far';
import type { Away, Trip } from './away';
import { pageHash } from './dom';
import { ids, type Pages, type Parts } from './inbox';
import type { Loop } from './loop';
import { popupUp, typing } from './popups';
import { isOurs } from './press';
import { searchHash, SEARCH_MS } from './search';

/** The user's hands are off for so long. */
export const REST_MS = 500;
/** So long after its list came Gmail has loaded the mail of its first page. */
export const FIRST_MS = 12_000;
/** Something is in the way that does not tell when it is over: it is looked at again after this. */
export const AGAIN_MS = 1_000;

/** What the user looks at, and where Gmail should be for that. No place: where it is anyway. */
export interface Wanted {
  key: ViewKey;
  place: Place | null;
}

interface Stand {
  trip: Trip;
  to: string;
  for: ViewKey;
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
  private handAt = -Infinity;
  /** Until then Gmail stays at its inbox. */
  private until = -Infinity;
  /** When Gmail was first free in this tab. */
  private begun: number | null = null;
  /** Gmail is not sent there again before the user has done something. */
  private barred: string | null = null;
  /** The emails that were up in this tab. */
  private had = new Set<ThreadId>();
  private timer: (() => void) | null = null;
  private stops: (() => void)[] = [];

  /** `free`: nothing is asked of Gmail, and nothing waits for its inbox. */
  constructor(
    private loop: Loop,
    private inbox: Pick<Pages, 'home'> & Pick<Parts, 'parted'>,
    private behind: Pick<Away, 'go' | 'onTo' | 'stands' | 'box'>,
    private free: () => boolean,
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
    this.timer?.();
    this.timer = null;
    if (this.at) this.tells(null);
    this.at = null;
  }

  /** Gmail is wanted at its inbox by someone who sends it on from there without asking here: it comes back, and stays there for so long. */
  pause(ms: number): void {
    this.until = this.loop.env.now() + ms;
    if (this.at) this.loop.settle();
  }

  /** The screen, or what is known of the mail, is another. */
  look(): void {
    if (!this.on) return;
    this.due = true;
    this.wait(REST_MS);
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

  /** As things stand at this look, before anything is done about where Gmail is. */
  step(): void {
    const { at } = this;
    if (!at) return;
    if (at.trip.over) {
      // (Nobody here was done with it: the user has taken Gmail from there. Or the list never came.)
      if (!at.given || at.trip.late) this.barred = at.to;
      this.at = null;
      this.tells(null);
      return this.look();
    }
    if (!this.stays || !this.isTime()) return;
    const want = this.asks();
    if (!want) return;
    const to = want.place && addressOf(want.place);
    // (All that is near the cursor was opened by now, on the same screen: it stays for the rest.)
    if (to === at.to || (to === null && want.key === at.for)) return;
    if (to === null) return void (at.given = true);
    const trip = this.behind.onTo(to, this, { ms: SEARCH_MS });
    if (trip) this.sent(trip, to, want.key);
    else this.look();
  }

  /** Gmail is free, and at its inbox. */
  go(): void {
    if (this.at || !this.finds || !this.due || !this.seen) return;
    this.begun ??= this.loop.env.now();
    if (!this.isTime()) return;
    const { doc } = this.loop.env;
    if (!this.stays || typing(doc, { target: null }) || popupUp(doc)) return this.wait(AGAIN_MS);
    const want = this.asks();
    const to = want?.place ? addressOf(want.place) : null;
    if (to !== null && to !== this.barred) this.sent(this.behind.go(to, this, { ms: SEARCH_MS }), to, want!.key);
  }

  // ---- inside ----

  private sent(trip: Trip, to: string, key: ViewKey): void {
    const at: Stand = (this.at = { trip, to, for: key, given: false });
    this.behind.stands(trip, () => {
      at.given ||= !this.stays;
      return !at.given;
    });
    this.tells(to);
  }

  private get stays(): boolean {
    return !!this.finds && this.seen && this.loop.env.now() >= this.until && this.free() && !this.behind.box.isBusy();
  }

  private asks(): Wanted | null {
    const { home, parted } = this.inbox;
    if (!this.due || !home) return null;
    const first = new Set(ids(home.rows));
    const want = this.finds!((id) => this.had.has(id) || first.has(id), pageSize(home));
    if (!want) return null;
    this.due = false;
    // (An inbox that Gmail splits has no such pages.)
    return parted && want.place?.list === INBOX ? { ...want, place: null } : want;
  }

  /** The user's hands are off. False: it is looked at again once they are. */
  private isTime(): boolean {
    if (!this.due) return false;
    const from = this.handAt === -Infinity ? (this.begun ?? 0) + FIRST_MS : this.handAt + REST_MS;
    const left = from - this.loop.env.now();
    if (left > 0) this.wait(left);
    return left <= 0;
  }

  private wait(ms: number): void {
    this.timer ??= this.loop.env.after(ms, () => {
      this.timer = null;
      this.loop.settle();
    });
  }

  private hand = (e: Event): void => {
    if (isOurs(e)) return;
    this.handAt = this.loop.env.now();
    const { altKey, ctrlKey, metaKey, button } = e as KeyboardEvent & MouseEvent;
    // (The browser's own Back is one, too: by the keys, or by a button of the mouse.)
    if (this.barred === null || altKey || ctrlKey || metaKey || button >= 3) return;
    this.barred = null;
    this.look();
  };
}
