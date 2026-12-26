/**
 * The menus of Gmail's that were closed a moment ago, kept from coming back.
 *
 * Gmail puts Move to back on show by itself where the Escape came within
 * some 150ms of the menu: about 55ms later it stands there again, with the
 * keys in its filter box, and no further Escape closes it (live 2026-12-26,
 * in plain Gmail too). The label menu does much the same (../menu.ts), and
 * what holds for that is taken to hold here: the next press on its button
 * opens it as ever, and it must not be hidden by a display:none of ours, for
 * Gmail has it on show already and would write nothing as it opens it.
 *
 * So one that was closed is put away: a mark on it keeps it out of sight, and
 * what is out of sight cannot take the focus. The keys stay where they are,
 * and what is typed in that moment is for our list. The mark goes once Gmail
 * has let the time for that go by with the menu closed, and else in the step
 * in which that menu is asked for again: by us, or by the user in Gmail's
 * reader. (Not as another one is: it stands there still.)
 */
import { inView, mayBe, type MenuKind } from '../came';
import { AWAY, isList, mainView, MOVE_BUTTON } from '../dom';
import type { Env } from '../env';

/** Until then a menu that was closed may be back on show, ms. */
export const BACK_MS = 400;

export class Closed {
  /** Those that are put away, and what ends the wait for each. */
  private all = new Map<HTMLElement, () => void>();

  constructor(private env: Env) {}

  /** It was closed, or is being closed at this moment. */
  away(menu: HTMLElement): void {
    this.all.get(menu)?.();
    menu.setAttribute(AWAY, '');
    this.all.set(menu, this.env.after(BACK_MS, () => void (inView(menu, true) || this.let(menu))));
  }

  /** The menu of this kind is opened now (null: one we know nothing of). */
  opens(kind: MenuKind | null): void {
    for (const menu of [...this.all.keys()]) if (mayBe(menu, kind)) this.let(menu);
  }

  /** Nothing is kept out of sight any more. */
  stop(): void {
    for (const menu of [...this.all.keys()]) this.let(menu);
  }

  private let(menu: HTMLElement): void {
    this.all.get(menu)?.();
    this.all.delete(menu);
    menu.removeAttribute(AWAY);
  }

  /** The user does this: with an email up it may be what opens Gmail's Move to. (Over a list that is ours to do.) */
  heard(e: Event): void {
    if (!this.all.size) return;
    const view = mainView(this.env.doc);
    if (view && isList(view)) return;
    if (e.type === 'keydown' ? (e as KeyboardEvent).key === 'v' : (e.target as Element | null)?.closest?.(MOVE_BUTTON)) this.opens('move');
  }
}
