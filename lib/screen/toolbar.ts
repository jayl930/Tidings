/**
 * The toolbar between the header of the bundle on screen and its rows: what
 * stands in it at the moment, and what a press on it does. It is Gmail's, to
 * look at (a copy: lib/engine/bar.ts) and to use, but it is about the rows of
 * our list, by their conversations. Gmail's own ticks are never asked.
 *
 * What stands there, as in Gmail:
 * - Nothing ticked: the box with its arrow, Refresh, More.
 * - Rows ticked: the box, Archive, Report spam, Delete, Mark as read or as
 *   unread (as unread where all of them are read, as Gmail does it), Snooze,
 *   Add to Tasks, Move to, Labels, whatever else Gmail has for them in this
 *   account (Automate), More.
 * - An email is read beside the list with nothing ticked: the box and
 *   Refresh alone. What else Gmail has then is about that email, and stands
 *   over it (as in the structure in use). Over the whole inbox the count and
 *   the button for the split layout stay, as there.
 * The toolbar is drawn from the core in the same step as the rows: a button
 * never comes a frame after the tick it is there for.
 *
 * What it does is what a key of ours does, where there is one, for the
 * ticked rows as they are at the press: Archive e, Delete d, Mark as read and
 * unread Shift+I and Shift+U, Labels l, Refresh r in the panel. The box
 * ticks all rows, or takes off what is ticked, and its menu ticks those of
 * one kind. More, with nothing ticked, marks all of the list as read.
 * What stands at the right (the split layout, the input tools) is Gmail's own
 * to do, and so is what is in the menus at the arrows there (`aside`).
 * Report spam, Snooze, Add to Tasks, Move to, what we know nothing of and
 * what is in More for ticked rows are Gmail's own doing
 * (lib/engine/act/gmails.ts), by Gmail's own keys for them too. Snooze is
 * there for one row as well: by b on the row under the cursor with nothing
 * ticked, and by the button of a row. So is the menu Gmail has for a right
 * click on a row (`rowMenu`): that ticks the row, as in Gmail, and is about
 * all the ticked ones where the row was one of them. Closed with nothing
 * picked, the tick stays, as there.
 *
 * The keys: a press with the mouse leaves the focus where it is. Tab comes
 * to the buttons as it does to Gmail's own. Enter and the space bar press
 * the one it is on. Any other key takes the focus off it and is the list's
 * again: the arrow down moves the cursor there and opens no menu, as in the
 * structure in use. An open menu has the keys to itself, as Gmail's has:
 * down and up, Enter, Esc. It is to be made before the keys of the list are
 * (keys.ts): the first to listen is the first to hear.
 */
import type { Core } from '../core/core';
import { allOf, HOME, type Facts, type Op, type ThreadId } from '../core/types';
import type { GmailsAct, GmailsOwn, KeyAct, KnownAct } from '../engine/act/gmails';
import { Bar, type BarHit, type BarLook, type BarPart } from '../engine/bar';
import { BarMenus, gmailsMenus, type BarChoice, type BarMenuOf, type OurMenu } from '../engine/barMenu';
import type { Stage as Mode } from '../engine/column';
import { snoozeOf } from '../engine/dom';
import type { Env } from '../engine/env';
import { focusOn, isOurs } from '../engine/press';
import type { RowsOf } from './select';

/** What a press on the toolbar asks for that is not the core's to do. */
export interface ToolbarSource {
  /** Gmail's view of its inbox, whose toolbar ours is a copy of. None while it is not there. */
  gmails(): HTMLElement | null;
  /** The conversation has a row in our list that can be seen. */
  drawn(id: ThreadId): boolean;
  /** That row. */
  rowOf(id: ThreadId): HTMLElement | undefined;
  /** The inbox is read afresh. */
  refresh(): void;
  /** The label picker opens for the mail under the keys. */
  label(): void;
  /** The screen went on to another bundle by itself, and its rows have not come in yet: nobody has seen what is there. */
  unseen(): boolean;
  /** Our list stands beside the email being read. */
  beside(): boolean;
  /** Who does Gmail's own things for us. */
  own(): GmailsOwn;
}

const GMAILS: Partial<Record<BarPart, GmailsAct>> = { spam: 'spam', snooze: 'snooze', tasks: 'tasks', move: 'move', more: 'more' };

const isKey = (act: KnownAct | KeyAct): act is KeyAct => act.startsWith('key:');

/** Which rows a choice in the menu of the box is about. */
const KIND: Record<RowsOf, (f: Facts) => boolean> = {
  all: () => true,
  none: () => false,
  read: (f) => !f.unread,
  unread: (f) => f.unread,
  starred: (f) => f.starred,
  unstarred: (f) => !f.starred,
};

export class Toolbar {
  private bar: Bar | null = null;
  private menus: BarMenus;
  /** The button whose menu is open, or on its way. */
  private at: HTMLElement | null = null;
  private menu: OurMenu | null = null;
  /** The entry of it the mouse or the keys are on. -1: none. */
  private lit = -1;
  /** The key that was taken as it went down: what more comes of it is not for the list. */
  private held: string | null = null;
  /** The button Gmail was last asked at: a menu of its own may hang there. (On a row: whose, for the button is another element each time its row is drawn anew.) */
  private asked: HTMLElement | ThreadId | null = null;
  /** That button, where the menu was up as the mouse went down. Gmail closes it for that press, and the press opens no other. */
  private shut: HTMLElement | ThreadId | null = null;
  private unlisten: () => void = () => {};

  constructor(
    private env: Env,
    private core: Core,
    private does: ToolbarSource,
  ) {
    this.menus = new BarMenus(env, () => does.gmails());
    const win = env.doc.defaultView;
    if (!win) return;
    const key = (e: KeyboardEvent): void => this.key(e);
    const down = (e: Event): void => this.elsewhere(e);
    const KEYS = ['keydown', 'keypress', 'keyup'] as const;
    for (const type of KEYS) win.addEventListener(type, key, true);
    win.addEventListener('mousedown', down, true);
    // (It would hang where the button was.)
    const resized = (): void => this.close();
    win.addEventListener('resize', resized);
    this.unlisten = () => {
      for (const type of KEYS) win.removeEventListener(type, key, true);
      win.removeEventListener('mousedown', down, true);
      win.removeEventListener('resize', resized);
    };
  }

  /** The band is on the page: the toolbar stands in it from now on. */
  into(band: HTMLElement): void {
    this.leave();
    const bar = (this.bar = new Bar(this.env, band));
    bar.el.addEventListener('click', (e) => {
      const hit = e.button ? null : bar.hit(e.target);
      if (hit) this.press(hit);
    });
  }

  /** The rows of our list as they are on show, and the ticked ones among them. */
  private rows(): ThreadId[] {
    return this.core.rows().filter((id) => this.does.drawn(id));
  }
  private ticked(): ThreadId[] {
    const { picked } = this.core.view;
    return picked.length ? this.rows().filter((id) => picked.includes(id)) : [];
  }

  /** `mode`: what is on show. `busy`: the user asked for the inbox to be read afresh, and it is not in yet. */
  render(mode: Mode, busy: boolean): void {
    const { bar, core } = this;
    if (!bar) return;
    bar.after(this.does.gmails());
    const rows = this.rows();
    const ticked = this.ticked();
    const beside = mode === 'read-split';
    const inbox = core.view.key === 'inbox';
    // (Of all mail of a label Gmail says how many there are, with the first page of them. Of the inbox and its bundles it
    // is known what is still to come of them, for as long as not all pages were read.)
    const all = core.allCount();
    const more = allOf(core.view.key) !== null ? 0 : core.toCome();
    const look: BarLook = {
      parts: this.parts(ticked, beside, inbox),
      ticks: !ticked.length ? 'none' : ticked.length === rows.length ? 'all' : 'some',
      count: core.view.key === HOME || more === null || (allOf(core.view.key) !== null && !all) ? null : rows.length,
      of: all ? ('of' in all ? all.of : all.says) : more ? (typeof more === 'string' ? more : rows.length + more) : undefined,
      busy,
      quiet: beside && !inbox,
    };
    bar.draw(look);
    // (What it hung on may be gone: our list is not on show any more, or the rows were ticked by a key.)
    const there = mode === 'list' || mode === 'list-split' || mode === 'read-split';
    if (this.at && !(there && this.stands(this.at))) this.close();
  }

  private parts(ticked: readonly ThreadId[], reading: boolean, inbox: boolean): Set<BarPart> {
    if (!ticked.length) return new Set<BarPart>(reading ? ['select', 'refresh', ...(inbox ? (['aside'] as const) : [])] : ['select', 'refresh', 'more', 'aside']);
    const read = ticked.every((id) => !this.core.facts(id)?.unread);
    return new Set<BarPart>(['select', 'archive', 'trash', read ? 'unread' : 'read', 'labels', 'other', 'aside', ...(Object.keys(GMAILS) as BarPart[])]);
  }

  /** Where the middle of the icon of Refresh stands in the band, px. None: it is not there. */
  refreshSpot(): { x: number; y: number } | null {
    return this.bar?.refreshSpot() ?? null;
  }

  /** It stands in the band: whoever draws something in its place until then can stop. */
  get there(): boolean {
    return !!this.bar?.there;
  }

  // ---- what a press does ----

  /** `keyed`: by the keyboard. */
  private press({ part, at, box, act: number }: BarHit, keyed = false): void {
    // (On the button a menu hangs on, ours or Gmail's, a press closes it.)
    const again = this.at === at || (this.shut === at && !keyed);
    this.shut = null;
    this.close();
    this.menus.forget();
    if (again) return;
    const ids = this.ticked();
    switch (part) {
      case 'select':
        return box ? this.tick(ids.length ? [] : this.rows()) : this.drop('select', at, keyed);
      case 'refresh':
        return this.does.refresh();
      case 'archive':
        return this.change(ids, { type: 'archive' });
      case 'trash':
        return this.change(ids, { type: 'trash' });
      case 'read':
      case 'unread':
        return this.change(ids, { type: 'read', on: part === 'read' });
      case 'labels':
        return this.does.unseen() ? undefined : this.does.label();
      case 'aside':
        return this.aside(at, keyed);
      case 'more':
        if (!ids.length) return this.drop('more', at, keyed);
    }
    const act = number ? (`other:${number}` as const) : GMAILS[part];
    if (!act || !ids.length || this.does.unseen()) return;
    this.does.own().run(act, ids, () => (part === 'other' ? at : (this.bar?.buttonOf(part) ?? at)));
    this.asked = at;
  }

  /**
   * What stands at the right is about Gmail itself, and is done by Gmail's own button there: over its list, as it is the
   * list's. So an email that is up closes first. One with a menu brings a copy of that.
   */
  private aside(at: HTMLElement, keyed: boolean): void {
    const { core, menus } = this;
    const i = this.bar!.asideAt(at);
    if (core.view.open !== null) core.close();
    menus.onceListed(() => {
      const { bar } = this;
      const now = bar?.aside(i);
      if (!bar || !now || !this.stands(now)) return;
      if (now.getAttribute('aria-haspopup') !== 'true') return bar.asGmail(now);
      const button = bar.gmailsFor(now);
      if (button) this.hang(now, keyed, (up) => menus.openTheirs(button, now, up));
    }, () => core.view.open !== null);
  }

  /**
   * A key of Gmail's own for one of these: the ticked rows, by a press on that button. Where the band has no room for
   * it, its menu hangs on the band. With no row ticked Snooze is for the row under the cursor, and its menu hangs
   * there. False: there is nothing it could be about.
   */
  gmails(act: KnownAct | KeyAct): boolean {
    const ids = this.ticked();
    const id = this.core.view.cursor;
    if (isKey(act)) {
      if (ids.length && !this.does.unseen() && this.bar) this.does.own().run(act, ids, this.bar.el);
      return true;
    }
    if (!ids.length && act === 'snooze' && id !== null) return this.snooze(id);
    if (!ids.length && act !== 'more') return false;
    const part = act === 'mute' ? 'more' : act;
    const at = this.bar?.buttonOf(part) ?? this.bar?.el;
    if (!at) return true;
    if (act !== 'mute') this.press({ part, at, box: false }, true);
    // (An item of More: that menu is not seen.)
    else if (!this.does.unseen()) this.does.own().run(act, ids, at);
    return true;
  }

  /** The keyboard is on the toolbar: on its first button, the box. Tab goes on from there, Enter and the space bar press the one it is on. False: there is none. */
  enter(): boolean {
    const box = this.bar?.buttonOf('select');
    if (box) focusOn(box);
    return !!box;
  }

  /** Snooze for one row alone, ticked or not: Gmail's menu comes up at `at`, its button for it, or at the row. False: it has no row. */
  snooze(id: ThreadId, at?: HTMLElement): boolean {
    const row = this.does.rowOf(id);
    if (!row) return false;
    const again = !!at && this.shut === id;
    this.shut = null;
    this.close();
    if (again || this.does.unseen()) return true;
    // (The keys are with the list from here on, as after any click in it.)
    if (this.core.view.zone !== 'list') this.core.zone('list');
    this.asked = at ? id : null;
    this.does.own().run('snooze', [id], () => (at ? (at.isConnected ? at : snoozeOf(this.does.rowOf(id))) : this.does.rowOf(id)));
    return true;
  }

  /** A row was right-clicked: Gmail's own menu for it comes up at the pointer. */
  rowMenu(id: ThreadId, at: { x: number; y: number }): void {
    this.asked = this.shut = null;
    this.close();
    if (this.does.unseen()) return;
    if (!this.ticked().includes(id)) this.core.pickOnly([id]);
    const ids = this.ticked();
    if (ids.includes(id)) this.does.own().rowMenu(id, ids, at);
  }

  private change(ids: readonly ThreadId[], op: Op): void {
    if (!ids.length || this.does.unseen()) return;
    // (The keys are with the list from here on, as after any click in it.)
    if (this.core.view.zone !== 'list') this.core.zone('list');
    this.core.actOn(ids, op, this.does.beside() ? 'next' : 'list');
  }

  /** These rows are ticked, and no others. (Not rows that are still to come in.) */
  private tick(ids: readonly ThreadId[]): void {
    if (!this.does.unseen()) this.core.pickOnly(ids);
  }

  /** The rows of one kind, by Gmail's keys for it. */
  tickThose(which: RowsOf): void {
    this.close();
    this.tick(this.rows().filter((id) => KIND[which](this.core.facts(id)!)));
  }

  // ---- the menus ----

  private drop(kind: BarMenuOf, at: HTMLElement, keyed: boolean): void {
    this.hang(at, keyed, (up) => this.menus.open(kind, at, up));
  }

  /** A menu hangs on this button from here on, once `open` has it. */
  private hang(at: HTMLElement, keyed: boolean, open: (up: (menu: OurMenu | null) => void) => void): void {
    this.at = at;
    this.bar?.opened(at, true);
    open((menu) => {
      if (!menu) return this.close();
      this.menu = menu;
      this.light(keyed ? 0 : -1);
      menu.el.addEventListener('mouseover', (e) => this.light(this.menus.at(e.target)));
      menu.el.addEventListener('mouseleave', () => this.light(-1));
      menu.el.addEventListener('click', (e) => this.choose(this.menus.at(e.target)));
    });
  }

  /** The button is still there, and still opens that menu. */
  private stands(at: HTMLElement): boolean {
    const hit = this.bar?.hit(at);
    return !!hit && !at.hasAttribute('hidden') && (hit.part !== 'more' || !this.ticked().length);
  }

  private light(i: number): void {
    this.lit = i;
    this.menus.light(i);
  }

  private choose(i: number): void {
    const what = this.menu?.choices[i];
    if (!what) return;
    this.close();
    if (typeof what === 'object') return this.menus.pick(what);
    if (what !== 'readAll') return this.tickThose(what);
    // (The rows stay where they are, and so does the email that is up: Gmail marks that one by itself.)
    this.change(this.rows().filter((id) => this.core.facts(id)!.unread), { type: 'read', on: true });
  }

  close(): void {
    this.menus.close();
    if (this.at) this.bar?.opened(this.at, false);
    this.at = this.menu = null;
    this.lit = -1;
  }

  /** The mouse went down somewhere else: an open menu closes, as Gmail's does. */
  private elsewhere(e: Event): void {
    if (isOurs(e)) return;
    if (!gmailsMenus(this.env.doc).length) this.asked = null;
    this.shut = this.asked;
    if (!this.at) return;
    const on = e.target as Element | null;
    if (!this.menu?.el.contains(on) && !this.at.contains(on)) this.close();
  }

  // ---- the keys ----

  private key(e: KeyboardEvent): void {
    if (isOurs(e)) return;
    const take = (): void => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    if (e.type !== 'keydown' || (e.repeat && this.held === e.code)) {
      if (this.held !== e.code) return;
      if (e.type === 'keyup') this.held = null;
      return take();
    }
    this.held = null;
    const hit = this.bar?.hit(e.target) ?? null;
    if ((!this.menu && !hit) || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const presses = e.key === 'Enter' || e.key === ' ';
    if (this.menu) {
      this.held = e.code;
      take();
      const n = this.menu.choices.length;
      const { lit } = this;
      if (e.key === 'ArrowDown') this.light((lit + 1) % n);
      else if (e.key === 'ArrowUp') this.light(lit <= 0 ? n - 1 : lit - 1);
      else if (presses) this.choose(lit);
      else if (e.key === 'Escape' || e.key === 'Tab') this.close();
      return;
    }
    if (presses) {
      this.held = e.code;
      take();
      return this.press({ ...hit!, box: e.key === ' ' }, true);
    }
    if (e.key !== 'Tab' && e.key !== 'Shift') (e.target as HTMLElement).blur();
  }

  /** Nothing of it stays in the band. */
  leave(): void {
    this.close();
    this.bar?.stop();
    this.bar = null;
  }

  /** Nothing of it stays on the page, and no key is taken any more. */
  stop(): void {
    this.leave();
    this.menus.stop();
    this.unlisten();
  }
}
