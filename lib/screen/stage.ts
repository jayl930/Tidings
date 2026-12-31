/**
 * What is on show: our own list, Gmail's column, or both side by side. One
 * computation from how things stand, written to the page as one word (see
 * lib/engine/column.ts), so the page changes in one step and never shows
 * something in between.
 *
 * - Gmail's column comes on show once Gmail's reader shows the very email
 *   being read. Until then our list stays.
 * - From one email to the next Gmail's column stays on show with the
 *   email that was up, as it does in Gmail itself, and with nothing but an
 *   email the user went to on the way. Whatever else Gmail's reader comes
 *   to show is not ours to show: our list stands in front of it.
 *   One the user has gone on from does not bring the column on show, though:
 *   where none is up yet, that waits for the one they are on (Enter, e and e
 *   with a mail that takes 3s: the archived one came up for 0.15s, and its
 *   place stood empty for 3.3s after it).
 * - Closing shows our list at once: nothing waits for Gmail to get back
 *   to its own. Only an email with a reply that is not saved yet stays on
 *   show until it is (lib/engine/draft.ts).
 * - Whatever Gmail shows that is not its inbox (another list, a search,
 *   the settings) is Gmail's own, as it is without us. So is everything
 *   while Gmail's page is not as the engine knows it, and an inbox with
 *   nothing in it (unless Home or "View all" is on screen with mail from
 *   outside it).
 * - The last mail of the inbox was archived or deleted: our list stands,
 *   with nothing in it, until Gmail's own has nothing in it either. Gmail
 *   takes 0.05 to 0.3s to take the row out, and first has to leave its
 *   reader where the email was open: the mail would be in sight again for
 *   that long, as if the key had not been heard. The row is seen leaving
 *   to its end, also where Gmail is quicker. What Gmail does not take
 *   out the core brings back, and mail that comes in is in our list at once.
 * - An email the user opened by one of Gmail's own ways (its address, the
 *   browser's Forward) is on show from the moment Gmail shows it. Known to
 *   be in the inbox, it is the email being read. Until then it is a view of
 *   Gmail's own (lib/engine/visits.ts). Left before there was a list that
 *   ours could be made after, it stays on show until the list is there, as
 *   it does in Gmail: nobody sees an empty page.
 * - A tab opened straight on an email shows it once Gmail has a list as well,
 *   which is fetched as soon as the email is up (lib/engine/arrival.ts).
 *   Until then the first moment of the tab goes on. In the split layout, where
 *   that is known from the last time, everything stands from the first frame
 *   as it does beside an email, the panel folded to its rail where an email
 *   folds it: our list and the email come into their places, and nothing moves.
 *   Both in the same frame: our rows are known about 0.1s before the email is
 *   back (live 2026-12-25), and wait for it (EMAIL_MS at most, so that an email
 *   that is late does not keep the list from the user).
 *   The user sees the email from the moment Gmail has it up all the same, some
 *   0.3 to 0.5s sooner: a still picture of it stands in its place until it is
 *   back (lib/engine/firstEmail.ts).
 * - In Gmail's split layout our list stands beside the email, with the
 *   share of the width Gmail's own split list has and its narrow rows.
 *   With no email up it has an empty pane beside it, as in Gmail, or the
 *   whole width and rows on one line when the user set it so (a setting, on
 *   unless turned off). The email beside our list is laid out as in the pane of
 *   that layout (lib/engine/reader.ts).
 * - Between two emails our list stays as it stood beside the first, with
 *   an empty pane where the next one comes up: Gmail leaves its reader by
 *   itself when the email in it is archived, and the next one takes a
 *   moment. The rows do not go wide and narrow again for that moment, and
 *   the panel stays folded. Where a still picture of an email fills that place
 *   (lib/engine/emailStill.ts), Gmail's column stays, with the picture over
 *   whatever Gmail has in it.
 * - The panel of bundles stands at the left of all of it, once it is
 *   known how the user laid the screen out: beside our list, beside an
 *   email, beside a view of Gmail's own. Wide, or folded to its rail (what
 *   folds it: fold.ts). Not while Gmail's page is not as the engine knows
 *   it. Before our list first shows it is not there either; once it was on
 *   show it stays, also where Gmail is still on its way to its inbox.
 * - A tab whose first script knew how our screen stood last has all of it on
 *   the page already as this one begins (lib/app/boot.ts). It is taken over
 *   as it stands, and stays so (stage "boot") until our list is there: the
 *   panel takes the width the user has set now as soon as that is known. When
 *   Gmail's list is not there after a while (`slow`: a slow line, or none)
 *   Gmail's own page comes on show beside the panel, with what Gmail says.
 *   So it does where nothing was known of how our screen stood.
 * - Another app of Gmail's (Meet, Chat) has the page to itself: nothing of
 *   ours is there while one is on show (lib/engine/otherApp.ts). Our list
 *   comes back as it was left.
 * - Bundles were switched on with the tab open (`byHand`): Gmail stays as it
 *   is until ours can stand there. Then what is beside the panel comes out
 *   from under it (lib/engine/turn.ts).
 * - What we draw has Gmail's colours, and gets them anew when the user gives
 *   Gmail another theme (lib/engine/theme.ts).
 * - The panel glides to another width when the user gave it that. When an
 *   email comes or goes beside our list it folds in one step with the rest
 *   of the page: a width that glides would wrap the email anew in every
 *   frame. That what stands beside it glides over all the same is only shown
 *   so, on top of the layout (lib/engine/glide.ts). While the user drags its
 *   edge it stands where the mouse is, with no glide behind it, and whatever
 *   is beside it follows.
 */
import type { Core } from '../core/core';
import { HOME, INBOX, wideOf, type ThreadId } from '../core/types';
import { cardColor, firstOf, GLIDE_MS, installStage, leaveRow, mount, PANEL_W, panelOf, RAIL_W, setGlide, setLoads, setPanel, setStage, splitOf, stageOf, THEME, unclaimed, unmount, type Places, type Stage as Mode } from '../engine/column';
import { copyFrame, drawNear, holdPlace, isNarrow, isSplit, narrowFrame, placeOf, reveal, sizeRows, standing, type Frame } from '../engine/copy';
import { cleanHash, mainView } from '../engine/dom';
import type { Env } from '../engine/env';
import { FirstEmail } from '../engine/firstEmail';
import { PageGlide } from '../engine/glide';
import { installLook, removeLook } from '../engine/look';
import type { AppNow } from '../engine/otherApp';
import { resized } from '../engine/press';
import { installReader, ReaderFit, removeReader } from '../engine/reader';
import { ScrollBars } from '../engine/scrollBars';
import { darkAlready, wearDark, wearTheme } from '../engine/theme';
import { columnLeft, comeOut, measured } from '../engine/turn';
import type { Folded } from './fold';

/** What the stage asks of the engine and the runner. */
export interface StageSource {
  /** Gmail's view of the first page of the inbox, once it was seen. */
  homeView(): HTMLElement | null;
  /** Gmail shows its inbox or an email of it. */
  atHome(): boolean;
  /** Gmail's page is not as the engine knows it. */
  readonly broken: boolean;
  /** The email Gmail's reader has on show at this very moment. None once Gmail was told to leave it. */
  showing(): ThreadId | null;
  /** Rows are still seen leaving our list. */
  leaves(): boolean;
  /** Our list is about to be out of sight, or beside an email: how it stands is noted. */
  note(): void;
  /** It is there again with its whole width: how far it was scrolled then, px. Null: that does not count any more. */
  before(): number | null;
  /** How many conversations stand on the first page of Gmail's own list of the inbox, all of them known to the core. Null: that is not on show. */
  listed(): number | null;
  /** That list is one part of the inbox, and nothing is known of the others yet. */
  partly(): boolean;
  /** That email is to be left, and stays on show until what is written under it is saved. */
  readonly staying: boolean;
  /** Gmail's mail is on show, or another app of Gmail's in its place. */
  app(): AppNow;
  /** The email the tab was opened on is still to come up in its place: 'due' while Gmail loads it, 'now' while its list is fetched for it. */
  readonly arriving: 'due' | 'now' | null;
  /** A still picture of an email stands over Gmail's reader, and stays until the next one is there. */
  readonly pictured: boolean;
  /** That is the picture of the email being read, which was closed a moment ago and is opened again: it has its place beside our list at once (reopen.ts). */
  readonly reopened: boolean;
  /** The email a still picture is there of, whatever Gmail has up. */
  readonly picturedOf: ThreadId | null;
  /** What is on show is to be worked out again: time has passed. */
  again(): void;
}

/** Our list waits this long for the email a tab was opened on, ms, to come into its place in the same frame (the email took 0.11s). */
export const EMAIL_MS = 300;
/** For so long a list of Gmail's is asked again what colour it stands on, if it does not say. */
export const SAYS_MS = 10_000;

/** How the user set the screen up, as far as what is on show goes by it. */
export interface StageLook {
  /** The user's own layout is known: until it is, nothing of ours is laid out. */
  known(): boolean;
  /** In Gmail's split layout: no empty pane while no email is being read, the list has the whole width. */
  hidePane(): boolean;
  /** The width of the panel of bundles, px. */
  width(): number;
  /** How the panel stands. `beside`: an email stands beside our list, or its place there is kept between two. */
  fold(beside: boolean): Folded;
}

/** The layout when nobody set one: an empty pane beside the list, as Gmail has it, and a panel that never folds. */
export const PLAIN_LOOK: StageLook = { known: () => true, hidePane: () => false, width: () => PANEL_W, fold: () => ({ rail: false, auto: false }) };

/** How our list stood: how high a row was, and how far it was scrolled, px. */
export interface Stood {
  high: number;
  scroll: number;
}

/** The address is an email's of the inbox, not one of the inbox's pages. */
const toEmail = (hash: string): boolean => /^inbox\/(?!p\d+$)/.test(cleanHash(hash));

/** Our list is in sight. */
export const ours = (mode: Mode | null): boolean => mode === 'list' || mode === 'list-split' || mode === 'read-split';

export class Stage {
  private doc: Document;
  private frame: Frame | null = null;
  private split = false;
  /** How Gmail shares the width between its split list and the pane, as it was last written to the page. */
  private shares = '';
  /** The emails the user went to since one was opened: Gmail's column may show any of them while the last is coming up. */
  private trail = new Set<ThreadId>();
  /** Our elements in Gmail's row, once they could be put there. */
  private where: Places | null = null;
  /** The panel was on show: from then on it is not taken away while Gmail is on its way to its inbox. */
  private paneled = false;
  /** The panel stands as the first script put it there, by how it stood last: until it is known how the user has it now. */
  private noted = false;
  /** Gmail's list has had its time to come: whoever keeps the time says so. */
  slow = false;
  /** The width the user gave the panel, as it was last written to the page. */
  private wide = 0;
  /** The width it has while the user drags its edge. Null: nobody does. */
  private dragged: number | null = null;
  /** Gmail's card is a dark one. */
  private night = false;
  /** Gmail's view our colours were last taken from. */
  private worn: HTMLElement | null = null;
  /** The list that does not say what it stands on, and until when it is asked. */
  private asked: { view: HTMLElement; until: number } | null = null;
  /** Ours cannot stand there yet: Gmail is not that far, or how the user laid the screen out is not known. */
  private early = true;
  /** Ends the motion our panel came with. */
  private coming: (() => void) | null = null;
  /** How far down our list was when it had to go off the page, and which row the cursor was on. Null: it is there. */
  private left: { top: number; cursor: ThreadId | null } | null = null;
  /** The panel as it was last put on the page: folded to its rail or not, and whether an email folds it by itself. */
  private folded: Folded = { rail: false, auto: false };
  /** Takes back the word to Gmail that is due once the panel is done gliding. */
  private unsay: (() => void) | null = null;
  /** The page as it is shown gliding over when an email folds the panel, or unfolds it. */
  private over: PageGlide;
  /** How our list stood before its rows took another shape in the last `update`, where they are to be shown gliding to their new places. */
  private before: Stood | null = null;
  /**
   * Our list stands in the place it keeps between two emails: an email is
   * being read, our list stood beside one, and Gmail's reader shows none
   * the user went to.
   */
  private between = false;
  /** An email the user opened in Gmail's own way was on show, and there was no list yet to make ours after. */
  private first = false;
  /** Our list could stand there already, and waits for the email the tab was opened on. */
  private wait: { over: boolean; stop(): void } | null = null;
  /** Nothing is there for our list to show, and Gmail's own empty list stands in its place. */
  private bare = false;
  /**
   * The user has sent Gmail from a view of its own to an email by its address: that view stays on show until the email
   * is up. No empty list comes, and nothing of ours is on screen.
   */
  private passing = false;
  /** Gmail's reader laid out as the pane of its split layout, while it stands beside our list. */
  private reader: ReaderFit;
  private bars: ScrollBars;
  /** The email a tab was opened on, while Gmail's list is fetched for it. */
  private still: FirstEmail;

  /**
   * `onFrame`: our list's frame is on the page (again): the rows go in its
   * body. `byHand`: bundles were switched on with the tab open, and Gmail's
   * own page is on show.
   */
  constructor(
    private env: Env,
    private core: Core,
    private gmail: StageSource,
    private onFrame: (frame: Frame) => void,
    private look: StageLook = PLAIN_LOOK,
    private byHand = false,
  ) {
    const doc = (this.doc = env.doc);
    installStage(doc);
    installLook(doc);
    installReader(doc);
    this.reader = new ReaderFit(env);
    this.bars = new ScrollBars(doc);
    this.still = new FirstEmail(env, this.reader, () => this.gmail.again());
    this.over = new PageGlide(doc);
  }

  /**
   * The word for how things stand now. Our list's frame is put on the page as
   * soon as there is something to make it after. Null: another app of Gmail's
   * is on show, and nothing of ours is on the page.
   */
  private mode(): Mode | null {
    const g = this.gmail;
    // (One that is left once what is written under it is saved is open until then.)
    const open = this.core.view.open ?? (g.staying ? g.showing() : null);
    if (open === null) this.trail.clear();
    else this.trail.add(open);
    const app = g.app();
    // Our list stood beside an email at the last look, or in the place it keeps between two.
    const stood = stageOf(this.doc);
    // (Gmail's address is another app's already, its mail still on show: for that moment nothing changes.)
    if (app === 'leaving' && stood) return stood;
    this.early = false;
    if (app === 'other') return this.away();
    if (unclaimed(this.doc)) this.takeOver();
    const places = mount(this.doc);
    this.where = places ?? this.where;
    const home = g.homeView();
    if (places && home) {
      this.build(places.host, home);
      this.share(home);
    }
    this.wear(false);
    // (Gmail still has the other app up, or nothing: ours beside that would push it aside.)
    if (app === 'coming' && !g.atHome()) return this.away();
    const was = stood === 'read-split' || (this.between && (stood === 'list-split' || stood === 'boot'));
    this.between = false;
    this.bare = false;
    if (!g.atHome()) this.passing = true;
    if (g.broken || !g.atHome()) return 'native';
    if (g.arriving && !(this.slow && g.arriving === 'due')) {
      // (In the split layout its place is kept beside our list, which can be there as soon as the email is known to be in it.)
      this.between = home ? this.split : firstOf(this.doc) === 'list-split';
      this.early = !this.between || !this.frame || open === null || !this.look.known() || this.waits();
      return this.early ? 'boot' : 'list-split';
    }
    const up = g.showing();
    if (up !== null || !toEmail(this.env.hash())) this.passing = false;
    if (home) this.first = false;
    if (places && this.look.known()) {
      const { guest } = this.core.view;
      if (guest !== null && up === guest) {
        this.first = !home;
        return 'native';
      }
      if (this.first) return 'native';
    }
    // Gmail is not there yet, or how the user laid the screen out is not known yet: nothing of ours is on show.
    if (!places || !home || !this.look.known()) {
      // (Gmail's own page, for its list has had its time to come: the panel stands beside it, as beside any view of its own.)
      this.early = this.byHand || !this.slow || !places;
      return this.byHand || this.slow ? 'native' : 'boot';
    }
    // An inbox without a single conversation is Gmail's own empty list, with what Gmail says there. (Home can have
    // rows all the same, of mail that is not in the inbox, and shows that there are none yet while it waits for them. So
    // does a bundle the user went to before Gmail had its list there: a moment after that list no row is known yet.)
    const { core } = this;
    const some = core.rows(INBOX).length || (core.view.key === HOME && (core.waiting || core.rows().length)) || core.bundleComes || (wideOf(core.view.key) !== null && core.rows().length);
    // (An email that is being read is on show whatever our list has.)
    const reading = up !== null && (up === open || (this.trail.has(up) && (stood === 'read' || stood === 'read-split')));
    if (!this.frame || (!some && !reading && !this.outlasts(stood))) {
      this.bare = !some && up === null && !this.passing;
      return 'native';
    }
    if (!this.split) return reading ? 'read' : 'list';
    if (reading || (open !== null && g.reopened)) return 'read-split';
    // (Nor where the user is on the way to an email that is yet to be found: the pane is where it comes up.)
    this.between = (open !== null || this.core.goesOnward) && was;
    if (this.between && open !== null && g.pictured) return 'read-split';
    return this.between || !this.look.hidePane() ? 'list-split' : 'list';
  }

  /**
   * Our list is held back for the email the tab was opened on. (From the moment Gmail's list is there, not from that of
   * our rows: Gmail is sent back to the email in between, and the browser tells of the new address in that very call.)
   */
  get waiting(): boolean {
    return this.early && this.between && !!this.frame;
  }

  /** Our list could be there, and the email is not: it is waited for, for a moment. */
  private waits(): boolean {
    this.wait ??= {
      over: false,
      stop: this.env.after(EMAIL_MS, () => {
        this.wait!.over = true;
        this.gmail.again();
      }),
    };
    return !this.wait.over;
  }

  /**
   * Nothing is left for our list to show, and it is not Gmail's turn yet:
   * all that Gmail's own list still has was taken out of the inbox, going
   * by the core, or Gmail has yet to be told of some of it (it leaves its
   * list for mail that has no row there), or a row is still seen leaving
   * ours. Or Gmail is not back on that list, and up to now ours was in
   * sight, or an email that was opened from it. Or that list is empty, and
   * is only Primary: the other tabs are still to be read.
   */
  private outlasts(stood: Mode | null): boolean {
    if (this.gmail.partly()) return true;
    const left = this.gmail.listed();
    if (left === null) return ours(stood) || stood === 'read';
    return left > 0 || this.gmail.leaves() || this.core.commands.open().some((c) => c.state !== 'sent' || c.later.length);
  }

  /** What the first script put on the page is ours from here on: the panel is there, as wide as it says, all of it in the colours it says. */
  private takeOver(): void {
    const word = panelOf(this.doc);
    if (!word) return;
    this.noted = this.paneled = true;
    this.night = this.doc.documentElement.getAttribute(THEME) === 'dark';
    this.folded = { rail: word === 'rail', auto: false };
    this.wide = parseFloat(this.doc.documentElement.style.getPropertyValue('--tidings-panel-w')) || 0;
  }

  /** Nothing of ours is on the page, and our list comes back where it was. */
  private away(): null {
    if (this.frame && ours(stageOf(this.doc))) this.left = { top: this.frame.scroller.scrollTop, cursor: this.core.view.cursor };
    leaveRow(this.doc);
    return null;
  }

  private build(host: HTMLElement, home: HTMLElement): void {
    // (When Gmail builds its row anew, our places go back in as they are, the frame still in its host.)
    if (this.frame && this.split === isSplit(home)) return;
    // (Of an inbox with nothing in it as well: Home can have rows all the same.)
    const frame = copyFrame(home);
    if (!frame) return;
    this.frame?.root.remove();
    this.frame = frame;
    this.split = isSplit(frame.root);
    host.append(frame.root);
    this.worn = null;
    this.onFrame(frame);
  }

  /**
   * What we draw takes Gmail's colours: from its inbox once that was seen,
   * until then from whatever it has on show. `again`: they may be others now.
   */
  private wear(again: boolean): void {
    const view = this.gmail.homeView() ?? mainView(this.doc);
    // (None yet. What we drew by the note of the last tab may be white, and Gmail dark.)
    const card = view || !this.where || this.night ? null : darkAlready(this.doc);
    if (card) wearDark(this.doc, card), (this.night = true);
    if (!this.where || !view || (!again && view === this.worn)) return;
    // (One that does not say yet is looked at again for a while: its style sheets may still be on their way. Not for good: that has the page styled at every key.)
    if (view !== this.asked?.view) this.asked = { view, until: this.env.now() + SAYS_MS };
    this.worn = cardColor(view) || this.env.now() > this.asked.until ? view : null;
    this.night = wearTheme(this.doc, view, this.where.host);
  }

  /** Gmail may be in another theme now. Whoever calls this has everything drawn again. */
  recolor(): void {
    this.wear(true);
  }

  /**
   * Our list and what stands beside it share the width as Gmail's own
   * split list and pane do: by the ratio Gmail has on them, which is where
   * the user left the divider. Followed whenever it is looked at: the
   * divider can be moved in another tab.
   */
  private share(home: HTMLElement): void {
    const split = this.split ? splitOf(home) : null;
    const shares = split ? `${split.list}:${split.pane}` : '';
    if (!split || shares === this.shares) return;
    this.shares = shares;
    const style = this.doc.documentElement.style;
    style.setProperty('--tidings-list-grow', String(split.list));
    style.setProperty('--tidings-pane-grow', String(split.pane));
  }

  /**
   * `keep`: the row of ours the user is on. It stays where it stands when
   * the rows change their shape in front of the user, and is in sight
   * whenever our list comes on show. After an email the list stands as it did
   * before it (still.ts).
   */
  update(keep?: HTMLElement | null): Mode | null {
    const from = this.byHand ? columnLeft(this.doc) : null;
    // (Null where an email is up without our list, as in a tab opened on one. The user is looking at it: it does not go
    // for a moment and come in anew when our list comes beside it.)
    const was = ours(stageOf(this.doc)) ? this.panel() : null;
    const mode = this.lay(keep);
    const is = this.panel();
    // An email folded the panel, or unfolded it. (Seen to after all of the page is laid out, and measured, as it stands now.)
    if (was && is && was.auto !== is.auto) this.over.go(was.width, is.width, mode === 'read-split');
    // (Where the panel does not fold for an email the rows just stand.)
    else this.before = null;
    if (!this.byHand || !this.paneled) return mode;
    this.byHand = false;
    if (from !== null) this.coming = comeOut(this.env, from);
    if (!ours(mode)) this.unsay = measured(this.env);
    return mode;
  }

  /** The panel as it stands on the page: how wide it is, px, and whether an email folds it by itself. Null: it is not there. */
  private panel(): { width: number; auto: boolean } | null {
    const { rail, auto } = this.folded;
    return panelOf(this.doc) && { width: rail ? RAIL_W : this.wide, auto };
  }

  /** The page is laid out for how things stand now. */
  private lay(keep?: HTMLElement | null): Mode | null {
    const seen = ours(stageOf(this.doc));
    const mode = this.mode();
    this.side(mode);
    this.before = null;
    const frame = this.frame;
    if (!frame || !ours(mode)) {
      if (seen && mode !== null) this.gmail.note();
      this.show(mode);
      return mode;
    }
    // Beside an email or an empty pane the rows are the narrow ones of Gmail's split list. Alone, with the whole
    // width, they are on one line.
    const narrow = mode !== 'list';
    const row = keep?.isConnected ? keep : null;
    const turned = isNarrow(frame) !== narrow;
    const at = row && seen && turned ? placeOf(frame, row) : null;
    if (seen && turned) this.before = standing(frame);
    if (seen && turned && narrow) this.gmail.note();
    const then = !narrow && (turned || !seen) ? this.gmail.before() : null;
    narrowFrame(frame, narrow);
    this.show(mode);
    // Off the page our list forgot how far down it was. It stands as it did, also with the cursor out of sight.
    const { left } = this;
    this.left = null;
    if (left) frame.scroller.scrollTop = left.top;
    const same = left?.cursor === this.core.view.cursor;
    if (left && same) drawNear(frame);
    // The rows have another shape now, and another height: the ones out of sight are counted by the new one.
    if (turned) sizeRows(frame);
    if (then !== null) frame.scroller.scrollTop = then;
    if (row && then !== null) reveal(frame, row);
    else if (row && at !== null) holdPlace(frame, row, at);
    // Our list was not in sight: the user may have gone on to another email meanwhile, and nothing could be
    // scrolled then.
    else if (row && !seen && !same) reveal(frame, row);
    // (More rows stand in sight on one line than narrow: they are drawn in this step, too.)
    else if (turned) drawNear(frame);
    return mode;
  }

  /** The word goes on the page, and with it, in the same step, Gmail's reader is laid out for where it stands. */
  private show(mode: Mode | null): void {
    setStage(this.doc, mode);
    // (The user waits for an email they asked for that is not there yet. Not for one that Gmail has left for a moment: its picture is.)
    const { open } = this.core.view;
    setLoads(this.doc, ours(mode) && (open === null || open === this.gmail.showing() || open === this.gmail.picturedOf));
    this.reader.update(mode === 'read-split');
    if (this.gmail.arriving !== 'now' || mode !== 'boot') this.still.over(mode === 'read' || mode === 'read-split' ? this.gmail.showing() : null);
  }

  /** What is seen of that email is the picture of it. */
  get pictured(): boolean {
    return this.still.on;
  }

  /** The email the tab was opened on is up, and Gmail is about to go to its list for it: it goes on being seen meanwhile. */
  picture(): void {
    if (stageOf(this.doc) === 'boot') this.still.show(this.gmail.showing());
  }

  /** How the panel of bundles stands with `mode` on show: said on the page in the same step as the stage. */
  private side(mode: Mode | null): void {
    const { noted } = this;
    if (noted && mode !== null && !this.gmail.broken && !this.look.known()) return;
    this.noted = false;
    const there = mode !== null && !this.gmail.broken && this.look.known() && (!this.early || this.paneled);
    const was = this.folded;
    const now = (this.folded = this.look.fold(mode === 'read-split' || this.between));
    let drawn = false;
    if (there) {
      const width = this.dragged ?? this.look.width();
      if (now.rail !== was.rail || (!now.rail && width !== this.wide)) {
        // (Another width than the one it had last is put right in one step: nobody folded it here.)
        this.glide(this.paneled && !noted && now.auto === was.auto, mode);
        drawn = this.dragged !== null && !ours(mode);
      }
      this.paneled = true;
      if (width !== this.wide) {
        this.wide = width;
        this.doc.documentElement.style.setProperty('--tidings-panel-w', `${width}px`);
      }
    }
    setPanel(this.doc, !there ? null : now.rail ? 'rail' : 'wide');
    // Gmail's column follows the mouse as well: Gmail hears of every width at once.
    if (drawn) resized(this.doc);
  }

  /** The user drags the panel's edge: it is `width` px wide from the next `update` on. Null: they let go, and it is as wide as is kept. */
  drag(width: number | null): void {
    this.dragged = width;
  }

  /**
   * The panel is about to have another width: `byHand`, it glides to it
   * (while its edge is dragged it is there at once). Gmail sizes a view of its own by script, when it hears that the window
   * has another size: it is told once the panel stands (a pane kept a stale
   * size otherwise).
   */
  private glide(byHand: boolean, mode: Mode | null): void {
    setGlide(this.doc, byHand && this.dragged === null);
    this.unsay?.();
    this.unsay = byHand && !ours(mode) ? this.env.after(GLIDE_MS + 60, () => resized(this.doc)) : null;
  }

  /** Our elements in Gmail's row: where the panel and the header are drawn. None before they could be put there. */
  get places(): Places | null {
    return this.where;
  }

  /** The panel stands folded to its rail. */
  get rail(): boolean {
    return this.folded.rail;
  }

  /** Gmail is in its split layout: our list stands beside the email being read. */
  get sideBySide(): boolean {
    return this.split;
  }

  /** How our list and the pane beside it share the width. Null: Gmail is not in its split layout. */
  get shared(): { list: number; pane: number } | null {
    const [list, pane] = this.shares.split(':').map(Number);
    return this.split && list && pane ? { list, pane } : null;
  }

  /** Our rows took another shape in the last `update`, and glide to their new places: how our list stood before. Null: nothing of that. */
  get reshaped(): Stood | null {
    return this.before;
  }

  /** Our list has nothing to show, and Gmail's own empty list is on show in its place, with what Gmail says there: the screen is ours all the same. */
  get empty(): boolean {
    return this.bare;
  }

  /** Gmail is in a dark theme, going by the card its lists stand on. */
  get dark(): boolean {
    return this.night;
  }

  /** Gmail as it is without us. */
  stop(): void {
    this.coming?.();
    this.unsay?.();
    this.wait?.stop();
    this.over.stop();
    this.still.drop();
    this.reader.stop();
    this.frame?.root.remove();
    this.frame = null;
    this.where = null;
    removeLook(this.doc);
    removeReader(this.doc);
    this.bars.stop();
    unmount(this.doc);
  }
}
