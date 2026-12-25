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
 * - Mute is an item of More: that menu is not shown, and the item is pressed.
 * - A button we know nothing of (`other:<Gmail's number>`, as Automate) may
 *   open a menu, or something else, or do its work at once. A menu right
 *   under body is put in its place as the others are. One that came up where
 *   nobody sees it (Gmail's button says it is open) is closed again, and the
 *   user is told. Else nothing is said: what it did is Gmail's to show.
 * - What Gmail does then is a change of the user's own (../hands.ts): our
 *   list shows it once Gmail has done it, and z takes it back by Gmail's Undo.
 * - The ticks stay until that is seen, or until there is nothing more to wait
 *   for: Snooze's own dialog for a day and a time comes after its menu.
 *
 * Nothing here deletes, and nothing here is pressed by its name: a button is
 * known by Gmail's number for it or by its icon, and is pressed only where
 * there is exactly one.
 *
 * It has its turn between two requests, as the reading of the labels has
 * (../labels.ts): nothing else is done with Gmail while it is at it.
 */
import type { ThreadId } from '../../core/types';
import { gmailsButton, menusOf, muteItem, readRows, systemNames, dialogUp, type OtherAct, type Where } from '../dom';
import { BAR } from '../bar';
import type { Env } from '../env';
import type { ByHand } from '../hands';
import { HEARD_MS } from '../answers';
import { PEEK_MS, PLACING, type LabelMenu } from '../menu';
import { pick, press } from '../press';
import type { Ticks } from './ticks';

/** Those we know, each of which has a key of Gmail's own. */
export type KnownAct = 'spam' | 'snooze' | 'mute' | 'move' | 'tasks' | 'more';
export type GmailsAct = KnownAct | OtherAct;
export interface GmailsOwn {
  /** Gmail does this to exactly these conversations, as far as they are rows of its page. `at`: where its menu is to be, if there is one. */
  run(act: GmailsAct, ids: readonly ThreadId[], at: HTMLElement): void;
}

/** How long Gmail gets to have the rows ticked, its button there and its menu up. */
export const RUN_MS = 3_000;
/** How long after the press, or after something was picked, it gets to show what it did (its Undo comes 0.13-0.4s after). */
export const SEEN_MS = 2_000;
/** Between the place that was pressed and the menu, and between the menu and the window's edge, px. (At a button of a toolbar the menu begins right where the button ends, as Gmail's own does: seen live, 2026-12-25.) */
const GAP = 4;

/** What was asked for, and how far it is. */
interface Doing {
  act: GmailsAct;
  ids: ThreadId[];
  at: HTMLElement;
  ticking: boolean;
  /** Its rows are being ticked: from here on nothing else is done with Gmail. */
  begun: boolean;
  until: number;
  /** The menus that were up as the button was pressed. Null: it has not been yet. */
  before: ReadonlySet<Element> | null;
  menu: HTMLElement | null;
  /** Nothing more is to be pressed: what Gmail does is waited for. */
  over: boolean;
  /** Gmail's button, where it is one we know nothing of. */
  other: HTMLElement | null;
}

const isOther = (act: GmailsAct): act is OtherAct => act.startsWith('other:');

/** What the user is told of those that could not be done. */
export function wordsFor(act: GmailsAct, n: number): string {
  const them = n === 1 ? 'the conversation' : `${n} conversations`;
  if (act === 'spam') return `Couldn't report ${them} as spam.`;
  if (act === 'tasks') return `Couldn't add ${them} to Tasks.`;
  if (act === 'more' || isOther(act)) return `Couldn't open Gmail's menu for ${them}.`;
  return `Couldn't ${act} ${them}.`;
}

export class Gmails implements GmailsOwn {
  private doing: Doing | null = null;

  constructor(
    private env: Env,
    private ticks: Pick<Ticks, 'exactly' | 'stand' | 'leaving'>,
    private hands: Pick<ByHand, 'about' | 'leaving' | 'busy'>,
    private menu: Pick<LabelMenu, 'taken'>,
    /** The user is told something, in the place of Gmail's notice. */
    private say: (words: string) => void,
    private look: () => void,
  ) {}

  run(act: GmailsAct, ids: readonly ThreadId[], at: HTMLElement): void {
    this.stop();
    if (!ids.length) return;
    this.doing = { act, ids: [...new Set(ids)], at, ticking: false, begun: false, until: this.env.now() + HEARD_MS + RUN_MS, before: null, menu: null, over: false, other: null };
    this.look();
  }

  stop(): void {
    if (this.doing) this.hands.about(null);
    this.doing = null;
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
    if (d.before) return this.pressed(d);
    const rows = readRows(w.view, systemNames(this.env.doc)).filter((r) => d.ids.includes(r.id));
    const left = d.ids.length - rows.length;
    if (left) this.say(wordsFor(d.act, left));
    if (!rows.length) return this.fail(d, 0);
    d.ids = rows.map((r) => r.id);
    if (!d.begun) d.until = this.env.now() + RUN_MS;
    d.begun = d.ticking = true;
    // (Pressed only a moment after they were ticked: act/label.ts says why.)
    const stand = this.ticks.stand(w.view, rows);
    const right = this.ticks.exactly(w.view, rows) && stand;
    const button = right ? gmailsButton(w.view, d.act === 'mute' ? 'more' : d.act) : null;
    if (!button) return this.env.now() < d.until || this.fail(d, d.ids.length);
    d.before = new Set(menusOf(this.env.doc));
    d.until = this.env.now() + (d.act === 'spam' || d.act === 'tasks' ? SEEN_MS : RUN_MS);
    this.hands.about(d.ids);
    if (d.act === 'spam') this.hands.leaving(d.ids);
    d.over = d.act === 'spam' || d.act === 'tasks';
    if (isOther(d.act)) d.other = button;
    if (!d.over) this.env.doc.documentElement.setAttribute(PLACING, '');
    press(button);
    if (!d.over) this.soon();
    return true;
  }

  /** Its button was pressed: the menu that comes, and what becomes of it. */
  private pressed(d: Doing): boolean {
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
      this.place(d.menu, d.at);
      this.shown();
    } else {
      // It is closed: something was picked in it, or nothing.
      d.over = true;
      d.until = now + (this.hands.busy ? SEEN_MS : 0);
    }
    return true;
  }

  /** The menu comes in 15 to 40ms, and nothing tells that it did. */
  private soon(): void {
    this.env.after(PEEK_MS, this.look);
  }

  /** Gmail's menu stands where the user pressed: under that place, or over it where there is no room, and inside the window. */
  private place(menu: HTMLElement, at: HTMLElement): void {
    const view = this.env.doc.defaultView;
    if (!view) return;
    const a = at.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    const gap = at.closest(`.${BAR}`) ? 0 : GAP;
    const under = a.bottom + gap;
    const top = under + m.height > view.innerHeight - GAP && a.top - gap - m.height >= GAP ? a.top - gap - m.height : under;
    const left = Math.max(GAP, Math.min(a.left, view.innerWidth - GAP - m.width));
    for (const [name, px] of [['left', left], ['top', top]] as const) {
      const wanted = `${Math.round(px)}px`;
      if (menu.style.getPropertyValue(name) !== wanted) menu.style.setProperty(name, wanted);
    }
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
