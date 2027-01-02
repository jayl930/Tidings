/**
 * "Remove star", an entry in the menu under More of Gmail's toolbar, pressed
 * out of sight: for rows whose star a click has only brought to its next kind,
 * where Gmail's keys are turned off (star.ts). It takes a star of any kind off.
 *
 * What it goes by, looked up on real Gmail (2026-12-26, 2026-12-31):
 * - The entry is for the ticked rows. It has no number (`act`), and is known by
 *   its icon, as "Add star" is by its own (`starItem`, ../dom.ts). The one of the
 *   two that does not apply is there and not shown.
 * - Pressed from script the star is off 59 to 65ms later, and a notice
 *   with an Undo comes after 88 to 96ms. It was tried only 2s and more after the last
 *   press on the star. Should Gmail not take it sooner than that, the
 *   change shows nowhere, and is asked for again like any other.
 * - The menu is a menu of Gmail's as any: it comes a moment after the press on
 *   More, and takes the focus. Out of sight by visibility it cannot (menu.ts),
 *   and so no key of the user's goes there.
 *
 * It is out of sight no longer than it takes, and never for longer than MENU_MS,
 * whatever becomes of the change meanwhile: every other menu of Gmail's is so
 * too for that long.
 */
import { gmailsButton, menusOf, unstarItem } from '../dom';
import { Came } from '../came';
import { UNSEEN } from '../menu';
import { pick, press } from '../press';
import type { Row } from '../dom';
import type { Act, Tools } from './way';

/** So long Gmail gets to have the rows ticked and its button there, and as long again for its menu, ms. */
export const MENU_MS = 400;

interface Asking {
  /** Until when the rows get to be ticked, and then the menu to come. */
  until: number;
  came: Came | null;
  /** It is over: the entry was not to be had. */
  none: boolean;
}
const asking = new WeakMap<Act, Asking>();

/** One step further, at every look. 'pressed': Gmail was told, at this very moment. 'none': it cannot be done this way. */
export function removeStar(job: Act, view: HTMLElement, rows: readonly Row[], { loop, ticks, menu }: Tools): 'wait' | 'pressed' | 'none' {
  const { env } = loop;
  const { doc } = env;
  const now = env.now();
  const a = asking.get(job) ?? { until: now + MENU_MS, came: null, none: false };
  asking.set(job, a);
  if (a.none) return 'none';
  if (!a.came) {
    if (now >= a.until) return (a.none = true), 'none';
    // (Also where its menu comes within the press.)
    menu.soon(a.until - now);
    job.ticking = true;
    // (The button is pressed only a moment after the rows were ticked: act/label.ts says why.)
    const stand = ticks.stand(view, rows);
    const button = ticks.exactly(view, rows) && gmailsButton(view, 'more');
    if (!button || !ticks.can(button, rows.length) || !stand || menu.taken()) return 'wait';
    const came = (a.came = new Came(() => menusOf(doc), true));
    a.until = now + MENU_MS;
    doc.documentElement.setAttribute(UNSEEN, '');
    press(button);
    env.after(MENU_MS, () => {
      const left = a.none ? null : came.menu(null, MENU_MS);
      a.none = true;
      // (Its button closes it as it opened it. Where that does not do it, it is taken off as Gmail takes off its own.)
      if (left && came.open(left)) press(button);
      if (left && came.open(left)) left.style.display = 'none';
      doc.documentElement.removeAttribute(UNSEEN);
      loop.settle();
    });
    return 'wait';
  }
  const up = a.came.menu(null, 0);
  const item = up && unstarItem(up);
  if (!item || !ticks.stand(view, rows)) return menu.soon(), 'wait';
  a.none = true;
  pick(item);
  if (!a.came.open(up)) doc.documentElement.removeAttribute(UNSEEN);
  return 'pressed';
}
