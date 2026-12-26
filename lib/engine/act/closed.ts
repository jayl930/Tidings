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
 * reader, or over a list of Gmail's. (Not as another one is: it stands there still.)
 *
 * A Move to that the user opened with Gmail's own button or key, over an email or
 * a list of Gmail's, does the same, and stood there whatever they did next (random
 * use, seeds 920, 929, 931). So that one is seen to as well, from the first key or
 * press of the mouse while it is up (`theirs`): once Gmail has closed it, it is put
 * away. An Escape, and the mouse beside it, are there to be rid of it: Gmail has
 * them first, and then it is put away whatever Gmail made of them. A Move to that
 * opens beside the menu of a row is not one of these: the mouse alone opens that
 * again, and nobody would tell us.
 */
import { inView, isOf, mayBe, type MenuKind } from '../came';
import { stageOf } from '../column';
import { AWAY, isList, mainView, menusOf, MOVE_BUTTON } from '../dom';
import type { Env } from '../env';

/** Until then a menu that was closed may be back on show, ms. */
export const BACK_MS = 400;
/** After the user's v its menu is up, with the keys in it, within this long, ms (it took 19). */
export const COMES_MS = 60;

const FIELD = 'input, textarea, [contenteditable="true"]';
/** This asks Gmail for its Move to: its key anywhere but in a field, or its button. (Our list has a v of its own, wherever Gmail is behind it at that moment.) */
function asks(e: Event, doc: Document): boolean {
  const at = e.composedPath()[0] as Element | undefined;
  if (at?.closest?.(MOVE_BUTTON)) return true;
  if (e.type !== 'keydown' || (e as KeyboardEvent).key !== 'v' || at?.matches?.(FIELD)) return false;
  const stage = stageOf(doc);
  const view = mainView(doc);
  return stage === null ? !(view && isList(view)) : !stage.startsWith('list');
}
/** By this the user is rid of a menu: Escape, or the mouse beside it. (An Escape while a syllable is being put together is for that.) */
const closes = (e: Event, menu: HTMLElement): boolean => (e.type === 'keydown' ? (e as KeyboardEvent).key === 'Escape' && !(e as KeyboardEvent).isComposing : !e.composedPath().includes(menu));

export class Closed {
  /** Those that are put away, and what ends the wait for each. */
  private all = new Map<HTMLElement, () => void>();
  /** The end of waiting for the user's own to be closed. */
  private waits: (() => void) | null = null;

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
    this.leave();
    for (const menu of [...this.all.keys()]) this.let(menu);
  }

  private let(menu: HTMLElement): void {
    this.all.get(menu)?.();
    this.all.delete(menu);
    menu.removeAttribute(AWAY);
  }

  /** The user does this. `ours`: a menu that was asked for with us is on its way or up, and is seen to there. */
  heard(e: Event, ours = false): void {
    if (asks(e, this.env.doc)) {
      this.leave();
      const were = [...this.all.keys()].filter((m) => isOf(m, 'move'));
      this.opens('move');
      // (No menu comes of a v that is for something else, or with Gmail's keys turned off: what was put away is not to be seen for that.)
      if (e.type === 'keydown') for (const m of were) this.env.after(COMES_MS, () => void (inView(m) && !m.contains(this.env.doc.activeElement) && this.away(m)));
    } else if (!ours) this.theirs(e);
  }

  private theirs(e: Event): void {
    const up = menusOf(this.env.doc).filter((m) => m.style.display !== 'none' && inView(m));
    const menu = up.find((m) => isOf(m, 'move'));
    if (!menu || up.some((m) => isOf(m, 'row'))) return;
    this.leave();
    const away = (): void => {
      this.leave();
      this.away(menu);
    };
    const stops = [this.env.attr(menu, 'style', () => inView(menu) || away())];
    // (Not in this very step: what is out of sight has no focus, and Gmail closes it only at a key that comes to its box.)
    if (closes(e, menu)) stops.push(this.env.after(0, away));
    this.waits = () => stops.forEach((stop) => stop());
  }

  private leave(): void {
    this.waits?.();
    this.waits = null;
  }
}
