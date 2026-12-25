/**
 * What is on Home: its rows and the cards they stand in.
 *
 * - Mail in the inbox: what is known of it says whether a section takes it
 *   (home.ts).
 * - Mail that is not in the inbox: the inbox tells nothing of it any more,
 *   so Gmail's last search for Home does. What that search held is on Home
 *   while it still fits; what it did not hold is not, whatever we last saw
 *   of it (its star was taken off on a phone). Unless we know more than the
 *   search could show: a change Gmail was told of after the search was
 *   asked for, or not yet, or a look at the mail since. And where the
 *   search found more than it reports, mail that left the inbox since it
 *   was asked for stays: it says nothing of that.
 * - "Other": what the search found and no section can say is its own, when
 *   there is a section a row cannot answer for. It is so until the next
 *   search.
 * - Mail in Trash never is.
 *
 * Where Gmail's rows do not say whether mail is important (a setting of
 * Gmail's), the search does (`learn`). It found a conversation of the inbox
 * that has no star: with the sections a user starts with it can only have
 * been for that. It did not find one, though it holds all it finds: that one
 * is not important. What a search has said so holds until a later one says
 * otherwise, also while the mail is archived and comes back. New mail that a
 * section would take if it were important is not on Home before the next
 * search, which is asked for because of it (`unsure`).
 * Nothing is learned from a search that may not know of what the user has
 * just done: Gmail tells its server of a change up to 20 s later, and may
 * well find the mail for the star that was only just taken off (`sentTo`).
 *
 * While Home is on screen a row stays where it is, in its card, whatever
 * becomes of it: its star taken off, marked read, archived (decided by the
 * user 2026-12-11: that does not hide the mail, it only loses its Inbox
 * chip). Only deleted mail goes, and comes back to its place on undo. New
 * mail that fits joins. So what is on screen can be more than what fits;
 * Home's count goes by what fits. It is worked out anew when it comes on
 * screen, when the user asks for a refresh, and when its settings change.
 */
import { homeQuery, importanceBy, mayBeIn, needsSearch, OTHER, planOf, sectionOf, type Section } from './home';
import type { Mail } from './mail';
import type { PanelSettings } from './panel';
import { searchOf, type Facts, type ListKey, type ThreadId } from './types';

/** One of Home's cards, with its rows, newest first. */
export interface Card {
  id: string;
  name: string;
  ids: ThreadId[];
}

/** One of its cards by what is in it alone: how many conversations belong there, and how many of them are unread. */
export interface HomeCard {
  name: string;
  total: number;
  unread: number;
}

/** Gmail's last search for Home that came through. */
interface Found {
  /** What it held. */
  ids: Set<ThreadId>;
  /** When it was asked for: what Gmail was told after that, it does not show. */
  stamp: number;
  /** These are all it finds. */
  complete: boolean;
  /** Those among them no section's test takes. */
  other: Set<ThreadId>;
}

type HomeSettings = Pick<PanelSettings, 'home' | 'homeLayout'>;

export class OnHome {
  /** What the user set, as the sections below were made from it. */
  private from: HomeSettings = { home: [], homeLayout: 'sections' };
  private plan: Section[] = [];
  private found: Found | null = null;
  /** Whether mail is important, as the searches for Home have shown, where its row does not say. */
  private marks = new Map<ThreadId, boolean>();
  /** The mail the last search could speak for, whatever it said. */
  private judged: ReadonlySet<ThreadId> = new Set();
  /** What Gmail was told up to here (the counter's value) its server knows of by now, and so does a search. */
  sentTo = Infinity;
  /** The rows on screen, each with the place of its card. Null: Home is not on screen, or is to be worked out anew. */
  private held: Map<ThreadId, number> | null = null;
  /** The user asked for a refresh or set other sections, and what Gmail says to it is not all in yet. */
  private due = false;
  /** Home has nothing to show until it is known what is on it (at the start of a tab). */
  waiting = false;
  /** Gmail has said once what is on Home, of the mail outside the inbox too: until then the inbox tells no more than a part of it. */
  known = false;

  constructor(
    private mail: Mail,
    private settings: () => HomeSettings,
  ) {}

  /** The sections as the user has them set. Set anew, what is known goes for the old ones: Home is worked out anew. */
  private sections(): readonly Section[] {
    const { home, homeLayout } = this.settings();
    const was = this.from;
    if (home === was.home && homeLayout === was.homeLayout && this.plan.length) return this.plan;
    this.from = { home, homeLayout };
    const first = !this.plan.length;
    const others = first || JSON.stringify(home) !== JSON.stringify(was.home);
    if (others) {
      this.plan = planOf(home);
      this.found = null;
      // (What is known of mail outside the inbox may be long out of date: the answer to the new search puts it right.)
      this.judged = new Set();
      if (!first) this.due = this.asks();
    }
    if (others || homeLayout !== was.homeLayout) this.held = null;
    return this.plan;
  }

  /** The search that finds what is on Home. Null: the inbox says it all. */
  search(): ListKey | null {
    this.sections();
    return this.asks() ? searchOf(homeQuery(this.settings().home)) : null;
  }

  /** Gmail has to be asked: the inbox does not say it all. */
  private asks(): boolean {
    const unmarked = (id: ThreadId): boolean => {
      const f = this.mail.shown(id)!;
      return f.inbox && f.important === null;
    };
    return needsSearch(this.plan, () => this.mail.all().some(unmarked));
  }

  /** The conversation as it is, with what the searches have shown where its row does not say. */
  private facts(id: ThreadId): Facts | undefined {
    const f = this.mail.shown(id);
    return f && this.marked(f);
  }

  private marked(f: Facts): Facts {
    return f.important === null && this.marks.has(f.id) ? { ...f, important: this.marks.get(f.id)! } : f;
  }

  /**
   * What a search says of whether mail is important, where the rows do not:
   * of what it found (`rows`), and where it holds all it finds, of what it
   * did not find, unless that is not as it was when the search was made.
   */
  private learn(rows: readonly Facts[], stamp: number, complete: boolean): void {
    const judged = new Set<ThreadId>();
    const take = (f: Facts, found: boolean): void => {
      if (this.mail.toldSince(f.id, this.sentTo)) return;
      judged.add(f.id);
      const important = f.important === null ? importanceBy(this.plan, f, found) : null;
      if (important !== null) this.marks.set(f.id, important);
    };
    for (const f of rows) take(f, true);
    const found = new Set(rows.map((f) => f.id));
    for (const id of this.mail.all()) {
      const f = this.mail.shown(id)!;
      if (found.has(id) || f.trash || this.mail.otherSince(id, stamp)) continue;
      if (complete) take(f, false);
      else judged.add(id);
    }
    this.judged = judged;
  }

  /** There is mail in the inbox that may belong on Home, and the last search could not speak for it: it came in since, or was changed. */
  unsure(): boolean {
    this.sections();
    return this.mail.all().some((id) => {
      if (this.judged.has(id) && !this.mail.toldSince(id, this.found!.stamp)) return false;
      const f = this.facts(id)!;
      return f.inbox && f.important === null && mayBeIn(this.plan, f);
    });
  }

  /** Mail that is not in the inbox is still to be reckoned with. */
  private counts(id: ThreadId): boolean {
    const last = this.found;
    return !last || last.ids.has(id) || this.mail.newer(id, last.stamp) || (!last.complete && this.mail.leftSince(id, last.stamp));
  }

  /** The place of the card a conversation belongs in at this moment. Null: it is not on Home. */
  private fits(id: ThreadId): number | null {
    const f = this.facts(id);
    if (!f || f.trash || (!f.inbox && !this.counts(id))) return null;
    const i = sectionOf(this.plan, f);
    if (i >= 0) return i;
    return this.found?.other.has(id) && mayBeIn(this.plan, f) ? this.plan.length : null;
  }

  /** The same for what is on screen: a row that was there stays where it was. */
  private stands(id: ThreadId): number | null {
    const at = this.held?.get(id);
    return at === undefined ? this.fits(id) : this.mail.shown(id)?.trash ? null : at;
  }

  /** What belongs on Home at this moment, whatever else stays on screen. */
  now(): ThreadId[] {
    this.sections();
    return this.waiting ? [] : this.mail.all().filter((id) => this.fits(id) !== null);
  }

  /** The cards in the order they stand, those with nothing in them left out. */
  cards(): Card[] {
    const cards: Card[] = [...this.sections(), OTHER].map(({ id, name }) => ({ id, name, ids: [] }));
    if (this.waiting) return [];
    for (const id of this.mail.all()) {
      const at = this.stands(id);
      if (at !== null) cards[at]!.ids.push(id);
    }
    return cards.filter((c) => c.ids.length);
  }

  /** The cards with what belongs in them at this moment, whatever else stays on screen, those with nothing in them left out. */
  shape(): HomeCard[] {
    const cards: HomeCard[] = [...this.sections(), OTHER].map(({ name }) => ({ name, total: 0, unread: 0 }));
    for (const id of this.now()) {
      const card = cards[this.fits(id)!]!;
      card.total++;
      if (this.mail.shown(id)!.unread) card.unread++;
    }
    return cards.filter((c) => c.total);
  }

  /** The names of the cards, whether or not anything is in them. ("Other" is there only when it is needed.) */
  names(): string[] {
    return this.sections().map((s) => s.name);
  }

  /** The rows as they stand on screen: card by card, or in one list, newest first. */
  rows(): ThreadId[] {
    if (this.settings().homeLayout !== 'list') return this.cards().flatMap((c) => c.ids);
    this.sections();
    return this.waiting ? [] : this.mail.all().filter((id) => this.stands(id) !== null);
  }

  /** After every change. `on`: Home is on screen. What fits joins the rows there, and stays from then on. */
  look(on: boolean): void {
    this.sections();
    if (!on || this.waiting) return void (this.held = null);
    this.held ??= new Map();
    for (const id of this.mail.all()) {
      if (this.held.has(id)) continue;
      const at = this.fits(id);
      if (at !== null) this.held.set(id, at);
    }
  }

  /** Home is worked out anew: what does not fit any more goes. */
  anew(): void {
    this.held = null;
  }

  /** The user asked for a refresh: that is done now, and again as what Gmail says to it comes in. */
  renew(): void {
    this.anew();
    this.due = true;
  }

  /** The inbox was read for the asking. */
  inboxRead(): void {
    if (this.due) this.anew();
    // (With nothing to search for, that was all there is to know.)
    if (this.search() !== null) return;
    this.due = this.waiting = false;
    this.known = true;
  }

  /** The answer to a search. One for other sections than there are by now says nothing of these. */
  answered(list: ListKey, stamp: number, rows: readonly Facts[], complete: boolean): void {
    if (list !== this.search()) return;
    // (No rows, and not all there is: it could not be made. The last one stands.)
    if (rows.length || complete) {
      this.learn(rows, stamp, complete);
      // (Where every section has a test, only what the search could speak for: the star it was found for may just have been taken off.)
      const some = this.plan.some((s) => !s.test);
      const other = rows.filter((f) => (some || this.judged.has(f.id)) && mayBeIn(this.plan, this.marked(f)));
      this.found = { ids: new Set(rows.map((f) => f.id)), stamp, complete, other: new Set(other.map((f) => f.id)) };
      this.known = true;
    }
    if (this.due) this.anew();
    this.due = this.waiting = false;
  }
}
