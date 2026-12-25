/**
 * Gmail does what no command of ours stands for, to conversations chosen in
 * our list: report them as spam, snooze them, mute them, move them, add them
 * to Tasks, or whatever else is under its "More". The way is the user's own:
 * exactly their rows are ticked in the list Gmail has behind ours (ticks.ts),
 * and Gmail's button over that list is pressed.
 *
 * - Only rows of the page Gmail has on show can be ticked. What is no row of
 *   it is left alone, and the user is told of how many (`say`). Nothing is
 *   ever pressed with another row ticked, or with one of them missing.
 * - Snooze, Move to and More open a menu of Gmail's at its button, which is
 *   out of sight behind our list. The menu itself is an element right under
 *   body with its place written into it: it is put where the user pressed.
 *   They pick in it with the mouse or with keys, as ever. Closed with nothing
 *   picked, the ticks go and nothing has happened.
 * - It is in its place in the first frame it is seen in, and stays there: Gmail
 *   writes its own place again a moment later (it stood wrong for 60ms, live
 *   2026-12-25), and that is put right before it is painted.
 * - The keys are the menu's as soon as it is up. Gmail gives it the focus, Move
 *   to within the press (press.ts: pressToOpen). Where Gmail gave it to nothing
 *   in it, it gets it here: in a menu without the focus no key does anything,
 *   Escape neither. Once it is closed nothing in it keeps the focus, and the
 *   keys are the list's.
 * - Mute is an item of More: that menu is not shown, and the item is pressed.
 * - A button we know nothing of (`other:<Gmail's number>`, as Automate) may
 *   open a menu, or something else, or do its work at once. A menu right
 *   under body is put in its place as the others are. One that came up where
 *   nobody sees it (Gmail's button says it is open) is closed again, and the
 *   user is told. Else nothing is said: what it did is Gmail's to show.
 * - What Gmail has no button for that is always there is done by its key
 *   (`key:<the key>`), typed at Gmail's page once exactly those rows are
 *   ticked. Where Gmail's keys are turned off nothing comes of it, as in the
 *   structure in use. = and - mark mail as important or not. That is no change
 *   our list has a word for: it shows once Gmail's rows do, and z is Gmail's
 *   own Undo.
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
 *   stood. Where Gmail has no such row on show (it is on a further page, or an
 *   email is up) there is no menu, and the user is told.
 *
 * Nothing here deletes, and nothing here is pressed by its name: a button is
 * known by Gmail's number for it or by its icon, and is pressed only where
 * there is exactly one.
 *
 * It has its turn between two requests, as the reading of the labels has
 * (../labels.ts): nothing else is done with Gmail while it is at it.
 */
import type { ThreadId } from '../../core/types';
import { filterBox, gmailsButton, menusOf, muteItem, readRows, systemNames, dialogUp, type OtherAct, type Where } from '../dom';
import { BAR } from '../bar';
import type { Env } from '../env';
import type { ByHand } from '../hands';
import { HEARD_MS } from '../answers';
import { PEEK_MS, PLACING, type LabelMenu } from '../menu';
import { enter, escape, pick, press, pressKey, pressToOpen, rightClick, type Spot } from '../press';
import type { Ticks } from './ticks';

/** Those we know, each of which has a key of Gmail's own. */
export type KnownAct = 'spam' | 'snooze' | 'mute' | 'move' | 'tasks' | 'more';
/** Those that are done by a key of Gmail's alone. */
export type KeyAct = `key:${'=' | '-' | '_'}`;
export type GmailsAct = KnownAct | OtherAct | KeyAct;
export interface GmailsOwn {
  /** Gmail does this to exactly these conversations, as far as they are rows of its page. `at`: where its menu is to be, if there is one. */
  run(act: GmailsAct, ids: readonly ThreadId[], at: HTMLElement): void;
  /** Gmail's own menu for a row comes up at this point of the window, as by a right click on the row of `on`, for these conversations, of which `on` is one. */
  rowMenu(on: ThreadId, ids: readonly ThreadId[], at: Spot): void;
}

/** How long Gmail gets to have the rows ticked, its button there and its menu up. */
export const RUN_MS = 3_000;
/** How long after the press, or after something was picked, it gets to show what it did (its Undo comes 0.13-0.4s after). */
export const SEEN_MS = 2_000;
/** Between the place that was pressed and the menu, and between the menu and the window's edge, px. (At a button of a toolbar the menu begins right where the button ends, as Gmail's own does: seen live, 2026-12-25.) */
const GAP = 4;
/** After the menu of a row has closed, the one that Snooze in it opens may take this long to come (85ms after its key, live 2026-12-25). */
export const NEXT_MS = 200;

/** What was asked for, and how far it is. */
interface Doing {
  /** 'row': the menu for a right click on a row. */
  act: GmailsAct | 'row';
  ids: ThreadId[];
  /** Where the user pressed. */
  at: HTMLElement | Spot;
  /** The conversation whose row was right-clicked. */
  on: ThreadId | null;
  ticking: boolean;
  /** Its rows are being ticked: from here on nothing else is done with Gmail. */
  begun: boolean;
  until: number;
  /** The menus that were up as the button was pressed. Null: it has not been yet. */
  before: ReadonlySet<Element> | null;
  menu: HTMLElement | null;
  /** The end of keeping it in its place. */
  free: () => void;
  /** Nothing more is to be pressed: what Gmail does is waited for. */
  over: boolean;
  /** Gmail's button, where it is one we know nothing of. */
  other: HTMLElement | null;
  /** The menu of a row was closed: the one that may follow it comes until then, or none does. */
  nextBy: number | null;
}

const isOther = (act: Doing['act']): act is OtherAct => act.startsWith('other:');
/** The key that does it. */
const keyFor = (act: Doing['act']): string | null => (act.startsWith('key:') ? act.slice('key:'.length) : null);

/** What the user is told of those that could not be done. */
export function wordsFor(act: Doing['act'], n: number): string {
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
    if (menu.style.getPropertyValue(name) !== wanted) menu.style.setProperty(name, wanted);
  }
}

export class Gmails implements GmailsOwn {
  private doing: Doing | null = null;
  /** The next look, while one is asked for. */
  private peek: (() => void) | null = null;

  constructor(
    private env: Env,
    private ticks: Pick<Ticks, 'exactly' | 'only' | 'stand' | 'leaving'>,
    private hands: Pick<ByHand, 'about' | 'leaving' | 'busy'>,
    private menu: Pick<LabelMenu, 'taken' | 'notTheirs'>,
    /** The user is told something, in the place of Gmail's notice. */
    private say: (words: string) => void,
    private look: () => void,
  ) {}

  run(act: GmailsAct, ids: readonly ThreadId[], at: HTMLElement): void {
    this.begin(act, ids, at);
  }

  rowMenu(on: ThreadId, ids: readonly ThreadId[], at: Spot): void {
    this.begin('row', ids, at, on);
  }

  private begin(act: Doing['act'], ids: readonly ThreadId[], at: Doing['at'], on: ThreadId | null = null): void {
    this.stop();
    if (!ids.length) return;
    this.menu.notTheirs();
    this.doing = { act, ids: [...new Set(ids)], at, on, ticking: false, begun: false, until: this.env.now() + HEARD_MS + RUN_MS, before: null, menu: null, free: () => {}, over: false, other: null, nextBy: null };
    this.look();
  }

  stop(): void {
    if (this.doing) this.hands.about(null);
    this.doing?.free();
    this.doing = null;
    this.peek?.();
    this.peek = null;
    this.shown();
  }

  /** Its menu is seen from here on. Until it stands where it is to be it is there without being drawn: hidden any other way it could not take the focus. */
  private shown(): void {
    this.env.doc.documentElement.removeAttribute(PLACING);
  }

  /** Something is asked for or under way. */
  get busy(): boolean {
    return this.doing !== null;
  }

  /** The rows ticked for it are to stay, while there are any. */
  get holds(): { ticking: boolean } | null {
    return this.doing?.begun ? this.doing : null;
  }

  /** It is taken one step further. `free`: nothing else is in the middle of its work with Gmail. True: this look is its own. */
  turn(w: Where, free: boolean): boolean {
    const d = this.doing;
    if (!d) return false;
    if (!d.begun && (!free || this.ticks.leaving() || this.menu.taken())) {
      if (this.env.now() < d.until) return false;
      return this.fail(d, d.ids.length);
    }
    // (Gmail is between two views, or behind our list for a change of ours.)
    if ((w.at === 'none' || w.at === 'behind') && this.env.now() < d.until) return d.begun;
    // (The user has taken Gmail somewhere else meanwhile.)
    if (w.at !== 'list') return this.fail(d, d.before ? 0 : d.ids.length);
    if (d.before) return this.pressed(d, w.view);
    const rows = readRows(w.view, systemNames(this.env.doc)).filter((r) => d.ids.includes(r.id));
    const left = d.ids.length - rows.length;
    // (Never the menu of another row than the one that was pressed.)
    if (d.on !== null && !rows.some((r) => r.id === d.on)) return this.fail(d, d.ids.length);
    if (left) this.say(wordsFor(d.act, left));
    if (!rows.length) return this.fail(d, 0);
    d.ids = rows.map((r) => r.id);
    if (!d.begun) d.until = this.env.now() + RUN_MS;
    d.begun = d.ticking = true;
    // (Pressed only a moment after they were ticked: act/label.ts says why.)
    const stand = this.ticks.stand(w.view, rows);
    const right = this.ticks.exactly(w.view, rows) && stand;
    const key = keyFor(d.act);
    const button = !right ? null : key !== null ? w.view : d.act === 'row' ? rows.find((r) => r.id === d.on)!.el : gmailsButton(w.view, d.act === 'mute' ? 'more' : (d.act as Exclude<typeof d.act, 'row' | 'mute' | KeyAct>));
    if (!button) {
      if (this.env.now() >= d.until) return this.fail(d, d.ids.length);
      // (Gmail needs a moment to show the button for a tick, and nothing tells that it did.)
      this.soon();
      return true;
    }
    d.before = new Set(menusOf(this.env.doc));
    d.over = d.act === 'spam' || d.act === 'tasks' || key !== null;
    d.until = this.env.now() + (d.over ? SEEN_MS : RUN_MS);
    this.hands.about(d.ids);
    if (d.act === 'spam') this.hands.leaving(d.ids);
    // (The mail stays where it is: of the change only that is known that there is one, for z.)
    if (key !== null) this.hands.leaving([]);
    if (isOther(d.act)) d.other = button;
    if (!d.over) this.env.doc.documentElement.setAttribute(PLACING, '');
    if (key !== null) pressKey(this.env.doc, key);
    else if (d.over || d.act === 'mute') press(button);
    else if (d.act === 'row') {
      rightClick(button, d.at as Spot);
      return this.pressed(d, w.view);
    } else {
      pressToOpen(button);
      // (Its menu may be up by now, and is seen from the next frame on.)
      return this.pressed(d, w.view);
    }
    if (!d.over) this.soon();
    return true;
  }

  /** Its button was pressed: the menu that comes, and what becomes of it. */
  private pressed(d: Doing, view: HTMLElement): boolean {
    const now = this.env.now();
    const { doc } = this.env;
    if (d.over) {
      // Seen to be done, or the time for that is up. (A dialog of Gmail's is still about the ticked rows.)
      if (dialogUp(doc)) d.until = now + SEEN_MS;
      else if (now >= d.until || (d.act !== 'tasks' && !this.hands.busy)) this.end();
      return true;
    }
    const up = menusOf(doc);
    d.menu ??= up.find((m) => !d.before!.has(m)) ?? null;
    if (!d.menu) {
      const { other } = d;
      if (d.nextBy !== null && (dialogUp(doc) || this.hands.busy || now >= d.nextBy)) {
        this.shown();
        d.over = true;
        d.until = now + (this.hands.busy ? SEEN_MS : 0);
        return dialogUp(doc) || this.hands.busy || this.end();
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
      this.soon();
      return true;
    }
    if (d.act === 'mute') {
      const item = muteItem(d.menu);
      if (!item) return this.fail(d, d.ids.length);
      this.hands.leaving(d.ids);
      pick(item);
      d.over = true;
      d.until = now + SEEN_MS;
      return true;
    }
    if (up.includes(d.menu)) {
      const first = doc.documentElement.hasAttribute(PLACING);
      if (first && d.on !== null && !this.ticks.only(view, d.ids)) {
        // It is for other rows as well, or for none of these: it is closed before anyone sees it.
        escape(d.menu);
        if (menusOf(doc).includes(d.menu)) d.menu.style.display = 'none';
        return this.fail(d, d.ids.length);
      }
      this.place(d.menu, d.at);
      this.shown();
      if (first) this.came(d, d.menu);
    } else {
      // It is closed: something was picked in it, or nothing.
      d.free();
      const has = doc.activeElement as HTMLElement | null;
      if (d.menu.contains(has)) has!.blur();
      if (d.on !== null && !this.hands.busy && !dialogUp(doc)) return this.next(d, view);
      d.over = true;
      d.until = now + (this.hands.busy ? SEEN_MS : 0);
    }
    return true;
  }

  /** The menu of a row is closed, and nothing is known to have been picked in it: it may have been Snooze, whose own menu is on its way then, for the same rows. */
  private next(d: Doing, view: HTMLElement): boolean {
    d.menu = null;
    d.nextBy ??= this.env.now() + NEXT_MS;
    this.env.doc.documentElement.setAttribute(PLACING, '');
    return this.pressed(d, view);
  }

  /** The user's menu is up and in its place: there it stays, with the keys. */
  private came(d: Doing, menu: HTMLElement): void {
    if (!menu.contains(this.env.doc.activeElement)) enter(filterBox(menu) ?? menu);
    d.free = this.env.attr(menu, 'style', () => {
      if (menusOf(this.env.doc).includes(menu)) this.place(menu, d.at);
      else this.look();
    });
  }

  /** The menu comes in 15 to 40ms, and nothing tells that it did. */
  private soon(): void {
    this.peek ??= this.env.after(PEEK_MS, () => {
      this.peek = null;
      this.look();
    });
  }

  /** Gmail's menu stands where the user pressed: under that place, or over it where there is no room, and inside the window. */
  private place(menu: HTMLElement, at: HTMLElement | Spot): void {
    const view = this.env.doc.defaultView;
    if (!view) return;
    const m = menu.getBoundingClientRect();
    if (!('closest' in at)) return this.toPointer(menu, m, at, view);
    const a = at.getBoundingClientRect();
    const gap = at.closest(`.${BAR}`) ? 0 : GAP;
    const under = a.bottom + gap;
    const top = under + m.height > view.innerHeight - GAP && a.top - gap - m.height >= GAP ? a.top - gap - m.height : under;
    const left = Math.max(GAP, Math.min(a.left, view.innerWidth - GAP - m.width));
    stand(menu, left, top);
  }

  /** The menu of a row stands at the pointer, as Gmail puts it there itself. */
  private toPointer(menu: HTMLElement, m: DOMRect, { x, y }: Spot, view: Window): void {
    const inside = m.width > 0 && m.left >= 0 && m.top >= 0 && m.right <= view.innerWidth && m.bottom <= view.innerHeight;
    if (inside && m.left - 1 <= x && x <= m.right + 1 && m.top - 1 <= y && y <= m.bottom + 1) return;
    const [right, foot] = [view.innerWidth - GAP - m.width, view.innerHeight - GAP - m.height];
    stand(menu, Math.max(GAP, Math.min(x, right)), y <= foot ? y : y - m.height >= GAP ? y - m.height : Math.max(GAP, foot));
  }

  private end(): true {
    this.stop();
    this.look();
    return true;
  }

  /** It could not be done for so many: they are said, and nothing was done to them. */
  private fail(d: Doing, n: number): true {
    if (n) this.say(wordsFor(d.act, n));
    return this.end();
  }
}
