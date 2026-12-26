/**
 * Random use of the right click on a row of our list (",clicks" in
 * random.test.ts): Gmail's own menu for that row comes up, and the user picks
 * something in it, or closes it. It is one of the ways they work Gmail with
 * their own hand, next to those of randomHands.ts, and what has to be true
 * then is with the other rules of a run. What is its own:
 *
 * - The row is ticked at once: with the other ticked rows where it is one of
 *   them, else alone. The browser's own menu never comes.
 * - The menu that comes is for exactly those rows, stands inside the window
 *   and has the keys. Or there is none, and the user is told (the row is on
 *   another page of Gmail's, an email is up, Gmail is slow).
 * - Escape is the menu's alone: the row stays ticked, and our screen as it is.
 *
 * A word of its own, because each thing more that a user can do changes what
 * all runs do from the same seed.
 */
import type { ThreadId } from '../core/types';
import { HOST_ID, stageOf } from '../engine/column';
import { PLACING } from '../engine/menu';
import { ROW } from '../screen/list';
import { menuItem } from './hands';
import type { Fingers } from './randomHands';
import type { TestPage } from './testPage';
import type { PageWorld } from './world';

/** What the user did with the menu of a row, and how often, in all the runs so far. */
export const byRowMenu: Record<string, number> = {};

type Dice = () => number;

/** The menu of a row, seen by the user. */
const rowMenuUp = ({ doc }: TestPage): HTMLElement | null =>
  doc.documentElement.hasAttribute(PLACING) ? null : ([...doc.querySelectorAll<HTMLElement>('body > .J-M-ayU[role="menu"]')].find((m) => m.style.display !== 'none') ?? null);

/** All menus of Gmail's that are open, seen or not. */
const menus = ({ doc }: TestPage): HTMLElement[] => [...doc.querySelectorAll<HTMLElement>('body > [role="menu"]')].filter((m) => m.style.display !== 'none');

/** What is picked in it, and then in the menu that opens beside it or after it. */
const PICKS: readonly (readonly [item: string, then?: readonly string[]])[] = [
  ['Archive'],
  ['Archive'],
  ['Delete'],
  ['Mark as read'],
  ['Mark as unread'],
  ['Mute'],
  ['Add to Tasks'],
  ['Snooze', ['Later today', 'Tomorrow']],
  ['Move to', ['A', 'B']],
  ['Label as', ['A', 'B', 'C/x']],
];

/** The user right-clicks a row of our list, and is done with the menu, if one comes. Says what they did; nothing where there is no row to click. */
export function rightClick(w: PageWorld, dice: Dice, pass: (ms: number) => void, { mouse, key }: Fingers): string | undefined {
  const page = w.gmail as TestPage;
  const { doc } = page;
  const { core } = w;
  const some = <T>(xs: readonly T[]): T => xs[Math.floor(dice() * xs.length)]!;
  if (!['list', 'list-split', 'read-split'].includes(stageOf(doc) ?? '')) return undefined;
  // Rows that are still coming in, or back, cannot be clicked yet: it is one that stood there for a while.
  const { key: screen } = core.view;
  const stood = new Set(core.rows());
  const stop = core.watch(() => {
    const there = new Set(core.view.key === screen ? core.rows() : []);
    for (const id of stood) if (!there.has(id)) stood.delete(id);
  });
  pass(1000);
  stop();
  const rows = core.rows().filter((id) => stood.has(id));
  if (!rows.length || !['list', 'list-split', 'read-split'].includes(stageOf(doc) ?? '')) return undefined;
  // (Among those that are ticked, often: then the menu is for all of them.)
  const ticked = rows.filter((id) => core.view.picked.includes(id));
  const id = some(ticked.length && dice() < 0.5 ? ticked : rows);
  const row = doc.querySelector<HTMLElement>(`#${HOST_ID} [${ROW}="${id}"]`);
  if (!row) return undefined;
  const those = core.view.picked.includes(id) ? [...core.view.picked].sort() : [id];
  press(page, row, 50 + Math.floor(dice() * 900), 50 + Math.floor(dice() * 600));
  const picked = [...core.view.picked].sort();
  if (picked.join() !== those.join()) throw new Error(`a right click on ${id} leaves [${picked.join(' ')}] ticked, and the menu is for [${those.join(' ')}]`);
  const did = (what: string): string => {
    byRowMenu[what] = (byRowMenu[what] ?? 0) + 1;
    return `the right click on ${id}, for [${those.join(' ')}]: ${what}`;
  };
  for (let ms = 0; ms < 3000 && w.engine.gmails.busy && !rowMenuUp(page); ms += 20) pass(20);
  const menu = rowMenuUp(page);
  if (!menu) return did('no menu');
  exactly(page, those);
  pass(some([0, 0, 200, 1500]));
  if (!rowMenuUp(page)) return did('a menu that went by itself');
  exactly(page, those);
  if (!menu.contains(doc.activeElement)) throw new Error("the keys are not with Gmail's menu for the row");
  const how = dice();
  if (how < 0.15) {
    const was = JSON.stringify(core.view);
    key(page, 'Escape');
    if (JSON.stringify(core.view) !== was) throw new Error(`Escape was for Gmail's menu, and our screen went from ${was} to ${JSON.stringify(core.view)}`);
    if (rowMenuUp(page)) throw new Error("Escape does not close Gmail's menu for the row");
    return did('Escape');
  }
  if (how < 0.25) {
    mouse(page, doc.body);
    if (rowMenuUp(page)) throw new Error("the mouse beside it does not close Gmail's menu for the row");
    return did('closed with the mouse');
  }
  const can = PICKS.filter(([item]) => menuItem(page, item)?.getAttribute('aria-disabled') === null);
  const [item, then] = some(can);
  // (What is on the page of other menus is not what opens now: Gmail's label menu of an email that was left stays there.)
  const before = new Set(menus(page));
  mouse(page, menuItem(page, item)!);
  if (!then) return did(item);
  // (Move to and Label as open beside it at once, Snooze's after it has closed.)
  const opened = (): HTMLElement | undefined => (doc.documentElement.hasAttribute(PLACING) ? undefined : menus(page).find((m) => !before.has(m)));
  for (let ms = 0; ms < 600 && !opened(); ms += 20) pass(20);
  const words = some(then);
  const at = [...(opened()?.querySelectorAll('[title], .J-N') ?? [])].find((it) => (it.getAttribute('title') ?? it.textContent!.trim()) === words);
  if (!at) {
    mouse(page, doc.body);
    return did(`${item}, and nothing to pick there`);
  }
  mouse(page, at);
  return did(`${item} ${words}`);
}

/** The right button goes down and up on the row, and the browser asks whose menu comes. */
function press(page: TestPage, row: HTMLElement, x: number, y: number): void {
  const view = page.doc.defaultView as unknown as { MouseEvent: typeof MouseEvent };
  page.byUser(() => {
    let own = true;
    for (const type of ['mousedown', 'mouseup', 'contextmenu']) if (row.isConnected) own = row.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, button: 2, clientX: x, clientY: y }));
    if (own) throw new Error("the browser's own menu comes for a row of ours");
  });
}

/** The menu on show is for these conversations and for no others. */
function exactly(page: TestPage, those: readonly ThreadId[]): void {
  const ticks = [...page.ticks()].sort();
  // (What has no row on the page Gmail has on show is not among them, and the user was told.)
  const others = ticks.filter((id) => !those.includes(id));
  if (!ticks.length || others.length) throw new Error(`Gmail's menu for a row is for [${ticks.join(' ')}], and the user chose [${those.join(' ')}]`);
}
