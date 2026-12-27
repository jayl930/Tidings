/**
 * What is new in an inbox that Gmail splits (parted.ts). Its own list says
 * nothing of mail in another tab, and with sections nothing of where a new
 * row stands among all of them. So whenever the list of a plain inbox would
 * be loaded afresh (the tab is looked at again, the count in its title
 * moved, some time has passed), and whenever Gmail's own list shows
 * something it cannot tell the place of, the first page of the search
 * in:inbox is looked at, behind our list: 1.3s there and 0.1s back, once.
 *
 * What it finds is said. Where Gmail's count is not what is known of the
 * inbox, the whole of it is read (sweep.ts). It gives way at once when
 * anything else is asked of Gmail, and has its turn again after that.
 */
import { INBOX } from '../core/types';
import type { Answers } from './answers';
import type { Away, Trip } from './away';
import { DOUBT_MS, facts, type Parts } from './inbox';
import type { Loop } from './loop';
import { SEARCH_MS } from './search';
import { ALL_HASH, sweptPage } from './sweep';

export class Glance {
  private due = false;
  /** On its way: the stamp its rows carry, whether they were read, and since when Gmail's count is not ours. */
  private now: { trip: Trip; stamp: number; read: boolean; since: number | null } | null = null;

  /** `tick`: the core's one counter. */
  constructor(
    private loop: Loop,
    private inbox: Parts,
    private answers: Pick<Answers, 'witness'>,
    private behind: Away,
    private tick: () => number,
  ) {}

  /** There may be something new: it is looked at when Gmail is next free. */
  want(): void {
    this.due = true;
  }

  /** It is to be looked at, and can be. */
  get wants(): boolean {
    return this.due && !!this.inbox.parted && this.inbox.ready;
  }

  /** The whole inbox was read just now: there is nothing it would tell. */
  spare(): void {
    this.due = false;
  }

  /** Gmail is free, and at its list. True: it is on its way there. */
  start(): boolean {
    if (!this.due || !this.inbox.parted || !this.inbox.ready || this.behind.box.isBusy()) return false;
    this.due = false;
    this.now = { trip: this.behind.go(ALL_HASH, this, { ms: SEARCH_MS }), stamp: this.tick(), read: false, since: null };
    return true;
  }

  /** As things stand at this look. `waited`: something else is to be asked of Gmail. */
  step(waited: boolean): void {
    const { now } = this;
    if (!now) return;
    const { trip } = now;
    if (trip.over || trip.left) return void (this.now = null);
    if (waited || this.behind.box.isBusy()) {
      this.due = true;
      return this.end(trip);
    }
    const page = sweptPage(trip, 0, this.inbox);
    if (!page) return trip.late ? this.end(trip) : undefined;
    const { rows, pager } = page;
    if (!now.read) {
      now.read = true;
      this.inbox.swept(rows);
      this.answers.witness({ news: rows, gone: [] });
      this.loop.say({ type: 'rows', list: INBOX, stamp: now.stamp, rows: facts(rows), complete: false, asked: false });
    }
    if (this.inbox.agrees(pager ? pager.total : 0)) return this.end(trip);
    // (A count can be the one of before for a moment.)
    now.since ??= this.loop.env.now();
    if (this.loop.env.now() - now.since < DOUBT_MS) return;
    this.end(trip);
    this.inbox.outdated();
  }

  private end(trip: Trip): void {
    this.now = null;
    this.behind.back(trip);
  }
}
