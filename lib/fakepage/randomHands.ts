/**
 * Random use of Gmail's own controls, next to ours (random.test.ts): now and
 * then the user presses a button of the toolbar over the email, picks
 * something in one of Gmail's menus, types one of its keys, clicks the star
 * or the x of a label at the subject, or a row's own button in a view of
 * Gmail's beside our panel; and now and then they click the Undo in Gmail's
 * notice. What has to be true then is with the other rules of a run
 * (lib/sim/randomRun.ts): z is about the newest change, whoever made it, and
 * at rest our list is Gmail's mailbox.
 *
 * A menu of Gmail's that is up has the keys and the mouse to itself: the user
 * is done with it before they do anything else (`inMenu`). It can come up long
 * after it was asked for: b in our list waits for as long as Gmail is busy
 * (lib/engine/act/gmails.ts). And it stands there until somebody closes it,
 * with the engine looking after it all the while: nobody leaves one open and
 * walks away (`noMenu`).
 *
 * Nobody presses what they cannot see. Gmail's notice is kept out of sight for
 * what no key was pressed for (lib/engine/hush.ts), and its Undo with it: just
 * so that mail nobody has read is not made read by it. It was pressed here all
 * the same, for "Conversation marked as unread", and then the mail was to stay
 * read as by the user's word, while the core made it unread again (seed
 * "1448,paged,home").
 */
import { inView } from '../engine/came';
import { isList, mainView, menusOf, OUR_NOTICE, readRows, systemNames } from '../engine/dom';
import { PLACING } from '../engine/menu';
import { HUSHED } from '../engine/notice';
import { menuItem, readersButton } from './hands';
import type { TestPage } from './testPage';
import type { PageWorld } from './world';

/** How often the user did each of these, in all the runs so far. */
export const byOwnHand: Record<string, number> = {};

type Dice = () => number;

/** The user's mouse and keys: what a test presses with (random.test.ts). */
export interface Fingers {
  mouse(page: TestPage, el: Element): void;
  key(page: TestPage, name: string): void;
}

/** What can be pressed over the email: a button or a key, and what is picked in the menu it opens, if it opens one. */
const OVER: { name: string; button?: string; key?: string; item?: string[] }[] = [
  { name: 'Archive', button: '7' },
  { name: 'Archive', button: '7' },
  { name: 'Delete', button: '10' },
  { name: 'Mark as unread', button: '2' },
  { name: 'Report spam', button: '9' },
  { name: 'Report spam', key: '!' },
  { name: 'Mute', key: 'm' },
  { name: 'Mute', button: 'More', item: ['Mute'] },
  { name: 'Snooze', button: '290', item: ['Later today', 'Tomorrow'] },
  { name: 'Snooze', key: 'b', item: ['Tomorrow'] },
  { name: 'Move to', button: 'Move to', item: ['A', 'B', 'Spam', 'Trash'] },
  { name: 'Move to', key: 'v', item: ['A', 'Trash'] },
];

const one = <T>(xs: readonly T[], dice: Dice): T => xs[Math.floor(dice() * xs.length)]!;
const did = (name: string, more = ''): string => {
  byOwnHand[name] = (byOwnHand[name] ?? 0) + 1;
  return `the user, with Gmail's own: ${name}${more}`;
};

/** The menu of Gmail's in front of the user. (Its label menu, .aX1, is only opened out of sight here, for work of ours, and one on its way to its place is not seen yet.) */
function menuInFront({ doc }: TestPage): HTMLElement | null {
  if (doc.documentElement.hasAttribute(PLACING)) return null;
  return menusOf(doc).find((m) => !m.matches('.aX1') && inView(m)) ?? null;
}

/**
 * The user has a menu of Gmail's in front of them: they close it, with Escape or with the mouse beside it, or pick
 * something in it. Escape is the menu's alone: nothing of ours moves for it. Says what they did; nothing when none is up.
 */
export function inMenu(w: PageWorld, dice: Dice, { mouse, key }: Fingers): string | undefined {
  const page = w.gmail as TestPage;
  const menu = menuInFront(page);
  if (!menu) return undefined;
  // (Not what is in the menu of a row and does not apply, nor what opens another menu beside it.)
  const items = [...menu.querySelectorAll<HTMLElement>('.J-N:not([aria-disabled="true"], [aria-haspopup])')];
  const roll = dice();
  const item = roll < 0.4 && items.length ? one(items, dice) : null;
  const words = item?.textContent!.trim();
  if (item) mouse(page, item);
  else if (roll < 0.7) mouse(page, page.doc.body);
  else {
    const was = JSON.stringify(w.core.view);
    key(page, 'Escape');
    if (JSON.stringify(w.core.view) !== was) throw new Error(`Escape was for Gmail's menu, and our screen went from ${was} to ${JSON.stringify(w.core.view)}`);
  }
  if (menuInFront(page)) throw new Error("Gmail's menu stays open, whatever the user does");
  return item ? did('a menu that was still up', ` ${words}`) : did('a menu that was still up, closed');
}

/** The user waits for whatever menu they asked Gmail for with a key of ours, and closes it. */
export function noMenu(w: PageWorld, fingers: Fingers): void {
  for (let i = 0; i < 300 && (w.engine.gmails.busy || menuInFront(w.gmail as TestPage)); i++) {
    if (menuInFront(w.gmail as TestPage)) fingers.key(w.gmail as TestPage, 'Escape');
    w.sched.advance(100);
  }
}

/** The user has Gmail's notice before them: it is not hushed, and none of ours stands in its place (engine/notice.ts, `noticeCss`). */
const noticeSeen = (doc: Document): boolean => !doc.documentElement.hasAttribute(HUSHED) && !doc.querySelector(`div.b8.UC[${OUR_NOTICE}]`);

/** The user's own hand on Gmail, once. `up`: Gmail's reader is on screen for them, with the email our screen is on. Says what they did. */
export function ownHand(w: PageWorld, up: boolean, dice: Dice, pass: (ms: number) => void, { mouse, key }: Fingers): string | undefined {
  const page = w.gmail as TestPage;
  const { doc } = page;
  const undo = doc.querySelector<HTMLElement>('.b8.UC.bAp #link_undo');
  // (The dice fall for one out of sight, too: a run in which none is pressed goes its way as before.)
  if (undo && dice() < 0.3 && noticeSeen(doc)) {
    mouse(page, undo);
    return did('Undo');
  }
  if (!w.engine.atHome()) {
    const view = mainView(doc);
    const rows = view && isList(view) ? readRows(view, systemNames(doc)) : [];
    if (!rows.length) return undefined;
    const row = one(rows, dice);
    const [name, cls] = one([['Archive', '.brq'], ['Delete', '.bru'], ['Mark as read or unread', '.brr, .SHFPQe']] as const, dice);
    mouse(page, row.el.querySelector(`li:is(${cls})`)!);
    return did(`${name}, on a row`, ` of ${row.id}`);
  }
  if (!up) return undefined;
  const id = page.opened;
  const roll = dice();
  if (roll < 0.1) {
    const star = doc.querySelector('.adn [data-star]');
    if (!star) return undefined;
    mouse(page, star);
    return did('the star', ` of ${id}`);
  }
  if (roll < 0.2) {
    const chips = [...doc.querySelectorAll('.ha .hN')].map((name) => name.closest('.ahR')?.querySelector('.hO')).filter((x) => !!x);
    if (!chips.length) return undefined;
    mouse(page, one(chips, dice)!);
    return did('the x of a label', ` of ${id}`);
  }
  const what = one(OVER, dice);
  if (what.key) key(page, what.key);
  else {
    const button = readersButton(page, what.button!);
    if (!button) return undefined;
    mouse(page, button);
  }
  const from = `${what.name}${what.key ? ', with its key' : ''}`;
  if (!what.item) return did(from, ` on ${id}`);
  const words = one(what.item, dice);
  pass(one([60, 60, 300, 1200], dice));
  const item = menuItem(page, words);
  // (Its keys may be turned off, and Gmail may have gone somewhere else.)
  if (!item) return did(`${what.name}, and no menu`);
  if (dice() < 0.2) {
    key(page, 'Escape');
    return did(`${what.name}, closed again`);
  }
  mouse(page, item);
  return did(from, ` ${words} on ${id}`);
}
