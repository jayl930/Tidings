/**
 * Gmail does what no command of ours stands for, to conversations chosen in
 * our list: report them as spam, snooze them, mute them, move them, add them
 * to Tasks, or whatever else is under its "More". The way is the user's own:
 * exactly their rows are ticked in the list Gmail has behind ours (ticks.ts),
 * and Gmail's button over that list is pressed.
 *
 * - Only rows of the page Gmail has on show can be ticked. Where one of them
 *   is no row of it, Gmail is sent, behind our list, to a list that has them
 *   all (far.ts), and comes back once it is over. Our list stands there all the
 *   time, and the menu comes up where it does for a row of the first page. Where
 *   no list is known to have all of them, those that are no rows are left alone,
 *   and the user is told of how many (`say`). But a menu is for all of them or there
 *   is none: one for some of them moved half of what the user had ticked, under
 *   words that said it could not (live round 21). Where Gmail went and they were not
 *   there, nothing is ticked, and all of them are said. Nothing is ever pressed
 *   with another row ticked, or with one of them missing.
 * - One the user has just brought back (z) stands in our list before Gmail has
 *   it. Gmail has to be told of that first, and its row comes a moment after:
 *   both are waited for. Looked for at once it was in none of Gmail's lists,
 *   and the user read that it could not be done.
 * - Snooze, Move to and More open a menu of Gmail's at its button, which is
 *   out of sight behind our list. The menu itself is an element right under
 *   body with its place written into it: it is put where the user pressed.
 *   They pick in it with the mouse or with keys, as ever. Closed with nothing
 *   picked, the ticks go and nothing has happened.
 * - On its way it stands in the window's corner, unseen, and not at Gmail's button: near the
 *   right edge, and as wide as it comes, it was partly outside the window, and as Gmail gave
 *   it the focus the browser scrolled the whole page 468px sideways to it, for 40ms (live round 21).
 * - It is in its place in the first frame it is seen in, and stays there: Gmail
 *   writes its own place again a moment later (it stood wrong for 60ms, live
 *   2026-12-25). So the place is held by our style sheet (../menu.ts: PUT),
 *   and written on it too. When it comes to another size it is placed anew.
 *   One that is much too wide as it comes is not seen before it is not.
 * - That place is a row or a button of ours as it stands at the moment, not
 *   the element that was there as the user pressed: a tick makes Gmail draw
 *   its row anew, ours follows, and the row that was pressed is off the page
 *   by the time the menu comes (it stood in the window's corner, round 18).
 *   Snooze for one row, by its key too, has its menu where that row's own Snooze
 *   button is while the mouse is there: the one place Gmail itself has for it.
 *   Where there is none any more it is where it stood last.
 * - Which menu came of the press ../came.ts tells. Where none did, and Gmail's
 *   button does not say that it is open, the button is pressed again, twice at
 *   the most, and with exactly the same rows ticked.
 * - A look at it is taken as it gets the focus, and every few hundredths of a
 *   second. Until it comes it is only looked for: Gmail's page is not read for that,
 *   and no key of the user's waits for it.
 * - The keys are the menu's as soon as it is up. Gmail gives it the focus, Move
 *   to within the press (press.ts: pressToOpen). Where Gmail gave it to nothing
 *   in it, it gets it here: in a menu without the focus no key does anything,
 *   Escape neither. More's takes none: in plain Gmail the focus is on its button,
 *   and Escape closes it only there (live in 1.0.511: ours, pressed with the
 *   mouse, left it on the page). So Gmail's button has it then (`hears`). Once the
 *   menu is closed neither keeps the focus, and the keys are the list's: Enter
 *   would press a button nobody sees.
 * - A menu the user has gone on from is not theirs any more: the next key or press
 *   of the mouse before it is up calls it off (called.ts). Where Gmail's button was
 *   not pressed yet nothing more is done, and Gmail comes back from where it was
 *   sent for it. Where it was, the menu is closed as it
 *   comes, before anyone sees it, and what is asked for next waits for that. No
 *   words come of it. (One came up 3.6s after the Escape, with the keys in it.)
 *   One that is closed may come back on show by itself, with the keys in it: it is kept
 *   from that until it is asked for again (closed.ts).
 *   What is a change and no menu (spam, Tasks, mute, the keys of Gmail's own) is
 *   never called off, and never given up for what the user asks for next: that
 *   comes after it.
 * - Mute is an item of More: that menu is not shown, and the item is pressed,
 *   with exactly those rows ticked still.
 * - A button we know nothing of (`other:<Gmail's number>`, as Automate) may
 *   open a menu, or something else, or do its work at once. A menu right
 *   under body is put in its place as the others are. One that came up where
 *   nobody sees it (Gmail's button says it is open) is closed again, and the
 *   user is told. Else nothing is said: what it did is Gmail's to show.
 * - What Gmail has no button for that is always there is done by its key
 *   (`key:<the key>`), typed at Gmail's page once exactly those rows are
 *   ticked. Where Gmail's keys are turned off nothing comes of it. = and - mark
 *   mail as important or not. That is no change our list has a word for: it
 *   shows once Gmail's rows do, and z is Gmail's own Undo.
 * - What Gmail does then is a change of the user's own (../hands.ts): our
 *   list shows it once Gmail has done it, and z takes it back by Gmail's Undo.
 * - The ticks stay until that is seen, or until there is nothing more to wait
 *   for: Snooze's own dialog for a day and a time comes after its menu.
 *
 * - The menu Gmail has for a right click on a row is one of these too
 *   (`rowMenu`): the rows are ticked, and Gmail's own row gets the right click,
 *   at the point where the user pressed ours. It comes up at the pointer by
 *   itself, upwards where there is no room below (live 2026-12-25), and stays
 *   there: only one that came up anywhere else is put there. Before it is seen
 *   it is made sure that exactly those rows are ticked still: Gmail ticks a row
 *   by a right click on it, and the menu is for whatever is ticked. The menus
 *   that open beside it (Move to, Label as) are placed by Gmail. One that comes
 *   up once it has closed (Snooze's) is for the same rows, and stands where it
 *   stood. Where Gmail has no such row and no list with it is known, or an
 *   email is up, there is no menu, and the user is told.
 *
 * Nothing here deletes, and nothing here is pressed by its name: a button is
 * known by Gmail's number for it or by its icon, and is pressed only where
 * there is exactly one.
 *
 * It has its turn between two requests, as the reading of the labels has
 * (../labels.ts): nothing else is done with Gmail while it is at it.
 */
import type { Whereabouts } from '../../core/gather';
import type { ThreadId } from '../../core/types';
import type { Away } from '../away';
import { filterBox, gmailsButton, menusOf, menuSays, muteItem, readRows, snoozeOf, systemNames, dialogUp, type OtherAct, type Where } from '../dom';
import { BAR } from '../bar';
import { placeOfButton } from '../copy';
import { Came, isOf, type MenuKind } from '../came';
import type { Door } from '../env';
import type { ByHand } from '../hands';
import { HEARD_MS } from '../answers';
import { PEEK_MS, PLACING, PUT, type LabelMenu } from '../menu';
import { enter, escape, focused, keepFocus, pick, press, pressKey, pressToOpen, rightClick, type Spot } from '../press';
import type { Asked, Pages, Parts } from '../inbox';
import type { Loop, Upkeep } from '../loop';
import { ROW_MS } from './byId';
import { Later } from './called';
import { Closed } from './closed';
import { Far } from './far';
import type { Ticks } from './ticks';

/** Those we know, each of which has a key of Gmail's own. */
export type KnownAct = 'spam' | 'snooze' | 'mute' | 'move' | 'tasks' | 'more';
/** Those that are done by a key of Gmail's alone. */
export type KeyAct = `key:${'=' | '-' | '_'}`;
export type GmailsAct = KnownAct | OtherAct | KeyAct;
/** Something of ours a menu hangs on, as it is on the page at the moment it is asked for. */
export type Anchor = () => HTMLElement | null | undefined;
export interface GmailsOwn {
  /** Gmail does this to exactly these conversations, as far as they are rows of its page. `at`: where its menu is to be, if there is one. */
  run(act: GmailsAct, ids: readonly ThreadId[], at: HTMLElement | Anchor): void;
  /** Gmail's own menu for a row comes up at this point of the window, as by a right click on the row of `on`, for these conversations, of which `on` is one. */
  rowMenu(on: ThreadId, ids: readonly ThreadId[], at: Spot): void;
}

/** How long Gmail gets to have the rows ticked, its button there and its menu up. */
export const RUN_MS = 3_000;
/** How long after the press, or after something was picked, it gets to show what it did (its Undo comes 0.13-0.4s after). */
export const SEEN_MS = 2_000;
/** Between the place that was pressed and the menu, and between the menu and the window's edge, px. (At a button of a toolbar the menu begins right where the button ends, as Gmail's own does: seen live, 2026-12-25. So it does at the Snooze button of a row, and there the right edges of the two are level: round 19.) */
const GAP = 4;
/** After the menu of a row has closed, the one that Snooze in it opens may take this long to come (85ms after its key, live 2026-12-25). */
export const NEXT_MS = 200;
/** No menu came of the press, and none is said to be open: the button is pressed again so long after the first press, ms. (Snooze's came 85ms after its key in plain Gmail, and about 140 after ours.) */
export const AGAIN_MS: readonly number[] = [600, 1_500];
/** So wide no menu of Gmail's is once it is done, px (they are some 260). Snooze's was 1130 as it came, and stood that far to the left of our button for a frame, to be inside the window (live round 18, as its place there tells). */
const WIDE = 600;
/** One that stays so wide is seen after this long all the same, ms. */
export const WIDE_MS = 250;

/** A menu that was called off after Gmail's button was pressed comes within this long, ms, or not at all: longer than that nothing waits for it. */
export const OFF_MS = 1_000;

/** What was asked for, and how far it is. */
interface Doing {
  /** 'row': the menu for a right click on a row. */
  act: GmailsAct | 'row';
  ids: ThreadId[];
  /** Where the user pressed. */
  at: Anchor | Spot;
  /** Where that stood when it was seen last. `right`: the menu ends there, and does not begin at `left`. Null: never. */
  stood: { left: number; right: number | null; top: number; bottom: number; gap: number } | null;
  /** The conversation whose row was right-clicked. */
  on: ThreadId | null;
  ticking: boolean;
  /** Its rows are being ticked, or Gmail is sent to them: from here on nothing else is done with Gmail. */
  begun: boolean;
  /** Gmail was sent to a list that has all of them. */
  far: boolean;
  /** Since when the row of one that was just brought back is waited for. */
  missed?: number;
  until: number;
  /** Tells the menu the press brings from those that were there before. Null: the button has not been pressed yet. */
  before: Came | null;
  /** When it was pressed, what, and how often again since. */
  since: number;
  button: HTMLElement | null;
  again: number;
  menu: HTMLElement | null;
  /** It is seen from then on, whatever its size. 0: it has just come. */
  seenBy: number;
  /** The end of keeping it in its place. */
  free: () => void;
  /** Nothing more is to be pressed: what Gmail does is waited for. */
  over: boolean;
  /** Its menu, for mail Gmail was sent to, closed by something nobody heard: what became of the mail only that list tells. */
  unheard: boolean;
  /** Gmail's button its menu hangs on. (A row's hangs on none.) */
  hangs: HTMLElement | null;
  /** The menu of a row was closed: the one that may follow it comes until then, or none does. */
  nextBy: number | null;
  /** The last thing the user did while the menu was up closes it with nothing picked. */
  dismissed: boolean;
  /** The user has gone on: its menu is closed as it comes. The call puts the focus where it was before that menu took it. */
  off: (() => void) | null;
}

const isOther = (act: Doing['act']): act is OtherAct => act.startsWith('other:');
/** Which menu of Gmail's it opens, where that is known. */
const kindOf = (d: Doing): MenuKind | null => (d.act === 'snooze' || d.nextBy !== null ? 'snooze' : d.act === 'move' || d.act === 'row' ? d.act : null);
/** The key that does it. */
const keyFor = (act: Doing['act']): string | null => (act.startsWith('key:') ? act.slice('key:'.length) : null);

/** It is there for a menu to come up. (What we know nothing of may have one.) All else is a change. */
const isMenu = (act: Doing['act']): boolean => act === 'snooze' || act === 'move' || act === 'more' || act === 'row' || isOther(act);

/** What the user is told of those that could not be done. `apart`: Gmail has them on several pages, and its menus are for one. */
export function wordsFor(act: Doing['act'], n: number, apart = false): string {
  if (apart) return `${wordsFor(act, n).slice(0, -1)}: they are on different pages in Gmail. Try fewer at a time.`;
  const them = n === 1 ? 'the conversation' : `${n} conversations`;
  if (act === 'spam') return `Couldn't report ${them} as spam.`;
  if (act === 'tasks') return `Couldn't add ${them} to Tasks.`;
  if (act === 'more' || act === 'row' || isOther(act)) return `Couldn't open Gmail's menu for ${them}.`;
  if (keyFor(act) !== null) return `Couldn't mark ${them}.`;
  return `Couldn't ${act} ${them}.`;
}

/** A menu stands there, px in the window. */
function stand(menu: HTMLElement, left: number, top: number): void {
  for (const [name, px] of [['left', left], ['top', top]] as const) {
    const wanted = `${Math.round(px)}px`;
    for (const it of [name, `--tidings-${name}`]) if (menu.style.getPropertyValue(it) !== wanted) menu.style.setProperty(it, wanted);
  }
  if (!menu.hasAttribute(PUT)) menu.setAttribute(PUT, '');
}

export class Gmails implements GmailsOwn {
  private doing: Doing | null = null;
  /** What was asked for since, and has to wait for that. */
  private queue: Doing[] = [];
  /** The next look, while one is asked for. */
  private peek: (() => void) | null = null;
  /** Hears what the user does next. */
  private later: Later;
  /** Who keeps what is typed behind the key for Move to, or its button, until that menu has its box (lib/screen/replyKeys.ts). */
  typing: { asked(): void; keeps(e: KeyboardEvent): boolean } | null = null;
  /** Its menus that were closed a moment ago. */
  private shut: Closed;
  /** The way to rows that are not on the page Gmail has on show. */
  private far: Far;
  private env: Door;
  private look: () => void;

  constructor(
    private loop: Loop & Pick<Upkeep, 'freshening' | 'again'>,
    inbox: Pick<Pages, 'home'> & Pick<Parts, 'parted'> & Pick<Asked, 'isBehind'>,
    behind: Away,
    private ticks: Pick<Ticks, 'exactly' | 'only' | 'stand' | 'can' | 'keep' | 'leaving'>,
    private hands: Pick<ByHand, 'about' | 'leaving' | 'changing' | 'busy' | 'took' | 'picks'>,
    private menu: Pick<LabelMenu, 'taken' | 'notTheirs'>,
    /** The user is told something, in the place of Gmail's notice. */
    private say: (words: string) => void,
  ) {
    const { env } = loop;
    this.env = env;
    this.look = () => loop.settle();
    this.far = new Far(loop, inbox, behind);
    this.shut = new Closed(env);
    this.later = new Later(env, { heard: (e) => this.shut.heard(e, !!this.doing?.before && !this.doing.over), next: (closes) => this.next(closes), unseen: () => this.unseen(), keeps: (e) => !!this.typing?.keeps(e), focused: () => void (this.doing?.before && !this.isUp(this.doing) && this.soon(0)) });
  }

  /** What is known of where the mail stands: set by whoever has the core. */
  set finds(finds: Whereabouts) {
    this.far.finds = finds;
  }

  /** To be called before anything else here. (What the user does is heard from the moment this is made: before the keys of our list hear it.) */
  start(): void {
    this.later.start();
  }

  run(act: GmailsAct, ids: readonly ThreadId[], at: HTMLElement | Anchor): void {
    this.begin(act, ids, typeof at === 'function' ? at : () => at);
  }

  rowMenu(on: ThreadId, ids: readonly ThreadId[], at: Spot): void {
    this.begin('row', ids, at, on);
  }

  private begin(act: Doing['act'], ids: readonly ThreadId[], at: Doing['at'], on: ThreadId | null = null): void {
    this.goneOn();
    // (What Gmail was told is done, or its menu is up: that is closed by the press that asks for this.)
    if (this.doing && !this.doing.off && (isMenu(this.doing.act) || this.doing.over)) this.drop();
    if (ids.length) {
      this.menu.notTheirs();
      const d: Doing = { act, ids: [...new Set(ids)], at, on, stood: null, ticking: false, begun: false, far: false, until: 0, before: null, since: 0, button: null, again: 0, menu: null, seenBy: 0, free: () => {}, over: false, unheard: false, hangs: null, nextBy: null, dismissed: false, off: null };
      this.where(d);
      this.queue.push(d);
      if (act === 'move') this.typing?.asked();
    }
    this.look();
  }

  /** Move to was asked for, and its menu is still to come. */
  get moveComes(): boolean {
    return [this.doing, ...this.queue].some((d) => d?.act === 'move' && !d.off && !d.over && !this.isUp(d));
  }

  /** The box of that menu, where the user sees it. */
  get moveBox(): HTMLElement | null {
    const d = this.doing;
    return d?.act === 'move' && !d.over && this.isUp(d) ? filterBox(d.menu!) : null;
  }

  /** The user presses something. In a menu that is up that may close it. */
  private next(closes: boolean): void {
    const d = this.doing;
    if (d && this.isUp(d)) d.dismissed = closes;
    else this.goneOn();
  }

  /** The user does something else: a menu they asked for that is not up yet is not wanted any more. */
  private goneOn(): void {
    this.queue = this.queue.filter((d) => !isMenu(d.act));
    const d = this.doing;
    if (!d || !isMenu(d.act) || d.over || d.off || this.isUp(d)) return;
    if (!d.before) {
      this.drop();
      return this.look();
    }
    d.off = this.keep(d);
    d.until = this.env.now() + (d.nextBy === null ? OFF_MS : Math.max(0, d.nextBy - this.env.now()));
    // (It may be there already, and not seen yet.)
    this.calledOff(d);
    this.soon();
  }

  /** The user sees its menu. */
  private isUp(d: Doing): boolean {
    return d.menu !== null && !this.env.doc.documentElement.hasAttribute(PLACING);
  }

  /** What has the keys of a menu Gmail has up and nobody sees: no key is for that. It lets go of the focus. */
  private unseen(): HTMLElement | null {
    const d = this.doing;
    if (!d?.before || this.isUp(d) || !this.env.doc.documentElement.hasAttribute(PLACING)) return null;
    const at = focused(this.env.doc);
    return this.isTheirs(d, at) ? at : null;
  }

  /** The focus is in a menu of Gmail's, or on the button this one hangs on. */
  private isTheirs(d: Doing, at: HTMLElement | null): boolean {
    return at !== null && (at === d.hangs || menusOf(this.env.doc).some((m) => m.contains(at)));
  }

  /** What may have the keys of its menu, the likeliest first: its filter box or the menu itself, and where that takes no focus the button it hangs on. */
  private hears(d: Doing, menu: HTMLElement): HTMLElement[] {
    return [filterBox(menu) ?? menu, ...(d.hangs ? [d.hangs] : [])];
  }

  /** The focus is to be again where it is now, or, where a menu of Gmail's has it already, where it was before that. */
  private keep(d: Doing): () => void {
    const { doc } = this.env;
    const at = focused(doc);
    return this.isTheirs(d, at) ? (d.off ?? (() => at!.blur())) : keepFocus(doc);
  }

  /** It was called off after Gmail's button was pressed: its menu is closed as soon as it is there. False: it is not yet. */
  private calledOff(d: Doing): boolean {
    const { doc } = this.env;
    d.off = this.keep(d);
    const kind = kindOf(d);
    const menu = d.menu ?? d.before!.menu(kind, 0);
    // (One of another kind the user has opened since is theirs.)
    const its = menu && (kind === null || isOf(menu, kind)) ? menu : null;
    if (!its && this.env.now() < d.until) return false;
    if (its) {
      this.away(its, d);
      const at = focused(doc);
      if (!at || at === doc.body || its.contains(at)) d.off();
    }
    this.end();
    return true;
  }

  /** A menu nobody has seen is closed the way a user would, and is out of sight from this moment on, whatever comes of that. */
  private away(menu: HTMLElement, d: Doing): void {
    d.free();
    this.hears(d, menu).some(escape);
    this.shut.away(menu);
  }

  stop(): void {
    this.queue = [];
    this.later.stop();
    this.drop();
    this.shut.stop();
  }

  /** What is under way is let go of. */
  private drop(): void {
    const d = this.doing;
    this.doing = null;
    if (d) this.hands.about(null);
    d?.free();
    // (It may just have been closed, and what is asked for next came before that was seen.)
    if (d?.menu) this.shut.away(d.menu);
    this.peek?.();
    this.peek = null;
    this.shown();
    // (Last: the browser tells of the new address in this very call, and whoever looks at Gmail then is to find nothing under way.)
    this.far.back();
  }

  /** Its menu is seen from here on. Until it stands where it is to be it is there without being drawn: hidden any other way it could not take the focus. */
  private shown(): void {
    this.env.doc.documentElement.removeAttribute(PLACING);
  }

  /** Something is asked for or under way. */
  get busy(): boolean {
    return this.doing !== null || this.queue.length > 0;
  }

  /** The rows ticked for it are to stay, while there are any. */
  get holds(): { ticking: boolean } | null {
    return this.doing?.begun ? this.doing : null;
  }

  /** Gmail is behind our list for this. */
  get out(): boolean {
    return this.far.on;
  }

  /** The list there with every one of its rows, as a page of the inbox would be. Null: Gmail is not at it. */
  there(): Extract<Where, { at: 'list' }> | null {
    const d = this.doing;
    const it = d && this.far.on && this.far.look(d.ids, d.before !== null);
    return it ? { at: 'list', page: 1, view: it.view } : null;
  }

  /** It is taken one step further. `free`: nothing else is in the middle of its work with Gmail. True: this look is its own. */
  turn(w: Where, free: boolean): boolean {
    if (!this.doing && this.queue.length) {
      this.doing = this.queue.shift()!;
      this.doing.until = this.env.now() + HEARD_MS + RUN_MS;
    }
    const d = this.doing;
    if (!d) return false;
    if (!d.begun && (!free || this.ticks.leaving() || this.menu.taken())) {
      if (this.env.now() < d.until) return false;
      return this.fail(d, d.ids.length);
    }
    // (What brings one of them back goes first.)
    if (!d.begun && this.env.now() < d.until && this.far.owed(d.ids)) return false;
    if (d.off) {
      if (!this.calledOff(d)) this.soon();
      return true;
    }
    // Gmail was sent to their list.
    const there = d.far && this.far.look(d.ids, d.before !== null);
    if (d.far && !there) return there === null || this.fail(d, d.before ? 0 : d.ids.length);
    if (there) return this.at(d, there.view, there.rows);
    // (Gmail is between two views, or behind our list for a change of ours.)
    if ((w.at === 'none' || w.at === 'behind') && this.env.now() < d.until) return d.begun;
    // (The user has taken Gmail somewhere else meanwhile.)
    if (w.at !== 'list') return this.fail(d, d.before ? 0 : d.ids.length);
    if (d.before) return this.pressed(d, w.view);
    const here = new Set(readRows(w.view, systemNames(this.env.doc)).map((r) => r.id));
    if (!d.ids.every((id) => here.has(id))) {
      // (A Refresh that is on its way would come to nothing. And Gmail is sent out from the first page alone.)
      if (w.page !== 1 || this.loop.freshening()) {
        if (w.page !== 1) this.env.go('us', 'inbox');
        if (this.env.now() < d.until) return d.begun;
      } else if (!d.begun && this.env.now() - (d.missed ??= this.env.now()) < ROW_MS && this.far.nearing(d.ids, here)) {
        this.soon();
        return true;
      } else if (this.far.go(d.ids, d)) return (d.begun = d.far = true);
    }
    return this.at(d, w.view, w.view);
  }

  /** Gmail has them on show, or as many of them as it can: they are ticked and the button is pressed. `list`: the part of the view with the rows. */
  private at(d: Doing, view: HTMLElement, list: HTMLElement): boolean {
    if (d.before) return this.pressed(d, list);
    const rows = readRows(list, systemNames(this.env.doc)).filter((r) => d.ids.includes(r.id));
    const left = d.ids.length - rows.length;
    // (Never the menu of another row than the one that was pressed.)
    if (d.on !== null && !rows.some((r) => r.id === d.on)) return this.fail(d, d.ids.length);
    if (left && isMenu(d.act)) return this.fail(d, d.ids.length, !d.far && this.far.apart);
    if (left) this.say(wordsFor(d.act, left));
    if (!rows.length) return this.fail(d, 0);
    d.ids = rows.map((r) => r.id);
    if (!d.begun || (d.far && !d.ticking)) d.until = this.env.now() + RUN_MS;
    d.begun = d.ticking = true;
    // (Pressed only a moment after they were ticked: act/label.ts says why.)
    const stand = this.ticks.stand(list, rows);
    const right = this.ticks.exactly(list, rows);
    const key = keyFor(d.act);
    const button = !right ? null : key !== null ? view : d.act === 'row' ? rows.find((r) => r.id === d.on)!.el : gmailsButton(view, d.act === 'mute' ? 'more' : (d.act as Exclude<typeof d.act, 'row' | 'mute' | KeyAct>));
    // (A button of the toolbar says itself when it can be pressed: it is asked from the ticks on, and tells.)
    const can = !!button && (key !== null || d.act === 'row' || this.ticks.can(button, d.act === 'mute' || isMenu(d.act) ? rows.length : 1));
    if (!button || !can || !stand) {
      if (this.env.now() >= d.until) return this.fail(d, d.ids.length);
      // (Gmail needs a moment to show the button for a tick, and nothing tells that it did.)
      this.soon();
      return true;
    }
    d.before = new Came(() => menusOf(this.env.doc));
    // (Right behind that: one that stands there put away counts as closed before the press.)
    this.shut.opens(kindOf(d));
    d.since = this.env.now();
    d.button = d.act === 'snooze' || d.act === 'move' || d.act === 'more' ? button : null;
    d.over = d.act === 'spam' || d.act === 'tasks' || key !== null;
    d.until = this.env.now() + (d.over ? SEEN_MS : RUN_MS);
    this.hands.about(d.ids);
    if (d.act === 'spam') this.hands.leaving(d.ids);
    if (key !== null) this.hands.changing();
    if (!d.over && d.act !== 'row') d.hangs = button;
    if (!d.over) this.env.doc.documentElement.setAttribute(PLACING, d.act === 'row' ? '' : 'corner');
    if (key !== null) pressKey(this.env.doc, key);
    else if (d.over || d.act === 'mute') press(button);
    else if (d.act === 'row') {
      rightClick(button, d.at as Spot);
      return this.pressed(d, list);
    } else {
      pressToOpen(button);
      // (Its menu may be up by now, and is seen from the next frame on.)
      return this.pressed(d, list);
    }
    if (!d.over) this.soon();
    return true;
  }

  /** Its button was pressed: the menu that comes, and what becomes of it. */
  private pressed(d: Doing, list: HTMLElement): boolean {
    const now = this.env.now();
    const { doc } = this.env;
    if (d.over) {
      // (That they left a list which Gmail is about to leave nobody else tells.)
      if (d.far && (this.hands.busy || d.unheard)) this.left(d, list);
      // Seen to be done, or the time for that is up. (A dialog of Gmail's is still about the ticked rows.)
      if (dialogUp(doc)) d.until = now + SEEN_MS;
      else if (now >= d.until || (d.act !== 'tasks' && !this.hands.busy && !d.unheard)) {
        // (It may be one that leaves the mail where it is. Or not: all of the inbox is read, and tells.)
        if (d.unheard) this.loop.again();
        this.end();
      }
      return true;
    }
    d.menu ??= this.come(d);
    if (!d.menu) {
      const other = isOther(d.act) ? d.hangs : null;
      if (d.nextBy !== null && (dialogUp(doc) || this.hands.busy || now >= d.nextBy)) {
        this.shown();
        this.closed(d);
        return dialogUp(doc) || this.hands.busy || d.unheard || this.end();
      }
      if (other && (dialogUp(doc) || now >= d.until)) {
        // (Its menu is up behind our list.)
        if (!dialogUp(doc) && other.getAttribute('aria-expanded') === 'true') {
          press(other);
          return this.fail(d, d.ids.length);
        }
        this.shown();
        d.over = true;
        d.until = now;
        return dialogUp(doc) || this.end();
      }
      if (now >= d.until) return this.fail(d, d.ids.length);
      if (d.button && now >= d.since + (AGAIN_MS[d.again] ?? Infinity)) {
        d.again++;
        // (Not where the user was quicker than we look, and picked something in it.)
        if (menuSays(d.button) !== 'open' && !dialogUp(doc) && !this.hands.busy && this.ticks.only(list, d.ids)) {
          pressToOpen(d.button);
          return this.pressed(d, list);
        }
      }
      this.soon();
      return true;
    }
    if (d.act === 'mute') {
      if (!this.ticks.only(list, d.ids)) return this.unfit(d, d.menu);
      const item = muteItem(d.menu);
      if (!item) return this.fail(d, d.ids.length);
      this.hands.leaving(d.ids);
      pick(item);
      d.over = true;
      d.until = now + SEEN_MS;
      return true;
    }
    // (However long the user has looked at it, what comes of it has all its time from here on.)
    d.until = now + RUN_MS;
    if (d.before!.open(d.menu)) {
      const first = doc.documentElement.hasAttribute(PLACING);
      if (first && d.on !== null && !this.ticks.only(list, d.ids)) return this.unfit(d, d.menu);
      if (!d.seenBy) this.came(d, d.menu);
      this.put(d, d.menu);
      if (!this.ticks.keep(list, d.ids)) this.soon();
    } else {
      // It is closed: something was picked in it, or nothing.
      d.free();
      this.shut.away(d.menu);
      const has = doc.activeElement as HTMLElement | null;
      if (d.menu.contains(has)) has!.blur();
      if (d.on !== null && !d.dismissed && !this.hands.busy && !dialogUp(doc)) return this.follows(d, list);
      this.closed(d);
    }
    return true;
  }

  /** The last of its menus is closed: what comes of it is waited for, where something may. */
  private closed(d: Doing): void {
    d.over = true;
    d.unheard = d.far && !d.dismissed && !this.hands.picks && !dialogUp(this.env.doc);
    d.until = this.env.now() + (this.hands.busy || d.unheard ? SEEN_MS : 0);
  }

  /** Gmail has taken them off the page it was sent to: what was pressed is done, also where no notice comes for it. */
  private left(d: Doing, list: HTMLElement): void {
    const here = new Set(readRows(list, systemNames(this.env.doc)).map((r) => r.id));
    const gone = d.ids.filter((id) => !here.has(id));
    if (gone.length !== d.ids.length) return;
    d.unheard = false;
    this.hands.took(gone);
  }

  /** The menu of a row is closed, and nothing is known to have been picked in it: it may have been Snooze, whose own menu is on its way then, for the same rows. */
  private follows(d: Doing, list: HTMLElement): boolean {
    d.menu = null;
    d.seenBy = 0;
    d.nextBy ??= this.env.now() + NEXT_MS;
    this.env.doc.documentElement.setAttribute(PLACING, '');
    return this.pressed(d, list);
  }

  /**
   * The user's menu is up: it is put in its place and stays there, with the keys. (Whatever Gmail writes on it as it gets
   * them is seen to as well.) Its place goes by its size too, for it stays inside the window.
   */
  private came(d: Doing, menu: HTMLElement): void {
    const put = (): void => (d.before!.open(menu) ? this.put(d, menu) : this.look());
    d.seenBy = this.env.now() + WIDE_MS;
    this.place(menu, d);
    const stops = [this.env.attr(menu, 'style', put), this.env.sizes([menu], put), this.env.after(WIDE_MS, put)];
    d.free = () => {
      for (const stop of stops) stop();
      menu.removeAttribute(PUT);
      if (focused(this.env.doc) === d.hangs) d.hangs?.blur();
    };
    if (!menu.contains(this.env.doc.activeElement)) this.hears(d, menu).some(enter);
  }

  /** It is in its place, and seen there unless it is still to get its size. */
  private put(d: Doing, menu: HTMLElement): void {
    this.place(menu, d);
    if (!this.env.doc.documentElement.hasAttribute(PLACING) || (menu.getBoundingClientRect().width > WIDE && this.env.now() < d.seenBy)) return;
    this.shown();
    // (Looked at once more as it stands there in the open: one that is transparent later is closed.)
    d.before!.open(menu);
  }

  /** The menu that came of the press, once it did. */
  private come(d: Doing): HTMLElement | null {
    // (What may follow the menu of a row is taken only where it shows that it was opened.)
    return d.before!.menu(kindOf(d), d.nextBy === null ? this.env.now() - d.since : 0);
  }

  /** The menu comes in 15 to 40ms, and nothing tells that it did. */
  private soon(ms = PEEK_MS): void {
    if (!ms) this.peek = (this.peek?.(), null);
    this.peek ??= this.env.after(ms, () => {
      this.peek = null;
      if (this.still()) this.soon();
      else this.look();
    });
  }

  /** It has not come yet, and there is nothing else to be done about that now. (To look at all of Gmail's page for it every few hundredths of a second made the user's keys wait: an x took 370ms, live round 18.) */
  private still(): boolean {
    const d = this.doing;
    const now = this.env.now();
    return !!d?.before && !d.off && !d.over && !d.menu && d.nextBy === null && now < d.until && now < d.since + ((d.button && AGAIN_MS[d.again]) ?? Infinity) && !dialogUp(this.env.doc) && !this.come(d);
  }

  /** Where the user pressed, as that stands now, or stood when it was on the page last. (Of a row: where its own button for this stands.) */
  private where(d: Doing): Doing['stood'] {
    if (typeof d.at !== 'function') return null;
    const at = d.at();
    const row = d.act === 'snooze' ? at?.closest<HTMLElement>('tr.zA') : null;
    const button = snoozeOf(row ?? undefined);
    const own = row && button ? placeOfButton(row, button) : null;
    const box = own?.width ? own : at?.getBoundingClientRect();
    if (at && box && (box.width || box.height)) d.stood = { left: box.left, right: box === own ? box.right : null, top: box.top, bottom: box.bottom, gap: box === own || at.closest(`.${BAR}`) ? 0 : GAP };
    return d.stood;
  }

  /** Gmail's menu stands where the user pressed: under that place, or over it where there is no room, and inside the window. */
  private place(menu: HTMLElement, d: Doing): void {
    const view = this.env.doc.defaultView;
    if (!view) return;
    const m = menu.getBoundingClientRect();
    if (typeof d.at !== 'function') return this.toPointer(menu, m, d.at, view);
    const a = this.where(d);
    if (!a) return;
    const { gap } = a;
    const under = a.bottom + gap;
    const top = under + m.height > view.innerHeight - GAP && a.top - gap - m.height >= GAP ? a.top - gap - m.height : under;
    const left = Math.max(GAP, Math.min(a.right === null ? a.left : a.right - m.width, view.innerWidth - GAP - m.width));
    stand(menu, left, top);
  }

  /** The menu of a row stands at the pointer, as Gmail puts it there itself. */
  private toPointer(menu: HTMLElement, m: DOMRect, { x, y }: Spot, view: Window): void {
    const inside = m.width > 0 && m.left >= 0 && m.top >= 0 && m.right <= view.innerWidth && m.bottom <= view.innerHeight;
    if (inside && m.left - 1 <= x && x <= m.right + 1 && m.top - 1 <= y && y <= m.bottom + 1) return;
    const [right, foot] = [view.innerWidth - GAP - m.width, view.innerHeight - GAP - m.height];
    stand(menu, Math.max(GAP, Math.min(x, right)), y <= foot ? y : y - m.height >= GAP ? y - m.height : Math.max(GAP, foot));
  }

  /** Its menu is for other rows as well by now, or not for all of these: it is closed before anyone sees it, with nothing picked. */
  private unfit(d: Doing, menu: HTMLElement): true {
    this.away(menu, d);
    return this.fail(d, d.ids.length);
  }

  private end(): true {
    this.drop();
    this.look();
    return true;
  }

  /** It could not be done for so many: they are said, and nothing was done to them. */
  private fail(d: Doing, n: number, apart = false): true {
    if (n) this.say(wordsFor(d.act, n, apart));
    return this.end();
  }
}
